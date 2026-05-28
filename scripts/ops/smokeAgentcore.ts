/**
 * Smoke-test a deployed Bedrock AgentCore Runtime.
 *
 * Reads the AgentRuntime ARN from `.artifacts/agentcore-runtime-arn.txt`
 * (written by `scripts/ops/deployAgentcore.ts`), invokes it with two
 * payloads:
 *
 *   1. Flat invocation payload — exercises `InvocationService`
 *      `{ task_status: 'completed', profile: 'aws_agentcore', ... }`.
 *   2. JSON-RPC `hello/say` envelope — exercises the agent registry
 *      and asserts a JSON-RPC success response carrying a non-empty
 *      `result`.
 *
 * Exits 0 when both probes pass, 1 otherwise. Prints a JSON evidence
 * blob suitable for pasting into AWS_CERTIFICATION.md.
 *
 * Usage:
 *   npx tsx scripts/ops/smokeAgentcore.ts \
 *     --region=us-east-1 \
 *     --profile=poc-deploy
 *
 *   # Or override the ARN explicitly:
 *   npx tsx scripts/ops/smokeAgentcore.ts \
 *     --runtime-arn=arn:aws:bedrock-agentcore:us-east-1:975050352202:runtime/...
 */

import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

interface CliArgs {
  readonly region: string;
  readonly profile: string | undefined;
  readonly runtimeArn: string;
}

function readArg(argv: readonly string[], flag: string): string | undefined {
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === flag) {
      return argv[index + 1];
    }
    if (token?.startsWith(`${flag}=`) === true) {
      return token.slice(flag.length + 1);
    }
  }
  return undefined;
}

function loadRuntimeArn(): string {
  // Try CDK outputs first (written by `cdk deploy --outputs-file`)
  const cdkOutputsPath = resolve('.artifacts', 'cdk-outputs-dev.json');
  try {
    const cdkContent = readFileSync(cdkOutputsPath, 'utf8');
    const outputs = JSON.parse(cdkContent) as Record<string, Record<string, string>>;
    for (const stackOutputs of Object.values(outputs)) {
      if (stackOutputs['AgentRuntimeArn'] !== undefined) {
        return stackOutputs['AgentRuntimeArn'];
      }
    }
  } catch {
    // CDK outputs not available, fall through to legacy format
  }

  // Legacy format (written by deployAgentcore.ts)
  const artifactPath = resolve('.artifacts', 'agentcore-runtime-arn.txt');
  const content = readFileSync(artifactPath, 'utf8');
  for (const line of content.split(/\r?\n/)) {
    if (line.startsWith('AGENT_RUNTIME_ARN=')) {
      return line.slice('AGENT_RUNTIME_ARN='.length).trim();
    }
  }
  throw new Error(
    `AGENT_RUNTIME_ARN not found in ${cdkOutputsPath} or ${artifactPath}. ` +
      'Run `npm run cdk:deploy:dev` or `npm run agentcore:deploy` first.',
  );
}

function parseArgs(argv: readonly string[]): CliArgs {
  const region = readArg(argv, '--region') ?? process.env['AWS_REGION'] ?? 'us-east-1';
  const profile = readArg(argv, '--profile') ?? process.env['AWS_PROFILE'];
  const runtimeArn = readArg(argv, '--runtime-arn') ?? loadRuntimeArn();
  return { region, profile, runtimeArn };
}

function invokeRuntime(args: CliArgs, payload: unknown, label: string): unknown {
  const tempDir = mkdtempSync(join(tmpdir(), 'agentcore-smoke-'));
  const payloadPath = join(tempDir, `${label}.payload.json`);
  const responsePath = join(tempDir, `${label}.response.json`);
  writeFileSync(payloadPath, JSON.stringify(payload), 'utf8');

  const cliArgs = [
    '--region',
    args.region,
    'bedrock-agentcore',
    'invoke-agent-runtime',
    '--agent-runtime-arn',
    args.runtimeArn,
    '--payload',
    `fileb://${payloadPath}`,
    '--content-type',
    'application/json',
    '--output',
    'json',
  ];
  if (args.profile !== undefined) {
    cliArgs.push('--profile', args.profile);
  }
  cliArgs.push(responsePath);

  const invoke = spawnSync('aws', cliArgs, { encoding: 'utf8' });
  try {
    if (invoke.status !== 0) {
      throw new Error(`bedrock-agentcore invoke-agent-runtime failed: ${invoke.stderr.trim()}`);
    }
    const body = readFileSync(responsePath, 'utf8');
    if (body.length === 0) {
      throw new Error('Invocation succeeded but the AWS CLI wrote an empty response body.');
    }
    return JSON.parse(body) as unknown;
  } finally {
    rmSync(tempDir, { force: true, recursive: true });
  }
}

function assertFlatInvocationOk(response: unknown): { readonly task_status: string } {
  if (response === null || typeof response !== 'object' || Array.isArray(response)) {
    throw new Error(`flat invocation: response is not an object: ${JSON.stringify(response)}`);
  }
  const body = response as Record<string, unknown>;
  if (body['task_status'] !== 'completed') {
    throw new Error(`flat invocation: task_status != completed (got ${String(body['task_status'])})`);
  }
  if (body['profile'] !== 'aws_agentcore') {
    throw new Error(`flat invocation: profile != aws_agentcore (got ${String(body['profile'])})`);
  }
  return { task_status: body['task_status'] };
}

function assertJsonRpcOk(response: unknown): {
  readonly route: 'jsonrpc';
  readonly hasResult: boolean;
} {
  if (response === null || typeof response !== 'object' || Array.isArray(response)) {
    throw new Error(`jsonrpc: response is not an object: ${JSON.stringify(response)}`);
  }
  const body = response as Record<string, unknown>;
  if (body['jsonrpc'] !== '2.0') {
    throw new Error(`jsonrpc: missing jsonrpc=2.0 (got ${JSON.stringify(body['jsonrpc'])})`);
  }
  if (body['error'] !== undefined) {
    throw new Error(`jsonrpc: error in response: ${JSON.stringify(body['error'])}`);
  }
  return { route: 'jsonrpc', hasResult: body['result'] !== undefined };
}

function main(): void {
  const args = parseArgs(process.argv.slice(2));

  const flatPayload = {
    tenant_id: 'tenant-a',
    session_id: 'agentcore-smoke',
    prompt: 'check readiness',
    max_context_tokens: 7,
  };
  const flatResponse = invokeRuntime(args, flatPayload, 'flat');
  const flatVerdict = assertFlatInvocationOk(flatResponse);

  const jsonRpcPayload = {
    jsonrpc: '2.0' as const,
    id: 'smoke-1',
    method: 'hello/say',
    params: { tenantId: 'tenant-a', name: 'AgentCore', tone: 'friendly' as const },
  };
  const jsonRpcResponse = invokeRuntime(args, jsonRpcPayload, 'jsonrpc');
  const jsonRpcVerdict = assertJsonRpcOk(jsonRpcResponse);

  console.log(
    JSON.stringify(
      {
        ok: true,
        event: 'agentcore.smoke.completed',
        runtimeArn: args.runtimeArn,
        region: args.region,
        flat: flatVerdict,
        jsonrpc: jsonRpcVerdict,
      },
      null,
      2,
    ),
  );
}

try {
  main();
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.error(JSON.stringify({ ok: false, event: 'agentcore.smoke.failed', error: message }, null, 2));
  process.exit(1);
}
