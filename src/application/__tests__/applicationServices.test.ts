import { createHmac } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { buildAgentCard, verifyBearerToken } from '../index.js';

const secret = 'python-fixture-secret';

function base64Url(input: string): string {
  return Buffer.from(input).toString('base64url');
}

function sign(payload: Readonly<Record<string, unknown>>): string {
  const header = base64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = base64Url(JSON.stringify(payload));
  const signature = createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url');

  return `${header}.${body}.${signature}`;
}

describe('P2-04 application services', () => {
  it('verifies the fixed Python-style bearer token vector', () => {
    const token = sign({
      aud: 'va-op-alpha-ts',
      exp: 4_102_444_800,
      iat: 1_704_067_200,
      iss: 'https://example.invalid/issuer',
      role: 'operator',
      sub: 'principal-1',
      tenant_id: 'tenant-a',
    });

    expect(
      verifyBearerToken(`Bearer ${token}`, {
        audience: 'va-op-alpha-ts',
        issuer: 'https://example.invalid/issuer',
        nowEpochSeconds: 1_704_067_260,
        secret,
      }),
    ).toEqual({
      principalId: 'principal-1',
      role: 'operator',
      tenantId: 'tenant-a',
    });
  });

  it('builds a byte-stable agent card fixture', () => {
    expect(
      buildAgentCard({
        agent: {
          description: 'TypeScript port',
          id: 'va-op-alpha-ts',
          name: 'IT Operations Agent',
          version: '0.0.0',
        },
        authentication: { type: 'bearer' },
        defaultInputModes: ['text/plain', 'application/json'],
        defaultOutputModes: ['application/json'],
        provider: {
          homepage: 'https://github.com/Agentic-IT-Operations-RnD/va-op-alpha-ts',
          name: 'Agentic-IT-Operations-RnD',
        },
        skills: [],
      }),
    ).toBe(
      '{"agent":{"description":"TypeScript port","id":"va-op-alpha-ts","name":"IT Operations Agent","version":"0.0.0"},"authentication":{"type":"bearer"},"defaultInputModes":["text/plain","application/json"],"defaultOutputModes":["application/json"],"provider":{"homepage":"https://github.com/Agentic-IT-Operations-RnD/va-op-alpha-ts","name":"Agentic-IT-Operations-RnD"},"skills":[]}',
    );
  });
});
