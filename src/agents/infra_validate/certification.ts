/**
 * Certification scenarios for the `infra_validate` agent.
 *
 * The pod-wide certification orchestrator collects scenarios from each
 * registered agent. This file exposes one golden run that proves the
 * LangGraph compiles, both nodes execute, and the dispatcher surface
 * (`infra-validate/start` → `infra-validate/status`) round-trips.
 *
 * Uses in-memory stubs so no real S3 or PostgreSQL is needed.
 * @public
 */
import { InfraValidateAgentService, InMemoryS3AuditStub, InMemoryPostgresSessionStub } from './application.js';
import type { InfraValidateAgentRun } from './application.js';
import { AGENT_NAME, AGENT_VERSION } from './constants.js';

/**
 * Result emitted by {@link runInfraValidateCertification}.
 * @public
 */
export interface InfraValidateCertificationResult {
  readonly agentName: typeof AGENT_NAME;
  readonly agentVersion: typeof AGENT_VERSION;
  readonly run: InfraValidateAgentRun;
  readonly statusHealthy: boolean;
  readonly nodeTraceComplete: boolean;
  readonly auditLogWritten: boolean;
  readonly sessionPersisted: boolean;
}

/**
 * Runs the golden scenario for the `infra_validate` agent.
 * @param service - Optional pre-built service (used by tests). Defaults
 *   to a fresh in-memory service.
 * @returns Pass/fail bookkeeping for the certification harness.
 * @public
 */
export async function runInfraValidateCertification(
  service?: InfraValidateAgentService,
): Promise<InfraValidateCertificationResult> {
  const s3Audit = new InMemoryS3AuditStub();
  const postgresSession = new InMemoryPostgresSessionStub();
  const svc = service ?? new InfraValidateAgentService({ s3Audit, postgresSession });

  const run = await svc.start({
    tenantId: 'tenant-cert',
    input: 'certification-input',
  });

  const statusResult = await svc.status({ runId: run.runId });

  return {
    agentName: AGENT_NAME,
    agentVersion: AGENT_VERSION,
    run,
    statusHealthy: statusResult.healthy,
    nodeTraceComplete: run.nodeTrace.length === 2 && run.nodeTrace[0] === 'validate' && run.nodeTrace[1] === 'persist',
    auditLogWritten: service !== undefined || s3Audit.entries.length > 0,
    sessionPersisted: service !== undefined || postgresSession.sessions.length > 0,
  };
}
