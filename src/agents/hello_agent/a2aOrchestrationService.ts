/**
 * A2A-client adapter for `hello_agent`.
 *
 * Implements the orchestrator's narrow
 * {@link OrchestrationAgentService} protocol by issuing a real JSON-RPC
 * `hello/say` call against the runtime instead of invoking
 * `HelloAgentService` in-process. The transport is supplied by the
 * caller as a `A2ATransport` function — typically a thin wrapper around
 * `app.inject({ method: 'POST', url: '/jsonrpc', payload })` so the
 * envelope traverses the same bearer-auth + guardrail chain a remote
 * caller would hit.
 *
 * This is the wire-level twin of the existing in-process
 * `HelloAgentOrchestrationService`. Both live inside `hello_agent`
 * because the dependency direction `agent -> platform` is the one
 * `.dependency-cruiser.cjs` allows.
 * @public
 */
import { randomUUID } from 'node:crypto';

import type { ProtocolJsonRpcFailure, ProtocolJsonRpcRequest, ProtocolJsonRpcSuccess } from '@protocols/index.js';
import type {
  OrchestrationAgentService,
  OrchestrationAgentSummary,
  RegisteredOrchestrationAgent,
} from '@orchestration/index.js';

import type { HelloAgentRun } from './application.js';
import { A2A_METHOD_SAY } from './constants.js';
import { buildHelloAgentOrchestrationSummary, parseSayRequest } from './orchestrationBridge.js';

/**
 * Transport callback. Returns the JSON-RPC envelope produced by the
 * runtime for the supplied request. Implementations typically delegate
 * to Fastify's `app.inject(...)` and JSON-parse the body.
 * @public
 */
export type A2ATransport = (
  request: ProtocolJsonRpcRequest,
) => Promise<ProtocolJsonRpcSuccess | ProtocolJsonRpcFailure>;

/**
 * Construction options for {@link A2AHelloAgentOrchestrationService}.
 * @public
 */
export interface A2AHelloAgentOrchestrationServiceOptions {
  readonly transport: A2ATransport;
  readonly tenantId?: string;
  /**
   * Identifier shown in the `[a2a:...]` console traces. Defaults to
   * `"a2a-client"`.
   */
  readonly clientName?: string;
}

/**
 * Type guard distinguishing JSON-RPC success from failure envelopes.
 * @param envelope - Envelope returned by the transport.
 * @returns `true` when the envelope is a success response.
 */
function isSuccess(envelope: ProtocolJsonRpcSuccess | ProtocolJsonRpcFailure): envelope is ProtocolJsonRpcSuccess {
  return 'result' in envelope;
}

function extractGreeting(result: unknown): string {
  if (typeof result === 'object' && result !== null && 'greeting' in result) {
    const greeting = (result as { readonly greeting?: unknown }).greeting;
    if (typeof greeting === 'string' && greeting.length > 0) {
      return greeting;
    }
  }
  throw new Error('hello/say response missing greeting field');
}

/**
 * Orchestration agent service that reaches `hello/say` over A2A
 * JSON-RPC.
 * @public
 */
export class A2AHelloAgentOrchestrationService implements OrchestrationAgentService {
  /**
   * Transport-level label used by the orchestrator graph to log the
   * dispatch path. Read by `agent_runner` to render
   * `transport=a2a` in the trace.
   */
  public readonly transportLabel = 'a2a' as const;

  readonly #transport: A2ATransport;
  readonly #tenantId: string;
  readonly #clientName: string;

  /**
   * Builds the service.
   * @param options - Transport bundle + tenant scope.
   */
  public constructor(options: A2AHelloAgentOrchestrationServiceOptions) {
    this.#transport = options.transport;
    this.#tenantId = options.tenantId ?? 'tenant-a';
    this.#clientName = options.clientName ?? 'a2a-client';
  }

  /**
   * Parse the planner input, dispatch over JSON-RPC, return the greeting.
   * @param input - Free-form planner input.
   * @returns The rendered greeting text.
   */
  public async execute(input: string): Promise<string> {
    const say = parseSayRequest(input, this.#tenantId);
    const envelope: ProtocolJsonRpcRequest = {
      jsonrpc: '2.0',
      id: randomUUID(),
      method: A2A_METHOD_SAY,
      params: say,
    };
    console.log(`[a2a:${this.#clientName}->${A2A_METHOD_SAY}] request=${JSON.stringify(envelope)}`);

    const response = await this.#transport(envelope);
    console.log(`[a2a:${this.#clientName}<-${A2A_METHOD_SAY}] response=${JSON.stringify(response)}`);

    if (!isSuccess(response)) {
      throw new Error(`hello/say JSON-RPC error ${String(response.error.code)}: ${response.error.message}`);
    }
    return extractGreeting(response.result);
  }
}

/**
 * Optional helper: cast a `result` envelope into the strongly-typed
 * `HelloAgentRun` shape (for callers that want more than just the
 * greeting). Kept exported so the demo script can show the full A2A
 * payload in its trace.
 * @param result - The `result` field from a JSON-RPC success envelope.
 * @returns The typed run.
 * @public
 */
export function toHelloAgentRun(result: unknown): HelloAgentRun {
  return result as HelloAgentRun;
}

/**
 * Convenience: build a `RegisteredOrchestrationAgent` (summary +
 * A2A-client service) ready to pass into
 * `new OrchestratorEntryPoint({ agents: [...] })`.
 * @param options - Transport bundle + tenant scope.
 * @returns The registry entry.
 * @public
 */
export function buildA2AHelloAgentOrchestrationEntry(
  options: A2AHelloAgentOrchestrationServiceOptions,
): RegisteredOrchestrationAgent {
  const summary: OrchestrationAgentSummary = buildHelloAgentOrchestrationSummary();
  return {
    summary,
    service: new A2AHelloAgentOrchestrationService(options),
  };
}
