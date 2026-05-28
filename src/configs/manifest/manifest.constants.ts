/**
 * Constants for the manifest-driven configuration service.
 * @public
 * @remarks Source-of-truth: implementation_andrules.md §4.1.
 * MANIFEST_REQUIRED_FILES is the canonical 10-file list ported from the
 * Python reference agent; missing any file fails the bundle load.
 */

/**
 * Canonical list of 10 manifest files the runtime requires. Mirror the
 * Python reference at `va-op-alpha/config/`.
 * @public
 */
export const MANIFEST_REQUIRED_FILES = [
  'agent-card.yaml',
  'auth.yaml',
  'guardrails.yaml',
  'memory.yaml',
  'models.yaml',
  'observability.yaml',
  'rate-limits.yaml',
  'sandbox.yaml',
  'tasks.yaml',
  'tools.yaml',
] as const;

/**
 * Stable string literal of every required manifest filename.
 * @public
 */
export type ManifestRequiredFile = (typeof MANIFEST_REQUIRED_FILES)[number];
