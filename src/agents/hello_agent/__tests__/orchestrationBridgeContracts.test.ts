/**
 * Integration test that proves editing the per-agent markdown
 * contracts (`SKILLS.md`, `SOUL.md`, `ORCHESTRATION.md`) drives the
 * planner-facing summary, not the literals in `constants.ts`.
 *
 * When `derived` is omitted the bridge falls back to constants
 * (back-compat). When `derived` carries non-empty values pulled from
 * the agent's real bundle, the summary surfaces those values to the
 * orchestrator's planner LLM.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { extractAgentSummaryFromBundle, loadAgentContractBundle, loadContractBundle } from '@application/index.js';
import type { ContractFileBytes } from '@application/index.js';

import { AGENT_SKILL, DEFAULT_SCOPES } from '../constants.js';
import { buildHelloAgentOrchestrationSummary } from '../orchestrationBridge.js';

const moduleDirectory = path.dirname(fileURLToPath(import.meta.url));
const agentDirectory = path.resolve(moduleDirectory, '..');
const encoder = new TextEncoder();

function bytesFor(relativePath: string, body: string): ContractFileBytes {
  return { relativePath, bytes: encoder.encode(body) };
}

const SYNTHETIC_REQUIRED_FILES = [
  'EVALUATION.md',
  'MANNERS.md',
  'MEMORY.md',
  'ORCHESTRATION.md',
  'ROUTER.md',
  'SKILLS.md',
  'SOUL.md',
  'TOOLS.md',
] as const;

function syntheticBodyFor(name: string): string {
  switch (name) {
    case 'SKILLS.md': {
      return ['# Skills', '', '## Skills', '', '- newly-added-capability'].join('\n');
    }
    case 'SOUL.md': {
      return ['# Soul', '', 'Newly-edited description.'].join('\n');
    }
    case 'ORCHESTRATION.md': {
      return ['# Orchestration', '', '## Relationships', '', '- partners-with: tooling'].join('\n');
    }
    default: {
      return `# stub ${name}\n`;
    }
  }
}

describe('buildHelloAgentOrchestrationSummary — markdown-driven planner context', () => {
  it('falls back to constants.ts literals when no contracts are provided', () => {
    const summary = buildHelloAgentOrchestrationSummary();
    expect(summary.capabilities).toStrictEqual([AGENT_SKILL.name, AGENT_SKILL.description]);
    expect(summary.description).toBe(AGENT_SKILL.description);
    expect(summary.relationships).toStrictEqual([...DEFAULT_SCOPES].toSorted());
  });

  it('uses derived markdown values when provided (bullet skills override constants)', () => {
    const summary = buildHelloAgentOrchestrationSummary({
      bundleSha256: 'fake-sha',
      derived: {
        capabilities: ['greet users politely', 'summarize on request'],
        description: 'A friendly demo greeter.',
        relationships: ['collaborates-with: echo_agent'],
      },
    });
    expect(summary.capabilities).toStrictEqual(['greet users politely', 'summarize on request']);
    expect(summary.description).toBe('A friendly demo greeter.');
    expect(summary.relationships).toStrictEqual(['collaborates-with: echo_agent']);
  });

  it('falls back per-field when derived values are empty (constants fill the gap)', () => {
    const summary = buildHelloAgentOrchestrationSummary({
      bundleSha256: 'fake-sha',
      derived: {
        capabilities: [],
        description: '',
        relationships: [],
      },
    });
    expect(summary.capabilities).toStrictEqual([AGENT_SKILL.name, AGENT_SKILL.description]);
    expect(summary.description).toBe(AGENT_SKILL.description);
    expect(summary.relationships).toStrictEqual([...DEFAULT_SCOPES].toSorted());
  });

  it("surfaces SOUL.md's description from the real on-disk bundle", async () => {
    const bundle = await loadAgentContractBundle(agentDirectory);
    const derived = extractAgentSummaryFromBundle(bundle);
    const summary = buildHelloAgentOrchestrationSummary({
      bundleSha256: bundle.bundleSha256,
      derived,
    });
    // SOUL.md begins with `# SOUL — hello_agent` then `## Mission`
    // then the first prose line. The extractor returns that prose
    // line, so the summary's `description` must originate from
    // markdown, not from `AGENT_SKILL.description`.
    expect(summary.description.length).toBeGreaterThan(0);
    expect(summary.description.toLowerCase()).toContain('smallest');
    expect(summary.description).not.toBe(AGENT_SKILL.description);
  });

  it('reflects edits to SKILLS.md by re-deriving the summary', () => {
    // Build a synthetic bundle whose SKILLS.md uses bullets so the
    // extractor picks them up (the on-disk SKILLS.md uses a table).
    const files: ContractFileBytes[] = SYNTHETIC_REQUIRED_FILES.map((name) => bytesFor(name, syntheticBodyFor(name)));
    const bundle = loadContractBundle(files, { required: SYNTHETIC_REQUIRED_FILES });
    const derived = extractAgentSummaryFromBundle(bundle);
    const summary = buildHelloAgentOrchestrationSummary({
      bundleSha256: bundle.bundleSha256,
      derived,
    });
    expect(summary.capabilities).toStrictEqual(['newly-added-capability']);
    expect(summary.description).toBe('Newly-edited description.');
    expect(summary.relationships).toStrictEqual(['partners-with: tooling']);
  });
});
