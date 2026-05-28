/**
 * Unit tests — per-agent vertical-contract filesystem loader.
 *
 * These tests exercise the real `src/agents/<name>/contracts/`
 * markdown bundles so a missing or drifted file is caught at CI
 * time, not at deploy time. They also cover the three failure
 * modes the loader must report:
 *   - missing `contracts/` directory,
 *   - missing required `.md` file,
 *   - drift (different bytes → different bundle sha256).
 */
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

import { describe, expect, it } from 'vitest';

import {
  AGENT_CONTRACT_REQUIRED_FILES,
  AgentContractsDirectoryNotFoundError,
  ContractsMissingFilesError,
  loadAgentContractBundle,
  loadAgentContractBundles,
  toAgentContractsReference,
} from '../index.js';

/* eslint-disable security/detect-non-literal-fs-filename -- All paths are composed inside tests from a fixed `AGENT_CONTRACT_REQUIRED_FILES` allow-list and OS-temp directories created by `mkdtemp`. */

const here = path.dirname(fileURLToPath(import.meta.url));
const agentsRoot = path.resolve(here, '..', '..', '..', 'agents');
const helloAgentDirectory = path.join(agentsRoot, 'hello_agent');
const echoAgentDirectory = path.join(agentsRoot, 'echo_agent');

async function copyHelloAgentContractsTo(targetAgentDirectory: string): Promise<void> {
  const sourceContracts = path.join(helloAgentDirectory, 'contracts');
  const targetContracts = path.join(targetAgentDirectory, 'contracts');
  await mkdir(targetContracts, { recursive: true });
  for (const filename of AGENT_CONTRACT_REQUIRED_FILES) {
    const bytes = await readFile(path.join(sourceContracts, filename));
    await writeFile(path.join(targetContracts, filename), bytes);
  }
}

describe('loadAgentContractBundle (real on-disk bundles)', () => {
  it('loads hello_agent contracts and produces an 8-file bundle', async () => {
    const bundle = await loadAgentContractBundle(helloAgentDirectory);
    expect(bundle.files).toHaveLength(AGENT_CONTRACT_REQUIRED_FILES.length);
    expect(bundle.files.map((file) => file.relativePath).toSorted()).toEqual(
      [...AGENT_CONTRACT_REQUIRED_FILES].toSorted(),
    );
    expect(bundle.bundleSha256).toMatch(/^[\da-f]{64}$/u);
    for (const entry of bundle.files) {
      expect(entry.contentSha256).toMatch(/^[\da-f]{64}$/u);
      expect(entry.markdown.length).toBeGreaterThan(0);
    }
  });

  it('loads echo_agent contracts and produces a different bundle hash than hello_agent', async () => {
    const helloBundle = await loadAgentContractBundle(helloAgentDirectory);
    const echoBundle = await loadAgentContractBundle(echoAgentDirectory);
    expect(echoBundle.bundleSha256).not.toBe(helloBundle.bundleSha256);
  });

  it('is deterministic across repeated reads', async () => {
    const a = await loadAgentContractBundle(helloAgentDirectory);
    const b = await loadAgentContractBundle(helloAgentDirectory);
    expect(a.bundleSha256).toBe(b.bundleSha256);
  });
});

describe('loadAgentContractBundle (failure modes)', () => {
  it('throws AgentContractsDirectoryNotFoundError when contracts/ is missing', async () => {
    const tempDirectory = await mkdtemp(path.join(tmpdir(), 'va-op-contracts-'));
    try {
      await expect(loadAgentContractBundle(tempDirectory)).rejects.toBeInstanceOf(AgentContractsDirectoryNotFoundError);
    } finally {
      await rm(tempDirectory, { recursive: true, force: true });
    }
  });

  it('throws ContractsMissingFilesError when a required vertical file is absent', async () => {
    const tempDirectory = await mkdtemp(path.join(tmpdir(), 'va-op-contracts-'));
    try {
      await copyHelloAgentContractsTo(tempDirectory);
      await rm(path.join(tempDirectory, 'contracts', 'SOUL.md'));
      const failure = loadAgentContractBundle(tempDirectory);
      await expect(failure).rejects.toBeInstanceOf(ContractsMissingFilesError);
      await expect(failure).rejects.toMatchObject({ missing: ['SOUL.md'] });
    } finally {
      await rm(tempDirectory, { recursive: true, force: true });
    }
  });

  it('detects drift: any byte change produces a different bundleSha256', async () => {
    const baseline = await loadAgentContractBundle(helloAgentDirectory);
    const tempDirectory = await mkdtemp(path.join(tmpdir(), 'va-op-contracts-'));
    try {
      await copyHelloAgentContractsTo(tempDirectory);
      const tampered = path.join(tempDirectory, 'contracts', 'SOUL.md');
      const original = await readFile(tampered);
      await writeFile(tampered, Buffer.concat([original, Buffer.from('\n<!-- drift -->\n')]));
      const drifted = await loadAgentContractBundle(tempDirectory);
      expect(drifted.bundleSha256).not.toBe(baseline.bundleSha256);
    } finally {
      await rm(tempDirectory, { recursive: true, force: true });
    }
  });
});

describe('loadAgentContractBundles', () => {
  it('returns a map keyed by agent name for every requested agent', async () => {
    const bundles = await loadAgentContractBundles(agentsRoot, ['hello_agent', 'echo_agent']);
    expect([...bundles.keys()].toSorted()).toEqual(['echo_agent', 'hello_agent']);
    for (const bundle of bundles.values()) {
      expect(bundle.files).toHaveLength(AGENT_CONTRACT_REQUIRED_FILES.length);
    }
  });
});

describe('toAgentContractsReference', () => {
  it('strips markdown bodies and freezes the descriptor', async () => {
    const bundle = await loadAgentContractBundle(helloAgentDirectory);
    const reference = toAgentContractsReference('hello_agent', bundle);
    expect(reference.agentName).toBe('hello_agent');
    expect(reference.bundleSha256).toBe(bundle.bundleSha256);
    expect(reference.files).toHaveLength(AGENT_CONTRACT_REQUIRED_FILES.length);
    for (const entry of reference.files) {
      expect(entry.relativePath.length).toBeGreaterThan(0);
      expect(entry.contentSha256).toMatch(/^[\da-f]{64}$/u);
      expect(Object.isFrozen(entry)).toBe(true);
    }
    expect(Object.isFrozen(reference)).toBe(true);
  });
});

/* eslint-enable security/detect-non-literal-fs-filename */
