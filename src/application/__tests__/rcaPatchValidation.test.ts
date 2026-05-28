import { describe, expect, it } from 'vitest';

import { RcaPatchValidationError, validateRcaGeneratedPatch } from '../index.js';

const testRedactor = {
  redact: (text: string) => text.replaceAll('alice@example.com', '[REDACTED_EMAIL]'),
};

describe('P2-18 RCA patch validation', () => {
  it('rejects unsigned dependency additions', () => {
    expect(() =>
      validateRcaGeneratedPatch({
        dependencies: [{ name: 'left-pad', signatureVerified: false, version: '1.3.0' }],
        patch: 'diff --git a/package.json b/package.json',
        piiRedactor: testRedactor,
      }),
    ).toThrow(RcaPatchValidationError);
  });

  it('redacts secrets in generated diffs when dependencies are signature verified', () => {
    expect(
      validateRcaGeneratedPatch({
        dependencies: [{ name: 'zod', signatureVerified: true, version: '4.4.0' }],
        patch: '+ const email = "alice@example.com";',
        piiRedactor: testRedactor,
      }),
    ).toEqual({
      patch: '+ const email = "[REDACTED_EMAIL]";',
      redacted: true,
    });
  });
});
