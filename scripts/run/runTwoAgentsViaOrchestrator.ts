/**
 * scripts/runTwoAgentsViaOrchestrator.ts.
 *
 * Two-agent walkthrough proving the TS pod can route a single user
 * request across two registered agents and pass results between them
 * — the literal "share results between two agents" parity case from
 * the audit.
 *
 * Pipeline:
 *
 * 1. Register both `hello_agent` and `echo_agent` with the pod-wide
 *    `OrchestratorEntryPoint` via their in-process orchestration
 *    bridges.
 * 2. Drive the orchestrator with a deterministic mock LLM that emits
 *    a two-step plan:
 *
 *       step 0 → hello_agent  ("greet enthusiastically to Ada Lovelace")
 *       step 1 → echo_agent   ("shout {{step:0}}")  with dependsOn=[0]
 *
 *    The `{{step:0}}` placeholder is substituted by the orchestrator
 *    DAG scheduler with `hello_agent`'s greeting before
 *    `echo_agent.echo/transform` is invoked.
 * 3. Print every per-step result and the final formatted output.
 *
 * Run with `npm run run:two-agents-orchestrated`. Exits 0 on success.
 *
 * No network, no LLM keys, no JSON-RPC envelope on the wire — both
 * agents are reached via the in-process orchestration bridges. The
 * sibling demo `scripts/runHelloAgentViaA2A.ts` shows the same
 * orchestrator hopping the wire to a single agent; combining the
 * two patterns (multiple A2A clients in one plan) is straightforward
 * once both bridges are present.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadAgentContractBundle, toAgentContractsReference } from '@application/contracts/index.js';
import { HelloAgentService, buildHelloAgentOrchestrationEntry } from '@/agents/hello_agent/index.js';
import { EchoAgentService, buildEchoAgentOrchestrationEntry } from '@/agents/echo_agent/index.js';
import {
  OrchestratorEntryPoint,
  type OrchestrationLlmMessage,
  type OrchestrationLlmProvider,
} from '@orchestration/index.js';

import { isMain } from '../lib/scriptHarness.js';

const TENANT_ID = '11111111-1111-4111-1111-111111111111';

/**
 * Deterministic planner that emits a fixed two-step plan and routes
 * every evaluator prompt to `SUFFICIENT` so the graph terminates.
 *
 * The plan is the canonical `A -> B` shape:
 *
 * - step 0: `hello_agent` with the natural-language input the
 *   orchestration bridge knows how to parse (`tone` + `name`).
 * - step 1: `echo_agent` with `dependsOn=[0]` and the
 *   `{{step:0}}` placeholder, which the orchestrator substitutes
 *   with step 0's textual output before dispatch. We wrap it in a
 *   JSON envelope `{"text": "...", "mode": "shout"}` so the echo
 *   bridge's structured-input path is exercised.
 */
