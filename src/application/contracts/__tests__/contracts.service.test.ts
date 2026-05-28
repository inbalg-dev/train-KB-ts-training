/**
 * Unit tests — vertical-agent contract loader.
 * @remarks Acceptance for P1-03: the loader rejects when any of the 8
 * required files is missing, and produces a deterministic content hash.
 */
import { describe, expect, it } from 'vitest';

import { CONTRACT_REQUIRED_FILES, ContractsMissingFilesError, loadContractBundle } from '../index.js';
import type { ContractFileBytes } from '../index.js';

const encoder = new TextEncoder();

function bytesFor(relativePath: string, body: string): ContractFileBytes {
  return { relativePath, bytes: encoder.encode(body) };
}

function fakeFullBundle(): ContractFileBytes[] {
  return CONTRACT_REQUIRED_FILES.map((name, index) =>
    bytesFor(name, `# stub ${name}\n\nVersion ${(index + 1).toString()}\n`),
  );
}

describe('loadContractBundle', () => {
  it('produces a deterministic bundleSha256 regardless of input order', () => {
    const a = loadContractBundle(fakeFullBundle());
    const reordered = [...fakeFullBundle()].toReversed();
    const b = loadContractBundle(reordered);
    expect(a.bundleSha256).toBe(b.bundleSha256);
  });

  it('produces different bundleSha256 when content changes', () => {
    const a = loadContractBundle(fakeFullBundle());
    const mutated = fakeFullBundle();
    mutated[0] = bytesFor(mutated[0]!.relativePath, '# tampered\n');
    const b = loadContractBundle(mutated);
    expect(a.bundleSha256).not.toBe(b.bundleSha256);
  });

  it('rejects when any of the 8 required files is missing', () => {
    const partial = fakeFullBundle().slice(0, 4);
    expect(() => loadContractBundle(partial)).toThrow(ContractsMissingFilesError);
  });

  it('exposes CONTRACT_REQUIRED_FILES of length 8 (Python parity)', () => {
    expect(CONTRACT_REQUIRED_FILES).toHaveLength(8);
  });
});
