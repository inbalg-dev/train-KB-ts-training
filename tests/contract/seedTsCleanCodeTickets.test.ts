/**
 * Contract test: `scripts/seedTsCleanCodeTickets.ts` parses and renders
 * spec-doc sections deterministically so the live-seed step is just a
 * mechanical replay of `gh issue create`.
 *
 * @file tests/contract/seedTsCleanCodeTickets.test.ts
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  deriveLabels,
  parseFrontMatter,
  parseSpecDoc,
  renderEpicBody,
  renderIssueBody,
  slugify,
  type SpecIssue,
} from '../../scripts/dev/seedTsCleanCodeTickets.js';

const HYGIENE_DOC = resolve('docs/architecture/ts-clean-code-p0-tickets.md');
const CAPABILITY_DOC = resolve('docs/architecture/ts-agent-capability-p0-tickets.md');

const FIXTURE_TEXT = `# Demo

## [TS-DEMO-01] Sample issue title

> **Priority:** \`priority:p0\` · **Severity:** \`severity:high\` · **Type:** \`type:feature\` · **Area:** \`area:foundation\` + \`area:tests\` · **Epic:** \`epic:typescript-clean-code\` · **Capability:** \`capability:agent-platform\` · **Milestone:** \`v0.1.0-alpha.1\` · **Research:** Session 1.

### Why

Because TS-DEMO-02 says so. Also see TS-DEMO-03 for context.

### What

Body text.

## [TS-DEMO-02] Another issue title

> **Priority:** \`priority:p0\` · **Severity:** \`severity:high\` · **Type:** \`type:refactor\` · **Area:** \`area:sdk\` · **Epic:** \`epic:typescript-clean-code\` · **Milestone:** \`v0.1.0-alpha.1\`

### Why

Just because.
`;

describe('seedTsCleanCodeTickets — parser primitives', () => {
  it('slugify mirrors GitHub heading-anchor semantics', () => {
    expect(slugify('TS-P0-01 Brand every enterprise ID at every layer boundary')).toBe(
      'ts-p0-01-brand-every-enterprise-id-at-every-layer-boundary',
    );
    expect(slugify('TS-CAP-P0-07 LangSmith / Langfuse / Braintrust trace export')).toBe(
      'ts-cap-p0-07-langsmith--langfuse--braintrust-trace-export',
    );
  });

  it('parseFrontMatter extracts every required key', () => {
    const fm = parseFrontMatter(
      '> **Priority:** `priority:p0` · **Severity:** `severity:high` · **Type:** `type:feature` · **Area:** `area:runtime` + `area:adapters` · **Epic:** `epic:typescript-clean-code` · **Capability:** `capability:agent-platform` · **Milestone:** `v0.1.0-alpha.1` · **Research:** Session 1.',
    );
    expect(fm.priority).toBe('priority:p0');
    expect(fm.severity).toBe('severity:high');
    expect(fm.type).toBe('type:feature');
    expect(fm.areas).toEqual(['area:runtime', 'area:adapters']);
    expect(fm.epic).toBe('epic:typescript-clean-code');
    expect(fm.capability).toBe('capability:agent-platform');
    expect(fm.milestone).toBe('v0.1.0-alpha.1');
    expect(fm.research).toBe('Session 1.');
  });

  it('parseFrontMatter throws on a missing required key', () => {
    expect(() =>
      parseFrontMatter('> **Priority:** `priority:p0` · **Severity:** `severity:high` · **Type:** `type:feature`'),
    ).toThrow(/missing required key/);
  });
});

describe('seedTsCleanCodeTickets — fixture round-trip', () => {
  const issues = parseSpecDoc(FIXTURE_TEXT, 'docs/architecture/fixture.md');

  it('parses two issues with the right IDs', () => {
    expect(issues.map((i) => i.id)).toEqual(['TS-DEMO-01', 'TS-DEMO-02']);
  });

  it('extracts titles without the [ID] prefix', () => {
    expect(issues[0]?.title).toBe('Sample issue title');
    expect(issues[1]?.title).toBe('Another issue title');
  });

  it('preserves the body verbatim after the front matter', () => {
    expect(issues[0]?.body).toContain('### Why');
    expect(issues[0]?.body).toContain('TS-DEMO-02');
    expect(issues[0]?.body).not.toContain('Priority:');
  });

  it('deriveLabels produces a sorted, de-duplicated label set', () => {
    const labels = deriveLabels(issues[0]!);
    expect(labels).toEqual(
      [
        'area:foundation',
        'area:tests',
        'capability:agent-platform',
        'epic:typescript-clean-code',
        'priority:p0',
        'severity:high',
        'type:feature',
      ].sort(),
    );
  });

  it('renderIssueBody includes header + spec body + cross-references', () => {
    const cache: Record<string, number> = { 'TS-DEMO-02': 42 };
    const body = renderIssueBody(issues[0]!, cache);
    expect(body).toContain('**Issue ID:** `TS-DEMO-01`');
    expect(body).toContain('**Capability:** `capability:agent-platform`');
    expect(body).toContain('**Research:** Session 1.');
    expect(body).toContain('### Specification');
    expect(body).toContain('Because TS-DEMO-02 says so.');
    expect(body).toContain('### Cross-references');
    expect(body).toContain('TS-DEMO-02 (#42)');
    expect(body).toContain('TS-DEMO-03 _(not yet seeded)_');
  });

  it('renderEpicBody groups issues by source doc with checkbox lines', () => {
    const map = new Map<string, readonly SpecIssue[]>([['docs/architecture/fixture.md', issues]]);
    const cache: Record<string, number> = { 'TS-DEMO-01': 7 };
    const body = renderEpicBody(['docs/architecture/fixture.md'], map, cache);
    expect(body).toContain('Tracking epic for the *Enterprise Agentic TypeScript Starter Kit');
    expect(body).toContain('### docs/architecture/fixture.md');
    expect(body).toContain('- [ ] **TS-DEMO-01** — Sample issue title (#7)');
    expect(body).toContain('- [ ] **TS-DEMO-02** — Another issue title (_pending_)');
  });
});

describe('seedTsCleanCodeTickets — real spec docs', () => {
  it('parses exactly 24 hygiene issues with stable IDs', () => {
    const text = readFileSync(HYGIENE_DOC, 'utf8');
    const issues = parseSpecDoc(text, 'docs/architecture/ts-clean-code-p0-tickets.md');
    expect(issues).toHaveLength(24);
    expect(issues[0]?.id).toBe('TS-P0-01');
    expect(issues[issues.length - 1]?.id).toBe('TS-P0-24');
    for (const issue of issues) {
      expect(issue.frontMatter.priority).toBe('priority:p0');
      expect(issue.frontMatter.severity).toBe('severity:high');
      expect(issue.frontMatter.epic).toBe('epic:typescript-clean-code');
      expect(issue.frontMatter.capability).toBeUndefined();
      expect(issue.frontMatter.milestone).toBe('v0.1.0-alpha.1');
    }
  });

  it('parses exactly 20 capability issues, all carrying capability:agent-platform', () => {
    const text = readFileSync(CAPABILITY_DOC, 'utf8');
    const issues = parseSpecDoc(text, 'docs/architecture/ts-agent-capability-p0-tickets.md');
    expect(issues).toHaveLength(20);
    expect(issues[0]?.id).toBe('TS-CAP-P0-01');
    expect(issues[issues.length - 1]?.id).toBe('TS-CAP-P0-20');
    for (const issue of issues) {
      expect(issue.frontMatter.priority).toBe('priority:p0');
      expect(issue.frontMatter.severity).toBe('severity:high');
      expect(issue.frontMatter.epic).toBe('epic:typescript-clean-code');
      expect(issue.frontMatter.capability).toBe('capability:agent-platform');
      expect(issue.frontMatter.milestone).toBe('v0.1.0-alpha.1');
    }
  });

  it('every parsed issue body contains the §4-template section headers', () => {
    const required = ['### Why', '### How', '### Strict mechanical acceptance', '### Definition of done'];
    for (const docPath of [HYGIENE_DOC, CAPABILITY_DOC]) {
      const issues = parseSpecDoc(readFileSync(docPath, 'utf8'), docPath);
      for (const issue of issues) {
        for (const header of required) {
          expect(issue.body, `${issue.id} missing ${header}`).toContain(header);
        }
      }
    }
  });
});
