/**
 * scripts/verifyOrchestrator.ts — orchestrator + graph smoke walkthrough.
 *
 * Exercises `src/orchestration/` end-to-end with verbose, line-by-line
 * tracing so a human can see exactly how a request flows through the
 * `plan -> execute_agents -> agent_runner -> evaluate -> format_output`
 * cycle.
 *
 * Three scenarios run in order:
 *
 * 1. **Single-agent happy path** — one in-process agent, deterministic
 *    stub LLM, verifies the formatted final output.
 * 2. **Multi-agent fan-out** — two agents dispatched in parallel via
 *    `Send` from `execute_agents`, verifies both results land in state.
 * 3. **Concurrent sessions** — two `OrchestratorEntryPoint.invoke` calls
 *    on different `sessionId`s overlap; the per-session lock keeps each
 *    session serial while letting sessions run in parallel.
 *
 * Run with `npx tsx scripts/verifyOrchestrator.ts`. Exits 0 on success,
 * non-zero on any assertion or unhandled error.
 */
import {
  ORCHESTRATION_DEFAULT_MAX_ITERATIONS,
  OrchestrationAgentRegistry,
  OrchestratorEntryPoint,
  buildOrchestratorGraph,
  type OrchestrationAgentService,
  type OrchestrationAgentSummary,
  type OrchestrationLlmMessage,
  type OrchestrationLlmProvider,
} from '@orchestration/index.js';

import { isMain } from '../lib/scriptHarness.js';

class StaticPlanProvider implements OrchestrationLlmProvider {
  readonly #plan: object;
  #planCalls = 0;
  #evalCalls = 0;

  public constructor(plan: object) {
    this.#plan = plan;
  }

