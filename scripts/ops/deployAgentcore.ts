/**
 * Deploy `va-op-alpha-ts` as a Bedrock AgentCore Runtime.
 *
 * Mirrors the manual flow that produced `test_alpha_pod` (the
 * `bedrock-agentcore-` ECR repo prefix is the starter-toolkit
 * signature) but uses the underlying AWS CLI directly so we don't
 * depend on the legacy `bedrock-agentcore-starter-toolkit` Python
 * package. Outcome is identical: a new AgentCore Runtime backed by
 * an ECR image we own.
 *
 * Steps (in order):
 *   1. Resolve identity (`sts:GetCallerIdentity`) — fails fast with a
 *      clear "run aws sso login" message when SSO has expired.
 *   2. Build the TS pod (`npm run build`), producing
 *      `dist/runtime/agentcoreEntrypoint.js`.
 *   3. Ensure an ECR repository named `bedrock-agentcore-va-op-alpha-ts-<env>`
 *      exists (creates it idempotently).
 *   4. Build the Dockerfile.agentcore image, tag it
 *      `<account>.dkr.ecr.<region>.amazonaws.com/<repo>:<timestamp-tag>`,
 *      push to ECR.
 *   5. Ensure the AgentCore execution role exists (creates it
 *      idempotently with the minimum trust + inline policy).
 *   6. `bedrock-agentcore-control create-agent-runtime` (or
 *      `update-agent-runtime` when the runtime already exists).
 *   7. Persist the AgentRuntime ARN to `.artifacts/agentcore-runtime-arn.txt`
 *      and print a JSON evidence blob to stdout.
 *
 * Usage:
 *   npx tsx scripts/ops/deployAgentcore.ts \
 *     --env=dev --region=us-east-1 \
 *     --profile=poc-deploy
 *
 * Honors `--dry-run` to print the deployment plan without making any
 * AWS calls — same output as `npm run agentcore:plan`.
 *
 * Recovery model: the script has NO in-process retries. Every step is
 * idempotent (existing ECR repo, existing IAM role, existing
 * AgentCore Runtime are all detected and reused), so the documented
 * recovery for a transient network failure is to re-run the same
 * command (optionally with `--skip-build` once the bundle is fresh).
 */

import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

interface CliArgs {
  readonly env: string;
  readonly region: string;
  readonly profile: string | undefined;
  readonly resourcePrefix: string;
  readonly runtimeName: string;
  readonly repositoryName: string;
  readonly executionRoleName: string;
  readonly skipBuild: boolean;
  readonly dryRun: boolean;
}

interface DeploymentPlan {
  readonly env: string;
  readonly region: string;
  readonly resourcePrefix: string;
  readonly runtimeName: string;
  readonly repositoryName: string;
  readonly executionRoleName: string;
  readonly dockerfile: string;
  readonly entrypointModule: string;
  readonly steps: readonly string[];
  readonly outputs: readonly string[];
}

