/**
 * Evaluation barrel — parity checks + deterministic eval harness.
 *
 * Per-agent evaluation scenarios belong in
 * `agents/<name>/contracts/EVALUATION.md` and use these primitives at
 * the certification layer.
 * @public
 */
export { parityGaps } from './parity.js';
export type { CapabilityPair } from './parity.js';

export { evaluateSuite } from './harness.js';
export type { EvalCase, EvalResult, EvalSuite } from './harness.js';
