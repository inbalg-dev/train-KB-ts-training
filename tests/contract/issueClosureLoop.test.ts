/**
 * Contract tests for the autonomous issue-closure loop:
 *
 *   - parser primitives (splitSections, extractFileRefs, extractAcceptanceCommands,
 *     extractExternalPackages)
 *   - dependency graph (buildGraph, topoSort, nextUnblocked, cycle detection)
 *   - perplexity grounding decision tree (decideTrigger, buildQuery)
 *   - planner determinism (deriveBranchAndPrTitle, composeCommands, buildPrompt)
 *   - tester (runGates with a mock CommandRunner)
 *   - reflector (buildReflectionPrompt + reflect with mock LlmJudge)
 *   - end-to-end dry-run of runLoop against the real 44-issue spec docs
 *
 * @file tests/contract/issueClosureLoop.test.ts
 */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import type { SpecIssue } from '../../scripts/dev/seedTsCleanCodeTickets.js';
import type { CommandRunner, LlmJudge } from '../../scripts/lib/issueClosure/index.js';
import {
  BASELINE_GATES,
  buildGraph,
  buildPrompt,
  buildQuery,
  buildReflectionPrompt,
  composeCommands,
  decideTrigger,
  deriveBranchAndPrTitle,
  extractAcceptanceCommands,
  extractDeps,
  extractExternalPackages,
  extractFileRefs,
  failingGates,
  formatGateMatrix,
  ground,
  nextUnblocked,
  plan as planFn,
  reflect,
  runGates,
  splitSections,
  topoSort,
} from '../../scripts/lib/issueClosure/index.js';
import { runLoop, dryRunDeps } from '../../scripts/dev/runIssueClosureLoop.js';
import type { ContextPack } from '../../scripts/lib/issueClosure/types.js';

const HYGIENE_DOC = resolve('docs/architecture/ts-clean-code-p0-tickets.md');
const CAPABILITY_DOC = resolve('docs/architecture/ts-agent-capability-p0-tickets.md');

const FIXTURE_BODY = `### Why
Because the bedrock invocation returns unknown.

### What (current state)
- [\`src/runtime/agentcoreApp.ts:111\`](../../src/runtime/agentcoreApp.ts) returns unknown.
- \`src/memory/index.ts:435\` casts JSON.parse output.
- src/memory/index.ts:447 also casts.

### How
1. Add \`AgentCoreInvokeOutputSchema\` in \`src/runtime/agentcoreApp.zod.ts\`. Run \`npm i -E zod@^4.4.0\` if needed.
2. Wire the schema parse before returning. Use the package \`@anatine/zod-openapi@^2\` for OpenAPI export.

### Strict mechanical acceptance

- [ ] \`npm run typecheck\` exits 0.
- [ ] \`npm run lint -- --max-warnings=0\` exits 0.
- [ ] \`tests/contract/runtime/agentcoreApp.parse.test.ts\` passes.
- [ ] \`tsx scripts/seedTsCleanCodeTickets.ts\` succeeds.

### Definition of done

- [ ] PR titled \`feat(adapters): validate Bedrock+SQLite payloads at trust boundaries (closes TS-DEMO-09)\`.

### Out of scope

- Replacing AWS SDK; touching TS-DEMO-99.
`;

const FIXTURE_ISSUE: SpecIssue = {
  id: 'TS-DEMO-09',
  title: 'Validate AWS Bedrock + SQLite output at trust boundaries',
  sourceDoc: 'docs/architecture/fixture.md',
  anchor: 'ts-demo-09-validate-aws-bedrock-sqlite-output-at-trust-boundaries',
  frontMatter: {
    priority: 'priority:p0',
    severity: 'severity:high',
    type: 'type:security',
    areas: ['area:adapters'],
    epic: 'epic:typescript-clean-code',
    milestone: 'v0.1.0-alpha.1',
    research: 'Session 1.',
  },
  body: FIXTURE_BODY,
};

