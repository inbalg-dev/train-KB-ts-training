/**
 * Deterministic manners policy.
 *
 * Tiny rule-based table that selects the appropriate response style
 * for a given {@link MannersContext}. Used by per-agent application
 * code to keep "refusal" / "escalation" wording consistent across
 * the pod.
 * @public
 */

/**
 * Inputs to {@link responseStyle}.
 * @public
 */
export interface MannersContext {
  readonly canFulfill: boolean;
  readonly needsEscalation: boolean;
}

/**
 * Names of the response styles the pod recognises.
 * @public
 */
export const ResponseStyle = Object.freeze({
  RefuseAndEscalate: 'refuse_and_escalate',
  RefuseWithReason: 'refuse_with_reason',
  AcknowledgeAndEscalate: 'acknowledge_and_escalate',
  AnswerDirectly: 'answer_directly',
} as const);

/** @public */
export type ResponseStyleValue = (typeof ResponseStyle)[keyof typeof ResponseStyle];

/**
 * Select a response style for the given context.
 * @param context - Manners context.
 * @returns The selected response style.
 * @public
 */
export function responseStyle(context: MannersContext): ResponseStyleValue {
  if (!context.canFulfill && context.needsEscalation) {
    return ResponseStyle.RefuseAndEscalate;
  }
  if (!context.canFulfill) {
    return ResponseStyle.RefuseWithReason;
  }
  if (context.needsEscalation) {
    return ResponseStyle.AcknowledgeAndEscalate;
  }
  return ResponseStyle.AnswerDirectly;
}