function parseArgs(argv: readonly string[]): CliArgs {
  const env = readArg(argv, '--env') ?? 'dev';
  const region = readArg(argv, '--region') ?? process.env['AWS_REGION'] ?? 'us-east-1';
  const profile = readArg(argv, '--profile') ?? process.env['AWS_PROFILE'];
  const resourcePrefix = readArg(argv, '--resource-prefix') ?? 'va-op-alpha-ts';
  const runtimeName = (readArg(argv, '--runtime-name') ?? `${resourcePrefix}_${env}`).replaceAll('-', '_');
  const repositoryName = readArg(argv, '--repository-name') ?? `bedrock-agentcore-${resourcePrefix}-${env}`;
  const executionRoleName =
    readArg(argv, '--execution-role-name') ?? `BedrockAgentCoreExecutionRole-${resourcePrefix}-${env}`;
  const skipBuild = argv.includes('--skip-build');
  const dryRun = argv.includes('--dry-run');
  return {
    env,
    region,
    profile,
    resourcePrefix,
    runtimeName,
    repositoryName,
    executionRoleName,
    skipBuild,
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

function buildPlan(args: CliArgs): DeploymentPlan {
  return {
    env: args.env,
    region: args.region,
    resourcePrefix: args.resourcePrefix,
    runtimeName: args.runtimeName,
    repositoryName: args.repositoryName,
    executionRoleName: args.executionRoleName,
    dockerfile: 'Dockerfile.agentcore',
    entrypointModule: 'dist/runtime/agentcoreEntrypoint.js',
    steps: [
      'sts:GetCallerIdentity (verify SSO)',
      'npm run build',
      'ecr:DescribeRepositories | ecr:CreateRepository (idempotent)',
      'docker build -f Dockerfile.agentcore + docker push <ECR-URI>',
      'iam:GetRole | iam:CreateRole + AttachRolePolicy (idempotent)',
      'bedrock-agentcore-control create-agent-runtime | update-agent-runtime',
      'persist AgentRuntime ARN to .artifacts/agentcore-runtime-arn.txt',
    ],
    outputs: [
      'AGENT_RUNTIME_ARN',
      `IMAGE_URI=<account>.dkr.ecr.${args.region}.amazonaws.com/${args.repositoryName}:<tag>`,
      `EXECUTION_ROLE_ARN=arn:aws:iam::<account>:role/${args.executionRoleName}`,
    ],
  };
}

interface ExecResult {
  readonly status: number;
  readonly stdout: string;
  readonly stderr: string;
}

function runCommand(
  command: string,
  args: readonly string[],
  options: { readonly env?: NodeJS.ProcessEnv } = {},
): ExecResult {
  const result = spawnSync(command, [...args], {
    encoding: 'utf8',
    env: options.env ?? process.env,
    shell: false,
  });
  return {
    status: result.status ?? -1,
    stdout: result.stdout,
    stderr: result.stderr,
  };
}

function awsExec(
  args: readonly string[],
  options: { readonly region: string; readonly profile?: string | undefined },
  expectJson: boolean,
): unknown {
  const fullArgs: string[] = ['--region', options.region, ...args];
  if (options.profile !== undefined) {
    fullArgs.push('--profile', options.profile);
  }
  if (expectJson) {
    fullArgs.push('--output', 'json');
  }
  const result = runCommand('aws', fullArgs);
  if (result.status !== 0) {
    throw new AwsCliError(args, result.stderr.trim() || result.stdout.trim());
  }
  if (!expectJson) {
    return result.stdout;
  }
  const text = result.stdout.trim();
  if (text.length === 0) {
    return undefined;
  }
  return JSON.parse(text) as unknown;
}

class AwsCliError extends Error {
  public constructor(args: readonly string[], detail: string) {
    super(`aws ${args.join(' ')} failed: ${detail}`);
    this.name = 'AwsCliError';
  }
}

interface CallerIdentity {
  readonly Account: string;
  readonly Arn: string;
}

function resolveCallerIdentity(args: CliArgs): CallerIdentity {
  const identity = awsExec(['sts', 'get-caller-identity'], args, true) as
    | { Account?: string; Arn?: string }
    | undefined;
  if (identity?.Account === undefined || identity.Arn === undefined) {
    throw new Error(
      'sts:GetCallerIdentity returned no Account/Arn. Run `aws sso login --profile <profile>` and retry.',
    );
  }
  return { Account: identity.Account, Arn: identity.Arn };
}

function ensureEcrRepository(args: CliArgs): void {
  try {
    awsExec(['ecr', 'describe-repositories', '--repository-names', args.repositoryName], args, true);
    return;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!message.includes('RepositoryNotFoundException')) {
      throw error;
    }
  }
  awsExec(
    [
      'ecr',
      'create-repository',
      '--repository-name',
      args.repositoryName,
      '--image-scanning-configuration',
      'scanOnPush=true',
      '--encryption-configuration',
      'encryptionType=AES256',
    ],
    args,
    true,
  );
}

function ecrLogin(args: CliArgs, account: string): void {
  const registry = `${account}.dkr.ecr.${args.region}.amazonaws.com`;
  const passwordResult = runCommand('aws', [
    '--region',
    args.region,
    ...(args.profile === undefined ? [] : ['--profile', args.profile]),
    'ecr',
    'get-login-password',
  ]);
  if (passwordResult.status !== 0) {
    throw new AwsCliError(['ecr', 'get-login-password'], passwordResult.stderr.trim());
  }
  const dockerLogin = spawnSync('docker', ['login', '--username', 'AWS', '--password-stdin', registry], {
    encoding: 'utf8',
    input: passwordResult.stdout,
  });
  if (dockerLogin.status !== 0) {
    throw new Error(`docker login failed: ${dockerLogin.stderr.trim()}`);
  }
}

function buildAndPushImage(args: CliArgs, account: string, tag: string): string {
  const registry = `${account}.dkr.ecr.${args.region}.amazonaws.com`;
  const imageUri = `${registry}/${args.repositoryName}:${tag}`;
  const build = spawnSync(
    'docker',
    ['buildx', 'build', '--platform', 'linux/arm64', '-f', 'Dockerfile.agentcore', '-t', imageUri, '--load', '.'],
    { stdio: 'inherit' },
  );
  if (build.status !== 0) {
    throw new Error(`docker build failed (exit ${String(build.status ?? -1)})`);
  }
  const push = spawnSync('docker', ['push', imageUri], { stdio: 'inherit' });
  if (push.status !== 0) {
    throw new Error(
      `docker push failed (exit ${String(push.status ?? -1)}). The script is idempotent — re-run \`npm run agentcore:deploy -- --skip-build\` to retry.`,
    );
  }
  return imageUri;
}

const TRUST_POLICY = JSON.stringify({
  Version: '2012-10-17',
  Statement: [
    {
      Effect: 'Allow',
      Principal: { Service: 'bedrock-agentcore.amazonaws.com' },
      Action: 'sts:AssumeRole',
    },
  ],
});

function ensureExecutionRole(args: CliArgs, account: string): string {
  const roleArn = `arn:aws:iam::${account}:role/${args.executionRoleName}`;
  try {
    awsExec(['iam', 'get-role', '--role-name', args.executionRoleName], args, true);
    return roleArn;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!message.includes('NoSuchEntity')) {
      throw error;
    }
  }
  awsExec(
    [
      'iam',
      'create-role',
      '--role-name',
      args.executionRoleName,
      '--assume-role-policy-document',
      TRUST_POLICY,
      '--description',
      `Bedrock AgentCore execution role for ${args.resourcePrefix}-${args.env}`,
    ],
    args,
    true,
  );
  const inlinePolicy = JSON.stringify({
    Version: '2012-10-17',
    Statement: [
      {
        Effect: 'Allow',
        Action: [
          'ecr:GetAuthorizationToken',
          'ecr:BatchCheckLayerAvailability',
          'ecr:GetDownloadUrlForLayer',
          'ecr:BatchGetImage',
          'logs:CreateLogGroup',
          'logs:CreateLogStream',
          'logs:PutLogEvents',
          'logs:DescribeLogStreams',
          'bedrock:InvokeModel',
          'bedrock:InvokeModelWithResponseStream',
          's3:PutObject',
          's3:GetObject',
          's3:ListBucket',
        ],
        Resource: '*',
      },
    ],
  });
  awsExec(
    [
      'iam',
      'put-role-policy',
      '--role-name',
      args.executionRoleName,
      '--policy-name',
      `${args.executionRoleName}-inline`,
      '--policy-document',
      inlinePolicy,
    ],
    args,
    true,
  );
  return roleArn;
}

