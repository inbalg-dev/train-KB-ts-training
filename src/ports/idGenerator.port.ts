/**
 * `IdGeneratorPort` — abstract UUID/short-id generation so tests are
 * deterministic.
 * @public
 * @remarks Source-of-truth: implementation_andrules.md §10.5 #19.
 * `SeededIdGenerator` is the test adapter; `CryptoIdGenerator` is the
 * production adapter (delegates to `crypto.randomUUID()`).
 */

/**
 * Identifier generation port.
 * @public
 */
export interface IdGeneratorPort {
  /**
   * Returns a fresh UUIDv4 (lowercased).
   * @returns Canonical UUIDv4 string.
   */
  uuid: () => string;
}
