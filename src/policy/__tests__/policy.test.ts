import { describe, expect, it } from 'vitest';

import {
  Action,
  ApprovalTokenAuthority,
  HashChainedAuditSink,
  LayeredGuardrailChain,
  authorize,
  evaluateBlastRadiusCaps,
  verifyAuditChain,
} from '../index.js';
import type { AuditChainRecord, Guardrail, Principal, ResourceRef } from '../index.js';

const principal: Principal = {
  id: 'principal-1',
  roles: ['operator'],
  tenantId: 'tenant-a',
};

const tenantResource: ResourceRef = {
  id: 'task-1',
  tenantId: 'tenant-a',
  type: 'task',
};

const baseBlastRadiusCaps = {
  actionConcurrency: 1,
  actionRpm: 10,
  costUsd: 1,
  denyListPaths: ['secrets.txt'],
  evalTokens: 1000,
  fileBytes: 1024,
  modifiedFiles: 3,
  tenantRpm: 20,
  timeMs: 1000,
  userRpm: 5,
};

const baseBlastRadiusUsage = {
  action: Action.TaskWrite,
  actionConcurrency: 1,
  actionRpm: 10,
  costUsd: 1,
  evalTokens: 1000,
  fileBytes: 1024,
  modifiedFiles: 3,
  paths: ['src/index.ts'],
  tenantRpm: 20,
  timeMs: 1000,
  userRpm: 5,
};

describe('P2-09 policy guardrails', () => {
  it('allows tenant-scoped reads and denies cross-tenant writes', () => {
    expect(authorize({ action: Action.TaskRead, principal, resource: tenantResource })).toMatchObject({
      allowed: true,
    });
    expect(
      authorize({
        action: Action.TaskWrite,
        principal,
        resource: { ...tenantResource, tenantId: 'tenant-b' },
      }),
    ).toMatchObject({
      action: Action.TaskWrite,
      allowed: false,
      reason: 'tenant_mismatch',
    });
  });

  it('short-circuits layered guardrail chain on deny', async () => {
    const calls: string[] = [];
    const deny: Guardrail = {
      evaluate: (context) => {
        calls.push('deny');

        return Promise.resolve({
          action: context.action,
          allowed: false,
          reason: 'blast_radius_exceeded',
        });
      },
      name: 'deny',
    };
    const neverReached: Guardrail = {
      evaluate: () => {
        calls.push('never');

        return Promise.resolve({ action: Action.TaskRead, allowed: true });
      },
      name: 'never',
    };
    const chain = new LayeredGuardrailChain([deny, neverReached]);

    await expect(chain.evaluate({ action: Action.TaskDelete, principal, resource: tenantResource })).resolves.toEqual({
      action: Action.TaskDelete,
      allowed: false,
      reason: 'blast_radius_exceeded',
    });
    expect(calls).toEqual(['deny']);
  });

  it('detects tampering in hash-chained audit records', async () => {
    const auditSink = new HashChainedAuditSink();

    for (let index = 0; index < 100; index += 1) {
      await auditSink.append({
        action: 'fsm.transition',
        payload: { from: 'queued', index, to: 'running' },
        subjectRef: `task-${index}`,
        tenantId: 'tenant-a',
      });
    }

    expect(auditSink.records).toHaveLength(100);
    expect(auditSink.verify()).toBe(true);

    const tampered = auditSink.records.map((record) => ({ ...record }));
    const target = tampered[50] as AuditChainRecord;
    tampered[50] = {
      ...target,
      entry: {
        ...target.entry,
        subjectRef: 'tampered-task',
      },
    };

    expect(new HashChainedAuditSink().verify()).toBe(true);
    expect(tampered[49]!.hash).toBe(tampered[50].previousHash);
    expect(tampered[50].hash).toBe(auditSink.records[50]?.hash);
    expect(verifyAuditChain(tampered)).toBe(false);
  });

  it('rejects missing HMAC approval tokens and replayed approvals', async () => {
    const authority = new ApprovalTokenAuthority('secret-1', undefined, () => 1000);
    const payload = {
      argumentsHash: 'a'.repeat(64),
      expiresAtEpochMs: 60_000,
      issuedAtEpochMs: 1000,
      nonce: 'nonce-1',
      tenantId: 'tenant-a',
      toolName: 'rca_codefix_approve_pr',
    };
    const token = authority.issue(payload);

    await expect(
      authority.verify({
        argumentsHash: payload.argumentsHash,
        tenantId: payload.tenantId,
        token: { ...token, hmac: '' },
        toolName: payload.toolName,
      }),
    ).rejects.toMatchObject({ reason: 'missing_hmac' });
    await expect(
      authority.verify({
        argumentsHash: payload.argumentsHash,
        tenantId: payload.tenantId,
        token,
        toolName: payload.toolName,
      }),
    ).resolves.toBeUndefined();
    await expect(
      authority.verify({
        argumentsHash: payload.argumentsHash,
        tenantId: payload.tenantId,
        token,
        toolName: payload.toolName,
      }),
    ).rejects.toMatchObject({ reason: 'replay' });
  });

  it.each([
    [{ costUsd: 2 }, 'blast_radius_cost_usd'],
    [{ timeMs: 1001 }, 'blast_radius_time_ms'],
    [{ fileBytes: 1025 }, 'blast_radius_file_bytes'],
    [{ actionConcurrency: 2 }, 'blast_radius_action_concurrency'],
    [{ actionRpm: 11 }, 'blast_radius_action_rpm'],
    [{ userRpm: 6 }, 'blast_radius_user_rpm'],
    [{ tenantRpm: 21 }, 'blast_radius_tenant_rpm'],
    [{ evalTokens: 1001 }, 'blast_radius_eval_tokens'],
    [{ modifiedFiles: 4 }, 'blast_radius_modified_files'],
    [{ paths: ['secrets.txt'] }, 'blast_radius_deny_list_path'],
  ] as const)('enforces blast-radius cap %s', (override, reason) => {
    expect(evaluateBlastRadiusCaps({ ...baseBlastRadiusUsage, ...override }, baseBlastRadiusCaps)).toMatchObject({
      allowed: false,
      reason,
    });
  });
});