interface ExistingRuntime {
  readonly agentRuntimeArn: string;
  readonly agentRuntimeId: string;
}

function findExistingRuntime(args: CliArgs): ExistingRuntime | undefined {
  const list = awsExec(['bedrock-agentcore-control', 'list-agent-runtimes'], args, true) as
    | {
        agentRuntimes?: readonly {
          readonly agentRuntimeName?: string;
          readonly agentRuntimeArn?: string;
          readonly agentRuntimeId?: string;
        }[];
      }
    | undefined;
  const match = list?.agentRuntimes?.find((entry) => entry.agentRuntimeName === args.runtimeName);
  if (match?.agentRuntimeArn === undefined || match.agentRuntimeId === undefined) {
    return undefined;
  }
  return { agentRuntimeArn: match.agentRuntimeArn, agentRuntimeId: match.agentRuntimeId };
}

function createOrUpdateRuntime(
  args: CliArgs,
  imageUri: string,
  roleArn: string,
  existing: ExistingRuntime | undefined,
): { readonly arn: string; readonly id: string; readonly action: 'create' | 'update' } {
  const containerArtifact = JSON.stringify({ containerConfiguration: { containerUri: imageUri } });
  const networkConfig = JSON.stringify({ networkMode: 'PUBLIC' });
  if (existing === undefined) {
    const created = awsExec(
      [
        'bedrock-agentcore-control',
        'create-agent-runtime',
        '--agent-runtime-name',
        args.runtimeName,
        '--agent-runtime-artifact',
        containerArtifact,
        '--role-arn',
        roleArn,
        '--network-configuration',
        networkConfig,
      ],
      args,
      true,
    ) as { agentRuntimeArn?: string; agentRuntimeId?: string };
    if (created.agentRuntimeArn === undefined || created.agentRuntimeId === undefined) {
      throw new Error('CreateAgentRuntime returned no ARN/ID');
    }
    return { arn: created.agentRuntimeArn, id: created.agentRuntimeId, action: 'create' };
  }
  const updated = awsExec(
    [
      'bedrock-agentcore-control',
      'update-agent-runtime',
      '--agent-runtime-id',
      existing.agentRuntimeId,
      '--agent-runtime-artifact',
      containerArtifact,
      '--role-arn',
      roleArn,
      '--network-configuration',
      networkConfig,
    ],
    args,
    true,
  ) as { agentRuntimeArn?: string; agentRuntimeId?: string };
  return {
    arn: updated.agentRuntimeArn ?? existing.agentRuntimeArn,
    id: updated.agentRuntimeId ?? existing.agentRuntimeId,
    action: 'update',
  };
}

