/**
 * Unit tests for the LangGraph-based orchestrator.
 *
 * Covers:
 *
 * - Registry registration and planner-context shape.
 * - End-to-end happy path: stub LLM + in-process service yields a
 *   formatted final output.
 * - Multi-agent fan-out via `Send`.
 * - Re-planning loop bounded by `maxIterations`.
 * - Empty-plan path that skips straight to evaluation.
 * - Per-session lock serialises within a session and parallelises across.
 */
import { describe, expect, it } from 'vitest';

import {
  ORCHESTRATION_DEFAULT_MAX_ITERATIONS,
  OrchestrationAgentRegistry,
  OrchestrationSessionLocks,
  OrchestratorEntryPoint,
  buildOrchestratorGraph,
  type OrchestrationAgentResult,
  type OrchestrationAgentService,
  type OrchestrationAgentSummary,
  type OrchestrationLlmMessage,
  type OrchestrationLlmProvider,
} from '../index.js';

class StaticPlanProvider implements OrchestrationLlmProvider {
  readonly #plan: object;

  public constructor(plan: object) {
    this.#plan = plan;
  }

  public invoke(messages: readonly OrchestrationLlmMessage[]): Promise<string> {
    const system = messages.find((message) => message.role === 'system')?.content ?? '';
    if (system.toLowerCase().includes('evaluate whether')) {
      return Promise.resolve('SUFFICIENT');
    }
    return Promise.resolve(JSON.stringify(this.#plan));
  }
}

class ReplanThenSufficientProvider implements OrchestrationLlmProvider {
  #evalCalls = 0;
  readonly #plan: object;

  public constructor(plan: object) {
    this.#plan = plan;
  }

  public get evalCalls(): number {
    return this.#evalCalls;
  }

  public invoke(messages: readonly OrchestrationLlmMessage[]): Promise<string> {
    const system = messages.find((message) => message.role === 'system')?.content ?? '';
    if (system.toLowerCase().includes('evaluate whether')) {
      this.#evalCalls += 1;
      return Promise.resolve(this.#evalCalls === 1 ? 'REPLAN' : 'SUFFICIENT');
    }
    return Promise.resolve(JSON.stringify(this.#plan));
  }
}

class EchoAgentService implements OrchestrationAgentService {
  readonly #label: string;
  public calls: string[] = [];

  public constructor(label: string) {
    this.#label = label;
  }

  public execute(input: string): Promise<string> {
    this.calls.push(input);
    return Promise.resolve(`${this.#label}:${input}`);
  }
}

function summary(name: string, capabilities: readonly string[] = []): OrchestrationAgentSummary {
  return {
    name,
    version: '0.0.1',
    capabilities,
    description: `${name} test summary`,
    inputTypes: ['text'],
    outputTypes: ['text'],
    a2aMethods: [],
    relationships: [],
  };
}

describe('OrchestrationAgentRegistry', () => {
  it('exposes summaries and planner context for registered agents', () => {
    const registry = new OrchestrationAgentRegistry();
    registry.register({ summary: summary('alpha', ['greet', 'echo']) });
    registry.register({
      summary: summary('beta', ['analyze']),
      service: new EchoAgentService('beta'),
    });

    expect(registry.listAgentNames()).toEqual(['alpha', 'beta']);
    expect(registry.getService('alpha')).toBeUndefined();
    expect(registry.getService('beta')).toBeDefined();

    const planner = registry.toPlannerContext();
    expect(planner).toHaveLength(2);
    expect(planner[0]?.name).toBe('alpha');
    expect(planner[0]?.capabilities).toEqual(['greet', 'echo']);
  });

  it('rejects attaching a service to an unknown agent', () => {
    const registry = new OrchestrationAgentRegistry();
    expect(() => {
      registry.registerService('missing', new EchoAgentService('missing'));
    }).toThrow(/unknown agent/u);
  });
});

describe('Orchestrator graph — happy path', () => {
  it('plans, dispatches to a service, evaluates and formats the output', async () => {
    const registry = new OrchestrationAgentRegistry();
    const echo = new EchoAgentService('alpha');
    registry.register({ summary: summary('alpha', ['echo']), service: echo });

    const llmProvider = new StaticPlanProvider({
      steps: [{ agent: 'alpha', input: 'hello world' }],
    });
    const graph = buildOrchestratorGraph();

    const result = await graph.invoke(
      {
        sessionId: 'session-1',
        input: 'please echo',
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
          thread_id: 'session-1',
        },
      },
    );

    expect(echo.calls).toEqual(['hello world']);
    expect(result.finalOutput).toBe('[alpha] alpha:hello world');
    expect(result.iteration).toBe(1);
    expect(result.results.map((entry: OrchestrationAgentResult) => entry.agent)).toEqual(['alpha']);
  });

  it('schedules a DAG wave-by-wave honouring dependsOn and threads upstream outputs', async () => {
    const registry = new OrchestrationAgentRegistry();
    const alpha = new EchoAgentService('alpha');
    const beta = new EchoAgentService('beta');
    const gamma = new EchoAgentService('gamma');
    registry.register({ summary: summary('alpha'), service: alpha });
    registry.register({ summary: summary('beta'), service: beta });
    registry.register({ summary: summary('gamma'), service: gamma });

    // DAG:  alpha (0) ──┐
    //                   ├──> gamma (2, dependsOn [0,1])
    //        beta  (1) ─┘
    // gamma's input embeds upstream outputs via {{step:N}} substitution.
    const llmProvider = new StaticPlanProvider({
      steps: [
        { agent: 'alpha', input: 'a-in' },
        { agent: 'beta', input: 'b-in' },
        { agent: 'gamma', input: 'merge[{{step:0}}|{{step:1}}]', dependsOn: [0, 1] },
      ],
    });
    const graph = buildOrchestratorGraph();

    const result = await graph.invoke(
      {
        sessionId: 'dag',
        input: 'run dag',
        agentCards: registry.toPlannerContext(),
        results: [],
        history: [],
        iteration: 0,
        maxIterations: ORCHESTRATION_DEFAULT_MAX_ITERATIONS,
      },
      { configurable: { llmProvider, agentRegistry: registry, thread_id: 'dag' } },
    );

    expect(alpha.calls).toEqual(['a-in']);
    expect(beta.calls).toEqual(['b-in']);
    expect(gamma.calls).toEqual(['merge[alpha:a-in|beta:b-in]']);

    expect(result.results).toHaveLength(3);
    const byStep = new Map(result.results.map((r) => [r.stepIndex, r] as const));
    expect(byStep.get(0)?.agent).toBe('alpha');
    expect(byStep.get(1)?.agent).toBe('beta');
    expect(byStep.get(2)?.output).toBe('gamma:merge[alpha:a-in|beta:b-in]');
  });

  it('skips a step whose dependency failed and reports it as skipped', async () => {
    const registry = new OrchestrationAgentRegistry();
    class FailingService implements OrchestrationAgentService {
      public execute(_input: string): Promise<string> {
        return Promise.reject(new Error('boom'));
      }
    }
    registry.register({ summary: summary('alpha'), service: new FailingService() });
    registry.register({ summary: summary('beta'), service: new EchoAgentService('beta') });

    const llmProvider = new StaticPlanProvider({
      steps: [
        { agent: 'alpha', input: 'will-fail' },
        { agent: 'beta', input: 'needs-alpha-{{step:0}}', dependsOn: [0] },
      ],
    });
    const graph = buildOrchestratorGraph();

    const result = await graph.invoke(
      {
        sessionId: 'dag-fail',
        input: 'fail propagation',
        agentCards: registry.toPlannerContext(),
        results: [],
        history: [],
        iteration: 0,
        maxIterations: ORCHESTRATION_DEFAULT_MAX_ITERATIONS,
      },
      { configurable: { llmProvider, agentRegistry: registry, thread_id: 'dag-fail' } },
    );

    const byStep = new Map(result.results.map((r) => [r.stepIndex, r] as const));
    expect(byStep.get(0)?.status).toBe('failed');
    expect(byStep.get(1)?.status).toBe('skipped');
    expect(byStep.get(1)?.output).toContain('unmet dependencies [0]');
  });

  it('fans out to multiple agents in parallel via Send', async () => {
    const registry = new OrchestrationAgentRegistry();
    const alpha = new EchoAgentService('alpha');
    const beta = new EchoAgentService('beta');
    registry.register({ summary: summary('alpha'), service: alpha });
    registry.register({ summary: summary('beta'), service: beta });

    const llmProvider = new StaticPlanProvider({
      steps: [
        { agent: 'alpha', input: 'first' },
        { agent: 'beta', input: 'second' },
      ],
    });
    const graph = buildOrchestratorGraph();

    const result = await graph.invoke(
      {
        sessionId: 'fanout',
        input: 'do both',
        agentCards: registry.toPlannerContext(),
        results: [],
        history: [],
        iteration: 0,
        maxIterations: ORCHESTRATION_DEFAULT_MAX_ITERATIONS,
      },
      { configurable: { llmProvider, agentRegistry: registry, thread_id: 'fanout' } },
    );

    expect(result.results).toHaveLength(2);
    const agents = result.results.map((entry) => entry.agent).toSorted();
    expect(agents).toEqual(['alpha', 'beta']);
    expect(result.finalOutput).toContain('[alpha]');
    expect(result.finalOutput).toContain('[beta]');
  });
});

describe('Orchestrator graph — control flow', () => {
  it('skips execution when the plan has no steps', async () => {
    const registry = new OrchestrationAgentRegistry();
    const llmProvider = new StaticPlanProvider({ steps: [] });
    const graph = buildOrchestratorGraph();

    const result = await graph.invoke(
      {
        sessionId: 'empty',
        input: 'nothing to do',
        agentCards: [],
        results: [],
        history: [],
        iteration: 0,
        maxIterations: ORCHESTRATION_DEFAULT_MAX_ITERATIONS,
      },
      { configurable: { llmProvider, agentRegistry: registry, thread_id: 'empty' } },
    );

    expect(result.results).toEqual([{ agent: 'none', output: 'No agents to execute', status: 'skipped' }]);
    expect(result.finalOutput).toBe('[none] No agents to execute');
  });

  it('replans once when the evaluator says REPLAN, then completes', async () => {
    const registry = new OrchestrationAgentRegistry();
    const echo = new EchoAgentService('alpha');
    registry.register({ summary: summary('alpha'), service: echo });

    const llmProvider = new ReplanThenSufficientProvider({
      steps: [{ agent: 'alpha', input: 'do work' }],
    });
    const graph = buildOrchestratorGraph();

    const result = await graph.invoke(
      {
        sessionId: 'replan',
        input: 'iterate',
        agentCards: registry.toPlannerContext(),
        results: [],
        history: [],
        iteration: 0,
        maxIterations: ORCHESTRATION_DEFAULT_MAX_ITERATIONS,
      },
      { configurable: { llmProvider, agentRegistry: registry, thread_id: 'replan' } },
    );

    expect(echo.calls).toHaveLength(2);
    expect(result.iteration).toBe(2);
    expect(llmProvider.evalCalls).toBe(2);
    expect(result.finalOutput).toContain('[alpha] alpha:do work');
  });

  it('falls back to a single-step plan using the first agent on unparseable LLM output', async () => {
    const registry = new OrchestrationAgentRegistry();
    const echo = new EchoAgentService('alpha');
    registry.register({ summary: summary('alpha', ['fallback']), service: echo });

    const llmProvider: OrchestrationLlmProvider = {
      invoke: (messages) => {
        const system = messages.find((message) => message.role === 'system')?.content ?? '';
        if (system.toLowerCase().includes('evaluate whether')) {
          return Promise.resolve('SUFFICIENT');
        }
        return Promise.resolve('not-json-at-all');
      },
    };
    const graph = buildOrchestratorGraph();

    const result = await graph.invoke(
      {
        sessionId: 'fallback',
        input: 'hi',
        agentCards: registry.toPlannerContext(),
        results: [],
        history: [],
        iteration: 0,
        maxIterations: ORCHESTRATION_DEFAULT_MAX_ITERATIONS,
      },
      { configurable: { llmProvider, agentRegistry: registry, thread_id: 'fallback' } },
    );

    expect(echo.calls).toEqual(['Process the user request']);
    expect(result.finalOutput).toBe('[alpha] alpha:Process the user request');
  });
});

describe('OrchestratorEntryPoint', () => {
  it('invokes through the registry+graph composition end-to-end', async () => {
    const registry = new OrchestrationAgentRegistry();
    const echo = new EchoAgentService('alpha');
    registry.register({ summary: summary('alpha', ['echo']), service: echo });

    const entryPoint = new OrchestratorEntryPoint({
      registry,
      llmProvider: new StaticPlanProvider({
        steps: [{ agent: 'alpha', input: 'wired' }],
      }),
    });

    const result = await entryPoint.invoke({
      sessionId: 'entry-1',
      userInput: 'go',
    });

    expect(result.status).toBe('completed');
    expect(result.tenantId).toBe('tenant-a');
    expect(result.output).toBe('[alpha] alpha:wired');
    expect(result.iteration).toBe(1);
    expect(result.resumed).toBe(false);
  });

  it('uses the deterministic StubLlmProvider by default', async () => {
    const registry = new OrchestrationAgentRegistry();
    const echo = new EchoAgentService('alpha');
    registry.register({ summary: summary('alpha', ['fallback']), service: echo });

    const entryPoint = new OrchestratorEntryPoint({ registry });

    const result = await entryPoint.invoke({
      sessionId: 'stub',
      userInput: 'anything',
    });

    expect(result.output).toContain('[alpha]');
    expect(echo.calls.length).toBeGreaterThanOrEqual(1);
  });
});

describe('OrchestrationSessionLocks', () => {
  it('serialises work within a session and parallelises across sessions', async () => {
    const locks = new OrchestrationSessionLocks();
    const events: string[] = [];

    const slow = async (label: string, ms: number): Promise<void> => {
      events.push(`start:${label}`);
      await new Promise((resolve) => setTimeout(resolve, ms));
      events.push(`end:${label}`);
    };

    await Promise.all([
      locks.withLock('s1', async () => slow('s1-a', 30)),
      locks.withLock('s1', async () => slow('s1-b', 5)),
      locks.withLock('s2', async () => slow('s2-a', 5)),
    ]);

    const indexOf = (label: string): number => events.indexOf(label);
    expect(indexOf('end:s1-a')).toBeLessThan(indexOf('start:s1-b'));
    expect(indexOf('start:s2-a')).toBeLessThan(indexOf('end:s1-a'));
  });

  it('returns the value produced by the supplied work', async () => {
    const locks = new OrchestrationSessionLocks();
    const value = await locks.withLock('s', () => Promise.resolve(42));
    expect(value).toBe(42);
  });
});
