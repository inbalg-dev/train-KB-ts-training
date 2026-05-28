/**
 * Content-safety scan decision.
 * @public
 */
export interface ContentSafetyDecision {
  readonly allowed: boolean;
  readonly patternId?: string;
  readonly reason?: string;
}

/**
 * Port for prompt-injection and jailbreak scanning.
 * @public
 */
export interface ContentSafetyScannerPort {
  scan: (text: string) => ContentSafetyDecision;
}
