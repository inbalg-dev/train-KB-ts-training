import { describe, expect, it } from 'vitest';

import { createMcpJsonRpcHandler } from '@controllers/index.js';

describe('P2-07 MCP JSON-RPC controller', () => {
  it('dispatches a registered MCP tool request', async () => {
    const handler = createMcpJsonRpcHandler({
      dispatch: (request) => Promise.resolve({ name: request.method, ok: true }),
    });

    await expect(
      handler({
        id: '1',
        jsonrpc: '2.0',
        method: 'rca_codefix_status',
        params: { workflowId: 'workflow-1' },
      }),
    ).resolves.toEqual({
      id: '1',
      jsonrpc: '2.0',
      result: { name: 'rca_codefix_status', ok: true },
    });
  });

  it('normalizes invalid requests into JSON-RPC errors', async () => {
    const handler = createMcpJsonRpcHandler({
      dispatch: () => Promise.resolve({ ok: true }),
    });

    await expect(handler({ id: '1', jsonrpc: '2.0', params: {} })).resolves.toEqual({
      error: { code: -32_600, message: 'Invalid Request' },
      id: '1',
      jsonrpc: '2.0',
    });
  });
});