describe('issueClosureLoop — parser primitives', () => {
  it('splitSections returns every §-block keyed by header', () => {
    const sections = splitSections(FIXTURE_BODY);
    expect(sections['### Why']).toContain('bedrock invocation');
    expect(sections['### What (current state)']).toContain('agentcoreApp.ts');
    expect(sections['### How']).toContain('AgentCoreInvokeOutputSchema');
    expect(sections['### Strict mechanical acceptance']).toContain('npm run typecheck');
    expect(sections['### Definition of done']).toContain('PR titled');
    expect(sections['### Out of scope']).toContain('AWS SDK');
  });

  it('extractFileRefs handles markdown-link, inline backtick, and bare formats', () => {
    const refs = extractFileRefs(FIXTURE_BODY);
    const keys = refs.map((r) => `${r.path}:${String(r.line)}`);
    expect(keys).toEqual(
      expect.arrayContaining(['src/runtime/agentcoreApp.ts:111', 'src/memory/index.ts:435', 'src/memory/index.ts:447']),
    );
  });

  it('extractAcceptanceCommands captures npm/tsx/test-path forms', () => {
    const cmds = extractAcceptanceCommands(FIXTURE_BODY);
    expect(cmds).toContain('npm run typecheck');
    expect(cmds).toContain('npm run lint -- --max-warnings=0');
    expect(cmds).toContain('tests/contract/runtime/agentcoreApp.parse.test.ts');
    expect(cmds).toContain('tsx scripts/seedTsCleanCodeTickets.ts');
  });

  it('extractExternalPackages picks up backticked + npm-install forms', () => {
    const pkgs = extractExternalPackages(FIXTURE_BODY);
    expect(pkgs).toEqual(expect.arrayContaining(['zod@^4.4.0', '@anatine/zod-openapi@^2']));
  });
});

describe('issueClosureLoop — dependency graph', () => {
  const A: SpecIssue = {
    ...FIXTURE_ISSUE,
    id: 'TS-A-01',
    body: 'depends on TS-A-02 and TS-A-03.\n### Out of scope\n- TS-A-99',
  };
  const B: SpecIssue = { ...FIXTURE_ISSUE, id: 'TS-A-02', body: 'no refs' };
  const C: SpecIssue = { ...FIXTURE_ISSUE, id: 'TS-A-03', body: 'depends on TS-A-02 deeply' };

  it('extractDeps strips out-of-scope IDs', () => {
    const deps = extractDeps(A);
    expect(deps).toEqual(['TS-A-02', 'TS-A-03']);
    expect(deps).not.toContain('TS-A-99');
  });

  it('topoSort produces dep-respecting order', () => {
    const graph = buildGraph([A, B, C]);
    const order = topoSort(graph);
    expect(order.indexOf('TS-A-02')).toBeLessThan(order.indexOf('TS-A-03'));
    expect(order.indexOf('TS-A-03')).toBeLessThan(order.indexOf('TS-A-01'));
  });

  it('topoSort throws on cycles', () => {
    const D = { ...A, id: 'TS-A-10', body: 'depends on TS-A-11' };
    const E = { ...A, id: 'TS-A-11', body: 'depends on TS-A-10' };
    expect(() => topoSort(buildGraph([D, E]))).toThrow(/cycle/);
  });

  it('nextUnblocked returns only issues whose deps are terminal', () => {
    const graph = buildGraph([A, B, C]);
    const order = topoSort(graph);
    const ready1 = nextUnblocked(order, graph, {});
    expect(ready1).toEqual(['TS-A-02']);
    const ready2 = nextUnblocked(order, graph, { 'TS-A-02': { phase: 'awaiting-review' } });
    expect(ready2).toEqual(['TS-A-03']);
  });
});

