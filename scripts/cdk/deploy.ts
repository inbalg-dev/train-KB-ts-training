/**
 * scripts/cdk/deploy.ts — thin wrapper that invokes `cdk deploy` with
 * the correct context for the target environment.
 *
 * Usage:
 *   npx tsx scripts/cdk/deploy.ts --env=dev
 *   npx tsx scripts/cdk/deploy.ts --env=staging --profile=my-profile
 *   npx tsx scripts/cdk/deploy.ts --env=prod --require-approval=broadening
 */
import { spawnSync } from 'node:child_process';

function readArg(argv: readonly string[], flag: string): string | undefined {
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === flag) return argv[index + 1];
    if (token?.startsWith(`${flag}=`) === true) return token.slice(flag.length + 1);
  }
  return undefined;
}

const argv = process.argv.slice(2);
const env = readArg(argv, '--env') ?? 'dev';
const profile = readArg(argv, '--profile') ?? process.env['AWS_PROFILE'];
const requireApproval = readArg(argv, '--require-approval') ?? 'broadening';
const dryRun = argv.includes('--dry-run');

const stackName = `AgentCoreRuntime-${env}`;
const command = dryRun ? 'diff' : 'deploy';

const cdkArgs = ['cdk', command, stackName, '-c', `env=${env}`, '--require-approval', requireApproval];

if (profile !== undefined) {
  cdkArgs.push('--profile', profile);
}

if (!dryRun) {
  cdkArgs.push('--outputs-file', `.artifacts/cdk-outputs-${env}.json`);
}

console.log(`Running: npx ${cdkArgs.join(' ')}`);

const result = spawnSync('npx', cdkArgs, {
  stdio: 'inherit',
  shell: true,
  cwd: process.cwd(),
});

process.exit(result.status ?? 1);
