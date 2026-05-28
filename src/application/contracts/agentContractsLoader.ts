/**
 * Filesystem loader for per-agent vertical-contract bundles.
 *
 * Reads `<agentDirectory>/contracts/*.md` from disk, feeds the bytes
 * into the pure {@link loadContractBundle} hasher, and returns a
 * frozen, content-addressed {@link ContractBundle}. Lives in
 * `application/` so the platform layer never imports from
 * `src/agents/...`; the composition root (`src/server.ts`) is the
 * only module that knows both the agent directory path and the
 * runtime registry.
 *
 * Source-of-truth: `AGENTS.md` and
 * `.cursor/rules/30-naming-conventions.mdc` — every agent ships the
 * eight vertical contract markdown files declared in
 * {@link AGENT_CONTRACT_REQUIRED_FILES}.
 * @public
 */
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';

import { AGENT_CONTRACT_REQUIRED_FILES } from './contracts.constants.js';
import { ContractsError, ContractsMissingFilesError } from './contracts.errors.js';
import { loadContractBundle } from './contracts.service.js';
import type { ContractBundle, ContractFileBytes } from './contracts.types.js';

/**
 * Frozen reference an AgentCard surfaces for an agent's contract
 * bundle. Carries only fingerprints — never the markdown bodies —
 * so the public surface stays small and tamper-evident.
 * @public
 */
export interface AgentContractsReference {
  readonly agentName: string;
  readonly bundleSha256: string;
  readonly files: readonly {
    readonly relativePath: string;
    readonly contentSha256: string;
  }[];
}

/**
 * Raised when the caller points the loader at a directory that does
 * not exist or is not a directory.
 * @public
 */
export class AgentContractsDirectoryNotFoundError extends ContractsError {
  public override readonly code = 'AGENT_CONTRACTS_DIRECTORY_NOT_FOUND';
  public override readonly name = 'AgentContractsDirectoryNotFoundError';
  public readonly contractsDirectory: string;

  /**
   * Constructs the error.
   * @param contractsDirectory - Absolute path to the missing `contracts/` directory.
   */
  public constructor(contractsDirectory: string) {
    super(`Agent contracts directory not found: ${contractsDirectory}`);
    this.contractsDirectory = contractsDirectory;
  }
}

async function readContractFileBytes(contractsDirectory: string, relativePath: string): Promise<ContractFileBytes> {
  const absolute = path.join(contractsDirectory, relativePath);
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Path is composed from a caller-supplied contracts directory and a fixed allow-list of required filenames (AGENT_CONTRACT_REQUIRED_FILES).
  const buffer = await readFile(absolute);
  return { relativePath, bytes: new Uint8Array(buffer) };
}

async function isDirectory(p: string): Promise<boolean> {
  try {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Existence probe for a caller-supplied path; no read or write occurs.
    const stats = await stat(p);
    return stats.isDirectory();
  } catch {
    return false;
  }
}

/**
 * Loads, fingerprints, and freezes the per-agent vertical-contract
 * bundle at `<agentDirectory>/contracts/`.
 *
 * Reads every file matching {@link AGENT_CONTRACT_REQUIRED_FILES}.
 * Any other `.md` files in the directory (e.g. `README.md`) are
 * deliberately ignored so cosmetic additions don't drift the bundle
 * hash; the required-set is the contract.
 * @param agentDirectory - Absolute path to the agent's package
 *   directory (the parent of `contracts/`).
 * @returns Frozen, content-addressed {@link ContractBundle}.
 * @throws {@link AgentContractsDirectoryNotFoundError} When the
 *   `contracts/` subdirectory is missing.
 * @throws {@link ContractsMissingFilesError} When any of the eight
 *   required vertical markdown files is absent.
 */
export async function loadAgentContractBundle(agentDirectory: string): Promise<ContractBundle> {
  const contractsDirectory = path.join(agentDirectory, 'contracts');
  if (!(await isDirectory(contractsDirectory))) {
    throw new AgentContractsDirectoryNotFoundError(contractsDirectory);
  }

  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Enumerating contents of a caller-supplied directory; results are filtered against a fixed allow-list before any subsequent read.
  const entries = await readdir(contractsDirectory);
  const presentRequired = entries.filter((entry) =>
    (AGENT_CONTRACT_REQUIRED_FILES as readonly string[]).includes(entry),
  );

  if (presentRequired.length !== AGENT_CONTRACT_REQUIRED_FILES.length) {
    const missing = AGENT_CONTRACT_REQUIRED_FILES.filter((required) => !presentRequired.includes(required));
    throw new ContractsMissingFilesError(missing);
  }

  const fileBytes = await Promise.all(presentRequired.map((entry) => readContractFileBytes(contractsDirectory, entry)));

  return loadContractBundle(fileBytes, { required: AGENT_CONTRACT_REQUIRED_FILES });
}

/**
 * Loads every named agent's contract bundle from
 * `<agentsRootDirectory>/<name>/contracts/`.
 * @param agentsRootDirectory - Absolute path to the `src/agents`
 *   directory (or the build output that mirrors it). The composition
 *   root is the only caller that knows this path.
 * @param agentNames - Snake-case agent identifiers to load. Must
 *   match the package folder names exactly.
 * @returns Frozen map keyed by agent name, in caller-supplied order.
 * @throws Same errors as {@link loadAgentContractBundle}.
 */
export async function loadAgentContractBundles(
  agentsRootDirectory: string,
  agentNames: readonly string[],
): Promise<ReadonlyMap<string, ContractBundle>> {
  const result = new Map<string, ContractBundle>();
  for (const name of agentNames) {
    const bundle = await loadAgentContractBundle(path.join(agentsRootDirectory, name));
    result.set(name, bundle);
  }
  return result;
}

/**
 * Projects a {@link ContractBundle} to the public-surface
 * {@link AgentContractsReference} shape consumed by the AgentCard.
 * @param agentName - The owning agent's snake-case identifier.
 * @param bundle - The loaded contract bundle.
 * @returns Frozen contracts-ref descriptor.
 */
export function toAgentContractsReference(agentName: string, bundle: ContractBundle): AgentContractsReference {
  return Object.freeze({
    agentName,
    bundleSha256: bundle.bundleSha256,
    files: Object.freeze(
      bundle.files.map((entry) =>
        Object.freeze({
          relativePath: entry.relativePath,
          contentSha256: entry.contentSha256,
        }),
      ),
    ),
  });
}
