/**
 * Structured guardrail / risk event helper.
 *
 * Implements the `EXT_GUARDRAIL_EVENT_V1` extension (declared in
 * `@schemas/index.js`). Agents that fire a guardrail emit a single
 * {@link GuardrailEvent}; the event can be projected onto **any of
 * three** A2A wire shapes a supervisor MUST handle:
 *
 * 1. **DataPart** (`asDataPart`) — opaque structured payload appended
 *    to the agent's reply with the canonical
 *    {@link GUARDRAIL_DATAPART_MIME_TYPE}.
 * 2. **status.message metadata** (`asStatusMessageMetadata`) —
 *    `TaskStatus.message.metadata` carrying the canonical metadata
 *    keys (`guardrailId`, `severity`, `recommendedAction`, ...).
 * 3. **AOS-event** (`asAosEvent`) — a stand-alone agent message a
 *    guardian-agent intermediary publishes onto the supervisor
 *    bus. Useful when the offending agent has already terminated.
 * @public
 */
import {
  GUARDRAIL_DATAPART_MIME_TYPE,
  GUARDRAIL_ID,
  GUARDRAIL_RECOMMENDED_ACTION,
  GUARDRAIL_SEVERITY,
  GUARDRAIL_VIOLATION_DATA,
} from '@schemas/index.js';

/**
 * Severity of a guardrail event.
 *
 * Matches the lowercase singular convention from
 * `30-naming-conventions.mdc`.
 * @public
 */
export const GuardrailSeverity = Object.freeze({
  Low: 'low',
  Medium: 'medium',
  High: 'high',
  Critical: 'critical',
} as const);

/** @public */
export type GuardrailSeverityValue = (typeof GuardrailSeverity)[keyof typeof GuardrailSeverity];

/**
 * Recommended action a supervisor SHOULD take when this event fires.
 * @public
 */
export const GuardrailRecommendedAction = Object.freeze({
  Allow: 'allow',
  WarnAndContinue: 'warn-and-continue',
  PauseForReview: 'pause-for-review',
  Block: 'block',
  Rollback: 'rollback',
} as const);

/** @public */
export type GuardrailRecommendedActionValue =
  (typeof GuardrailRecommendedAction)[keyof typeof GuardrailRecommendedAction];

/**
 * Construction options for {@link GuardrailEvent}.
 * @public
 */
export interface GuardrailEventInit {
  readonly guardrailId: string;
  readonly severity: GuardrailSeverityValue;
  readonly recommendedAction: GuardrailRecommendedActionValue;
  readonly violationData?: Readonly<Record<string, unknown>>;
  readonly description?: string;
}

interface DataPartShape {
  readonly kind: 'data';
  readonly data: Readonly<Record<string, unknown>>;
  readonly metadata: { readonly mimeType: string };
}

type StatusMessageMetadataShape = Readonly<Record<string, unknown>>;

interface AosEventShape {
  readonly kind: 'message';
  readonly message: {
    readonly role: 'agent';
    readonly parts: readonly DataPartShape[];
    readonly messageId: string;
    readonly metadata: { readonly source: 'guardian-agent' };
  };
}

/**
 * Structured guardrail event.
 *
 * Construct once at the point a guardrail fires, then project to any
 * of the three wire shapes via {@link GuardrailEvent.asDataPart},
 * {@link GuardrailEvent.asStatusMessageMetadata}, or
 * {@link GuardrailEvent.asAosEvent}.
 * @public
 */
export class GuardrailEvent {
  public readonly guardrailId: string;
  public readonly severity: GuardrailSeverityValue;
  public readonly recommendedAction: GuardrailRecommendedActionValue;
  public readonly violationData: Readonly<Record<string, unknown>>;
  public readonly description: string | undefined;

  /**
   * Builds the event.
   * @param init - Field initializer.
   */
  public constructor(init: GuardrailEventInit) {
    this.guardrailId = init.guardrailId;
    this.severity = init.severity;
    this.recommendedAction = init.recommendedAction;
    this.violationData = Object.freeze({ ...init.violationData });
    this.description = init.description;
  }

  /**
   * Project to the canonical structured payload (used by all three
   * wire shapes).
   * @returns Structured payload.
   */
  public toPayload(): Readonly<Record<string, unknown>> {
    const payload: Record<string, unknown> = {
      [GUARDRAIL_ID]: this.guardrailId,
      [GUARDRAIL_SEVERITY]: this.severity,
      [GUARDRAIL_RECOMMENDED_ACTION]: this.recommendedAction,
      [GUARDRAIL_VIOLATION_DATA]: this.violationData,
    };
    if (this.description !== undefined) {
      payload['description'] = this.description;
    }
    return Object.freeze(payload);
  }

  /**
   * Emit as a `data` Part appended to the agent's reply.
   * @returns A2A `DataPart`-shaped object.
   */
  public asDataPart(): DataPartShape {
    return Object.freeze({
      kind: 'data',
      data: this.toPayload(),
      metadata: Object.freeze({ mimeType: GUARDRAIL_DATAPART_MIME_TYPE }),
    });
  }

  /**
   * Emit as `TaskStatus.message.metadata` keys.
   * @returns Metadata bag suitable for `TaskStatus.message.metadata`.
   */
  public asStatusMessageMetadata(): StatusMessageMetadataShape {
    return Object.freeze({ ...this.toPayload() });
  }

  /**
   * Emit as a stand-alone agent message (used by AOS-style guardian
   * intermediaries).
   * @param messageId - Identifier the guardian publishes onto the bus.
   * @returns Streaming-event-shaped wrapper.
   */
  public asAosEvent(messageId: string): AosEventShape {
    return Object.freeze({
      kind: 'message',
      message: Object.freeze({
        role: 'agent',
        parts: Object.freeze([this.asDataPart()]),
        messageId,
        metadata: Object.freeze({ source: 'guardian-agent' }),
      }),
    });
  }
}
