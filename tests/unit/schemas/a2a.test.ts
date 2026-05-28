/**
 * Unit tests — A2A JSON-RPC Zod envelope schemas.
 *
 * @remarks Acceptance for P1-02: every JSON-RPC envelope shape parses for
 * canonical fixtures and rejects malformed envelopes.
 */
import { describe, expect, it } from 'vitest';

import {
  JSONRPC_ERROR_CODES,
  JsonRpcErrorResponseSchema,
  JsonRpcRequestSchema,
  JsonRpcSuccessResponseSchema,
} from '@schemas/a2a';

describe('A2A JSON-RPC schemas', () => {
  it('accepts a canonical request', () => {
    const req = { jsonrpc: '2.0' as const, method: 'tasks.create', params: { title: 't' }, id: 1 };
    expect(() => JsonRpcRequestSchema.parse(req)).not.toThrow();
  });

  it('rejects a request with a wrong jsonrpc version', () => {
    const req = { jsonrpc: '1.0', method: 'm', id: 1 };
    expect(() => JsonRpcRequestSchema.parse(req)).toThrow();
  });

  it('accepts a notification (no id field)', () => {
    const req = { jsonrpc: '2.0' as const, method: 'noop' };
    expect(() => JsonRpcRequestSchema.parse(req)).not.toThrow();
  });

  it('accepts a canonical success response', () => {
    const res = { jsonrpc: '2.0' as const, result: { ok: true }, id: 1 };
    expect(() => JsonRpcSuccessResponseSchema.parse(res)).not.toThrow();
  });

  it('accepts a canonical error response', () => {
    const res = {
      jsonrpc: '2.0' as const,
      error: { code: JSONRPC_ERROR_CODES.METHOD_NOT_FOUND, message: 'unknown' },
      id: 1,
    };
    expect(() => JsonRpcErrorResponseSchema.parse(res)).not.toThrow();
  });

  it('exposes the canonical error code constants', () => {
    expect(JSONRPC_ERROR_CODES.PARSE_ERROR).toBe(-32700);
    expect(JSONRPC_ERROR_CODES.METHOD_NOT_FOUND).toBe(-32601);
  });
});
