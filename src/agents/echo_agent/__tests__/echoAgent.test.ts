/**
 * Unit tests for the `echo_agent` LangGraph + service + orchestration
 * bridge + the pod-wide two-agent orchestration scenario.
 */
import { describe, expect, it } from 'vitest';

import {
  EchoAgentService,
  EchoTransformRequestSchema,
  applyTransform,
  buildEchoAgentGraph,
  buildEchoAgentOrchestrationEntry,
  parseTransformRequest,
  runEchoAgentCertification,
} from '../index.js';
import {
  A2A_METHOD_NAMESPACE,
  A2A_METHOD_STATUS,
  A2A_METHOD_TRANSFORM,
  AGENT_NAME,
  AGENT_VERSION,
} from '../constants.js';
import { HelloAgentService, buildHelloAgentOrchestrationEntry } from '@/agents/hello_agent/index.js';
import {
  OrchestratorEntryPoint,
  type OrchestrationLlmMessage,
  type OrchestrationLlmProvider,
} from '@orchestration/index.js';

describe('echo_agent constants', () => {
  it('declares the canonical A2A namespace', () => {
    expect(A2A_METHOD_NAMESPACE.has(A2A_METHOD_TRANSFORM)).toBe(true);
    expect(A2A_METHOD_NAMESPACE.has(A2A_METHOD_STATUS)).toBe(true);
    expect(A2A_METHOD_NAMESPACE.size).toBe(2);
    expect(AGENT_NAME).toBe('echo_agent');
    expect(AGENT_VERSION).toBe('0.1.0');
  });
});

describe('echo_agent LangGraph', () => {
  it('compiles and runs both nodes in order', async () => {
    const graph = buildEchoAgentGraph();
    const result = await graph.invoke({ text: 'hello', mode: 'upper' });
    expect(result.output).toBe('HELLO');
    expect(result.trace).toEqual(['receive', 'transform']);
  });
});

describe('applyTransform', () => {
  it('upper-cases text deterministically', () => {
    expect(applyTransform('mixed Case 42', 'upper')).toBe('MIXED CASE 42');
  });

  it('reverses text and is its own inverse', () => {
    const text = 'palindrome-tester';
    expect(applyTransform(applyTransform(text, 'reverse'), 'reverse')).toBe(text);
  });

  it('shout upper-cases and appends a single trailing `!`', () => {
    expect(applyTransform('hello there', 'shout')).toBe('HELLO THERE!');
    expect(applyTransform('already!', 'shout')).toBe('ALREADY!');
    expect(applyTransform('  spaced  !', 'shout')).toBe('  SPACED!');
  });
});

describe('EchoAgentService', () => {
  it('transform → status round-trips', async () => {
    const service = new EchoAgentService();
    const run = await service.transform({
      tenantId: 'tenant-a',
      text: 'hello, world',
      mode: 'upper',
    });
    expect(run.output).toBe('HELLO, WORLD');
    const lookup = await service.status({ runId: run.runId });
    expect(lookup.runId).toBe(run.runId);
    expect(lookup.output).toBe(run.output);
  });

  it('rejects empty text via Zod', () => {
    const result = EchoTransformRequestSchema.safeParse({ text: '' });
    expect(result.success).toBe(false);
  });

  it('passes the golden certification scenario', async () => {
    const result = await runEchoAgentCertification();
    expect(result.statusMatchesRun).toBe(true);
    expect(result.nodeTraceComplete).toBe(true);
    expect(result.upperProducesUpper).toBe(true);
    expect(result.reverseRoundTrips).toBe(true);
    expect(result.shoutEndsWithExclamation).toBe(true);
  });
});

describe('parseTransformRequest', () => {
  it('honours a structured JSON envelope', () => {
    const request = parseTransformRequest('{"text": "abc", "mode": "reverse"}', 'tenant-a');
    expect(request.text).toBe('abc');
    expect(request.mode).toBe('reverse');
  });

  it('detects mode keywords inside free-form text', () => {
    const request = parseTransformRequest('please shout HELLO', 'tenant-a');
    expect(request.mode).toBe('shout');
    expect(request.text).toBe('HELLO');
  });

  it('falls back to upper when no keyword is present', () => {
    const request = parseTransformRequest('quiet whisper', 'tenant-a');
    expect(request.mode).toBe('upper');
  });
});

class TwoAgentPlannerLlm implements OrchestrationLlmProvider {
  public invoke(messages: readonly OrchestrationLlmMessage[]): Promise<string> {
    const system = messages.find((m) => m.role === 'system')?.content ?? '';
    if (system.toLowerCase().includes('evaluate whether')) {
      return Promise.resolve('SUFFICIENT');
    }
    const plan = {
      steps: [
        { agent: 'hello_agent', input: 'greet enthusiastically to Ada Lovelace' },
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

describe('multi-agent orchestration (hello_agent → echo_agent)', () => {
  it('substitutes hello_agent.output into echo_agent input', async () => {
    const orchestrator = new OrchestratorEntryPoint({
      agents: [
        buildHelloAgentOrchestrationEntry({ service: new HelloAgentService() }),
        buildEchoAgentOrchestrationEntry({ service: new EchoAgentService() }),
      ],
      llmProvider: new TwoAgentPlannerLlm(),
    });

    const result = await orchestrator.invoke({
      sessionId: 'two-agents-test',
      tenantId: 'tenant-a',
      userInput: 'welcome Ada Lovelace then shout the greeting',
    });

    expect(result.status).toBe('completed');
    expect(result.output.toUpperCase()).toContain('ADA LOVELACE');
    expect(result.output).toMatch(/!$/u);
  });
});
