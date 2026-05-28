/**
 * P3-21 — Chaos test (mocked-fault e2e).
 *
 * Exercises the runtime under fault injection without spawning a real chaos
 * controller (Pumba/LitmusChaos run in the nightly workflow). Here we
 * inject controlled latency and errors at the dispatch layer and assert
 * the JSON-RPC envelope still meets the protocol shape.
 */
import { createA2AJsonRpcHandler } from '@controllers/index.js';
import { describe, expect, it } from 'vitest';

describe('P3-21 chaos: dispatch fault injection', () => {
  it('still returns a structured error when the dispatcher throws', async () => {
    const handler = createA2AJsonRpcHandler({
      dispatch: () => Promise.reject(new Error('chaos: forced failure')),
    });
    const reply = await handler({ id: '1', jsonrpc: '2.0', method: 'message/send' });
    expect(reply).toMatchObject({ jsonrpc: '2.0', id: '1', error: { code: -32_603 } });
  });

  it('survives slow dispatch without timing out the protocol contract', async () => {
    const handler = createA2AJsonRpcHandler({
      dispatch: async () => {
        await new Promise<void>((resolve) => setTimeout(resolve, 25));
        return { ok: true };
      },
    });
    const start = Date.now();
    const reply = await handler({ id: '2', jsonrpc: '2.0', method: 'tasks/get' });
    const elapsed = Date.now() - start;
    expect(reply).toMatchObject({ result: { ok: true } });
    expect(elapsed).toBeGreaterThanOrEqual(20);
  });
});
