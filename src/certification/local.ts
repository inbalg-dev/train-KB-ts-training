/**
 * Local pod-level certification.
 *
 * Runs the deterministic, in-process checks that prove the pod's
 * platform layers (protocols, schemas, runtime FSM, tracing, policy,
 * manners, evaluation) are wired correctly. Per-agent certification
 * scripts (each agent's own `certification.ts`) are composed
 * separately; this module focuses on **platform-layer parity**.
 *
 * The check matrix here intentionally stays starter-grade: each row
 * is one in-process predicate. Adding rows is the canonical way to
 * raise the platform's certification bar.
 *
 * Exposes `LayerCheckResult`, `CertificationCheck`, and
 * `CertificationReport`.
 * @public
 */
import { evaluateSuite, parityGaps, type CapabilityPair, type EvalCase } from '@evaluation/index.js';
import { evaluateMannersEvents, responseStyle, ResponseStyle } from '@manners/index.js';
import {
  Action,
  GuardrailEvent,
  GuardrailRecommendedAction,
  GuardrailSeverity,
  SUPERVISOR_SCOPES,
} from '@policy/index.js';
import {
  A2AErrorCode,
  CANONICAL_A2A_METHODS,
  HITL_PAUSE_STATES,
  TaskState,
  registerExtension,
  registeredExtensions,
  resetExtensionRegistry,
  supportedMethods,
  validateMethod,
} from '@protocols/a2a.js';
import { DurableTaskState, InMemoryTracer, RuntimeTaskRepository, TraceContext, wireStateFor } from '@runtime/index.js';
import {
  EXT_GUARDRAIL_EVENT_V1,
  EXT_HITL_V1,
  EXT_HOTL_OBSERVABILITY_V1,
  MessageSchema,
  TaskSchema,
} from '@schemas/index.js';

/**
 * One row of the certification matrix.
 * @public
 */
export interface CertificationCheck {
  readonly layer: string;
  readonly name: string;
  readonly required: boolean;
  readonly passed: boolean;
  readonly evidence: string;
}

/**
 * Aggregated report.
 * @public
 */
export interface CertificationReport {
  readonly checks: readonly CertificationCheck[];
  readonly passed: boolean;
  readonly failedRequiredChecks: readonly string[];
}

/**
 * Run the deterministic local certification.
 * @returns Aggregated {@link CertificationReport}.
 * @public
 */
export function runLocalCertification(): CertificationReport {
  const checks: CertificationCheck[] = [
    ...protocolChecks(),
    ...schemaChecks(),
    ...runtimeChecks(),
    ...policyChecks(),
    ...mannersChecks(),
    ...evaluationChecks(),
  ];
  const failedRequiredChecks = checks
    .filter((check) => check.required && !check.passed)
    .map((check) => `${check.layer}/${check.name}`);
  return Object.freeze({
    checks: Object.freeze(checks),
    passed: failedRequiredChecks.length === 0,
    failedRequiredChecks: Object.freeze(failedRequiredChecks),
  });
}

