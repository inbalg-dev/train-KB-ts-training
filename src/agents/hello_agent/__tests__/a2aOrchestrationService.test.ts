/**
 * Unit tests for the A2A-client orchestration adapter.
 */
import { describe, expect, it } from 'vitest';

import type { ProtocolJsonRpcFailure, ProtocolJsonRpcRequest, ProtocolJsonRpcSuccess } from '@protocols/index.js';

import { A2AHelloAgentOrchestrationService, type A2ATransport } from '../a2aOrchestrationService.js';

function makeRecordingSuccessTransport(seen: ProtocolJsonRpcRequest[]): A2ATransport {
  return (request) => {
    seen.push(request);
    const envelope: ProtocolJsonRpcSuccess = {
      jsonrpc: '2.0',
      id: request.id ?? null,
      result: {
        greeting: 'Hello, Ada!',
        runId: 'run-1',
        tone: 'friendly',
      },
    };
    return Promise.resolve(envelope);
  };
}

const failureTransport: A2ATransport = () => {
  const envelope: ProtocolJsonRpcFailure = {
    jsonrpc: '2.0',
    id: 1,
    error: { code: -32_001, message: 'unauthorized' },
  };
  return Promise.resolve(envelope);
};

const missingGreetingTransport: A2ATransport = (request) =>
  Promise.resolve({
    jsonrpc: '2.0' as const,
    id: request.id ?? null,
    result: { wrong: true },
  });

const stubTransport: A2ATransport = () => Promise.resolve({ jsonrpc: '2.0', id: null, result: { greeting: 'ok' } });

describe('A2AHelloAgentOrchestrationService', () => {
  it('issues hello/say over A2A and returns the greeting on success', async () => {
    const seen: ProtocolJsonRpcRequest[] = [];
    const service = new A2AHelloAgentOrchestrationService({
      transport: makeRecordingSuccessTransport(seen),
      tenantId: 'tenant-demo',
    });
    const output = await service.execute('greet Ada');
    expect(output).toBe('Hello, Ada!');
    expect(seen[0]?.method).toBe('hello/say');
    expect(seen[0]?.params).toMatchObject({ tenantId: 'tenant-demo' });
  });

  it('throws on JSON-RPC error envelopes', async () => {
    const service = new A2AHelloAgentOrchestrationService({ transport: failureTransport });
    await expect(service.execute('greet anyone')).rejects.toThrow(/unauthorized/u);
  });

  it('throws when the result envelope is missing the greeting field', async () => {
    const service = new A2AHelloAgentOrchestrationService({ transport: missingGreetingTransport });
    await expect(service.execute('greet')).rejects.toThrow(/missing greeting/u);
  });

  it('advertises transportLabel="a2a"', () => {
    const service = new A2AHelloAgentOrchestrationService({ transport: stubTransport });
    expect(service.transportLabel).toBe('a2a');
  });
});
