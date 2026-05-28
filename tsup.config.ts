/**
 * Tsup ESM build for the va-op-alpha-ts SDK barrel.
 *
 * Source-of-truth: implementation_andrules.md §11.5 ("dist/" is the published
 * surface only — `src/index.ts` is the only entry; per-layer imports go through
 * subpath exports in package.json once we ship the SDK in P5).
 *
 * Esbuild honors `tsconfig.json` path aliases natively, so we don't need
 * tsc-alias for the bundled output. We DO emit declarations via tsc-alias for
 * the rare consumer that uses the .d.ts files outside the bundle.
 *
 * `onSuccess` mirrors each agent's `contracts/*.md` markdown into
 * `dist/agents-contracts/<name>/contracts/`. The runtime loader (`server.ts`)
 * reads from there so the Docker image — which ships `dist/` only — still
 * carries the canonical vertical-contract bundles.
 */
import { cp, mkdir, readdir, stat } from 'node:fs/promises';
import path from 'node:path';

import { defineConfig } from 'tsup';

async function mirrorAgentContracts(): Promise<void> {
  const agentsDir = path.resolve('src/agents');
  const outDir = path.resolve('dist/agents-contracts');
  let entries: string[];
  try {
    entries = await readdir(agentsDir);
  } catch {
    return;
  }
  await mkdir(outDir, { recursive: true });
  for (const entry of entries) {
    const contractsDir = path.join(agentsDir, entry, 'contracts');
    let isDir = false;
    try {
      isDir = (await stat(contractsDir)).isDirectory();
    } catch {
      isDir = false;
    }
    if (!isDir) continue;
    const destDir = path.join(outDir, entry, 'contracts');
    await mkdir(destDir, { recursive: true });
    await cp(contractsDir, destDir, { recursive: true });
  }
}

export default defineConfig({
  entry: ['src/index.ts', 'src/server.ts', 'src/runtime/agentcoreEntrypoint.ts'],
  format: ['esm'],
  target: 'node22',
  platform: 'node',
  outDir: 'dist',
  dts: true,
  sourcemap: true,
  clean: true,
  splitting: false,
  treeshake: true,
  minify: false,
  tsconfig: './tsconfig.build.json',
  onSuccess: async () => {
    await mirrorAgentContracts();
  },
});
