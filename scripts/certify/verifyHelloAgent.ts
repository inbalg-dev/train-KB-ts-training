/**
 * scripts/verifyHelloAgent.ts — end-to-end verification for `hello_agent`.
 *
 * Spawns the Fastify runtime in-process with the agent registry plugged
 * in, then exercises the full A2A surface for the agent across the
 * pod's platform modules:
 *
 *   1. `GET /health`                        — runtime is alive.
 *   2. `GET /.well-known/agent.json`        — AgentCard advertises the agent's skill.
 *   3. `POST /jsonrpc` without bearer       — `@application/verifyBearerToken` rejects (401).
 *   4. `POST /jsonrpc { hello/say }` w/ JWT — `@policy/LayeredGuardrailChain` allows;
 *                                             `@ports/PiiRedactorPort` redacts the email-like
 *                                             token in `name`; `@artifacts/ArtifactScannerPipeline`
 *                                             scans the markdown; `@adapters/LocalObjectArtifactAdapter`
 *                                             stores it; LangGraph runs (plan → respond).
 *   5. `POST /jsonrpc { hello/status }`     — round-trip lookup of the same run.
 *   6. Audit chain                          — `@policy/HashChainedAuditSink` recorded both calls.
 *   7. Direct certification scenario        — golden-path assertion.
 *
 * Prints a JSON envelope and exits 0 on success, non-zero otherwise. No
 * external network calls and no LLM keys are required.
 */
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { RegexPiiRedactor } from '@adapters/index.js';
import { verifyBearerToken } from '@application/index.js';
import { HashChainedAuditSink } from '@policy/index.js';
import { createRuntimeApp } from '@runtime/index.js';

import { createAgentRegistry, HelloAgentService } from '@/agents/index.js';
import { runHelloAgentCertification } from '@/agents/hello_agent/index.js';

import { isMain } from '../lib/scriptHarness.js';

const BEARER_SECRET = 'verify-hello-agent-secret';
const BEARER_ISSUER = 'urn:va-op-alpha-ts:verify-hello-agent';
const BEARER_AUDIENCE = 'urn:va-op-alpha-ts:hello-agent';

interface VerificationReport {
  readonly health: { readonly status: 'ok' };
  readonly card: { readonly capabilities: readonly string[] };
  readonly unauthenticated: { readonly statusCode: number; readonly errorCode: number };
  readonly say: {
    readonly runId: string;
    readonly greeting: string;
    readonly nodeTrace: readonly string[];
    readonly redacted: boolean;
    readonly artifact: {
      readonly uri: string;
      readonly sha256: string;
      readonly contentType: string;
      readonly scannerStatus: string;
      readonly storedFileBytes: number;
    };
  };
  readonly status: { readonly runId: string; readonly state: string };
  readonly audit: { readonly recordCount: number; readonly chainValid: boolean };
  readonly certification: {
    readonly nodeTraceComplete: boolean;
    readonly statusMatchesRun: boolean;
    readonly greetingMentionsName: boolean;
  };
}

interface AgentCardBody {
  readonly capabilities?: readonly string[];
}

interface JsonRpcErrorPayload {
  readonly code: number;
  readonly message?: string;
}

interface JsonRpcEnvelope<TResult> {
  readonly result?: TResult;
  readonly error?: JsonRpcErrorPayload;
}

interface SayResultArtifact {
  readonly uri?: unknown;
  readonly sha256?: unknown;
  readonly contentType?: unknown;
  readonly scannerStatus?: unknown;
  readonly sizeBytes?: unknown;
}

interface SayResult {
  readonly runId?: unknown;
  readonly greeting?: unknown;
  readonly nodeTrace?: unknown;
  readonly redacted?: unknown;
  readonly artifact?: SayResultArtifact;
}

interface StatusResult {
  readonly runId?: unknown;
  readonly state?: unknown;
}

/**
 * Issues a deterministic HS256 bearer token the runtime can verify.
 *
 * @param payload - Token claims.
 * @returns Compact JWT in `header.payload.signature` form.
 */
