/**
 * Canonical metadata-key constants for A2A messages, tasks, and
 * artifacts.
 *
 * Every metadata key the pod writes onto a wire payload SHOULD be
 * imported from this module rather than typed as a literal string.
 * That keeps the central registry honest (one place to reason about
 * key churn / naming conflicts) and makes the
 * `99-banned-patterns.mdc` lint rule enforceable.
 *
 * Naming conventions (per `30-naming-conventions.mdc`):
 *
 * - camelCase for short keys (`tenantId`, `costUsd`, `requiresSignature`).
 * - Dotted lowercase for namespaced keys (`risk.score`, `trace.id`,
 *   `agent.id`).
 * @public
 */

// ---------------------------------------------------------------------------
// Identity / tenancy
// ---------------------------------------------------------------------------

/** @public */
export const TENANT_ID = 'tenantId' as const;
/** @public */
export const ACTOR = 'actor' as const;
/** @public */
export const AGENT_ID = 'agent.id' as const;
/** @public */
export const AGENT_VERSION = 'agent.version' as const;

// ---------------------------------------------------------------------------
// Cost / latency / model usage (HOTL observability extension)
// ---------------------------------------------------------------------------

/** @public */
export const MODEL = 'model' as const;
/** @public */
export const COST_USD = 'cost.usd' as const;
/** @public */
export const TOKEN_COUNT = 'tokenCount' as const;
/** @public */
export const TOKENS_INPUT = 'tokens.input' as const;
/** @public */
export const TOKENS_OUTPUT = 'tokens.output' as const;
/** @public */
export const LATENCY_MS = 'latency.ms' as const;

// ---------------------------------------------------------------------------
// Tracing (W3C trace-context propagation)
// ---------------------------------------------------------------------------

/** @public */
export const TRACE_ID = 'trace.id' as const;
/** @public */
export const TRACEPARENT = 'traceparent' as const;
/** @public */
export const TRACESTATE = 'tracestate' as const;
/** @public */
export const BAGGAGE = 'baggage' as const;

// ---------------------------------------------------------------------------
// Risk / guardrail evidence (HOTL observability + guardrail-event extensions)
// ---------------------------------------------------------------------------

/** @public */
export const RISK_SCORE = 'risk.score' as const;
/** @public */
export const RISK_REASON = 'risk.reason' as const;
/** @public */
export const GUARDRAILS_CHECKED = 'guardrailsChecked' as const;
/** @public */
export const GUARDRAIL_VIOLATIONS = 'guardrailViolations' as const;

/** @public */
export const GUARDRAIL_ID = 'guardrailId' as const;
/** @public */
export const GUARDRAIL_SEVERITY = 'severity' as const;
/** @public */
export const GUARDRAIL_RECOMMENDED_ACTION = 'recommendedAction' as const;
/** @public */
export const GUARDRAIL_VIOLATION_DATA = 'violationData' as const;

// ---------------------------------------------------------------------------
// HITL pause-record contract (40-hitl-contracts.mdc)
// ---------------------------------------------------------------------------

/** @public */
export const HITL_FORM_SCHEMA = 'formSchema' as const;
/** @public */
export const HITL_APPROVER_ROLE = 'approverRole' as const;
/** @public */
export const HITL_APPROVER_BINDING = 'approverBinding' as const;
/** @public */
export const HITL_TIMEOUT_SECONDS = 'timeoutSeconds' as const;
/** @public */
export const HITL_CRITICALITY_LEVEL = 'criticalityLevel' as const;
/** @public */
export const HITL_EXPECTED_VERSION = 'expectedVersion' as const;
/** @public */
export const HITL_ESCALATION_RULES = 'escalationRules' as const;
/** @public */
export const HITL_REQUIRES_SIGNATURE = 'requiresSignature' as const;
/** @public */
export const HITL_APPROVAL_TIMESTAMP = 'approvalTimestamp' as const;
/** @public */
export const HITL_APPROVAL_RECEIPT_JWT = 'approvalReceiptJwt' as const;
/** @public */
export const HITL_SIGNED_BY = 'signedBy' as const;
/** @public */
export const HITL_SIGNATURE_VERIFICATION_URL = 'signatureVerificationUrl' as const;

// ---------------------------------------------------------------------------
// Tool-call / artifact correlation
// ---------------------------------------------------------------------------

/** @public */
export const TOOL_CALL_ID = 'toolCallId' as const;
/** @public */
export const TOOL_NAME = 'toolName' as const;
/** @public */
export const ARTIFACT_KIND = 'artifactKind' as const;
/** @public */
export const ARTIFACT_DIGEST = 'artifactDigest' as const;
