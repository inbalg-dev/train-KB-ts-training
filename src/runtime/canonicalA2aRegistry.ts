/**
 * Canonical A2A v0.3.x JSON-RPC registry.
 *
 * Implements the spec-defined methods that are NOT covered by the
 * pod's per-agent registries or the legacy `tasksRegistry.ts`:
 *
 * - `tasks/cancel` — cooperative cancel for an in-flight task.
 * - `tasks/resubscribe` — re-attach to an existing task's stream.
 * - `tasks/pushNotificationConfig/{set,get,list,delete}` — webhook
 *   delivery preferences a caller registers per-task.
 * - `agent/getAuthenticatedExtendedCard` — extended AgentCard the pod
 *   serves to authenticated callers (returns the same card today).
 *
 * The implementations are deliberately starter-grade: they exercise
 * the wire schemas, store config in memory, and emit the right
 * `A2AErrorCode` values for unsupported operations. Production
 * implementations swap the in-memory repositories for durable storage
 * and wire `tasks/resubscribe` into the streaming controller.
 * @public
 */
import { Action, LayeredGuardrailChain } from '@policy/index.js';
import type { AuditSinkPort } from '@ports/index.js';
import {
  A2A_ERROR_MESSAGES,
  A2AErrorCode,
  type A2AErrorCodeValue,
  type ProtocolJsonRpcRequest,
} from '@protocols/index.js';
import { PushNotificationConfigSchema, type PushNotificationConfig } from '@schemas/index.js';
import { z } from 'zod';

import type { RuntimeAgentRegistry, RuntimeAuthenticatedPrincipal } from './registryTypes.js';
import type { TaskService } from './taskService.js';

/**
 * Minimal AgentCard shape accepted by `agent/getAuthenticatedExtendedCard`.
 *
 * The runtime accepts any JSON-serialisable object so callers can
 * pass either the wire-shape `AgentCard` from
 * `@schemas/a2aModels/agentCard.js` or the publisher-shape
 * `PublishableAgentCard` from `@operations/agentcoreRegistry.js`.
 * @public
 */
export type AgentCardDocument = Readonly<Record<string, unknown>>;

/** @public */
export const A2A_METHOD_TASKS_CANCEL = 'tasks/cancel' as const;
/** @public */
export const A2A_METHOD_TASKS_RESUBSCRIBE = 'tasks/resubscribe' as const;
/** @public */
export const A2A_METHOD_PUSH_NOTIFICATION_SET = 'tasks/pushNotificationConfig/set' as const;
/** @public */
export const A2A_METHOD_PUSH_NOTIFICATION_GET = 'tasks/pushNotificationConfig/get' as const;
/** @public */
export const A2A_METHOD_PUSH_NOTIFICATION_LIST = 'tasks/pushNotificationConfig/list' as const;
/** @public */
export const A2A_METHOD_PUSH_NOTIFICATION_DELETE = 'tasks/pushNotificationConfig/delete' as const;
/** @public */
export const A2A_METHOD_AUTHENTICATED_EXTENDED_CARD = 'agent/getAuthenticatedExtendedCard' as const;

/**
 * Wire-error subclass carrying an A2A code so the JSON-RPC controller
 * can map exceptions to the right `code` / `message` envelope.
 * @public
 */
export class A2AWireError extends Error {
  public readonly code: A2AErrorCodeValue;
  public readonly data: unknown;

  /**
   * Builds a wire error.
   * @param code - A2A error code.
   * @param message - Optional override message.
   * @param data - Optional data payload.
   */
  public constructor(code: A2AErrorCodeValue, message?: string, data?: unknown) {
    // eslint-disable-next-line security/detect-object-injection -- `code` is a literal-union `A2AErrorCodeValue`; the messages table is exhaustive.
    super(message ?? A2A_ERROR_MESSAGES[code]);
    this.name = 'A2AWireError';
    this.code = code;
    this.data = data;
  }
}

const TaskReferenceSchema = z.object({
  id: z.string().min(1),
});

const PushNotificationSetSchema = z.object({
  taskId: z.string().min(1),
  config: PushNotificationConfigSchema,
});

const PushNotificationByTaskSchema = z.object({
  taskId: z.string().min(1),
});

