/**
 * Internal type aliases shared by the runtime's registry modules.
 *
 * Lives outside `index.ts` so `compositeRegistry.ts` and
 * `tasksRegistry.ts` can depend on these shapes without forming a
 * cycle through the barrel. The public surface re-exports them from
 * `index.ts`.
 */
import type { ProtocolJsonRpcRequest } from '@protocols/index.js';

/**
 * Authenticated principal forwarded from the runtime to the dispatcher.
 *
 * Structurally equivalent to `@policy/Principal`.
 * @public
 */
export interface RuntimeAuthenticatedPrincipal {
  readonly id: string;
  readonly tenantId: string;
  readonly roles: readonly string[];
}

/**
 * Optional agent registry plugged into the runtime app.
 *
 * Mirrors the surface of `createAgentRegistry` from `@/agents` without
 * importing it directly (runtime stays free of cycles with the agents
 * layer). Pass the registry returned by `createAgentRegistry()` here
 * to expose its A2A methods on `/jsonrpc`.
 * @public
 */
export interface RuntimeAgentRegistry {
  readonly methods: ReadonlySet<string>;
  readonly dispatch: (
    request: ProtocolJsonRpcRequest,
    context: { readonly principal: RuntimeAuthenticatedPrincipal },
  ) => Promise<unknown>;
}