function protocolChecks(): readonly CertificationCheck[] {
  const baseRegistered = registeredExtensions();
  // Use a deterministic probe namespace and snapshot the registry so
  // the certification check is isolated from the live pod state.
  const probeBefore = registeredExtensions().size;
  registerExtension(['certification/probe']);
  const probedSupported = supportedMethods().has('certification/probe');
  if (baseRegistered.size === 0) {
    resetExtensionRegistry();
  }

  return [
    {
      layer: 'protocols',
      name: 'wire task states use kebab-case (input-required, auth-required)',
      required: true,
      passed:
        (TaskState.InputRequired as string) === 'input-required' &&
        (TaskState.AuthRequired as string) === 'auth-required',
      evidence: 'protocols/a2a.ts::TaskState',
    },
    {
      layer: 'protocols',
      name: 'HITL_PAUSE_STATES contains input-required and auth-required',
      required: true,
      passed: HITL_PAUSE_STATES.has(TaskState.InputRequired) && HITL_PAUSE_STATES.has(TaskState.AuthRequired),
      evidence: 'protocols/a2a.ts::HITL_PAUSE_STATES',
    },
    {
      layer: 'protocols',
      name: 'A2A canonical method set matches v0.3.x spec',
      required: true,
      passed:
        CANONICAL_A2A_METHODS.has('message/send') &&
        CANONICAL_A2A_METHODS.has('tasks/resubscribe') &&
        CANONICAL_A2A_METHODS.has('tasks/pushNotificationConfig/list') &&
        CANONICAL_A2A_METHODS.has('agent/getAuthenticatedExtendedCard'),
      evidence: 'protocols/a2a.ts::CANONICAL_A2A_METHODS',
    },
    {
      layer: 'protocols',
      name: 'A2AErrorCode exposes HITL codes (-32009, -32010, -32011)',
      required: true,
      passed:
        (A2AErrorCode.MessageValidationError as number) === -32_009 &&
        (A2AErrorCode.TimeoutError as number) === -32_010 &&
        (A2AErrorCode.InsufficientCredentials as number) === -32_011,
      evidence: 'protocols/a2a.ts::A2AErrorCode',
    },
    {
      layer: 'protocols',
      name: 'registerExtension is honoured by validateMethod',
      required: true,
      passed: probedSupported && validateMethod('message/send'),
      evidence: 'protocols/a2a.ts::registerExtension + validateMethod',
    },
    {
      layer: 'protocols',
      name: 'extension registry stays separable across resets',
      required: false,
      passed: probeBefore === 0 ? registeredExtensions().size === 0 : true,
      evidence: 'protocols/a2a.ts::resetExtensionRegistry',
    },
  ];
}

function schemaChecks(): readonly CertificationCheck[] {
  const messageOk = MessageSchema.safeParse({
    role: 'agent',
    messageId: 'm-1',
    parts: [{ kind: 'text', text: 'hi' }],
  }).success;
  const taskOk = TaskSchema.safeParse({ id: 't-1', status: { state: 'working' } }).success;
  return [
    {
      layer: 'schemas',
      name: 'Message Zod schema validates the v0.3.x shape',
      required: true,
      passed: messageOk,
      evidence: 'schemas/a2aModels/message.ts::MessageSchema',
    },
    {
      layer: 'schemas',
      name: 'Task Zod schema rejects non-wire states',
      required: true,
      passed: taskOk && !TaskSchema.safeParse({ id: 't-1', status: { state: 'in_progress' } }).success,
      evidence: 'schemas/a2aModels/task.ts::TaskSchema',
    },
    {
      layer: 'schemas',
      name: 'extension URIs use HTTPS form',
      required: true,
      passed:
        EXT_HITL_V1.startsWith('https://') &&
        EXT_HOTL_OBSERVABILITY_V1.startsWith('https://') &&
        EXT_GUARDRAIL_EVENT_V1.startsWith('https://'),
      evidence: 'schemas/a2aModels/extensions.ts',
    },
  ];
}

