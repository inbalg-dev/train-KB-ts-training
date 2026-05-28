/**
 * Smoke test for the `_template` agent skeleton.
 *
 * Verifies the deterministic LangGraph compiles, both nodes execute,
 * and the dispatcher surface (`_template/start` → `_template/status`)
 * round-trips through the in-memory repository.
 *
 * The `scripts/newAgent.ts` generator rewrites every `_template` /
 * `TemplateAgent` token in this file to the new agent's name when
 * copying the skeleton.
 */
import { describe, expect, it } from 'vitest';

import { TemplateAgentService } from '../application.js';
import { runTemplateAgentCertification } from '../certification.js';
import { AGENT_NAME, AGENT_VERSION } from '../constants.js';

describe('TemplateAgentService', () => {
  it('runs the LangGraph and persists the run for status lookups', async () => {
    const service = new TemplateAgentService();

    const run = await service.start({ tenantId: 'tenant-a', input: 'hello' });

    expect(run.agentName).toBe(AGENT_NAME);
    expect(run.agentVersion).toBe(AGENT_VERSION);
    expect(run.state).toBe('completed');
    expect(run.nodeTrace).toEqual(['plan', 'respond']);
    expect(run.output).toContain('hello');

    const lookup = await service.status({ runId: run.runId });
    expect(lookup.runId).toBe(run.runId);
    expect(lookup.output).toBe(run.output);
  });

  it('passes the certification scenario', async () => {
    const result = await runTemplateAgentCertification();

    expect(result.statusMatchesRun).toBe(true);
    expect(result.nodeTraceComplete).toBe(true);
  });
});
