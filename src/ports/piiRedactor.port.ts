/**
 * `PiiRedactorPort` — masks personally identifiable information before logs,
 * audit trails, or LLM prompts handle data.
 * @public
 * @remarks Source-of-truth: implementation_andrules.md §10.5 #19. The default
 * adapter (`@adapters/piiRedactor/regex`) ships standard regex patterns
 * (email, IPv4, US-SSN). The `identity` adapter is for environments where
 * upstream components already redact (avoid double-mask).
 */

/**
 * PII redaction port.
 * @public
 */
export interface PiiRedactorPort {
  /**
   * Returns `text` with all detected PII tokens replaced by deterministic
   * placeholders.
   * @param text - Raw text potentially containing PII.
   * @returns Redacted text.
   */
  redact: (text: string) => string;
}