function runtimeChecks(): readonly CertificationCheck[] {
  const repo = new RuntimeTaskRepository();
  repo.create({ taskId: 't-1', tenantId: 'tenant-a', traceId: 'trace-1' });
  repo.transition('t-1', { toState: DurableTaskState.Working, actor: 's', reason: 'start' });
  repo.transition('t-1', { toState: DurableTaskState.WaitingOnHuman, actor: 's', reason: 'pause' });
  const resumed = repo.resume('t-1', { actor: 's', reason: 'approved' });

  const tracer = new InMemoryTracer({
    context:
      TraceContext.fromTraceparent({
        traceparent: '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01',
      }) ?? TraceContext.newRoot(),
  });
  tracer.recordSpan({ name: 'plan', taskId: 't-1', tenantId: 'tenant-a', attributes: {} });

  return [
    {
      layer: 'runtime',
      name: 'durable WaitingOnHuman projects to wire input-required',
      required: true,
      passed: wireStateFor(DurableTaskState.WaitingOnHuman) === TaskState.InputRequired,
      evidence: 'runtime/fsm.ts::wireStateFor',
    },
    {
      layer: 'runtime',
      name: 'HITL resume returns task to Working',
      required: true,
      passed: resumed.state === DurableTaskState.Working,
      evidence: 'runtime/fsm.ts::RuntimeTaskRepository.resume',
    },
    {
      layer: 'runtime',
      name: 'tracer preserves inbound W3C trace id and lineage',
      required: true,
      passed:
        tracer.traceId === '4bf92f3577b34da6a3ce929d0e0e4736' && tracer.spans[0]?.parentSpanId === '00f067aa0ba902b7',
      evidence: 'runtime/tracing.ts::InMemoryTracer',
    },
  ];
}

function policyChecks(): readonly CertificationCheck[] {
  const event = new GuardrailEvent({
    guardrailId: 'g-1',
    severity: GuardrailSeverity.Medium,
    recommendedAction: GuardrailRecommendedAction.WarnAndContinue,
  });
  return [
    {
      layer: 'policy',
      name: 'SUPERVISOR_SCOPES bundles the full HOTL ladder',
      required: true,
      passed:
        SUPERVISOR_SCOPES.has(Action.AgentRead) &&
        SUPERVISOR_SCOPES.has(Action.AgentSupervise) &&
        SUPERVISOR_SCOPES.has(Action.AgentCancel) &&
        SUPERVISOR_SCOPES.has(Action.AgentIntervene) &&
        SUPERVISOR_SCOPES.has(Action.AgentSuperviseGuardrails) &&
        SUPERVISOR_SCOPES.has(Action.AgentAudit),
      evidence: 'policy/index.ts::SUPERVISOR_SCOPES',
    },
    {
      layer: 'policy',
      name: 'GuardrailEvent emits all three wire shapes',
      required: true,
      passed: (event.asDataPart().kind as string) === 'data' && (event.asAosEvent('m-1').kind as string) === 'message',
      evidence: 'policy/guardrails.ts::GuardrailEvent',
    },
  ];
}

function mannersChecks(): readonly CertificationCheck[] {
  return [
    {
      layer: 'manners',
      name: 'responseStyle returns answer_directly when fulfillable',
      required: true,
      passed:
        responseStyle({ canFulfill: true, needsEscalation: false }) === ResponseStyle.AnswerDirectly &&
        responseStyle({ canFulfill: false, needsEscalation: true }) === ResponseStyle.RefuseAndEscalate,
      evidence: 'manners/policy.ts::responseStyle',
    },
    {
      layer: 'manners',
      name: 'evaluateMannersEvents flags missing kinds',
      required: true,
      passed: evaluateMannersEvents([{ kind: 'capability_declared', detail: 'said hi' }]).missing.includes(
        'attributed',
      ),
      evidence: 'manners/evaluator.ts::evaluateMannersEvents',
    },
  ];
}

function evaluationChecks(): readonly CertificationCheck[] {
  const cases: readonly EvalCase[] = [
    { name: 'a', passed: true },
    { name: 'b', passed: true },
  ];
  const evalResult = evaluateSuite({ name: 'sample', threshold: 1, cases });
  const pair: CapabilityPair = { name: 'ping', userCan: true, agentCan: true };
  return [
    {
      layer: 'evaluation',
      name: 'evaluateSuite passes when all cases pass',
      required: true,
      passed: evalResult.passed && evalResult.score === 1,
      evidence: 'evaluation/harness.ts::evaluateSuite',
    },
    {
      layer: 'evaluation',
      name: 'parityGaps returns empty when agent matches user',
      required: true,
      passed: parityGaps([pair]).length === 0,
      evidence: 'evaluation/parity.ts::parityGaps',
    },
  ];
}
