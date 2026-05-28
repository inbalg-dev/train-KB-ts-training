/**
 * Unit tests for the `infra_validate` agent.
 *
 * Verifies the deterministic LangGraph compiles, both nodes execute,
 * and the dispatcher surface (`infra-validate/start` →
 * `infra-validate/status`) round-trips through the in-memory stubs.
 */
import { describe, expect, it } from 'vitest';

import { InfraValidateAgentService, InMemoryS3AuditStub, InMemoryPostgresSessionStub } from '../application.js';
import { runInfraValidateCertification } from '../certification.js';
import { AGENT_NAME, AGENT_VERSION } from '../constants.js';

function createTestService() {
  const s3Audit = new InMemoryS3AuditStub();
  const postgresSession = new InMemoryPostgresSessionStub();
  const service = new InfraValidateAgentService({ s3Audit, postgresSession });
  return { service, s3Audit, postgresSession };
}

describe('InfraValidateAgentService', () => {
  it('runs the LangGraph and persists the run for status lookups', async () => {
    const { service } = createTestService();

    const run = await service.start({ tenantId: 'tenant-a', input: 'hello-infra' });

    expect(run.agentName).toBe(AGENT_NAME);
    expect(run.agentVersion).toBe(AGENT_VERSION);
    expect(run.state).toBe('completed');
    expect(run.nodeTrace).toEqual(['validate', 'persist']);
    expect(run.output).toContain('validated at');
    expect(run.inputHash).toHaveLength(64);
    expect(run.auditKey).toContain('infra_validate');

    const lookup = await service.status({ runId: run.runId });
    expect(lookup.run?.runId).toBe(run.runId);
    expect(lookup.run?.output).toBe(run.output);
  });

  it('writes an S3 audit log entry during the lifecycle', async () => {
    const { service, s3Audit } = createTestService();

    await service.start({ tenantId: 'tenant-a', input: 'test-input' });

    expect(s3Audit.entries).toHaveLength(1);
    expect(s3Audit.entries[0]!.inputText).toBe('test-input');
    expect(s3Audit.entries[0]!.key).toContain('infra_validate');
  });

  it('persists a session to PostgreSQL during the lifecycle', async () => {
    const { service, postgresSession } = createTestService();

    await service.start({ tenantId: 'tenant-a', input: 'pg-test' });

    expect(postgresSession.sessions).toHaveLength(1);
    expect(postgresSession.sessions[0]!.cacheHit).toBe(false);
    expect(postgresSession.sessions[0]!.inputHash).toHaveLength(64);
  });

  it('returns agent health via status without a runId', async () => {
    const { service } = createTestService();

    await service.start({ tenantId: 'tenant-a', input: 'status-test' });
    const status = await service.status({});

    expect(status.agent).toBe(AGENT_NAME);
    expect(status.healthy).toBe(true);
    expect(status.lastExecution).toBeDefined();
    expect(status.lastExecution!.cacheHit).toBe(false);
  });

  it('throws when looking up a non-existent run by id', async () => {
    const { service } = createTestService();

    await expect(service.status({ runId: 'nonexistent' })).rejects.toThrow('infra_validate run not found');
  });

  it('passes the certification scenario', async () => {
    const result = await runInfraValidateCertification();

    expect(result.statusHealthy).toBe(true);
    expect(result.nodeTraceComplete).toBe(true);
    expect(result.auditLogWritten).toBe(true);
    expect(result.sessionPersisted).toBe(true);
  });
});