describe('issueClosureLoop — perplexity grounding decision tree', () => {
  const baseCtx: ContextPack = {
    issue: FIXTURE_ISSUE,
    id: FIXTURE_ISSUE.id,
    title: FIXTURE_ISSUE.title,
    why: 'why',
    whatBlock: 'what',
    whatRefs: [],
    whatRefSnippets: {},
    howSteps: [],
    acceptanceCmds: ['npm run typecheck'],
    dod: [],
    outOfScope: [],
    research: undefined,
    externalPackages: [],
  };

  it('skips when no signals present', () => {
    expect(decideTrigger(baseCtx, { forceResearch: false }).kind).toBe('skip');
  });

  it('fires tier-1 when Research key is present', () => {
    const t = decideTrigger({ ...baseCtx, research: 'Session 1.' }, { forceResearch: false });
    expect(t.kind).toBe('fire');
    expect(t.kind === 'fire' && t.mode).toBe('tier-1-ask');
  });

  it('fires tier-1 when external packages are named', () => {
    const t = decideTrigger({ ...baseCtx, externalPackages: ['zod@^4.4.0'] }, { forceResearch: false });
    expect(t.kind).toBe('fire');
    expect(t.kind === 'fire' && t.mode).toBe('tier-1-ask');
  });

  it('upgrades to tier-3 when --research flag is set', () => {
    const t = decideTrigger({ ...baseCtx, research: 'Session 1.' }, { forceResearch: true });
    expect(t.kind === 'fire' && t.mode).toBe('tier-3-ask-pro');
  });

  it('buildQuery names the issue and any external packages', () => {
    const q = buildQuery({ ...baseCtx, externalPackages: ['@ai-sdk/core@^5'] });
    expect(q).toContain('TS-DEMO-09');
    expect(q).toContain('@ai-sdk/core@^5');
  });
});

describe('issueClosureLoop — planner determinism', () => {
  const ctx: ContextPack = {
    issue: FIXTURE_ISSUE,
    id: FIXTURE_ISSUE.id,
    title: FIXTURE_ISSUE.title,
    why: 'why',
    whatBlock: 'what',
    whatRefs: [{ path: 'src/runtime/agentcoreApp.ts', line: 111 }],
    whatRefSnippets: { 'src/runtime/agentcoreApp.ts:111': '... code ...' },
    howSteps: ['1. Add schema'],
    acceptanceCmds: ['tests/contract/runtime/agentcoreApp.parse.test.ts'],
    dod: [
      '- [ ] PR titled `feat(adapters): validate Bedrock+SQLite payloads at trust boundaries (closes TS-DEMO-09)`.',
    ],
    outOfScope: ['Replacing AWS SDK'],
    research: 'Session 1.',
    externalPackages: ['zod@^4.4.0'],
  };

  it('deriveBranchAndPrTitle reuses spec-doc PR title verbatim', () => {
    const { branchName, prTitle } = deriveBranchAndPrTitle(ctx);
    expect(branchName).toMatch(/^closure\/ts-demo-09-validate-aws-bedrock-+sqlite-output-at-trust-boundaries$/);
    expect(prTitle).toBe('feat(adapters): validate Bedrock+SQLite payloads at trust boundaries (closes TS-DEMO-09)');
  });

  it('composeCommands dedupes and includes every BASELINE_GATES entry', () => {
    const cmds = composeCommands(ctx);
    for (const baseline of BASELINE_GATES) expect(cmds).toContain(baseline);
    expect(cmds).toContain('tests/contract/runtime/agentcoreApp.parse.test.ts');
    expect(new Set(cmds).size).toBe(cmds.length);
  });

  it('buildPrompt is deterministic and includes every required section', () => {
    const prompt = buildPrompt(ctx, { performed: false, mode: 'skipped', summary: '', sources: [], costUsd: 0 }, []);
    expect(prompt).toContain('# Closure prompt — TS-DEMO-09');
    expect(prompt).toContain('## Why this matters');
    expect(prompt).toContain('## How to fix');
    expect(prompt).toContain('## Strict mechanical acceptance');
    expect(prompt).toContain('## Definition of done');
    expect(prompt).toContain('## Out of scope');
  });

  it('plan() returns a deterministic FixPlan', () => {
    const p1 = planFn(ctx, {
      performed: false,
      mode: 'skipped',
      summary: '',
      sources: [],
      costUsd: 0,
    });
    const p2 = planFn(ctx, {
      performed: false,
      mode: 'skipped',
      summary: '',
      sources: [],
      costUsd: 0,
    });
    expect(p1).toEqual(p2);
  });
});

