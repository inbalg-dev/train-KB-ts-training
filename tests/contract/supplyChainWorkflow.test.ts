import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

describe('P2-26 supply-chain workflow policy', () => {
  it('enforces ignore-scripts installs and Socket.dev PR checks', async () => {
    const root = process.cwd();
    const npmrc = await readFile(path.join(root, '.npmrc'), 'utf8');
    const setupNode = await readFile(path.join(root, '.github', 'workflows', '_setup-node.yml'), 'utf8');
    const socket = await readFile(path.join(root, '.github', 'workflows', 'socket-security.yml'), 'utf8');

    expect(npmrc).toContain('ignore-scripts=true');
    expect(setupNode).toContain('npm ci --ignore-scripts');
    expect(setupNode).toContain('workflow_call');
    expect(socket).toContain('pull_request');
    expect(socket).toContain('socket');
  });

  it('defines reusable provenance verification and signed release attestations', async () => {
    const root = process.cwd();
    const provenanceVerifier = await readFile(
      path.join(root, '.github', 'workflows', '_provenance-verify.yml'),
      'utf8',
    );
    const releaseProvenance = await readFile(path.join(root, '.github', 'workflows', 'release-provenance.yml'), 'utf8');

    expect(provenanceVerifier).toContain('workflow_call');
    expect(provenanceVerifier).toContain('npm audit signatures');
    expect(provenanceVerifier).toContain('slsa-verifier');
    expect(releaseProvenance).toContain('id-token: write');
    expect(releaseProvenance).toContain('attestations: write');
    expect(releaseProvenance).toContain('actions/attest-build-provenance');
    expect(releaseProvenance).toContain('npm publish --provenance');
  });
});
