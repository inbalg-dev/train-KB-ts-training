import { describe, expect, it } from 'vitest';

import { createA2AJsonRpcHandler } from '@controllers/index.js';

describe('P2-07 A2A JSON-RPC controller', () => {
  it('dispatches a valid request and returns a JSON-RPC success envelope', async () => {
    const handler = createA2AJsonRpcHandler({
      dispatch: (request) => Promise.resolve({ method: request.method, ok: true }),
    });

    await expect(
      handler({
        id: '1',
        jsonrpc: '2.0',
        method: 'message/send',
        params: { title: 'demo' },
      }),
    ).resolves.toEqual({
      id: '1',
      jsonrpc: '2.0',
      result: { method: 'message/send', ok: true },
    });
  });

  it('returns method-not-found for unknown methods', async () => {
    const handler = createA2AJsonRpcHandler({
      dispatch: () => Promise.resolve({ ok: true }),
    });

    await expect(
      handler({
        id: '1',
        jsonrpc: '2.0',
        method: 'unknown/method',
      }),
    ).resolves.toEqual({
      error: { code: -32_601, message: 'Method not found' },
      id: '1',
      jsonrpc: '2.0',
    });
  });

  it('handles bounded JSON-RPC batches and rejects over-deep payloads', async () => {
    const handler = createA2AJsonRpcHandler({
      dispatch: (request) => Promise.resolve({ method: request.method, ok: true }),
      maxBatchSize: 2,
      maxDepth: 4,
    });

    await expect(
      handler([
        { id: '1', jsonrpc: '2.0', method: 'message/send' },
        { id: '2', jsonrpc: '2.0', method: 'tasks/get' },
      ]),
    ).resolves.toHaveLength(2);
    await expect(
      handler([
        { id: '1', jsonrpc: '2.0', method: 'message/send' },
        { id: '2', jsonrpc: '2.0', method: 'tasks/get' },
        { id: '3', jsonrpc: '2.0', method: 'tasks/cancel' },
      ]),
    ).resolves.toMatchObject({ error: { message: 'Batch too large' } });
    await expect(
      handler({
        id: '1',
        jsonrpc: '2.0',
        method: 'message/send',
        params: { a: { b: { c: { d: { e: true } } } } },
      }),
    ).resolves.toMatchObject({ error: { message: 'Request too deep' } });
  });
});