function persistArtifact(arn: string, imageUri: string, action: string): void {
  const artifactPath = resolve('.artifacts', 'agentcore-runtime-arn.txt');
  mkdirSync(dirname(artifactPath), { recursive: true });
  writeFileSync(
    artifactPath,
    [`AGENT_RUNTIME_ARN=${arn}`, `IMAGE_URI=${imageUri}`, `ACTION=${action}`].join('\n'),
    'utf8',
  );
}

function buildImageTag(): string {
  const now = new Date();
  const pad = (value: number, width = 2): string => value.toString().padStart(width, '0');
  return [
    now.getUTCFullYear(),
    pad(now.getUTCMonth() + 1),
    pad(now.getUTCDate()),
    '-',
    pad(now.getUTCHours()),
    pad(now.getUTCMinutes()),
    pad(now.getUTCSeconds()),
    '-',
    pad(now.getUTCMilliseconds(), 3),
  ].join('');
}

function main(): void {
  const args = parseArgs(process.argv.slice(2));
  const plan = buildPlan(args);

  if (args.dryRun) {
    console.log(JSON.stringify(plan, null, 2));
    return;
  }

  console.log(JSON.stringify({ event: 'agentcore.deploy.starting', plan }));

  const identity = resolveCallerIdentity(args);
  console.log(JSON.stringify({ event: 'agentcore.deploy.identity', ...identity }));

  if (!args.skipBuild) {
    const build = spawnSync('npm', ['run', 'build'], { stdio: 'inherit', shell: true });
    if (build.status !== 0) {
      throw new Error(`npm run build failed (exit ${String(build.status ?? -1)})`);
    }
  }

  ensureEcrRepository(args);
  ecrLogin(args, identity.Account);
  const tag = buildImageTag();
  const imageUri = buildAndPushImage(args, identity.Account, tag);
  console.log(JSON.stringify({ event: 'agentcore.deploy.image', imageUri }));

  const roleArn = ensureExecutionRole(args, identity.Account);
  console.log(JSON.stringify({ event: 'agentcore.deploy.role', roleArn }));

  const existing = findExistingRuntime(args);
  const runtime = createOrUpdateRuntime(args, imageUri, roleArn, existing);
  console.log(JSON.stringify({ event: 'agentcore.deploy.runtime', ...runtime }));

  persistArtifact(runtime.arn, imageUri, runtime.action);
  console.log(
    JSON.stringify({
      ok: true,
      event: 'agentcore.deploy.completed',
      runtimeName: args.runtimeName,
      agentRuntimeArn: runtime.arn,
      imageUri,
      action: runtime.action,
      consoleUrl: `https://${args.region}.console.aws.amazon.com/bedrock-agentcore/agents/${runtime.id}`,
    }),
  );
}

try {
  main();
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.error(JSON.stringify({ ok: false, event: 'agentcore.deploy.failed', error: message }));
  process.exit(1);
}
