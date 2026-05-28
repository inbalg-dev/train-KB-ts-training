/**
 * Deterministic evaluation harness primitives.
 *
 * Used by agent certification scripts to score a fixed suite of
 * golden cases against a pass-fraction threshold.
 * @public
 */

/**
 * One eval case.
 * @public
 */
export interface EvalCase {
  readonly name: string;
  readonly passed: boolean;
}

/**
 * A named suite of cases with a pass-fraction threshold.
 * @public
 */
export interface EvalSuite {
  readonly name: string;
  readonly threshold: number;
  readonly cases: readonly EvalCase[];
}

/**
 * Aggregated suite result.
 * @public
 */
export interface EvalResult {
  readonly name: string;
  readonly score: number;
  readonly passed: boolean;
  readonly failedCases: readonly string[];
}

/**
 * Evaluate a suite — returns the aggregated {@link EvalResult}.
 *
 * Empty suites are reported as `score=0, passed=false` to surface
 * "you forgot to add cases" as a loud failure rather than a vacuous
 * pass.
 * @param suite - Eval suite.
 * @returns Aggregated result.
 * @public
 */
export function evaluateSuite(suite: EvalSuite): EvalResult {
  if (suite.cases.length === 0) {
    return Object.freeze({ name: suite.name, score: 0, passed: false, failedCases: Object.freeze([]) });
  }
  const passedCount = suite.cases.filter((c) => c.passed).length;
  const score = passedCount / suite.cases.length;
  const failedCases = suite.cases.filter((c) => !c.passed).map((c) => c.name);
  return Object.freeze({
    name: suite.name,
    score,
    passed: score >= suite.threshold,
    failedCases: Object.freeze(failedCases),
  });
}