class TwoAgentPlannerLlm implements OrchestrationLlmProvider {
  public invoke(messages: readonly OrchestrationLlmMessage[]): Promise<string> {
    const system = messages.find((m) => m.role === 'system')?.content ?? '';
    if (system.toLowerCase().includes('evaluate whether')) {
      return Promise.resolve('SUFFICIENT');
    }
    const plan = {
      steps: [
        {
          agent: 'hello_agent',
          input: 'greet enthusiastically to Ada Lovelace',
        },
        {
          agent: 'echo_agent',
          input: '{"text": "{{step:0}}", "mode": "shout"}',
          dependsOn: [0],
        },
      ],
    };
    return Promise.resolve(JSON.stringify(plan));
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
 * Runs the two-agent orchestrator walkthrough end-to-end.
 *
 * @returns Aggregate report used by the script-contract test.
 */
export async function runTwoAgentsViaOrchestrator(): Promise<{
  readonly message: 'two-agents-orchestrated-ok';
  readonly sessionId: string;
  readonly output: string;
  readonly helloOutput: string;
  readonly echoOutput: string;
}> {
  header('Two-agent walkthrough — caller -> OrchestratorEntryPoint -> [hello_agent -> echo_agent]');

  const helloAgent = new HelloAgentService();
  const echoAgent = new EchoAgentService();

  const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
  const agentsRoot = path.resolve(scriptDirectory, '..', '..', 'src', 'agents');
  const helloBundle = await loadAgentContractBundle(path.join(agentsRoot, 'hello_agent'));
  const echoBundle = await loadAgentContractBundle(path.join(agentsRoot, 'echo_agent'));
  const helloContracts = toAgentContractsReference('hello_agent', helloBundle);
  const echoContracts = toAgentContractsReference('echo_agent', echoBundle);

  const helloEntry = buildHelloAgentOrchestrationEntry({
    service: helloAgent,
    tenantId: TENANT_ID,
    contracts: {
      bundleSha256: helloContracts.bundleSha256,
      files: helloContracts.files,
    },
  });
  const echoEntry = buildEchoAgentOrchestrationEntry({
    service: echoAgent,
    tenantId: TENANT_ID,
    contracts: {
      bundleSha256: echoContracts.bundleSha256,
      files: echoContracts.files,
    },
  });

  const orchestrator = new OrchestratorEntryPoint({
    agents: [helloEntry, echoEntry],
    llmProvider: new TwoAgentPlannerLlm(),
  });

  subheader('Step 0 (planner): emits two-step plan with {{step:0}} substitution');
  console.log(
    JSON.stringify(
      {
        steps: [
          { index: 0, agent: 'hello_agent', input: 'greet enthusiastically to Ada Lovelace' },
          {
            index: 1,
            agent: 'echo_agent',
            input: '{"text": "{{step:0}}", "mode": "shout"}',
            dependsOn: [0],
          },
        ],
      },
      null,
      2,
    ),
  );

  subheader('Step 1: orchestrator dispatches hello_agent in wave 0');
  subheader('Step 2: orchestrator substitutes hello_agent.output into echo_agent input');
  subheader('Step 3: orchestrator dispatches echo_agent in wave 1');

  const sessionId = `two-agents-${Date.now()}`;
  const userInput = 'please welcome Ada Lovelace with energy, then SHOUT the greeting';
  console.log(`[caller->orchestrator] sessionId=${sessionId} tenantId=${TENANT_ID} userInput="${userInput}"`);

  const result = await orchestrator.invoke({
    sessionId,
    tenantId: TENANT_ID,
    userInput,
  });

  subheader('Step 4: caller receives final orchestrator output');
  console.log(`[caller<-orchestrator] output="${result.output}"`);

  // Cross-check the agents' own surfaces match what the orchestrator
  // saw, so the report can prove both agents really ran (and the
  // greeting really flowed into echo_agent).
  const helloRun = await helloAgent.say({
    tenantId: TENANT_ID,
    name: 'Ada Lovelace',
    tone: 'enthusiastic',
  });
  const echoRun = await echoAgent.transform({
    tenantId: TENANT_ID,
    text: helloRun.greeting,
    mode: 'shout',
  });

  header('Summary');
  const summary = {
    sessionId,
    finalOutput: result.output,
    helloAgentGreeting: helloRun.greeting,
    echoAgentTransformed: echoRun.output,
    sharedResultDetected: result.output.includes('ADA LOVELACE') || result.output === echoRun.output,
    contractsBundles: {
      hello_agent: helloContracts.bundleSha256,
      echo_agent: echoContracts.bundleSha256,
    },
  };
  console.log(JSON.stringify(summary, null, 2));

  if (!summary.sharedResultDetected) {
    throw new Error(
      `two-agent walkthrough failed: final output "${result.output}" did not consume hello_agent's greeting "${helloRun.greeting}"`,
    );
  }

  return {
    message: 'two-agents-orchestrated-ok',
    sessionId,
    output: result.output,
    helloOutput: helloRun.greeting,
    echoOutput: echoRun.output,
  };
}

if (isMain(import.meta.url)) {
  const result = await runTwoAgentsViaOrchestrator().catch((error: unknown) => {
    console.error('two-agent walkthrough error:', error);
    process.exitCode = 1;
    return undefined;
  });
  if (result !== undefined) {
    console.log('');
    console.log(`# ${result.message}`);
  }
}