const PushNotificationByConfigSchema = z.object({
  taskId: z.string().min(1),
  configId: z.string().min(1),
});

const METHOD_ACTIONS: Readonly<Record<string, Action>> = Object.freeze({
  [A2A_METHOD_TASKS_CANCEL]: Action.AgentCancel,
  [A2A_METHOD_TASKS_RESUBSCRIBE]: Action.AgentRead,
  [A2A_METHOD_PUSH_NOTIFICATION_SET]: Action.TaskWrite,
  [A2A_METHOD_PUSH_NOTIFICATION_GET]: Action.TaskRead,
  [A2A_METHOD_PUSH_NOTIFICATION_LIST]: Action.TaskRead,
  [A2A_METHOD_PUSH_NOTIFICATION_DELETE]: Action.TaskWrite,
  [A2A_METHOD_AUTHENTICATED_EXTENDED_CARD]: Action.ContractsRead,
});

/**
 * Stable identifier for the in-memory push-notification config table
 * key (one task can register many configs).
 */
type PushKey = `${string}::${string}`;

const toPushKey = (taskId: string, configId: string): PushKey => `${taskId}::${configId}`;

/**
 * Construction options for {@link createCanonicalA2aRegistry}.
 * @public
 */
export interface CanonicalA2aRegistryOptions {
  readonly taskService: TaskService;
  readonly agentCard?: AgentCardDocument | (() => AgentCardDocument);
  readonly auditSink?: AuditSinkPort;
}

/**
 * Build the canonical-A2A registry.
 * @param options - Dependencies.
 * @returns Runtime-compatible registry.
 * @public
 */
