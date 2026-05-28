/**
 * scripts/smokeDevServer.ts — live-server parity smoke.
 *
 * Companion to `src/server.ts`. Issues a real HTTP `hello/say` JSON-RPC
 * call against the running runtime (default `http://127.0.0.1:8080`)
 * to prove the default entrypoint actually dispatches agent methods
 * — the TypeScript counterpart to running Python's
 * `uvicorn va_op_alpha.runtime.app:create_app` and curling `/a2a`.
 *
 * Usage:
 *
 *   npm run dev                  # in one shell
 *   npm run smoke:dev-server     # in another
 *
 * Environment:
 *
 *   VA_OP_BASE_URL         Base URL of the runtime. Default
 *                          `http://127.0.0.1:8080`.
 *   VA_OP_BEARER_SECRET    Same secret `src/server.ts` reads. Default
 *                          `local-dev-secret-do-not-use-in-prod`.
 *   VA_OP_BEARER_ISSUER    Default `urn:va-op-alpha-ts:local`.
 *   VA_OP_BEARER_AUDIENCE  Default `urn:va-op-alpha-ts:pod`.
 *   VA_OP_REQUIRE_AUTH     `'false'` to skip the bearer header (matches
 *                          the server-side flag).
 *
 * Exits 0 on success, non-zero on any failure.
 */
import { createHmac } from 'node:crypto';

import { isMain } from '../lib/scriptHarness.js';

const defaultBaseUrl = 'http://127.0.0.1:8080';
const defaultIssuer = 'urn:va-op-alpha-ts:local';
const defaultAudience = 'urn:va-op-alpha-ts:pod';
const defaultLocalSecret = 'local-dev-secret-do-not-use-in-prod';

interface SmokeReport {
  readonly baseUrl: string;
  readonly health: unknown;
  readonly say: unknown;
  readonly status: unknown;
}

function readEnv(name: string, fallback: string): string {
  return process.env[name] ?? fallback;
}

function issueBearer(secret: string, issuer: string, audience: string): string {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'HS256' as const, typ: 'JWT' as const };
  const claims = {
    aud: audience,
    exp: now + 600,
    iat: now,
    iss: issuer,
    role: 'operator',
    sub: 'smoke-dev-server',
    tenant_id: 'tenant-a',
  };
  const encodedHeader = Buffer.from(JSON.stringify(header), 'utf8').toString('base64url');
  const encodedPayload = Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url');
  const signature = createHmac('sha256', secret).update(`${encodedHeader}.${encodedPayload}`).digest('base64url');
  return `${encodedHeader}.${encodedPayload}.${signature}`;
}

async function postJsonRpc(
  baseUrl: string,
  headers: Record<string, string>,
  body: unknown,
): Promise<{ readonly status: number; readonly body: unknown }> {
  const response = await fetch(`${baseUrl}/jsonrpc`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  let parsed: unknown;
  try {
    parsed = text.length > 0 ? JSON.parse(text) : undefined;
  } catch {
    parsed = text;
  }
  return { status: response.status, body: parsed };
}

/**
 * Issues the live-server smoke calls and returns a structured report.
 *
 * @returns Smoke report payload.
 */
export async function runDevServerSmoke(): Promise<SmokeReport> {
  const baseUrl = readEnv('VA_OP_BASE_URL', defaultBaseUrl);
  const requireAuth = readEnv('VA_OP_REQUIRE_AUTH', 'true').toLowerCase() !== 'false';
  const secret = readEnv('VA_OP_BEARER_SECRET', defaultLocalSecret);
  const issuer = readEnv('VA_OP_BEARER_ISSUER', defaultIssuer);
  const audience = readEnv('VA_OP_BEARER_AUDIENCE', defaultAudience);
  const headers: Record<string, string> = requireAuth
    ? { authorization: `Bearer ${issueBearer(secret, issuer, audience)}` }
    : {};

  const healthResponse = await fetch(`${baseUrl}/health`);
  if (!healthResponse.ok) {
    throw new Error(`health returned ${healthResponse.status}`);
  }
  const health: unknown = await healthResponse.json();

  const sayResult = await postJsonRpc(baseUrl, headers, {
    jsonrpc: '2.0',
    id: 'smoke-say',
    method: 'hello/say',
    params: { tenantId: 'tenant-a', name: 'Smoke Tester', tone: 'friendly' },
  });
  if (sayResult.status !== 200) {
    throw new Error(`hello/say HTTP ${sayResult.status}: ${JSON.stringify(sayResult.body)}`);
  }
  const sayEnvelope = sayResult.body as { result?: { runId?: string }; error?: unknown };
  if (sayEnvelope.error !== undefined) {
    throw new Error(`hello/say JSON-RPC error: ${JSON.stringify(sayEnvelope.error)}`);
  }
  const runId = sayEnvelope.result?.runId;
  if (typeof runId !== 'string' || runId.length === 0) {
    throw new Error(`hello/say missing runId: ${JSON.stringify(sayEnvelope)}`);
  }

  const statusResult = await postJsonRpc(baseUrl, headers, {
    jsonrpc: '2.0',
    id: 'smoke-status',
    method: 'hello/status',
    params: { runId },
  });
  if (statusResult.status !== 200) {
    throw new Error(`hello/status HTTP ${statusResult.status}: ${JSON.stringify(statusResult.body)}`);
  }

  const report: SmokeReport = {
    baseUrl,
    health,
    say: sayEnvelope.result,
    status: (statusResult.body as { result?: unknown }).result,
  };
  console.log('# dev-server smoke');
  console.log(JSON.stringify(report, null, 2));
  return report;
}

if (isMain(import.meta.url)) {
  await runDevServerSmoke();
}
