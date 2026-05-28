/**
 * lint-staged config — strict per-commit gates.
 *
 * Source-of-truth: implementation_andrules.md §15.5.2.
 * Pinned to lint-staged@^16.4.0, tsc-files@^1.1.4.
 *
 * P0 baseline ships steps 1-3 (Prettier, ESLint, tsc-files). Steps 4-6
 * (vitest related, gitleaks, schema validators) land alongside their
 * dependencies:
 *   - Step 4 (vitest related)  → P3-04 (UT framework lands first tests)
 *   - Step 5 (gitleaks protect) → P0-06 (gitleaks binary integration)
 *   - Step 6 (schema validators) → P3-26 (config schema validators)
 *
 * Performance target: p95 < 8 s on M-series Mac, p95 < 15 s on Linux CI
 * (measured by P3-07 contract test against tests/fixtures/husky-hashes.json).
 */
export default {
  // Step 1 — Prettier on all formatable files (must run first; subsequent
  // linters then read formatted output).
  '**/*.{ts,tsx,js,mjs,cjs,json,jsonc,yml,yaml,md,css,html}':
    'prettier --write --cache --cache-strategy=metadata',

  // Step 2 — ESLint on TS/JS only with --fix and --max-warnings=0.
  // --no-warn-ignored avoids hard-failure when lint-staged passes a file
  // matched by eslint.config.mjs's `ignores` glob (e.g. *.config.mjs).
  '**/*.{ts,tsx,mjs,cjs}':
    'eslint --fix --max-warnings=0 --no-warn-ignored --cache --cache-location node_modules/.cache/eslint/',

  // Step 3 — TypeScript type-check on staged TS files only via tsc-files
  '**/*.ts?(x)': () => 'tsc-files --noEmit',
};
