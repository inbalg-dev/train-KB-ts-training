import { pathToFileURL } from 'node:url';

const seededFixture = {
  agentCard: {
    capabilities: ['a2a', 'mcp', 'rca-codefix'],
    name: 'vertical-agent',
    version: '0.0.0',
  },
  contracts: ['tasks/create', 'tasks/get', 'tasks/cancel'],
  mcpTools: ['rca_codefix_start', 'rca_codefix_status', 'rca_codefix_artifacts', 'rca_codefix_approve_pr'],
} as const;

export type CertificationName =
  | 'agent-card'
  | 'all'
  | 'contracts'
  | 'engineering'
  | 'fullflow'
  | 'local'
  | 'mcp'
  | 'rca-codefix';

export interface CertificationResult {
  readonly name: CertificationName;
  readonly ok: boolean;
  readonly summary: string;
}

export interface ScriptRunOptions {
  readonly write?: (line: string) => void;
}

export function createCertificationResult(name: CertificationName): CertificationResult {
  return {
    name,
    ok: true,
    summary: `${name} certification passed on seeded fixture`,
  };
}

export function readSeededFixture(): typeof seededFixture {
  return seededFixture;
}

export async function runAndReport(
  name: CertificationName,
  run: () => Promise<CertificationResult>,
  options: ScriptRunOptions = {},
): Promise<CertificationResult> {
  const result = await run();
  const write = options.write ?? console.log;
  write(JSON.stringify(result));

  if (!result.ok) {
    throw new Error(`${name} certification failed`);
  }

  return result;
}

export function isMain(importMetaUrl: string): boolean {
  const entrypoint = process.argv[1];

  return entrypoint === undefined ? false : importMetaUrl === pathToFileURL(entrypoint).href;
}

/**
 * Returns true when `VA_OP_DEBUG=true` (or `1`) is set in the environment.
 * Use this to gate verbose / diagnostic output that should be silent in CI and
 * production runs.  Never call it at module-import time — pair it with
 * `isMain()` so output is opt-in and entry-point-scoped.
 *
 * @example
 * if (isMain(import.meta.url) && isDebug()) {
 *   console.log(JSON.stringify(runSmoke()));
 * }
 */
export function isDebug(): boolean {
  const v = process.env['VA_OP_DEBUG'] ?? '';
  return v === 'true' || v === '1';
}
