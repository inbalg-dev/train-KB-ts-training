/**
 * Composite `RuntimeAgentRegistry` — multiplexes several registries
 * (e.g. `tasks/*` and `hello/*`) onto a single `/jsonrpc` endpoint.
 *
 * The runtime's `createRuntimeApp` accepts exactly one
 * {@link RuntimeAgentRegistry}. To expose more than one namespace from
 * one Fastify instance (the demo in `scripts/runHelloAgentViaA2A.ts`
 * needs both the agents registry and the new tasks registry), we
 * combine them into a single delegating registry: its `methods` is the
 * union, and `dispatch` routes to whichever child owns the inbound
 * method.
 *
 * Conflicts (two registries claiming the same method) are detected at
 * construction time and rejected with a deterministic error so wiring
 * mistakes surface during boot, not at request time.
 * @public
 */
import type { ProtocolJsonRpcRequest } from '@protocols/index.js';

import type { RuntimeAgentRegistry, RuntimeAuthenticatedPrincipal } from './registryTypes.js';

/**
 * Builds a registry whose method set is the union of the inputs and
 * whose `dispatch` routes by method to the owning child registry.
 *
 * The first registry whose `methods` set contains the inbound method
 * receives the dispatch call.
 * @param registries - Child registries to multiplex.
 * @returns A merged registry suitable for `createRuntimeApp({ agentRegistry })`.
 * @throws Error when two child registries claim the same method.
 * @public
 */
export function createCompositeRegistry(registries: readonly RuntimeAgentRegistry[]): RuntimeAgentRegistry {
  const methodOwner = new Map<string, RuntimeAgentRegistry>();
  for (const registry of registries) {
    for (const method of registry.methods) {
      const existing = methodOwner.get(method);
      if (existing !== undefined && existing !== registry) {
        throw new Error(`Composite registry conflict: two registries claim "${method}"`);
      }
      methodOwner.set(method, registry);
    }
  }

  const methods: ReadonlySet<string> = Object.freeze(new Set<string>(methodOwner.keys()));

  const dispatch = (
    request: ProtocolJsonRpcRequest,
    context: { readonly principal: RuntimeAuthenticatedPrincipal },
  ): Promise<unknown> => {
    const owner = methodOwner.get(request.method);
    if (owner === undefined) {
      return Promise.reject(new Error(`Unhandled A2A method: ${request.method}`));
    }
    return owner.dispatch(request, context);
  };

  return { methods, dispatch };
}
