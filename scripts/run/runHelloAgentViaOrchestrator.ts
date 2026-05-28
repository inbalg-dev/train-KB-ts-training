/**
 * scripts/runHelloAgentViaOrchestrator.ts.
 *
 * In-process orchestrator walkthrough — a counterpart to
 * `runHelloAgentViaA2A.ts` that exercises the same LangGraph
 * orchestrator but wires the agent through the **in-process**
 * orchestration bridge ({@link buildHelloAgentOrchestrationEntry})
 * instead of A2A JSON-RPC.
 *
 * Pipeline:
 *
 * 1. Build a `HelloAgentService` and register it with the
 *    `OrchestratorEntryPoint` via `buildHelloAgentOrchestrationEntry`
 *    (no JSON-RPC envelope crosses the wire — the orchestrator calls
 *    `HelloAgentService.say` directly).
 * 2. Drive the orchestrator with a deterministic mock LLM provider so
 *    the run is hermetic (no network, no API keys).
 * 3. Print the LangGraph node trace and the final formatted output.
 *
 * Run with `npm run run:hello-agent-orchestrated`. Exits 0 on success.
 */
import { HelloAgentService, buildHelloAgentOrchestrationEntry } from '@/agents/hello_agent/index.js';
import {
  OrchestratorEntryPoint,
  type OrchestrationLlmMessage,
  type OrchestrationLlmProvider,
} from '@orchestration/index.js';

import { isMain } from '../lib/scriptHarness.js';

const TENANT_ID = '11111111-1111-4111-1111-111111111111';

class HelloPlannerLlm implements OrchestrationLlmProvider {
  readonly #plannerInputForAgent: string;

  public constructor(plannerInputForAgent: string) {
    this.#plannerInputForAgent = plannerInputForAgent;
  }

  public invoke(messages: readonly OrchestrationLlmMessage[]): Promise<string> {
    const system = messages.find((m) => m.role === 'system')?.content ?? '';
    if (system.toLowerCase().includes('evaluate whether')) {
      return Promise.resolve('SUFFICIENT');
    }
    return Promise.resolve(JSON.stringify({ steps: [{ agent: 'hello_agent', input: this.#plannerInputForAgent }] }));
  }
}

function header(title: string): void {
  console.log('');
  console.log('='.repeat(76));
  console.log(`  ${title}`);
  console.log('='.repeat(76));
}

function subheader(title: string): void {
  console.log('');
  console.log(`-- ${title} --`);
}

/**
 * Runs the in-process orchestrator walkthrough end-to-end.
 *
 * @returns Aggregate report used by the script-contract tests.
 */
export async function runHelloAgentViaOrchestrator(): Promise<{
  readonly message: 'hello-agent-orchestrated-ok';
  readonly sessionId: string;
  readonly output: string;
}> {
  header('Orchestrator walkthrough — caller -> OrchestratorEntryPoint -> hello_agent (in-process)');

  const helloAgent = new HelloAgentService();
  const plannerInputForAgent = 'greet enthusiastically to Ada Lovelace';
  const helloEntry = buildHelloAgentOrchestrationEntry({
    service: helloAgent,
    tenantId: TENANT_ID,
  });
  const orchestrator = new OrchestratorEntryPoint({
    agents: [helloEntry],
    llmProvider: new HelloPlannerLlm(plannerInputForAgent),
  });

  subheader('Step 1: caller invokes OrchestratorEntryPoint.invoke');
  const sessionId = `session-${Date.now()}`;
  const userInput = 'please welcome Ada Lovelace with energy';
  console.log(`[caller->orchestrator] sessionId=${sessionId} tenantId=${TENANT_ID} userInput="${userInput}"`);

  subheader('Step 2: orchestrator runs LangGraph (plan -> execute_agents -> evaluate -> format_output)');
  const result = await orchestrator.invoke({
    sessionId,
    tenantId: TENANT_ID,
    userInput,
  });

  subheader('Step 3: caller receives final orchestrator output');
  console.log(`[caller<-orchestrator] output="${result.output}"`);

  header('Summary');
  console.log(
    JSON.stringify(
      {
        sessionId,
        output: result.output,
      },
      null,
      2,
    ),
  );

  return {
    message: 'hello-agent-orchestrated-ok',
    sessionId,
    output: result.output,
  };
}

if (isMain(import.meta.url)) {
  const result = await runHelloAgentViaOrchestrator().catch((error: unknown) => {
    console.error('walkthrough error:', error);
    process.exitCode = 1;
    return undefined;
  });
  if (result !== undefined) {
    console.log('');
    console.log(`# ${result.message}`);
  }
}
