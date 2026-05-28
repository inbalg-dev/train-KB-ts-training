/**
 * P3-22 — Fuzz test.
 *
 * Pseudo-random JSON envelopes are fed to the JSON-RPC handler. Acceptance
 * is purely "does not crash and returns a structured envelope" — full
 * Echidna-style coverage runs in the nightly fuzz workflow.
 */
import { createA2AJsonRpcHandler } from '@controllers/index.js';
import { describe, expect, it } from 'vitest';

interface JsonRpcShaped {
  readonly jsonrpc?: string;
}

function isJsonRpcArray(value: JsonRpcShaped | readonly JsonRpcShaped[]): value is readonly JsonRpcShaped[] {
  return Array.isArray(value);
}

function pseudoRandomEnvelope(seed: number): unknown {
  const choices = [
    { jsonrpc: '2.0', id: seed, method: 'tasks/create', params: { fuzz: seed } },
    { jsonrpc: '2.0', method: 'tasks/get' },
    { jsonrpc: '2.0', id: seed, method: '' },
    null,
    [],
    { id: 'x' },
    { jsonrpc: '2.0', id: seed, method: 'a'.repeat(seed % 10) },
  ];
  return choices[seed % choices.length];
}

describe('P3-22 fuzz: handler survives malformed envelopes', () => {
  it.each(Array.from({ length: 64 }, (_, i) => i))('handles seed %d without throwing', async (seed) => {
    const handler = createA2AJsonRpcHandler({
      dispatch: () => Promise.resolve({ ok: true }),
    });
    const reply = await handler(pseudoRandomEnvelope(seed));
    expect(reply).toBeDefined();
    const shapedReply = reply as JsonRpcShaped | readonly JsonRpcShaped[];
    const jsonrpcShapeIsValid = isJsonRpcArray(shapedReply)
      ? shapedReply.every((item) => item.jsonrpc === '2.0')
      : shapedReply.jsonrpc === '2.0';
    expect(jsonrpcShapeIsValid).toBe(true);
  });
});
