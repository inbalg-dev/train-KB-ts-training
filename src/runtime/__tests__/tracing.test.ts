import { describe, expect, it } from 'vitest';

import {
  InMemoryTracer,
  OTEL_ATTR_A2A_AGENT_ID,
  OTEL_ATTR_A2A_METHOD,
  OTEL_ATTR_A2A_TASK_ID,
  TraceContext,
  assertSpanSequence,
  extractTraceContext,
  injectTraceContext,
} from '../tracing.js';

describe('runtime tracing primitives', () => {
  it('parses a valid W3C traceparent and round-trips it', () => {
    const tp = '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01';
    const ctx = TraceContext.fromTraceparent({ traceparent: tp });
    expect(ctx).toBeDefined();
    expect(ctx?.traceId).toBe('4bf92f3577b34da6a3ce929d0e0e4736');
    expect(ctx?.parentSpanId).toBe('00f067aa0ba902b7');
    expect(ctx?.flags).toBe('01');
    expect(ctx?.toTraceparent()).toBe(tp);
  });

  it('rejects malformed traceparent headers', () => {
    expect(TraceContext.fromTraceparent({ traceparent: 'not-a-traceparent' })).toBeUndefined();
    expect(
      TraceContext.fromTraceparent({
        traceparent: '00-00000000000000000000000000000000-00f067aa0ba902b7-01',
      }),
    ).toBeUndefined();
  });

  it('extracts/injects trace context across metadata bags', () => {
    const tp = '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01';
    const ctx = extractTraceContext({ traceparent: tp, tracestate: 'rojo=00f067aa0ba902b7' });
    expect(ctx).toBeDefined();
    const bag = injectTraceContext(ctx!, { existing: 'value' });
    expect(bag['traceparent']).toBe(tp);
    expect(bag['tracestate']).toBe('rojo=00f067aa0ba902b7');
    expect(bag['existing']).toBe('value');
  });

  it('records spans with W3C lineage and OTel attributes', () => {
    const inbound = TraceContext.fromTraceparent({
      traceparent: '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01',
      tracestate: 'vendor=foo',
    });
    const tracer = new InMemoryTracer({ context: inbound! });
    tracer.recordSpan({
      name: 'planner',
      taskId: 'task-1',
      tenantId: 'tenant-a',
      attributes: {
        [OTEL_ATTR_A2A_METHOD]: 'message/send',
        [OTEL_ATTR_A2A_TASK_ID]: 'task-1',
        [OTEL_ATTR_A2A_AGENT_ID]: 'hello_agent',
      },
    });
    tracer.recordSpan({
      name: 'tool-call',
      taskId: 'task-1',
      tenantId: 'tenant-a',
      attributes: { [OTEL_ATTR_A2A_METHOD]: 'tasks/get' },
    });
    expect(tracer.traceId).toBe('4bf92f3577b34da6a3ce929d0e0e4736');
    expect(tracer.spans).toHaveLength(2);
    expect(tracer.spans[0]?.parentSpanId).toBe('00f067aa0ba902b7');
    expect(tracer.spans[0]?.traceState).toBe('vendor=foo');
    assertSpanSequence(tracer.spans, ['planner', 'tool-call']);
  });

  it('throws when the expected span sequence is missing or identity is incomplete', () => {
    const tracer = new InMemoryTracer({ traceId: 'a'.repeat(32) });
    tracer.recordSpan({
      name: 'planner',
      taskId: 'task-1',
      tenantId: 'tenant-a',
      attributes: {},
    });
    expect(() => {
      assertSpanSequence(tracer.spans, ['planner', 'tool-call']);
    }).toThrow(/missing span sequence/u);
  });
});
