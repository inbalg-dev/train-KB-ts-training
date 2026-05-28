/**
 * `ClockPort` — abstracts wall-clock and monotonic time so tests can pin time.
 * @public
 * @remarks Source-of-truth: implementation_andrules.md §10.5 #19. The
 * `FixedClock` test adapter satisfies this port; production wires
 * `SystemClock` which delegates to `Date.now()` and `process.hrtime.bigint()`.
 */

/**
 * Clock abstraction.
 * @public
 */
export interface ClockPort {
  /**
   * Wall-clock now as ISO-8601 string (UTC).
   * @returns ISO-8601 formatted current instant.
   */
  now: () => string;

  /**
   * Wall-clock now as epoch milliseconds.
   * @returns Milliseconds since the Unix epoch.
   */
  nowMs: () => number;

  /**
   * Monotonic high-resolution timestamp in nanoseconds. Suitable for
   * latency measurements; NOT safe for cross-process comparisons.
   * @returns Nanoseconds since an arbitrary epoch.
   */
  monotonicNs: () => bigint;
}
