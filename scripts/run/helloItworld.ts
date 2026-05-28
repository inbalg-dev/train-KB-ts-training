/**
 * scripts/helloItworld.ts — 60-second walkthrough.
 *
 * Spawns the Fastify runtime in-process **with the pod-wide agent
 * registry plugged in** (same wiring as `src/server.ts`), issues an
 * authenticated `hello/say` JSON-RPC call, then re-reads the run with
 * `hello/status`. Mirrors the README's HelloITWorld claim that the
 * default entrypoint serves agents end-to-end.
 *
 * Exits 0 on success and returns the canonical `{ message:
 * 'hello-itworld' }` marker consumed by
 * `tests/unit/certificationScripts.test.ts`.
 */
import { createHmac } from 'node:crypto';

import { RegexPiiRedactor } from '@adapters/index.js';
import { verifyBearerToken } from '@application/index.js';
import { HashChainedAuditSink } from '@policy/index.js';
import { createRuntimeApp } from '@runtime/index.js';

import { createAgentRegistry, HelloAgentService } from '@/agents/index.js';

import { isMain } from '../lib/scriptHarness.js';

const BEARER_SECRET = 'hello-itworld-local-secret';
const BEARER_ISSUER = 'urn:va-op-alpha-ts:hello-itworld';
const BEARER_AUDIENCE = 'urn:va-op-alpha-ts:pod';

interface JsonRpcErrorPayload {
  readonly code: number;
  readonly message?: string;
}

interface JsonRpcEnvelope<TResult> {
  readonly result?: TResult;
  readonly error?: JsonRpcErrorPayload;
}

interface SayResult {
  readonly runId?: unknown;
}

interface StatusResult {
  readonly runId?: unknown;
}

function issueBearerToken(nowEpochSeconds: number): string {
  const header = { alg: 'HS256' as const, typ: 'JWT' as const };
  const claims = {
    aud: BEARER_AUDIENCE,
    exp: nowEpochSeconds + 600,
    iat: nowEpochSeconds,
    iss: BEARER_ISSUER,
    role: 'operator',
    sub: 'hello-itworld-runner',
    tenant_id: 'tenant-a',
  };
  const encodedHeader = Buffer.from(JSON.stringify(header), 'utf8').toString('base64url');
  const encodedPayload = Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url');
  const signature = createHmac('sha256', BEARER_SECRET)
    .update(`${encodedHeader}.${encodedPayload}`)
    .digest('base64url');
  return `${encodedHeader}.${encodedPayload}.${signature}`;
}

/**
 * Runs the HelloITWorld smoke walkthrough end-to-end.
 *
 * @returns A short success marker used by the script contract tests.
 */
export async function runHelloItworld(): Promise<{ readonly message: 'hello-itworld' }> {
  const auditSink = new HashChainedAuditSink();
  const piiRedactor = new RegexPiiRedactor();
  const helloAgent = new HelloAgentService({ piiRedactor });
  const registry = createAgentRegistry({ helloAgent, auditSink });
  const nowEpochSeconds = Math.floor(Date.now() / 1000);

  const app = await createRuntimeApp({
    bundleHash: 'helloitworld-fixture',
    runtimeReady: true,
    agentRegistry: registry,
    bearerAuthenticator: (authorization) => {
      const verified = verifyBearerToken(authorization ?? '', {
        audience: BEARER_AUDIENCE,
        issuer: BEARER_ISSUER,
        nowEpochSeconds,
        secret: BEARER_SECRET,
      });
      return {
        id: verified.principalId,
        tenantId: verified.tenantId,
        roles: [verified.role],
      };
    },
    agentCard: {
      authentication: { type: 'bearer' },
      capabilities: [...registry.capabilities],
      contracts: ['tasks/create', 'tasks/get', 'tasks/cancel'],
      skills: registry.skills,
    },
  });

  try {
    const health = await app.inject({ method: 'GET', url: '/health' });
    if (health.statusCode !== 200) {
      throw new Error(`health probe returned ${health.statusCode}`);
    }
    const card = await app.inject({ method: 'GET', url: '/.well-known/agent.json' });
    if (card.statusCode !== 200) {
      throw new Error(`agent card returned ${card.statusCode}`);
    }
    const bearer = `Bearer ${issueBearerToken(nowEpochSeconds)}`;
    const sayResponse = await app.inject({
      method: 'POST',
      url: '/jsonrpc',
      headers: { 'content-type': 'application/json', authorization: bearer },
      payload: {
        jsonrpc: '2.0',
        id: 'hello-itworld-say',
        method: 'hello/say',
        params: { tenantId: 'tenant-a', name: 'IT World', tone: 'enthusiastic' },
      },
    });
    if (sayResponse.statusCode !== 200) {
      throw new Error(`hello/say returned HTTP ${sayResponse.statusCode}: ${sayResponse.body}`);
    }
    const sayEnvelope = sayResponse.json<JsonRpcEnvelope<SayResult>>();
    if (sayEnvelope.error !== undefined) {
      throw new Error(`hello/say JSON-RPC error: ${sayEnvelope.error.message ?? '(no message)'}`);
    }
    const runIdRaw = sayEnvelope.result?.runId;
    if (typeof runIdRaw !== 'string' || runIdRaw.length === 0) {
      throw new Error(`hello/say result missing runId: ${JSON.stringify(sayEnvelope)}`);
    }
    const runId = runIdRaw;
    const statusResponse = await app.inject({
      method: 'POST',
      url: '/jsonrpc',
      headers: { 'content-type': 'application/json', authorization: bearer },
      payload: {
        jsonrpc: '2.0',
        id: 'hello-itworld-status',
        method: 'hello/status',
        params: { runId },
      },
    });
    if (statusResponse.statusCode !== 200) {
      throw new Error(`hello/status returned HTTP ${statusResponse.statusCode}: ${statusResponse.body}`);
    }
    const statusEnvelope = statusResponse.json<JsonRpcEnvelope<StatusResult>>();
    if (statusEnvelope.error !== undefined || statusEnvelope.result?.runId !== runId) {
      throw new Error(`hello/status round-trip failed: ${JSON.stringify(statusEnvelope)}`);
    }

    console.log('# HelloITWorld walkthrough');
    console.log(
      JSON.stringify(
        {
          health: health.json<unknown>(),
          card: card.json<unknown>(),
          say: sayEnvelope.result,
          status: statusEnvelope.result,
        },
        null,
        2,
      ),
    );
    return { message: 'hello-itworld' };
  } finally {
    await app.close();
  }
}

if (isMain(import.meta.url)) {
  await runHelloItworld();
}