describe('issueClosureLoop — tester', () => {
  const mockRunner: CommandRunner = {
    run(cmd) {
      if (cmd.includes('typecheck')) {
        return Promise.resolve({ exitCode: 0, stdout: 'ok', stderr: '', durationMs: 10 });
      }
      if (cmd.includes('lint')) {
        return Promise.resolve({ exitCode: 1, stdout: '', stderr: '!! err', durationMs: 5 });
      }
      return Promise.resolve({ exitCode: 0, stdout: '', stderr: '', durationMs: 1 });
    },
  };

  it('runGates produces one report per command, with passed flag', async () => {
    const reports = await runGates(
      {
        issueId: 'X',
        branchName: 'b',
        prTitle: 't',
        prompt: 'p',
        commands: ['npm run typecheck', 'npm run lint -- --max-warnings=0'],
      },
      {
        runner: mockRunner,
        cwd: '/tmp',
        signal: new AbortController().signal,
        timeoutMsPerCmd: 1000,
      },
    );
    expect(reports).toHaveLength(2);
    expect(reports[0]?.passed).toBe(true);
    expect(reports[1]?.passed).toBe(false);
  });

  it('failingGates filters to only the FAILing reports', async () => {
    const reports = await runGates(
      {
        issueId: 'X',
        branchName: 'b',
        prTitle: 't',
        prompt: 'p',
        commands: ['npm run typecheck', 'npm run lint -- --max-warnings=0'],
      },
      {
        runner: mockRunner,
        cwd: '/tmp',
        signal: new AbortController().signal,
        timeoutMsPerCmd: 1000,
      },
    );
    const failed = failingGates(reports);
    expect(failed).toHaveLength(1);
    expect(failed[0]?.command).toContain('lint');
  });

  it('formatGateMatrix renders a markdown table', async () => {
    const reports = await runGates(
      { issueId: 'X', branchName: 'b', prTitle: 't', prompt: 'p', commands: ['npm run typecheck'] },
      {
        runner: mockRunner,
        cwd: '/tmp',
        signal: new AbortController().signal,
        timeoutMsPerCmd: 1000,
      },
    );
    const tbl = formatGateMatrix(reports);
    expect(tbl).toContain('| Command |');
    expect(tbl).toContain('PASS');
  });
});

