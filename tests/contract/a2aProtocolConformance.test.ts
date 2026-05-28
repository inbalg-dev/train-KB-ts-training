/**
 * P3-18 — A2A protocol conformance.
 *
 * Asserts the JSON-RPC handler honours the A2A v0.5+ method surface and the
 * standard error codes. We exercise a representative sample (tasks/create,
 * tasks/get, unknown method, malformed request, oversize batch) drawn from
 * the §13.X golden envelopes.
 */
import { createA2AJsonRpcHandler, type JsonRpcDispatch } from '@controllers/index.js';
import { describe, expect, it } from 'vitest';

const dispatch: JsonRpcDispatch = (request) => {
  if (request.method === 'message/send') return Promise.resolve({ status: 'created' });
  if (request.method === 'tasks/get') return Promise.resolve({ status: 'ok' });
  return Promise.reject(new Error('unsupported_method'));
};

describe('P3-18 A2A protocol conformance', () => {
  it('honours core method surface', async () => {
    const handler = createA2AJsonRpcHandler({ dispatch });
    const create = await handler({ id: '1', jsonrpc: '2.0', method: 'message/send' });
    const get = await handler({ id: '2', jsonrpc: '2.0', method: 'tasks/get' });
    expect(create).toMatchObject({ jsonrpc: '2.0', id: '1', result: { status: 'created' } });
    expect(get).toMatchObject({ jsonrpc: '2.0', id: '2', result: { status: 'ok' } });
  });

  it('emits -32601 for unknown methods', async () => {
    const handler = createA2AJsonRpcHandler({ dispatch });
    const reply = await handler({ id: '3', jsonrpc: '2.0', method: 'tasks/nonexistent' });
    expect(reply).toMatchObject({ error: { code: -32_601 } });
  });

  it('emits -32600 for malformed envelopes', async () => {
    const handler = createA2AJsonRpcHandler({ dispatch });
    const reply = await handler({ id: '4', jsonrpc: '1.0', method: 'message/send' });
    expect(reply).toMatchObject({ error: { code: -32_600 } });
  });

  it('rejects oversized batches', async () => {
    const handler = createA2AJsonRpcHandler({ dispatch, maxBatchSize: 1 });
    const reply = await handler([
      { id: '5', jsonrpc: '2.0', method: 'message/send' },
      { id: '6', jsonrpc: '2.0', method: 'tasks/get' },
    ]);
    expect(reply).toMatchObject({ error: { message: 'Batch too large' } });
  });
});
