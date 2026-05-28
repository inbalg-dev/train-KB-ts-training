/**
 * `RateLimiterPort` — pluggable rate-limit decision (token-bucket, fixed-window,
 * always-allow for tests).
 * @public
 * @remarks Source-of-truth: implementation_andrules.md §10.5 #19. Adapters
 * (`@adapters/rateLimiter/tokenBucket`, `@adapters/rateLimiter/alwaysAllow`)
 * are wired by the runtime per tenant configuration.
 */

/**
 * Result of a rate-limit decision.
 * @public
 */
export interface RateLimitDecision {
  readonly allowed: boolean;
  readonly remaining: number;
  readonly retryAfterMs?: number;
}

/**
 * Rate limiting port.
 * @public
 */
export interface RateLimiterPort {
  /**
   * Charges one unit against the bucket identified by `key`.
   * @param key - Bucket key (typically `tenantId:action`).
   * @returns Decision indicating whether the call is allowed.
   */
  charge: (key: string) => Promise<RateLimitDecision>;
}
