/**
 * Agent-native parity checks.
 *
 * A parity check answers the question "is the agent capable of doing
 * everything an unaided user can do?". Returns the list of capability
 * names where the user is able but the agent is not.
 * @public
 */

/**
 * Capability pair to compare.
 * @public
 */
export interface CapabilityPair {
  readonly name: string;
  readonly userCan: boolean;
  readonly agentCan: boolean;
}

/**
 * Return the parity gaps.
 * @param pairs - Capability pairs.
 * @returns Names of capabilities where `userCan && !agentCan`.
 * @public
 */
export function parityGaps(pairs: readonly CapabilityPair[]): readonly string[] {
  return Object.freeze(pairs.filter((pair) => pair.userCan && !pair.agentCan).map((pair) => pair.name));
}
