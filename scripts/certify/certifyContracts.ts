/**
 * Contracts certification — fail when any agent's vertical-contract
 * markdown bundle is missing files or drifts from the recorded hash.
 *
 * This replaces the older shallow check (which only verified that a
 * seeded fixture contained the string `tasks/create`). The certifier
 * walks `src/agents/<name>/contracts/` for every registered agent and:
 *
 *   1. Asserts the directory exists and contains the eight canonical
 *      vertical-contract files (SOUL.md, SKILLS.md, TOOLS.md,
 *      ROUTER.md, MEMORY.md, MANNERS.md, EVALUATION.md,
 *      ORCHESTRATION.md).
 *   2. Loads each file, fingerprints it, and folds the per-file
 *      sha256 into a deterministic bundle sha256.
 *   3. If `src/agents/<name>/contracts/.bundle-hash` exists, asserts
 *      the freshly-computed bundle sha256 matches its single-line
 *      contents. Missing lockfiles are tolerated so a brand-new
 *      agent can run certification — a note is appended to the
 *      summary with the computed hash so the dev can record it.
 *   4. Returns a CertificationResult that the harness reports as
 *      JSON and exits non-zero on failure.
 *
 * Source-of-truth: AGENTS.md (per-agent layout) and the contracts
 * loader at `src/application/contracts/agentContractsLoader.ts`.
 */
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ContractsMissingFilesError, loadAgentContractBundle } from '@application/contracts/index.js';
import type { ContractBundle } from '@application/contracts/index.js';

import { createCertificationResult, isMain, runAndReport } from '../lib/scriptHarness.js';
import type { CertificationResult } from '../lib/scriptHarness.js';

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDirectory, '..', '..');
const agentsRoot = path.join(repoRoot, 'src', 'agents');
const SKIPPED_AGENT_FOLDERS = new Set<string>(['_template']);
const LOCKFILE_BASENAME = '.bundle-hash';

interface AgentCertificationEntry {
  readonly agentName: string;
  readonly bundleSha256: string;
  readonly lockfileExists: boolean;
}

async function listAgentDirectories(): Promise<string[]> {
  let entries: string[];
  try {
    entries = await readdir(agentsRoot);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`contracts certification: cannot read ${agentsRoot}: ${message}`, {
      cause: error,
    });
  }
  const directories: string[] = [];
  for (const entry of entries) {
    if (SKIPPED_AGENT_FOLDERS.has(entry)) continue;
    if (entry.startsWith('.')) continue;
    const absolute = path.join(agentsRoot, entry);
    let isDirectory: boolean;
    try {
      isDirectory = (await stat(absolute)).isDirectory();
    } catch {
      isDirectory = false;
    }
    if (isDirectory) directories.push(entry);
  }
  return directories.toSorted();
}

async function readLockfileHash(agentDirectory: string): Promise<string | undefined> {
  const lockfilePath = path.join(agentDirectory, 'contracts', LOCKFILE_BASENAME);
  try {
    const raw = await readFile(lockfilePath, 'utf8');
    return raw.trim();
  } catch {
    return undefined;
  }
}

async function certifyOneAgent(agentName: string): Promise<AgentCertificationEntry> {
  const agentDirectory = path.join(agentsRoot, agentName);
  let bundle: ContractBundle;
  try {
    bundle = await loadAgentContractBundle(agentDirectory);
  } catch (error) {
    if (error instanceof ContractsMissingFilesError) {
      throw new Error(
        `contracts certification: agent ${agentName} is missing required vertical-contract files: ${error.missing.join(', ')}`,
        { cause: error },
      );
    }
    throw error;
  }
  const lockedHash = await readLockfileHash(agentDirectory);
  if (lockedHash !== undefined && lockedHash !== bundle.bundleSha256) {
    throw new Error(
      `contracts certification: agent ${agentName} bundle drifted from ${LOCKFILE_BASENAME} ` +
        `(recorded=${lockedHash}, computed=${bundle.bundleSha256})`,
    );
  }
  return {
    agentName,
    bundleSha256: bundle.bundleSha256,
    lockfileExists: lockedHash !== undefined,
  };
}

/**
 * Loads, fingerprints, and verifies every agent's vertical-contract
 * bundle on disk. Used by `npm run` certification and by tests that
 * want a single in-process entry point.
 * @returns CertificationResult summarising the work done.
 */
export async function runCertifyContracts(): Promise<CertificationResult> {
  const agentNames = await listAgentDirectories();
  if (agentNames.length === 0) {
    throw new Error(`contracts certification: no agent directories found under ${agentsRoot}`);
  }
  const entries: AgentCertificationEntry[] = [];
  for (const agentName of agentNames) {
    entries.push(await certifyOneAgent(agentName));
  }
  const withoutLockfile = entries.filter((entry) => !entry.lockfileExists);
  const lockfileNote =
    withoutLockfile.length === 0
      ? ''
      : ` (no ${LOCKFILE_BASENAME} for: ${withoutLockfile
          .map((entry) => `${entry.agentName}=${entry.bundleSha256}`)
          .join(', ')})`;
  const summary =
    `contracts certification passed for ${entries.length.toString()} agent(s): ` +
    entries.map((entry) => `${entry.agentName}=${entry.bundleSha256}`).join(', ') +
    lockfileNote;
  const result = createCertificationResult('contracts');
  return { ...result, summary };
}

if (isMain(import.meta.url)) {
  await runAndReport('contracts', runCertifyContracts);
}
