/**
 * Unit tests — `scripts/certify/certifyContracts.ts` failure modes.
 *
 * The certifier walks `src/agents/*\/contracts/` and folds every
 * markdown file into a deterministic per-agent bundle sha256. This
 * test stages a sibling-directory copy of `hello_agent`, mutates the
 * staged copy, and verifies the certifier rejects drift and
 * missing-file scenarios. We do NOT mutate the real `src/agents/`
 * tree — the `runCertifyContracts` entry point is verified
 * (in passing) by `certificationScripts.test.ts` against the real
 * bundles, so this file's role is to prove that drift detection is
 * exercised end-to-end against the same loader.
 */
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

import { describe, expect, it } from 'vitest';

import {
  AGENT_CONTRACT_REQUIRED_FILES,
  ContractsMissingFilesError,
  loadAgentContractBundle,
} from '@application/contracts/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const helloAgentDirectory = path.resolve(here, '..', '..', 'src', 'agents', 'hello_agent');

async function stageHelloAgentClone(): Promise<{
  readonly agentDirectory: string;
  readonly cleanup: () => Promise<void>;
}> {
  const tempDirectory = await mkdtemp(path.join(tmpdir(), 'va-op-contracts-cert-'));
  const agentDirectory = path.join(tempDirectory, 'hello_agent');
  const contractsDirectory = path.join(agentDirectory, 'contracts');
  await mkdir(contractsDirectory, { recursive: true });
  for (const filename of AGENT_CONTRACT_REQUIRED_FILES) {
    const bytes = await readFile(path.join(helloAgentDirectory, 'contracts', filename));
    await writeFile(path.join(contractsDirectory, filename), bytes);
  }
  return {
    agentDirectory,
    cleanup: () => rm(tempDirectory, { recursive: true, force: true }),
  };
}

describe('certifyContracts drift and missing-file detection', () => {
  it('fails when a required vertical-contract file is removed', async () => {
    const { agentDirectory, cleanup } = await stageHelloAgentClone();
    try {
      await rm(path.join(agentDirectory, 'contracts', 'ORCHESTRATION.md'));
      const failure = loadAgentContractBundle(agentDirectory);
      await expect(failure).rejects.toBeInstanceOf(ContractsMissingFilesError);
      await expect(failure).rejects.toMatchObject({ missing: ['ORCHESTRATION.md'] });
    } finally {
      await cleanup();
    }
  });

  it('produces a different bundle sha256 when a contract file drifts', async () => {
    const baseline = await loadAgentContractBundle(helloAgentDirectory);
    const { agentDirectory, cleanup } = await stageHelloAgentClone();
    try {
      const target = path.join(agentDirectory, 'contracts', 'SOUL.md');
      const original = await readFile(target);
      await writeFile(target, Buffer.concat([original, Buffer.from('\n<!-- intentional drift -->\n')]));
      const drifted = await loadAgentContractBundle(agentDirectory);
      expect(drifted.bundleSha256).not.toBe(baseline.bundleSha256);
    } finally {
      await cleanup();
    }
  });
});
