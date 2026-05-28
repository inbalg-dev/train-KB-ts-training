/**
 * Quick connectivity check for the infra_validate agent's external surfaces:
 * SeaweedFS (S3) and PostgreSQL.
 *
 * Usage: npx tsx scripts/ops/checkInfraConnectivity.ts
 */
import { CreateBucketCommand, S3Client } from '@aws-sdk/client-s3';

import { S3AuditTool } from '../../src/agents/infra_validate/tools/s3AuditTool.js';
import { PostgresSessionTool } from '../../src/agents/infra_validate/tools/postgresSessionTool.js';
import { InfraValidateAgentService } from '../../src/agents/infra_validate/application.js';
import { S3_BUCKET } from '../../src/agents/infra_validate/constants.js';

const S3_ENDPOINT = process.env['SEAWEEDFS_S3_ENDPOINT'] ?? 'http://localhost:18333';
const PG_HOST = process.env['PG_HOST'] ?? 'localhost';
const PG_PORT = Number(process.env['PG_PORT'] ?? 15432);

async function ensureBucket(endpoint: string, bucket: string): Promise<void> {
  const client = new S3Client({
    endpoint,
    region: 'us-east-1',
    forcePathStyle: true,
    credentials: { accessKeyId: 'any', secretAccessKey: 'any' },
  });
  try {
    await client.send(new CreateBucketCommand({ Bucket: bucket }));
    console.log(`  ✓ Created S3 bucket "${bucket}"`);
  } catch (err: unknown) {
    const code = (err as { name?: string }).name;
    if (code === 'BucketAlreadyExists' || code === 'BucketAlreadyOwnedByYou') {
      console.log(`  ✓ S3 bucket "${bucket}" already exists`);
    } else {
      throw err;
    }
  }
}

async function checkS3(endpoint: string): Promise<boolean> {
  console.log('\n── S3 / SeaweedFS ──');
  console.log(`  Endpoint: ${endpoint}`);
  try {
    await ensureBucket(endpoint, S3_BUCKET);
    const tool = new S3AuditTool({
      endpoint,
      bucket: S3_BUCKET,
      forcePathStyle: true,
    });
    const key = await tool.writeAuditLog('connectivity-check', 'ping', 'pong');
    console.log(`  ✓ Wrote audit log: ${key}`);
    return true;
  } catch (err) {
    console.error(`  ✗ S3 FAILED:`, err);
    return false;
  }
}

async function checkPg(host: string): Promise<boolean> {
  console.log('\n── PostgreSQL ──');
  console.log(`  Host: ${host}:${PG_PORT}`);
  const tool = new PostgresSessionTool({ host, port: PG_PORT });
  try {
    await tool.ensureTable();
    console.log('  ✓ Table ensured (infra_validate_sessions)');

    await tool.persistSession('connectivity-check', 'abc123', 'ok', false);
    console.log('  ✓ Wrote session record');

    const last = await tool.getLastExecution();
    console.log(`  ✓ Last execution: session_id=${last?.session_id}, at=${String(last?.executed_at)}`);
    return true;
  } catch (err) {
    console.error(`  ✗ PostgreSQL FAILED:`, err);
    return false;
  } finally {
    await tool.close();
  }
}

async function checkFullLifecycle(s3Endpoint: string, pgHost: string): Promise<boolean> {
  console.log('\n── Full Agent Lifecycle (real tools) ──');
  const s3Audit = new S3AuditTool({ endpoint: s3Endpoint, forcePathStyle: true });
  const postgresSession = new PostgresSessionTool({ host: pgHost, port: PG_PORT });
  try {
    const service = new InfraValidateAgentService({ s3Audit, postgresSession });
    const run = await service.start({ tenantId: 'connectivity-test', input: 'hello from check script' });
    console.log(`  ✓ Run completed: ${run.runId}`);
    console.log(`    state:     ${run.state}`);
    console.log(`    nodeTrace: ${run.nodeTrace.join(' → ')}`);
    console.log(`    auditKey:  ${run.auditKey}`);
    console.log(`    output:    ${run.output}`);

    const status = await service.status({});
    console.log(`  ✓ Status: healthy=${status.healthy}, lastSession=${status.lastExecution?.sessionId}`);
    return true;
  } catch (err) {
    console.error(`  ✗ Lifecycle FAILED:`, err);
    return false;
  } finally {
    await postgresSession.close();
  }
}

async function main(): Promise<void> {
  console.log('=== infra_validate connectivity check ===');

  const s3Ok = await checkS3(S3_ENDPOINT);
  const pgOk = await checkPg(PG_HOST);

  let lifecycleOk = false;
  if (s3Ok && pgOk) {
    lifecycleOk = await checkFullLifecycle(S3_ENDPOINT, PG_HOST);
  } else {
    console.log('\n── Skipping full lifecycle (prerequisite failed) ──');
  }

  console.log('\n=== Summary ===');
  console.log(`  S3 (SeaweedFS):    ${s3Ok ? '✓ CONNECTED' : '✗ FAILED'}`);
  console.log(`  PostgreSQL:        ${pgOk ? '✓ CONNECTED' : '✗ FAILED'}`);
  console.log(`  Full lifecycle:    ${lifecycleOk ? '✓ PASSED' : '✗ SKIPPED/FAILED'}`);

  process.exit(s3Ok && pgOk && lifecycleOk ? 0 : 1);
}

void main();