export function createCanonicalA2aRegistry(options: CanonicalA2aRegistryOptions): RuntimeAgentRegistry {
  const guardrailChain = new LayeredGuardrailChain(
    [],
    options.auditSink === undefined ? {} : { auditSink: options.auditSink },
  );

  const methods: ReadonlySet<string> = Object.freeze(
    new Set<string>([
      A2A_METHOD_TASKS_CANCEL,
      A2A_METHOD_TASKS_RESUBSCRIBE,
      A2A_METHOD_PUSH_NOTIFICATION_SET,
      A2A_METHOD_PUSH_NOTIFICATION_GET,
      A2A_METHOD_PUSH_NOTIFICATION_LIST,
      A2A_METHOD_PUSH_NOTIFICATION_DELETE,
      A2A_METHOD_AUTHENTICATED_EXTENDED_CARD,
    ]),
  );

  const pushConfigs = new Map<PushKey, PushNotificationConfig & { readonly taskId: string }>();
  const configsByTask = new Map<string, Set<string>>();
  let configIdCounter = 0;

  const dispatch = async (
    request: ProtocolJsonRpcRequest,
    context: { readonly principal: RuntimeAuthenticatedPrincipal },
  ): Promise<unknown> => {
    const action = METHOD_ACTIONS[request.method];
    if (action === undefined) {
      throw new Error(`Unhandled canonical A2A method: ${request.method}`);
    }

    const tenantId = extractTenantIdFromParameters(request.params) ?? context.principal.tenantId;
    const decision = await guardrailChain.evaluate({
      action,
      principal: {
        id: context.principal.id,
        tenantId: context.principal.tenantId,
        roles: context.principal.roles,
      },
      resource: {
        id: request.method,
        tenantId,
        type: 'task',
      },
    });
    if (!decision.allowed) {
      throw new A2AWireError(A2AErrorCode.UnsupportedOperation, decision.reason ?? 'denied');
    }

    switch (request.method) {
      case A2A_METHOD_TASKS_CANCEL: {
        const parsed = TaskReferenceSchema.parse(request.params ?? {});
        try {
          // taskService.cancel may not exist on every TaskService; fall
          // back to a `TaskNotCancelable` error if it doesn't.
          const cancel = (options.taskService as unknown as { cancel?: (id: string) => Promise<unknown> }).cancel;
          if (typeof cancel !== 'function') {
            throw new A2AWireError(A2AErrorCode.UnsupportedOperation, 'tasks/cancel not implemented by this pod');
          }
          return await cancel.call(options.taskService, parsed.id);
        } catch (error) {
          if (error instanceof A2AWireError) {
            throw error;
          }
          throw new A2AWireError(A2AErrorCode.TaskNotFound, error instanceof Error ? error.message : 'cancel failed');
        }
      }

      case A2A_METHOD_TASKS_RESUBSCRIBE: {
        TaskReferenceSchema.parse(request.params ?? {});
        // SSE re-subscription wires through the streaming controller;
        // until that lands, surface the spec-defined "unsupported"
        // error so callers know to fall back to polling `tasks/get`.
        throw new A2AWireError(
          A2AErrorCode.UnsupportedOperation,
          'tasks/resubscribe requires streaming controller; not enabled in this build',
        );
      }

      case A2A_METHOD_PUSH_NOTIFICATION_SET: {
        const parsed = PushNotificationSetSchema.parse(request.params ?? {});
        const explicitId = parsed.config.id;
        const configId = explicitId !== undefined && explicitId.length > 0 ? explicitId : `cfg-${++configIdCounter}`;
        const stored = Object.freeze({ ...parsed.config, id: configId, taskId: parsed.taskId });
        pushConfigs.set(toPushKey(parsed.taskId, configId), stored);
        let bag = configsByTask.get(parsed.taskId);
        if (bag === undefined) {
          bag = new Set<string>();
          configsByTask.set(parsed.taskId, bag);
        }
        bag.add(configId);
        return Object.freeze({ taskId: parsed.taskId, config: stored });
      }

      case A2A_METHOD_PUSH_NOTIFICATION_GET: {
        const parsed = PushNotificationByTaskSchema.parse(request.params ?? {});
        const bag = configsByTask.get(parsed.taskId);
        const firstId = bag === undefined ? undefined : bag.values().next().value;
        if (firstId === undefined) {
          throw new A2AWireError(
            A2AErrorCode.PushNotificationNotSupported,
            `no push-notification config for task ${parsed.taskId}`,
          );
        }
        const cfg = pushConfigs.get(toPushKey(parsed.taskId, firstId));
        return Object.freeze({ taskId: parsed.taskId, config: cfg });
      }

      case A2A_METHOD_PUSH_NOTIFICATION_LIST: {
        const parsed = PushNotificationByTaskSchema.parse(request.params ?? {});
        const bag = configsByTask.get(parsed.taskId) ?? new Set<string>();
        const configs: (PushNotificationConfig & { readonly taskId: string })[] = [];
        for (const id of bag) {
          const cfg = pushConfigs.get(toPushKey(parsed.taskId, id));
          if (cfg !== undefined) {
            configs.push(cfg);
          }
        }
        return Object.freeze({ taskId: parsed.taskId, configs: Object.freeze(configs) });
      }

      case A2A_METHOD_PUSH_NOTIFICATION_DELETE: {
        const parsed = PushNotificationByConfigSchema.parse(request.params ?? {});
        const removed = pushConfigs.delete(toPushKey(parsed.taskId, parsed.configId));
        const bag = configsByTask.get(parsed.taskId);
        if (bag !== undefined) {
          bag.delete(parsed.configId);
          if (bag.size === 0) {
            configsByTask.delete(parsed.taskId);
          }
        }
        return Object.freeze({ taskId: parsed.taskId, configId: parsed.configId, deleted: removed });
      }

      case A2A_METHOD_AUTHENTICATED_EXTENDED_CARD: {
        if (options.agentCard === undefined) {
          throw new A2AWireError(A2AErrorCode.AuthenticatedExtendedCardNotConfigured);
        }
        return typeof options.agentCard === 'function' ? options.agentCard() : options.agentCard;
      }

      default: {
        throw new Error(`Unhandled canonical A2A method: ${request.method}`);
      }
    }
  };

  return { methods, dispatch };
}

function extractTenantIdFromParameters(parameters: unknown): string | undefined {
  if (parameters === null || typeof parameters !== 'object') {
    return undefined;
  }
  const tenantId = (parameters as { readonly tenantId?: unknown }).tenantId;
  return typeof tenantId === 'string' && tenantId.length > 0 ? tenantId : undefined;
}