function issueBearerToken(payload: {
  readonly tenantId: string;
  readonly principalId: string;
  readonly role: string;
  readonly nowEpochSeconds: number;
  readonly ttlSeconds: number;
}): string {
  const header = { alg: 'HS256' as const, typ: 'JWT' as const };
  const claims = {
    aud: BEARER_AUDIENCE,
    exp: payload.nowEpochSeconds + payload.ttlSeconds,
    iat: payload.nowEpochSeconds,
    iss: BEARER_ISSUER,
    role: payload.role,
    sub: payload.principalId,
    tenant_id: payload.tenantId,
  };
  const encodedHeader = Buffer.from(JSON.stringify(header), 'utf8').toString('base64url');
  const encodedPayload = Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url');
  const signature = createHmac('sha256', BEARER_SECRET)
    .update(`${encodedHeader}.${encodedPayload}`)
    .digest('base64url');
  return `${encodedHeader}.${encodedPayload}.${signature}`;
}

/**
 * Runs the full hello-agent verification loop.
 *
 * @returns Verification report payload.
 */
export async function verifyHelloAgent(): Promise<VerificationReport> {
  const auditSink = new HashChainedAuditSink();
  const piiRedactor = new RegexPiiRedactor();
  const helloAgent = new HelloAgentService({ piiRedactor });
  const registry = createAgentRegistry({ helloAgent, auditSink });
  const nowEpochSeconds = Math.floor(Date.now() / 1000);
  const app = await createRuntimeApp({
    bundleHash: 'hello-agent-verify',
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
      contracts: ['tasks/create'],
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
    const cardBody = card.json<AgentCardBody>();
    const cardCapabilities = cardBody.capabilities;
    if (!Array.isArray(cardCapabilities) || !cardCapabilities.includes('hello-greet')) {
      throw new Error(`agent card missing hello-greet capability: ${JSON.stringify(cardBody)}`);
    }

    const unauthenticated = await app.inject({
      method: 'POST',
      url: '/jsonrpc',
      headers: { 'content-type': 'application/json' },
      payload: {
        jsonrpc: '2.0',
        id: 'verify-unauth',
        method: 'hello/say',
        params: { tenantId: 'tenant-a', name: 'Anyone', tone: 'friendly' },
      },
    });
    if (unauthenticated.statusCode !== 401) {
      throw new Error(`expected 401 without bearer token, got ${unauthenticated.statusCode}`);
    }
    const unauthenticatedBody = unauthenticated.json<JsonRpcEnvelope<unknown>>();
    if (unauthenticatedBody.error?.code !== -32_001) {
      throw new Error(`expected error code -32001 without bearer token, got ${JSON.stringify(unauthenticatedBody)}`);
    }
    const unauthenticatedError = unauthenticatedBody.error;

    const bearer = `Bearer ${issueBearerToken({
      tenantId: 'tenant-a',
      principalId: 'verifier-1',
      role: 'operator',
      nowEpochSeconds,
      ttlSeconds: 600,
    })}`;
    const sayResponse = await app.inject({
      method: 'POST',
      url: '/jsonrpc',
      headers: { 'content-type': 'application/json', authorization: bearer },
      payload: {
        jsonrpc: '2.0',
        id: 'verify-1',
        method: 'hello/say',
        params: {
          tenantId: 'tenant-a',
          name: 'IT World <itworld@example.com>',
          tone: 'enthusiastic',
        },
      },
    });
    if (sayResponse.statusCode !== 200) {
      throw new Error(`hello/say returned HTTP ${sayResponse.statusCode}: ${sayResponse.body}`);
    }
    const sayEnvelope = sayResponse.json<JsonRpcEnvelope<SayResult>>();
    if (sayEnvelope.error !== undefined) {
      throw new Error(`hello/say JSON-RPC error: ${sayEnvelope.error.message ?? '(no message)'}`);
    }
    const sayResultRaw = sayEnvelope.result;
    if (
      sayResultRaw === undefined ||
      typeof sayResultRaw.runId !== 'string' ||
      typeof sayResultRaw.greeting !== 'string' ||
      !Array.isArray(sayResultRaw.nodeTrace) ||
      sayResultRaw.redacted !== true ||
      sayResultRaw.artifact === undefined
    ) {
      throw new Error(`hello/say result missing fields: ${JSON.stringify(sayEnvelope)}`);
    }
    const sayResult = {
      runId: sayResultRaw.runId,
      greeting: sayResultRaw.greeting,
      nodeTrace: sayResultRaw.nodeTrace as readonly string[],
      redacted: sayResultRaw.redacted,
      artifact: sayResultRaw.artifact,
    } as const;
    if (sayResult.greeting.includes('itworld@example.com')) {
      throw new Error(`hello/say greeting still contains raw email — PII redactor not engaged: ${sayResult.greeting}`);
    }
    if (!sayResult.greeting.includes('REDACTED_EMAIL')) {
      throw new Error(`hello/say greeting missing redaction marker: ${sayResult.greeting}`);
    }
    if (sayResult.nodeTrace.join(',') !== 'plan,respond') {
      throw new Error(`hello/say node trace unexpected: ${sayResult.nodeTrace.join(',')}`);
    }
    const artifactRaw = sayResult.artifact;
    if (
      typeof artifactRaw.uri !== 'string' ||
      typeof artifactRaw.sha256 !== 'string' ||
      typeof artifactRaw.contentType !== 'string' ||
      typeof artifactRaw.scannerStatus !== 'string' ||
      typeof artifactRaw.sizeBytes !== 'number'
    ) {
      throw new Error(`hello/say artifact metadata incomplete: ${JSON.stringify(artifactRaw)}`);
    }
    const artifact = {
      uri: artifactRaw.uri,
      sha256: artifactRaw.sha256,
      contentType: artifactRaw.contentType,
      scannerStatus: artifactRaw.scannerStatus,
      sizeBytes: artifactRaw.sizeBytes,
    } as const;
    if (artifact.scannerStatus !== 'pass') {
      throw new Error(`hello/say artifact scanner status not pass: ${artifact.scannerStatus}`);
    }
    if (!artifact.uri.startsWith('file://')) {
      throw new Error(`hello/say artifact uri unexpected: ${artifact.uri}`);
    }
    const artifactPath = artifact.uri.slice('file://'.length);
    const storedBytes = readFileSync(artifactPath);
    if (storedBytes.byteLength !== artifact.sizeBytes) {
      throw new Error(`stored artifact bytes (${storedBytes.byteLength}) ≠ reported sizeBytes (${artifact.sizeBytes})`);
    }

    const statusResponse = await app.inject({
      method: 'POST',
      url: '/jsonrpc',
      headers: { 'content-type': 'application/json', authorization: bearer },
      payload: {
        jsonrpc: '2.0',
        id: 'verify-2',
        method: 'hello/status',
        params: { runId: sayResult.runId },
      },
    });
    if (statusResponse.statusCode !== 200) {
      throw new Error(`hello/status returned HTTP ${statusResponse.statusCode}: ${statusResponse.body}`);
    }
    const statusEnvelope = statusResponse.json<JsonRpcEnvelope<StatusResult>>();
    if (statusEnvelope.error !== undefined || statusEnvelope.result?.runId !== sayResult.runId) {
      throw new Error(`hello/status round-trip failed: ${JSON.stringify(statusEnvelope)}`);
    }
    const statusResult = statusEnvelope.result;
    const statusRunId = typeof statusResult.runId === 'string' ? statusResult.runId : '';
    const statusState = typeof statusResult.state === 'string' ? statusResult.state : '';

    if (auditSink.records.length < 2) {
      throw new Error(`expected at least 2 audit records (one per dispatched call), got ${auditSink.records.length}`);
    }
    if (!auditSink.verify()) {
      throw new Error('hash-chained audit sink failed verification');
    }

    const certification = await runHelloAgentCertification();
    if (!certification.nodeTraceComplete || !certification.statusMatchesRun || !certification.greetingMentionsName) {
      throw new Error(`certification scenario failed: ${JSON.stringify(certification)}`);
    }

    const report: VerificationReport = {
      health: { status: 'ok' },
      card: { capabilities: cardCapabilities },
      unauthenticated: {
        statusCode: unauthenticated.statusCode,
        errorCode: unauthenticatedError.code,
      },
      say: {
        runId: sayResult.runId,
        greeting: sayResult.greeting,
        nodeTrace: sayResult.nodeTrace,
        redacted: sayResult.redacted,
        artifact: {
          uri: artifact.uri,
          sha256: artifact.sha256,
          contentType: artifact.contentType,
          scannerStatus: artifact.scannerStatus,
          storedFileBytes: storedBytes.byteLength,
        },
      },
      status: {
        runId: statusRunId,
        state: statusState,
      },
      audit: {
        recordCount: auditSink.records.length,
        chainValid: auditSink.verify(),
      },
      certification: {
        nodeTraceComplete: certification.nodeTraceComplete,
        statusMatchesRun: certification.statusMatchesRun,
        greetingMentionsName: certification.greetingMentionsName,
      },
    };
    console.log('# hello_agent verification');
    console.log(JSON.stringify(report, null, 2));
    return report;
  } finally {
    await app.close();
  }
}

if (isMain(import.meta.url)) {
  await verifyHelloAgent();
}
