import { describe, expect, it } from 'vitest';

import { VerticalAgentClient } from '../index.js';

describe('P2-10 VerticalAgentClient', () => {
  it('sends bearer-authenticated A2A JSON-RPC requests through injectable fetch', async () => {
    const requests: Request[] = [];
    const client = new VerticalAgentClient({
      baseUrl: 'http://127.0.0.1:3000',
      bearerToken: 'token-1',
      fetchImpl: (request) => {
        requests.push(request);

        return Promise.resolve(Response.json({ id: '1', jsonrpc: '2.0', result: { ok: true } }));
      },
    });

    await expect(client.a2a('tasks/create', { title: 'demo' }, '1')).resolves.toEqual({ ok: true });
    expect(requests[0]?.url).toBe('http://127.0.0.1:3000/a2a');
    expect(requests[0]?.headers.get('authorization')).toBe('Bearer token-1');
  });

  it('reads REST health and rejects unsafe base URLs', async () => {
    const client = new VerticalAgentClient({
      baseUrl: 'https://agent.example',
      bearerToken: 'token-1',
      fetchImpl: () => Promise.resolve(Response.json({ bundleHash: 'abc', runtime_ready: false, status: 'ok' })),
    });

    await expect(client.health()).resolves.toMatchObject({
      bundleHash: 'abc',
      runtime_ready: false,
    });
    expect(() => new VerticalAgentClient({ baseUrl: 'file:///tmp/socket', bearerToken: 'token-1' })).toThrow(
      /unsupported protocol/u,
    );
  });
});
