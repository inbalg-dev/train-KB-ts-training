/**
 * Unit tests for the per-agent markdown extractors that drive
 * planner context (`SKILLS.md`, `SOUL.md`, `ORCHESTRATION.md`).
 *
 * Mirrors the Python pod's `tests/orchestration/test_registry_parsers.py`
 * one-for-one so the TS planner-context derivation cannot drift.
 */
import { describe, expect, it } from 'vitest';

import {
  AGENT_CONTRACT_REQUIRED_FILES,
  extractAgentSummaryFromBundle,
  extractOrchestrationRelationships,
  extractSkills,
  extractSoulDescription,
  loadContractBundle,
} from '../index.js';
import type { ContractFileBytes } from '../index.js';

const encoder = new TextEncoder();

function bytesFor(relativePath: string, body: string): ContractFileBytes {
  return { relativePath, bytes: encoder.encode(body) };
}

describe('extractSkills', () => {
  it('returns each `- ` and `* ` bullet, trimmed', () => {
    const markdown = ['# SKILLS', '', '## Skills', '', '- alpha', '*   beta', '- gamma   ', ''].join('\n');
    expect(extractSkills(markdown)).toStrictEqual(['alpha', 'beta', 'gamma']);
  });

  it('drops empty bullets and ignores `## Skills`-style headings', () => {
    const markdown = ['## Skills section', '- ', '- real-skill', ''].join('\n');
    expect(extractSkills(markdown)).toStrictEqual(['real-skill']);
  });

  it('returns at most 20 entries even when more bullets are present', () => {
    const lines: string[] = [];
    for (let index = 0; index < 25; index += 1) {
      lines.push(`- skill-${index.toString()}`);
    }
    const markdown = lines.join('\n');
    expect(extractSkills(markdown)).toHaveLength(20);
  });

  it('returns an empty list for an empty body', () => {
    expect(extractSkills('')).toStrictEqual([]);
  });
});

describe('extractSoulDescription', () => {
  it('returns the first non-heading prose line', () => {
    const markdown = ['# Soul', '', 'A friendly greeter agent.', '', 'More detail here.'].join('\n');
    expect(extractSoulDescription(markdown)).toBe('A friendly greeter agent.');
  });

  it('skips a YAML frontmatter block', () => {
    const markdown = ['---', 'name: hello', 'kind: greeter', '---', '', '# Soul', '', 'Greets users politely.'].join(
      '\n',
    );
    expect(extractSoulDescription(markdown)).toBe('Greets users politely.');
  });

  it('returns an empty string when no prose is present', () => {
    const markdown = ['# Soul', '', '## Section'].join('\n');
    expect(extractSoulDescription(markdown)).toBe('');
  });
});

describe('extractOrchestrationRelationships', () => {
  it('collects bullets under a heading containing `relationship`', () => {
    const markdown = [
      '# Orchestration',
      '',
      '## Relationships',
      '',
      '- depends-on: echo_agent',
      '- delegates-to: infra_validate',
      '',
      '## Notes',
      '',
      '- ignored',
    ].join('\n');
    expect(extractOrchestrationRelationships(markdown)).toStrictEqual([
      'depends-on: echo_agent',
      'delegates-to: infra_validate',
    ]);
  });

  it('returns an empty list when no relationships heading exists', () => {
    const markdown = ['# Orchestration', '', '- bullet outside section'].join('\n');
    expect(extractOrchestrationRelationships(markdown)).toStrictEqual([]);
  });

  it('stops collecting when a new heading is reached', () => {
    const markdown = ['## Relationship Map', '- a', '- b', '## Other', '- ignored'].join('\n');
    expect(extractOrchestrationRelationships(markdown)).toStrictEqual(['a', 'b']);
  });
});

function buildBundleWithBodies(bodies: Partial<Record<string, string>>): ReturnType<typeof loadContractBundle> {
  const files: ContractFileBytes[] = AGENT_CONTRACT_REQUIRED_FILES.map((name) => {
    const body = bodies[name] ?? `# stub ${name}\n`;
    return bytesFor(name, body);
  });
  return loadContractBundle(files, { required: AGENT_CONTRACT_REQUIRED_FILES });
}

describe('extractAgentSummaryFromBundle', () => {
  it('combines extractors over the matching files in a bundle', () => {
    const bundle = buildBundleWithBodies({
      'SKILLS.md': '## Skills\n\n- greet users\n- summarize tickets\n',
      'SOUL.md': '---\nkind: greeter\n---\n\nWarm and concise greeter.\n',
      'ORCHESTRATION.md': '## Relationships\n\n- collaborates-with: echo_agent\n',
    });
    const summary = extractAgentSummaryFromBundle(bundle);
    expect(summary).toStrictEqual({
      capabilities: ['greet users', 'summarize tickets'],
      description: 'Warm and concise greeter.',
      relationships: ['collaborates-with: echo_agent'],
    });
  });

  it('returns empty fields when the markdown is missing content', () => {
    const bundle = buildBundleWithBodies({});
    const summary = extractAgentSummaryFromBundle(bundle);
    expect(summary.capabilities).toStrictEqual([]);
    expect(summary.description).toBe('');
    expect(summary.relationships).toStrictEqual([]);
  });
});
