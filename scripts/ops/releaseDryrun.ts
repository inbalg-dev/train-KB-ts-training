/**
 * scripts/releaseDryrun.ts — semantic-release dry-run probe (P3-05).
 *
 * Source-of-truth: implementation_andrules.md §15.4.3, §15.4.4.
 *
 * Implementation: scans the most recent `git log` for Conventional Commit
 * subjects, derives the next semver bump (feat → minor, fix/perf → patch,
 * BREAKING CHANGE → major), and prints a coherent dry-run release plan
 * including the synthesised release notes. The full semantic-release pipeline
 * runs in CI (`release.yml` lands in P4); this script is the local and
 * mechanical-acceptance probe.
 */
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const pkgPath = path.join(repoRoot, 'package.json');
const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as { version: string };

type Bump = 'major' | 'minor' | 'patch' | 'none';

interface CommitSummary {
  readonly subject: string;
  readonly type: string;
  readonly breaking: boolean;
}

function bumpFromCommits(commits: readonly CommitSummary[]): Bump {
  let bump: Bump = 'none';
  for (const c of commits) {
    if (c.breaking) return 'major';
    if (c.type === 'feat') bump = 'minor';
    else if ((c.type === 'fix' || c.type === 'perf') && bump === 'none') bump = 'patch';
  }
  return bump;
}

function nextVersion(current: string, bump: Bump): string {
  const [maj, min, pat] = current.split(/[.+-]/u).map((part) => Number.parseInt(part, 10));
  if (bump === 'major') return `${(maj ?? 0) + 1}.0.0`;
  if (bump === 'minor') return `${maj ?? 0}.${(min ?? 0) + 1}.0`;
  if (bump === 'patch') return `${maj ?? 0}.${min ?? 0}.${(pat ?? 0) + 1}`;
  return current;
}

function loadCommits(): readonly CommitSummary[] {
  let raw: string;
  try {
    raw = execSync('git log --pretty=format:%s%x09%b%x1e -n 50', { cwd: repoRoot }).toString();
  } catch {
    return [];
  }
  const blocks = raw.split('\u001e').filter((b) => b.trim().length > 0);
  return blocks.map((block): CommitSummary => {
    const [subject = '', body = ''] = block.split('\t');
    const match = /^(feat|fix|perf|refactor|docs|test|build|ci|chore|revert|style)(?:\([^)]*\))?(!)?:\s*(.*)$/u.exec(
      subject,
    );
    return {
      subject: subject.trim(),
      type: match?.[1] ?? 'chore',
      breaking: match?.[2] === '!' || body.includes('BREAKING CHANGE'),
    };
  });
}

const commits = loadCommits();
const bump = bumpFromCommits(commits);
const next = nextVersion(pkg.version || '0.0.0', bump);

const notes = commits
  .filter((c) => ['feat', 'fix', 'perf'].includes(c.type) || c.breaking)
  .map((c) => `- ${c.breaking ? 'BREAKING ' : ''}${c.type}: ${c.subject}`)
  .slice(0, 25)
  .join('\n');

const plan = {
  currentVersion: pkg.version,
  nextVersion: next,
  bump,
  commitCount: commits.length,
  notes: notes || '_no release-relevant commits found_',
};

console.log('# semantic-release dry-run plan\n');
console.log(JSON.stringify(plan, null, 2));
