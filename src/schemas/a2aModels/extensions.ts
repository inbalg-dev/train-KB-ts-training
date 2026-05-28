/**
 * Canonical A2A extension URIs published by this pod.
 *
 * The A2A specification supports protocol extensions via
 * `AgentCard.capabilities.extensions[]`. Each extension is identified
 * by a stable URI; clients opt in by sending the `A2A-Extensions` HTTP
 * header with the URI value. We use HTTPS URIs under
 * `https://va-op-alpha.example.com/extensions/` so they round-trip
 * cleanly through any A2A toolchain that expects RFC 3986 URIs (some
 * implementations choke on `urn:` schemes).
 *
 * Versioning convention: each URI ends with a `/v<major>` path
 * segment. Bump the major version when changing the metadata-key
 * contract in a backwards-incompatible way; minor changes that only
 * add keys do not require a version bump.
 * @public
 */

/**
 * Human-in-the-loop pause/resume contract.
 *
 * Adds the metadata keys defined in `metadataKeys.ts` under the
 * `HITL_*` namespace (formSchema, approverRole, approverBinding,
 * timeoutSeconds, criticalityLevel, expectedVersion, escalationRules,
 * requiresSignature, approvalTimestamp, approvalReceiptJwt). Activated
 * automatically when an agent transitions a task to `input-required`
 * or `auth-required`.
 * @public
 */
export const EXT_HITL_V1 = 'https://va-op-alpha.example.com/extensions/hitl/v1' as const;

/**
 * Human-on-the-loop streaming observability contract.
 *
 * Adds the metadata keys under `TASK_*` / `ARTIFACT_*` / `MESSAGE_*`
 * namespaces (cost, tokenCount, latency, risk.*, agent.id,
 * agent.version, toolCallId, toolName, etc.). Implies that the agent
 * emits W3C Trace Context headers on outbound calls and populates
 * standard OTel span attributes.
 * @public
 */
export const EXT_HOTL_OBSERVABILITY_V1 = 'https://va-op-alpha.example.com/extensions/observability/v1' as const;

/**
 * Structured guardrail / risk event contract.
 *
 * Defines the shape of guardrail events emitted by an agent. Agents
 * may choose any of three emission patterns (DataPart with the
 * canonical `mimeType`, status.message metadata, or AOS-style
 * guardian-agent intermediary); supervisors that activate this
 * extension MUST be able to receive any of the three. See the
 * `GuardrailEvent` class in `@policy/guardrails.js`.
 * @public
 */
export const EXT_GUARDRAIL_EVENT_V1 = 'https://va-op-alpha.example.com/extensions/guardrail-event/v1' as const;

/**
 * MIME type used by the DataPart emission pattern of
 * {@link EXT_GUARDRAIL_EVENT_V1}.
 * @public
 */
export const GUARDRAIL_DATAPART_MIME_TYPE = 'application/vnd.va-op-alpha.guardrail-event+json' as const;
