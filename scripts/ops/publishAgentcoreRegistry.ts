/**
 * Publish the va-op-alpha-ts pod's per-agent A2A AgentCards to the
 * native AWS Bedrock AgentCore Registry.
 *
 * One registry record per registered agent (`hello_agent`,
 * `echo_agent`, `infra_validate`, …) — each card carries that one
 * agent's identity (`name`, `version`, `skills[]`, `a2a_methods`) and
 * the shared `x-va-op-alpha.agentcore` deployment metadata. The
 * registry listing therefore surfaces every agent by its own name,
 * matching the discovery model used by AgentCore's native registry.
 *
 * The script:
 *
 *   1. Resolves runtime / memory / gateway / stack identifiers. Either
 *      reads the AgentCore CLI's `deployed-state.json`
 *      (`loadDeployedResources`), or — with `--placeholder-resources` —
 *      uses placeholder ARNs that can be overridden via
 *      `--runtime-id` / `--runtime-arn` (handy before the TS pod has
 *      its own AgentCore memory / gateway).
 *   2. Enumerates registered agents from `createAgentRegistry()`.
 *   3. For each agent, builds a spec-faithful A2A v0.3.x AgentCard
 *      (`buildAgentCardForAgent`) and the matching
 *      `create-registry-record` payload (`buildRegistryRecordRequest`).
 *   4. Ensures the named registry exists (`list-registries` →
 *      `get-registry` / `create-registry`, polled until status
 *      `READY`).
 *   5. For each agent record:
 *      - Creates the registry record (or reuses an existing record
 *        with a matching SHA-256).
 *      - Submits it for approval
 *        (`submit-registry-record-for-approval`) — unless
 *        `--skip-approval` is passed.
 *      - Approves it (`update-registry-record-status APPROVED`) when
 *        `--auto-approve` is passed (default `true`), so the record
 *        lands as `APPROVED` rather than `PENDING_APPROVAL`.
 *
 * AWS calls go through `spawnSync('aws', [...])` (same pattern as
 * `scripts/ops/deployAgentcore.ts`) so the script has no
 * `@aws-sdk/*` dependency. `--aws-bin <path>` lets callers override
 * which `aws` binary is used (useful when AWS CLI v2 is not first on
 * `PATH`).
 *
 * Usage:
 *
 *   npm run agentcore:publish-registry -- \
 *     --a2a-url https://runtime.example.com/a2a \
 *     --region us-east-1 --profile poc-deploy
 *
 *   # Without a deployed-state.json yet (use the CDK runtime ARN +
 *   # placeholder memory/gateway):
 *   npx tsx scripts/ops/publishAgentcoreRegistry.ts \
 *     --profile poc-deploy --region us-east-1 \
 *     --a2a-url https://va-op-alpha-ts.example.com/a2a \
 *     --placeholder-resources \
 *     --runtime-id va_op_alpha_ts_dev-qm5gSKEsRG \
 *     --runtime-arn arn:aws:bedrock-agentcore:us-east-1:975050352202:runtime/va_op_alpha_ts_dev-qm5gSKEsRG
 *
 *   # Dry run (build cards + payloads, skip AWS calls):
 *   npm run agentcore:publish-registry:dry-run -- \
 *     --a2a-url https://runtime.example.com/a2a
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { type AgentRegistry, createAgentRegistry } from '@/agents/index.js';
import {
  type AgentCoreDeployedResources,
  type AgentCoreRegistryRecordRequest,
  type AgentRecordPayload,
  type PublishableAgentIdentity,
  asCliInput,
  buildAgentRecordPayloads,
  canonicalJson,
  DEFAULT_DEPLOYED_STATE_PATH,
  DEFAULT_REGISTRY_NAME,
  deriveAgentCoreInvocationUrl,
  extractRecordId,
  extractRegistryId,
  findNamedItem,
  loadDeployedResources,
  sha256Text,
} from '@operations/index.js';

interface CliArgs {
  readonly region: string;
  readonly profile: string | undefined;
  readonly awsBin: string;
  readonly statePath: string;
  readonly registryId: string | undefined;
  readonly registryName: string;
  readonly registryDescription: string;
  readonly a2aUrl: string;
  readonly a2aUrlSource: 'cli' | 'env' | 'derived-from-runtime-arn';
  readonly allowLocalUrl: boolean;
  readonly skipApproval: boolean;
  readonly autoApprove: boolean;
  readonly approvalReason: string;
  readonly placeholderResources: boolean;
  readonly runtimeIdOverride: string | undefined;
  readonly runtimeArnOverride: string | undefined;
  readonly deleteExistingRecords: boolean;
  readonly dryRun: boolean;
}

const POLL_INTERVAL_MS = 5_000;
const POLL_MAX_ITERATIONS = 30;
const ENV_A2A_URL = 'VA_OP_ALPHA_A2A_URL';

function parseArgs(argv: readonly string[]): CliArgs {
  const env = process.env;
  const region = readArg(argv, '--region') ?? env['AWS_REGION'] ?? 'us-east-1';
  const profile = readArg(argv, '--profile') ?? env['AWS_PROFILE'];
  const awsBin = readArg(argv, '--aws-bin') ?? env['AWS_CLI_BIN'] ?? 'aws';
  const statePath = readArg(argv, '--state-path') ?? DEFAULT_DEPLOYED_STATE_PATH;
  const registryId = readArg(argv, '--registry-id');
  const registryName = readArg(argv, '--registry-name') ?? DEFAULT_REGISTRY_NAME;
  const registryDescription = readArg(argv, '--registry-description') ?? 'va-op-alpha-ts agents (TypeScript pod)';
  const runtimeIdOverride = readArg(argv, '--runtime-id');
  const runtimeArnOverride = readArg(argv, '--runtime-arn');

  const a2aUrlFromCli = readArg(argv, '--a2a-url');
  const a2aUrlFromEnv = env[ENV_A2A_URL];
  let a2aUrl: string | undefined;
  let a2aUrlSource: CliArgs['a2aUrlSource'];
  if (a2aUrlFromCli !== undefined && a2aUrlFromCli.length > 0) {
    a2aUrl = a2aUrlFromCli;
    a2aUrlSource = 'cli';
  } else if (a2aUrlFromEnv !== undefined && a2aUrlFromEnv.length > 0) {
    a2aUrl = a2aUrlFromEnv;
    a2aUrlSource = 'env';
  } else if (runtimeArnOverride !== undefined && runtimeArnOverride.length > 0) {
    a2aUrl = deriveAgentCoreInvocationUrl(runtimeArnOverride);
    a2aUrlSource = 'derived-from-runtime-arn';
  } else {
    throw new Error(`Provide --a2a-url, set ${ENV_A2A_URL}, or pass --runtime-arn so the URL can be derived.`);
  }

  const allowLocalUrl = argv.includes('--allow-local-url');
  const skipApproval = argv.includes('--skip-approval');
  const autoApprove = !argv.includes('--no-auto-approve');
  const approvalReason = readArg(argv, '--approval-reason') ?? 'Auto-approved by publishAgentcoreRegistry.';
  const placeholderResources = argv.includes('--placeholder-resources');
  const deleteExistingRecords = argv.includes('--delete-existing-records');
  const dryRun = argv.includes('--dry-run');
  return {
    region,
    profile,
    awsBin,
    statePath,
    registryId,
    registryName,
    registryDescription,
    a2aUrl,
    a2aUrlSource,
    allowLocalUrl,
    skipApproval,
    autoApprove,
    approvalReason,
    placeholderResources,
    runtimeIdOverride,
    runtimeArnOverride,
    deleteExistingRecords,
    dryRun,
  };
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

class AwsCliError extends Error {
  public constructor(args: readonly string[], detail: string) {
    super(`aws ${args.join(' ')} failed: ${detail}`);
    this.name = 'AwsCliError';
  }
}

type JsonRecord = Readonly<Record<string, unknown>>;

function awsExec(args: CliArgs, cmdArgs: readonly string[]): JsonRecord {
  const fullArgs: string[] = ['--region', args.region, ...cmdArgs];
  if (args.profile !== undefined) {
    fullArgs.push('--profile', args.profile);
  }
  fullArgs.push('--output', 'json');
  const result = spawnSync(args.awsBin, fullArgs, {
    encoding: 'utf8',
    env: process.env,
    shell: false,
  });
  if ((result.status ?? -1) !== 0) {
    throw new AwsCliError(cmdArgs, (result.stderr || result.stdout || '').trim());
  }
  const text = result.stdout.trim();
  if (text.length === 0) {
    return {};
  }
  const parsed: unknown = JSON.parse(text);
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {};
  }
  return parsed as JsonRecord;
}

function unwrapNestedRecord(payload: JsonRecord, key: string): JsonRecord {
  const nested = payload[key];
  if (nested !== undefined && typeof nested === 'object' && nested !== null && !Array.isArray(nested)) {
    return nested as JsonRecord;
  }
  return payload;
}

function ensureRegistry(args: CliArgs): JsonRecord {
  if (args.registryId !== undefined && args.registryId.length > 0) {
    const payload = awsExec(args, ['bedrock-agentcore-control', 'get-registry', '--registry-id', args.registryId]);
    return unwrapNestedRecord(payload, 'registry');
  }

  const list = awsExec(args, ['bedrock-agentcore-control', 'list-registries']);
  const registries = Array.isArray(list['registries']) ? (list['registries'] as readonly JsonRecord[]) : [];
  const existing = findNamedItem(registries, args.registryName);
  if (existing !== undefined) {
    return existing;
  }

  const created = awsExec(args, [
    'bedrock-agentcore-control',
    'create-registry',
    '--name',
    args.registryName,
    '--description',
    args.registryDescription,
  ]);
  return unwrapNestedRecord(created, 'registry');
}

function waitForRegistryReady(args: CliArgs, registryId: string): JsonRecord {
  let lastPayload: JsonRecord = {};
  for (let iteration = 0; iteration < POLL_MAX_ITERATIONS; iteration += 1) {
    lastPayload = awsExec(args, ['bedrock-agentcore-control', 'get-registry', '--registry-id', registryId]);
    const registry = unwrapNestedRecord(lastPayload, 'registry');
    if (registry['status'] === 'READY') {
      return registry;
    }
    sleepSync(POLL_INTERVAL_MS);
  }
  throw new Error(`Registry ${registryId} did not become READY: ${JSON.stringify(lastPayload)}`);
}

function recordItems(payload: JsonRecord): readonly JsonRecord[] {
  for (const key of ['registryRecords', 'records', 'items'] as const) {
    const value = payload[key];
    if (Array.isArray(value)) {
      return value as readonly JsonRecord[];
    }
  }
  return [];
}

function createOrReuseRecord(args: CliArgs, registryId: string, request: AgentCoreRegistryRecordRequest): JsonRecord {
  const list = awsExec(args, [
    'bedrock-agentcore-control',
    'list-registry-records',
    '--registry-id',
    registryId,
    '--name',
    request.name,
    '--descriptor-type',
    request.descriptorType,
  ]);

  const existing = findNamedItem(recordItems(list), request.name);
  if (existing !== undefined) {
    const existingRecordId = extractRecordId(existing);
    const record = awsExec(args, [
      'bedrock-agentcore-control',
      'get-registry-record',
      '--registry-id',
      registryId,
      '--record-id',
      existingRecordId,
    ]);
    const descriptors = (record['descriptors'] ?? {}) as JsonRecord;
    const a2a = (descriptors['a2a'] ?? {}) as JsonRecord;
    const agentCard = (a2a['agentCard'] ?? {}) as JsonRecord;
    const inline = agentCard['inlineContent'];
    if (typeof inline === 'string' && sha256Text(inline) === request.agentCardSha256) {
      return record;
    }
    if (args.deleteExistingRecords) {
      deleteRecord(args, registryId, existingRecordId);
    }
  }

  return createRecordFromCliInput(args, registryId, request);
}

function deleteRecord(args: CliArgs, registryId: string, recordId: string): void {
  awsExec(args, [
    'bedrock-agentcore-control',
    'delete-registry-record',
    '--registry-id',
    registryId,
    '--record-id',
    recordId,
  ]);
  for (let iteration = 0; iteration < POLL_MAX_ITERATIONS; iteration += 1) {
    try {
      awsExec(args, [
        'bedrock-agentcore-control',
        'get-registry-record',
        '--registry-id',
        registryId,
        '--record-id',
        recordId,
      ]);
    } catch {
      return;
    }
    sleepSync(POLL_INTERVAL_MS);
  }
}

function createRecordFromCliInput(
  args: CliArgs,
  registryId: string,
  request: AgentCoreRegistryRecordRequest,
): JsonRecord {
  const directory = mkdtempSync(path.join(tmpdir(), 'agentcore-publish-'));
  const cliInputPath = path.join(directory, 'create-registry-record.json');
  try {
    writeFileSync(cliInputPath, canonicalJson(asCliInput(request, registryId)), { encoding: 'utf8' });
    return awsExec(args, [
      'bedrock-agentcore-control',
      'create-registry-record',
      '--cli-input-json',
      `file://${cliInputPath}`,
    ]);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

function waitForRecordOutOfCreating(args: CliArgs, registryId: string, recordId: string): JsonRecord {
  let lastPayload: JsonRecord = {};
  for (let iteration = 0; iteration < POLL_MAX_ITERATIONS; iteration += 1) {
    lastPayload = awsExec(args, [
      'bedrock-agentcore-control',
      'get-registry-record',
      '--registry-id',
      registryId,
      '--record-id',
      recordId,
    ]);
    if (lastPayload['status'] !== 'CREATING') {
      return lastPayload;
    }
    sleepSync(POLL_INTERVAL_MS);
  }
  return lastPayload;
}

function submitForApproval(args: CliArgs, registryId: string, recordId: string): JsonRecord {
  try {
    return awsExec(args, [
      'bedrock-agentcore-control',
      'submit-registry-record-for-approval',
      '--registry-id',
      registryId,
      '--record-id',
      recordId,
    ]);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      submitted: false,
      error: message,
    };
  }
}

function approveRecord(args: CliArgs, registryId: string, recordId: string): JsonRecord {
  try {
    return awsExec(args, [
      'bedrock-agentcore-control',
      'update-registry-record-status',
      '--registry-id',
      registryId,
      '--record-id',
      recordId,
      '--status',
      'APPROVED',
      '--status-reason',
      args.approvalReason,
    ]);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      approved: false,
      error: message,
    };
  }
}

function sleepSync(ms: number): void {
  const wait = spawnSync(process.execPath, ['-e', `setTimeout(() => {}, ${String(ms)});`], {
    encoding: 'utf8',
    shell: false,
  });
  if ((wait.status ?? -1) !== 0) {
    throw new Error(`sleep helper failed: ${wait.stderr.trim()}`);
  }
}

const ORCHESTRATOR_IDENTITY: PublishableAgentIdentity = Object.freeze({
  name: 'orchestrator',
  version: '0.1.0',
  skillId: 'multi-agent-orchestration',
  skillName: 'Multi-Agent Orchestration',
  skillDescription:
    'Routes message/send and message/stream across all registered agents via planning, dispatch, and evaluation.',
  a2aMethods: ['message/send', 'message/stream'],
});

function collectAgentIdentities(): readonly PublishableAgentIdentity[] {
  const registry: AgentRegistry = createAgentRegistry();
  const agentIdentities = registry.agents.map((agent) => ({
    name: agent.name,
    version: agent.version,
    skillId: agent.skill.id,
    skillName: agent.skill.name,
    skillDescription: agent.skill.description,
    a2aMethods: [...agent.methods].toSorted(),
  }));
  return [...agentIdentities, ORCHESTRATOR_IDENTITY];
}

function publishOne(args: CliArgs, registryId: string, payload: AgentRecordPayload): JsonRecord {
  const created = createOrReuseRecord(args, registryId, payload.recordRequest);
  const recordId = extractRecordId(created);
  const stabilised = waitForRecordOutOfCreating(args, registryId, recordId);

  let approval: JsonRecord | undefined;
  let approved: JsonRecord | undefined;
  if (!args.skipApproval) {
    approval = submitForApproval(args, registryId, recordId);
    if (args.autoApprove) {
      approved = approveRecord(args, registryId, recordId);
    }
  }
  return {
    agentName: payload.agent.name,
    agentVersion: payload.agent.version,
    recordId,
    recordName: payload.recordRequest.name,
    agentCardSha256: payload.recordRequest.agentCardSha256,
    record: stabilised,
    approval,
    approved,
  };
}

async function run(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const resources: AgentCoreDeployedResources = await resolveDeployedResources(args);
  const agents = collectAgentIdentities();
  const payloads = buildAgentRecordPayloads({
    a2aUrl: args.a2aUrl,
    deployedResources: resources,
    allowLocalUrl: args.allowLocalUrl,
    agents,
  });

  if (args.dryRun) {
    console.log(
      JSON.stringify({
        ok: true,
        event: 'agentcore.registry.dry-run',
        a2aUrl: args.a2aUrl,
        registryName: args.registryName,
        agents: payloads.map((payload) => ({
          agentName: payload.agent.name,
          agentVersion: payload.agent.version,
          recordName: payload.recordRequest.name,
          agentCardSha256: payload.recordRequest.agentCardSha256,
          agentCard: payload.agentCard,
        })),
      }),
    );
    return;
  }

  const registry = ensureRegistry(args);
  const registryId = extractRegistryId(registry);
  const ready = waitForRegistryReady(args, registryId);

  const published = payloads.map((payload) => publishOne(args, registryId, payload));

  console.log(
    JSON.stringify({
      ok: true,
      event: 'agentcore.registry.published',
      a2aUrl: args.a2aUrl,
      registryId,
      registryName: args.registryName,
      registry: ready,
      agents: published,
    }),
  );
}

async function resolveDeployedResources(args: CliArgs): Promise<AgentCoreDeployedResources> {
  if (args.dryRun || args.placeholderResources) {
    return buildPlaceholderResources(args);
  }
  return loadDeployedResources(args.statePath);
}

/**
 * Produces a placeholder {@link AgentCoreDeployedResources} for
 * `--dry-run` / `--placeholder-resources` mode so the card builder can
 * run without a `deployed-state.json`. `--runtime-id` / `--runtime-arn`
 * override the runtime fields with the real (CDK-deployed) values when
 * available; the other fields stay as `dry-run-placeholder` until the
 * TS pod gets its own AgentCore memory / gateway.
 */
function buildPlaceholderResources(args: CliArgs): AgentCoreDeployedResources {
  const placeholder = 'dry-run-placeholder';
  return {
    runtimeId: args.runtimeIdOverride ?? placeholder,
    runtimeArn: args.runtimeArnOverride ?? `arn:aws:bedrock-agentcore:dry-run::runtime/${placeholder}`,
    memoryId: placeholder,
    memoryArn: `arn:aws:bedrock-agentcore:dry-run::memory/${placeholder}`,
    gatewayId: placeholder,
    gatewayArn: `arn:aws:bedrock-agentcore:dry-run::gateway/${placeholder}`,
    gatewayUrl: 'https://dry-run-placeholder.example.com/mcp',
    stackName: placeholder,
  };
}

run().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(JSON.stringify({ ok: false, event: 'agentcore.registry.failed', error: message }));
  process.exit(1);
});
