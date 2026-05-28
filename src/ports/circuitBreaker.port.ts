/**
 * `CircuitBreakerPort` — wraps an async function with a circuit breaker
 * (closed → open → half-open).
 * @public
 * @remarks Source-of-truth: implementation_andrules.md §10.5 #19 (G-AD-4)
 * — every adapter call to a flaky downstream (`CodeAgentPort`,
 * `VcsAccessPort`, `LlmProviderPort`) MUST be wrapped here. When the breaker
 * is open, the runtime returns a `runtime.circuit_open` envelope.
 */

/**
 * Distinguishable failure shape returned when the breaker is open.
 * @public
 */
export class CircuitOpenError extends Error {
  public override readonly name = 'CircuitOpenError';
  /**
   * Constructs the error.
   * @param breakerName - Logical name of the breaker that is open.
   * @returns Domain error instance whose `.message` is deterministic.
   */
  public constructor(breakerName: string) {
    super(`Circuit ${breakerName} is open`);
  }
}

/**
 * Circuit breaker port.
 * @public
 */
export interface CircuitBreakerPort {
  /**
   * Executes `fn()` through the breaker. Returns the function's resolution,
   * or throws {@link CircuitOpenError} when the breaker is open.
   * @param fn - Async function to guard.
   * @returns The function's resolved value.
   * @throws {@link CircuitOpenError} When the breaker is open.
   */
  execute: <T>(fn: () => Promise<T>) => Promise<T>;
}
