import { describe, expect, it } from 'vitest';

import { runLocalCertification } from '../index.js';

describe('local certification', () => {
  it('passes the deterministic platform-layer matrix', () => {
    const report = runLocalCertification();
    expect(report.passed, `failed required checks: ${report.failedRequiredChecks.join(', ')}`).toBe(true);
    expect(report.failedRequiredChecks).toHaveLength(0);
  });

  it('records at least one check per platform layer', () => {
    const report = runLocalCertification();
    const layers = new Set(report.checks.map((check) => check.layer));
    expect(layers).toContain('protocols');
    expect(layers).toContain('schemas');
    expect(layers).toContain('runtime');
    expect(layers).toContain('policy');
    expect(layers).toContain('manners');
    expect(layers).toContain('evaluation');
  });
});