  public get callCounts(): { readonly plan: number; readonly evaluate: number } {
    return { plan: this.#planCalls, evaluate: this.#evalCalls };
  }

  public invoke(messages: readonly OrchestrationLlmMessage[]): Promise<string> {
    const system = messages.find((message) => message.role === 'system')?.content ?? '';
    if (system.toLowerCase().includes('evaluate whether')) {
      this.#evalCalls += 1;
      return Promise.resolve('SUFFICIENT');
    }
    this.#planCalls += 1;
    return Promise.resolve(JSON.stringify(this.#plan));
  }
}

class TracingAgentService implements OrchestrationAgentService {
  readonly #label: string;
  readonly #latencyMs: number;
  public readonly calls: string[] = [];

  public constructor(label: string, latencyMs = 0) {
    this.#label = label;
    this.#latencyMs = latencyMs;
  }

  public async execute(input: string): Promise<string> {
    this.calls.push(input);
    log(`    [agent:${this.#label}] execute(${JSON.stringify(input)})`);
    if (this.#latencyMs > 0) {
      await sleep(this.#latencyMs);
    }
    const output = `${this.#label}:${input}`;
    log(`    [agent:${this.#label}] -> ${JSON.stringify(output)}`);
    return output;
  }
}

function summary(name: string, capabilities: readonly string[] = []): OrchestrationAgentSummary {
  return {
    name,
    version: '0.0.1',
    capabilities,
    description: `${name} demo summary`,
    inputTypes: ['text'],
    outputTypes: ['text'],
    a2aMethods: [],
    relationships: [],
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function log(line: string): void {
  console.log(line);
}

function header(title: string): void {
  log('');
  log('='.repeat(72));
  log(`  ${title}`);
  log('='.repeat(72));
}

function subheader(title: string): void {
  log('');
  log(`-- ${title} --`);
}

function renderGraphTopology(): void {
  log('Graph topology (compiled by buildOrchestratorGraph):');
  log('');
  log('  START');
  log('    |');
  log('    v');
  log('  plan ----------------> execute_agents');
  log('                              |');
  log('                              |  Send(agent_runner, ...) x N');
  log('                              v');
  log('                         agent_runner   <-- HITL interrupt() if no service');
  log('                              |');
  log('                              v');
  log('                          evaluate');
  log('                          /     \\');
  log('             SUFFICIENT  /       \\  REPLAN (bounded)');
  log('                        v         v');
  log('                 format_output    plan');
  log('                        |');
  log('                        v');
  log('                       END');
}

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`assertion failed: ${message}`);
  }
  log(`    [assert] ${message}`);
}

interface ScenarioReport {
  readonly name: string;
  readonly ok: boolean;
  readonly details: Record<string, unknown>;
}

async function scenarioSingleAgentGraph(): Promise<ScenarioReport> {
  header('Scenario 1 — single-agent graph.invoke (raw graph, no entry point)');

  const registry = new OrchestrationAgentRegistry();
  const echo = new TracingAgentService('alpha');
  registry.register({ summary: summary('alpha', ['echo', 'greet']), service: echo });

  const llmProvider = new StaticPlanProvider({
    steps: [{ agent: 'alpha', input: 'hello world' }],
  });
  const graph = buildOrchestratorGraph();

  subheader('Initial state');
  log(JSON.stringify({ sessionId: 'demo-1', input: 'please greet' }, null, 2));

  subheader('Running graph');
  const result = await graph.invoke(
    {
      sessionId: 'demo-1',
      input: 'please greet',
      agentCards: registry.toPlannerContext(),
      results: [],
      history: [],
      iteration: 0,
      maxIterations: ORCHESTRATION_DEFAULT_MAX_ITERATIONS,
    },
    {
      configurable: {
        llmProvider,
        agentRegistry: registry,
        thread_id: 'demo-1',
      },
    },
  );

  subheader('Final state (selected fields)');
  log(
    JSON.stringify(
      {
        sessionId: result.sessionId,
        iteration: result.iteration,
        executionPlan: result.executionPlan,
        results: result.results,
        finalOutput: result.finalOutput,
      },
      null,
      2,
    ),
  );

  subheader('Assertions');
  assert(result.iteration === 1, 'graph completed in 1 plan iteration');
  assert(result.results.length === 1, 'exactly one agent result accumulated');
  assert(echo.calls.length === 1, 'agent.execute was called once');
  assert(result.finalOutput === '[alpha] alpha:hello world', 'final output is formatted as "[agent] output"');
  assert(
    llmProvider.callCounts.plan === 1 && llmProvider.callCounts.evaluate === 1,
    'planner called once, evaluator called once',
  );

  return {
    name: 'single-agent',
    ok: true,
    details: {
      iteration: result.iteration,
      finalOutput: result.finalOutput,
      llmCalls: llmProvider.callCounts,
      agentCalls: echo.calls,
    },
  };
}

async function scenarioFanOut(): Promise<ScenarioReport> {
  header('Scenario 2 — multi-agent fan-out via Send');

  const registry = new OrchestrationAgentRegistry();
  const alpha = new TracingAgentService('alpha', 5);
  const beta = new TracingAgentService('beta', 5);
  registry.register({ summary: summary('alpha', ['echo']), service: alpha });
  registry.register({ summary: summary('beta', ['echo']), service: beta });

  const llmProvider = new StaticPlanProvider({
    steps: [
      { agent: 'alpha', input: 'first' },
      { agent: 'beta', input: 'second' },
    ],
  });
  const entryPoint = new OrchestratorEntryPoint({ registry, llmProvider });

  subheader('Invoking entry point');
  const startedAt = Date.now();
  const result = await entryPoint.invoke({
    sessionId: 'demo-fanout',
    userInput: 'do both in parallel',
    tenantId: 'tenant-demo',
  });
  const elapsedMs = Date.now() - startedAt;

  subheader('Result');
  log(JSON.stringify(result, null, 2));

  subheader('Assertions');
  assert(result.iteration === 1, 'fan-out completed in 1 plan iteration');
  assert(result.tenantId === 'tenant-demo', 'tenantId was threaded through');
  assert(alpha.calls.length === 1, 'alpha was dispatched exactly once');
  assert(beta.calls.length === 1, 'beta was dispatched exactly once');
  assert(result.output.includes('[alpha]'), 'final output contains alpha entry');
  assert(result.output.includes('[beta]'), 'final output contains beta entry');

  return {
    name: 'fan-out',
    ok: true,
    details: {
      output: result.output,
      iteration: result.iteration,
      elapsedMs,
      agentCallOrder: { alpha: alpha.calls, beta: beta.calls },
    },
  };
}

async function scenarioConcurrentSessions(): Promise<ScenarioReport> {
  header('Scenario 3 — per-session lock (concurrent sessions)');

  const registry = new OrchestrationAgentRegistry();
  const slowAgent = new TracingAgentService('slow', 40);
  const fastAgent = new TracingAgentService('fast', 5);
  registry.register({ summary: summary('slow'), service: slowAgent });
  registry.register({ summary: summary('fast'), service: fastAgent });

  const slowLlm = new StaticPlanProvider({ steps: [{ agent: 'slow', input: 'work' }] });
  const fastLlm = new StaticPlanProvider({ steps: [{ agent: 'fast', input: 'ping' }] });

  // Two independent entry points: simpler than building a multiplexer
  const slowEntry = new OrchestratorEntryPoint({ registry, llmProvider: slowLlm });
  const fastEntry = new OrchestratorEntryPoint({ registry, llmProvider: fastLlm });

  subheader('Sequential baseline (run each session one after the other)');
  const sequentialStart = Date.now();
  await slowEntry.invoke({ sessionId: 'session-slow-seq', userInput: 'long' });
  await fastEntry.invoke({ sessionId: 'session-fast-seq', userInput: 'short' });
  const sequentialMs = Date.now() - sequentialStart;

  subheader('Launching two sessions in parallel');
  const parallelStart = Date.now();
  const [slowResult, fastResult] = await Promise.all([
    slowEntry.invoke({ sessionId: 'session-slow', userInput: 'long' }),
    fastEntry.invoke({ sessionId: 'session-fast', userInput: 'short' }),
  ]);
  const parallelMs = Date.now() - parallelStart;

  subheader('Both sessions completed');
  log(JSON.stringify({ slowResult, fastResult, sequentialMs, parallelMs }, null, 2));

  subheader('Assertions');
  assert(slowResult.output.includes('[slow]'), 'slow session produced slow output');
  assert(fastResult.output.includes('[fast]'), 'fast session produced fast output');
  // Parallel must be strictly faster than sequential. Allow a 10ms slop for
  // measurement noise so a near-tie on a busy CI box doesn't fail the run.
  assert(
    parallelMs + 10 < sequentialMs,
    `sessions ran concurrently (parallel ${parallelMs}ms < sequential ${sequentialMs}ms)`,
  );

  return {
    name: 'concurrent-sessions',
    ok: true,
    details: {
      slow: slowResult.output,
      fast: fastResult.output,
      sequentialMs,
      parallelMs,
    },
  };
}

/**
 * Run all scenarios and print a summary line at the end.
 * @returns Aggregate report consumed by callers and tests.
 */
export async function runOrchestratorWalkthrough(): Promise<{
  readonly message: 'orchestrator-walkthrough-ok';
  readonly scenarios: readonly ScenarioReport[];
}> {
  header('Orchestrator + Graph walkthrough');
  renderGraphTopology();

  const reports: ScenarioReport[] = [];
  reports.push(await scenarioSingleAgentGraph());
  reports.push(await scenarioFanOut());
  reports.push(await scenarioConcurrentSessions());

  header('Summary');
  for (const report of reports) {
    log(`  - ${report.name.padEnd(24)} ${report.ok ? 'OK' : 'FAIL'}`);
  }
  log('');
  log(JSON.stringify({ scenarios: reports }, null, 2));

  const allOk = reports.every((report) => report.ok);
  if (!allOk) {
    throw new Error('orchestrator walkthrough failed');
  }
  return { message: 'orchestrator-walkthrough-ok', scenarios: reports };
}

if (isMain(import.meta.url)) {
  const result = await runOrchestratorWalkthrough().catch((error: unknown) => {
    console.error('walkthrough error:', error);
    process.exitCode = 1;
    return undefined;
  });
  if (result !== undefined) {
    log('');
    log(`# ${result.message}`);
  }
}
