/**
 * scopes.mjs §15.4.2 — single source of truth for valid Conventional-Commit
 * scopes.
 *
 * Mirrored by the layer names in `.dependency-cruiser.cjs` and
 * `eslint.config.mjs` (`import-x/no-restricted-paths`). Adding a new layer
 * requires updating all three.
 */
export const validScopes = [
  'agent',
  'application',
  'domain',
  'ports',
  'adapters',
  'controllers',
  'protocols',
  'runtime',
  'memory',
  'tools',
  'observability',
  'auth',
  'config',
  'schemas',
  'tests',
  'ci',
  'docs',
  'deps',
  'release',
  'security',
];
