/**
 * Runtime-evaluable Agent Manners rule set.
 *
 * The Agent Manners spec lists seven event kinds an agent SHOULD emit
 * over a complete interaction (capability declared, acknowledged,
 * limitation declared, delegated, disagreement escalated, human
 * escalated, attributed). This evaluator scores a recorded event
 * stream against that contract.
 * @public
 */

/**
 * Frozen tuple of every required manners event kind.
 * @public
 */
export const REQUIRED_MANNERS_EVENTS: readonly string[] = Object.freeze([
  'capability_declared',
  'acknowledged',
  'limitation_declared',
  'delegated',
  'disagreement_escalated',
  'human_escalated',
  'attributed',
]);

/**
 * Single recorded manners event.
 * @public
 */
export interface MannersEvent {
  readonly kind: string;
  readonly detail: string;
}

/**
 * Evaluation result.
 * @public
 */
export interface MannersEvaluation {
  readonly score: number;
  readonly passed: boolean;
  readonly missing: readonly string[];
}

/**
 * Score a sequence of manners events against {@link REQUIRED_MANNERS_EVENTS}.
 *
 * An event "counts" only if its `detail` is non-empty (this catches
 * agents that emit the event kind without supplying real evidence).
 * `score` is `present / required`; `passed` is `missing.length === 0`.
 * @param events - Recorded event stream.
 * @returns Evaluation result.
 * @public
 */
export function evaluateMannersEvents(events: readonly MannersEvent[]): MannersEvaluation {
  const observed = new Set<string>();
  for (const event of events) {
    if (event.detail.trim().length > 0) {
      observed.add(event.kind);
    }
  }
  const missing = REQUIRED_MANNERS_EVENTS.filter((kind) => !observed.has(kind));
  const score = (REQUIRED_MANNERS_EVENTS.length - missing.length) / REQUIRED_MANNERS_EVENTS.length;
  return Object.freeze({
    score,
    passed: missing.length === 0,
    missing: Object.freeze(missing),
  });
}
