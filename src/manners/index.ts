/**
 * Manners barrel — deterministic policy + runtime evaluator.
 *
 * Per-agent manners customization belongs in
 * `agents/<name>/contracts/MANNERS.md` and uses these primitives at
 * the application layer.
 * @public
 */
export { ResponseStyle, responseStyle } from './policy.js';
export type { MannersContext, ResponseStyleValue } from './policy.js';

export { REQUIRED_MANNERS_EVENTS, evaluateMannersEvents } from './evaluator.js';
export type { MannersEvaluation, MannersEvent } from './evaluator.js';
