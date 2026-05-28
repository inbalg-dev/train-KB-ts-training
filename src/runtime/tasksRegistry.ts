/**
 * Tasks JSON-RPC registry — exposes `tasks/create` and `tasks/get` as
 * A2A methods on the runtime's `/jsonrpc` endpoint.
 *
 * Mirrors the pattern in `src/agents/index.ts#createAgentRegistry`:
 *
 * - Declares its own JSON-RPC method namespace and a per-method
 *   {@link Action} mapping so the {@link LayeredGuardrailChain}
 *   enforces tenant + role policy before the {@link TaskService} runs.
 * - Validates the inbound params with zod before reaching the
 *   service so the wire layer never sees a malformed payload.
 *
 * The runtime composes this registry with the agents registry via
 * `compositeRegistry.ts` and registers the union of their methods
 * through `createA2AJsonRpcHandlerWithExtensions`.
 * @public
 */
import { Action, LayeredGuardrailChain } from '@policy/index.js';
import type { AuditSinkPort } from '@ports/index.js';
import type { ProtocolJsonRpcRequest } from '@protocols/index.js';
import { z } from 'zod';

import type { RuntimeAgentRegistry, RuntimeAuthenticatedPrincipal } from './registryTypes.js';
import type { TaskGetResult, TaskRecord, TaskService } from './taskService.js';

/**
 * Canonical A2A method names exposed by this registry.
 * @public
 */
export const TASKS_METHOD_CREATE = 'tasks/create' as const;

/**
 * Canonical A2A method names exposed by this registry.
 * @public
 */
export const TASKS_METHOD_GET = 'tasks/get' as const;

const METHOD_ACTIONS: Readonly<Record<string, Action>> = Object.freeze({
  [TASKS_METHOD_CREATE]: Action.TaskWrite,
  [TASKS_METHOD_GET]: Action.TaskRead,
});

const ERROR_CODE_FORBIDDEN = -32_002;

/**
 * Authorization error raised when the guardrail chain denies a call.
 * @public
 */
export class TasksAuthorizationError extends Error {
  public readonly code: number;
  public readonly action: Action;
  public readonly reason: string;

  /**
   * Builds an authorization error.
   * @param action - Denied action.
   * @param reason - Reason returned by the guardrail chain.
   */
  public constructor(action: Action, reason: string) {
    super(`tasks dispatch denied: ${action} (${reason})`);
    this.name = 'TasksAuthorizationError';
    this.code = ERROR_CODE_FORBIDDEN;
    this.action = action;
    this.reason = reason;
  }
}

/**
 * JSON-RPC params schema for `tasks/create`.
 * @public
 */
export const TasksCreateRequestSchema = z.object({
  tenantId: z.string().min(1),
  principalId: z.string().min(1).optional(),
  title: z.string().min(1),
  kind: z.string().min(1),
  params: z.record(z.string(), z.unknown()).optional(),
});

/**
 * Validated `tasks/create` request.
 * @public
 */
export type TasksCreateRequest = z.infer<typeof TasksCreateRequestSchema>;

/**
 * JSON-RPC params schema for `tasks/get`.
 * @public
 */
export const TasksGetRequestSchema = z.object({
  tenantId: z.string().min(1),
  taskId: z.string().min(1),
});

/**
 * Validated `tasks/get` request.
 * @public
 */
export type TasksGetRequest = z.infer<typeof TasksGetRequestSchema>;

/**
 * Construction options for {@link createTasksRegistry}.
 * @public
 */
export interface TasksRegistryOptions {
  readonly taskService: TaskService;
  readonly auditSink?: AuditSinkPort;
}

/**
 * Builds the tasks-only JSON-RPC registry.
 * @param options - Dependency bundle.
 * @returns A runtime-compatible registry exposing `tasks/create` + `tasks/get`.
 * @public
 */
export function createTasksRegistry(options: TasksRegistryOptions): RuntimeAgentRegistry {
  const guardrailChain = new LayeredGuardrailChain(
    [],
    options.auditSink === undefined ? {} : { auditSink: options.auditSink },
  );
  const methods: ReadonlySet<string> = Object.freeze(new Set<string>([TASKS_METHOD_CREATE, TASKS_METHOD_GET]));

  const dispatch = async (
    request: ProtocolJsonRpcRequest,
    context: { readonly principal: RuntimeAuthenticatedPrincipal },
  ): Promise<TaskRecord | TaskGetResult> => {
    const action = METHOD_ACTIONS[request.method];
    if (action === undefined) {
      throw new Error(`Unhandled A2A method for tasks registry: ${request.method}`);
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
      throw new TasksAuthorizationError(action, decision.reason ?? 'denied');
    }

    switch (request.method) {
      case TASKS_METHOD_CREATE: {
        const parsed = TasksCreateRequestSchema.parse(request.params ?? {});
        return options.taskService.create({
          tenantId: parsed.tenantId,
          principalId: parsed.principalId ?? context.principal.id,
          title: parsed.title,
          kind: parsed.kind,
          params: parsed.params ?? {},
        });
      }
      case TASKS_METHOD_GET: {
        const parsed = TasksGetRequestSchema.parse(request.params ?? {});
        return options.taskService.get(parsed);
      }
      default: {
        throw new Error(`Unhandled A2A method for tasks registry: ${request.method}`);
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
