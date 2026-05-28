/**
 * Tool barrel for `echo_agent`.
 *
 * The agent has no external tool surfaces — every transform is
 * computed in-process. This barrel exists to satisfy the strict
 * agent skeleton (parity with `hello_agent/tools/`) and exports an
 * empty tool-name set so the pod-wide tool inventory can iterate
 * agents without special-casing.
 * @public
 */

/**
 * Frozen list of tool identifiers this agent owns.
 *
 * Empty for `echo_agent` — the deterministic transform requires no
 * external surface.
 * @public
 */
export const ECHO_AGENT_TOOL_NAMES: readonly string[] = Object.freeze([]);
