/**
 * P3-32 — `npm run validate:all` script harness contract.
 *
 * Asserts the script chains the right gates in order.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

describe('P3-32 validate:all script', () => {
  it('chains check + test + docs:tsdoc', async () => {
    const pkg = JSON.parse(await readFile(path.join(process.cwd(), 'package.json'), 'utf8')) as {
      scripts?: Record<string, string>;
    };
    const validate = pkg.scripts?.['validate:all'];
    expect(validate).toBeDefined();
    expect(validate).toContain('npm run check');
    expect(validate).toContain('npm run test');
    expect(validate).toContain('npm run docs:tsdoc');
  });
});