describe('issueClosureLoop — reflector', () => {
  const ctx: ContextPack = {
    issue: FIXTURE_ISSUE,
    id: FIXTURE_ISSUE.id,
    title: FIXTURE_ISSUE.title,
    why: 'why',
    whatBlock: 'what',
    whatRefs: [],
    whatRefSnippets: {},
    howSteps: [],
    acceptanceCmds: ['npm run typecheck'],
    dod: [],
    outOfScope: ['nothing'],
    research: undefined,
    externalPackages: [],
  };

  it('auto-blocks when any gate failed (no LLM call)', async () => {
    const judge: LlmJudge = {
      judge: () => {
        throw new Error('should not be called');
      },
    };
    const verdict = await reflect(
      ctx,
      {
        branch: 'b',
        commitSha: undefined,
        modified: [],
        created: [],
        stdoutTail: '',
        stderrTail: '',
        exitCode: 0,
      },
      [
        {
          command: 'npm run lint',
          exitCode: 1,
          durationMs: 5,
          stdoutTail: '',
          stderrTail: 'fail',
          passed: false,
        },
      ],
      judge,
      {
        remainingPerplexityCalls: 0,
        remainingLlmTokens: 0,
        remainingUsd: 0,
        chargedEvents: [],
      },
      new AbortController().signal,
    );
    expect(verdict.approve).toBe(false);
    expect(verdict.severity).toBe('block');
  });

  it('uses LlmJudge when all gates passed', async () => {
    const judge: LlmJudge = {
      judge: () =>
        Promise.resolve({
          verdict: { approve: true, severity: 'ok', reasons: ['stub'] },
          inputTokens: 100,
          outputTokens: 50,
          estimatedCostUsd: 0.001,
        }),
    };
    const budget = {
      remainingPerplexityCalls: 1,
      remainingLlmTokens: 1000,
      remainingUsd: 1,
      chargedEvents: [],
    };
    const verdict = await reflect(
      ctx,
      {
        branch: 'b',
        commitSha: undefined,
        modified: ['a'],
        created: [],
        stdoutTail: '',
        stderrTail: '',
        exitCode: 0,
      },
      [
        {
          command: 'npm run typecheck',
          exitCode: 0,
          durationMs: 1,
          stdoutTail: 'ok',
          stderrTail: '',
          passed: true,
        },
      ],
      judge,
      budget,
      new AbortController().signal,
    );
    expect(verdict.approve).toBe(true);
    expect(budget.remainingLlmTokens).toBeLessThan(1000);
  });

  it('buildReflectionPrompt includes the gate matrix', () => {
    const p = buildReflectionPrompt(
      ctx,
      {
        branch: 'b',
        commitSha: undefined,
        modified: [],
        created: [],
        stdoutTail: '',
        stderrTail: '',
        exitCode: 0,
      },
      [
        {
          command: 'npm run typecheck',
          exitCode: 0,
          durationMs: 1,
          stdoutTail: 'ok',
          stderrTail: '',
          passed: true,
        },
      ],
    );
    expect(p).toContain('# Reflection — TS-DEMO-09');
    expect(p).toContain('PASS');
  });
});

describe('issueClosureLoop — grounding skip path', () => {
  it('returns SKIP when client throws and never increments the budget', async () => {
    const client = {
      ask: () => Promise.reject(new Error('not configured')),
    };
    const budget = {
      remainingPerplexityCalls: 5,
      remainingLlmTokens: 100,
      remainingUsd: 1,
      chargedEvents: [],
    };
    const ctx: ContextPack = {
      issue: FIXTURE_ISSUE,
      id: FIXTURE_ISSUE.id,
      title: FIXTURE_ISSUE.title,
      why: 'why',
      whatBlock: 'what',
      whatRefs: [],
      whatRefSnippets: {},
      howSteps: [],
      acceptanceCmds: ['x'],
      dod: [],
      outOfScope: [],
      research: 'Session 1.',
      externalPackages: [],
    };
    const out = await ground(ctx, budget, client, { forceResearch: false });
    expect(out.performed).toBe(false);
    expect(budget.remainingPerplexityCalls).toBe(5);
  });
});

describe('issueClosureLoop — end-to-end dry-run against real spec docs', () => {
  it('runLoop dry-run processes every issue and reports cleanly', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'closure-loop-'));
    const cachePath = join(tmp, 'cache.json');
    const logPath = join(tmp, 'EXECUTION_LOG.md');
    writeFileSync(logPath, '');
    const outcome = await runLoop(
      {
        repoRoot: process.cwd(),
        specDocs: [HYGIENE_DOC, CAPABILITY_DOC],
        cachePath,
        executionLogPath: logPath,
        repoSlug: 'Agentic-IT-Operations-RnD/va-op-alpha-ts',
        maxIssues: 5,
        maxPerplexityCalls: 0,
        maxLlmTokens: 1_000_000,
        perIssueTimeoutMs: 60_000,
        budgetUsd: 1,
        dryRun: true,
        forceResearch: false,
        maxRetries: 1,
        force: false,
      },
      dryRunDeps(),
    );
    expect(outcome.attempted).toBeGreaterThan(0);
    expect(outcome.attempted).toBeLessThanOrEqual(5);
    expect(outcome.closedAsDraft + outcome.needsHuman + outcome.retried + outcome.skipped).toBe(outcome.attempted);
  });
});
