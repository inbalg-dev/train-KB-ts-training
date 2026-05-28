/**
 * Dependency-cruiser config — hexagonal-architecture boundary enforcement.
 *
 * Source-of-truth: implementation_andrules.md §5.5 + §11.7 + §15.6.3.
 * Mirrored by `import-x/no-restricted-paths` in `eslint.config.mjs`.
 * Contract test in tests/contract/repoShape.test.ts (P3-26) enforces the
 * two configs name the same six layers.
 */
module.exports = {
  forbidden: [
    {
      name: 'application-no-adapters',
      severity: 'error',
      comment: 'Application MUST NOT depend on adapters (hexagonal boundary).',
      from: { path: '^src/application' },
      to: { path: '^src/adapters' },
    },
    {
      name: 'application-no-runtime',
      severity: 'error',
      comment: 'Application MUST NOT depend on runtime (hexagonal boundary).',
      from: { path: '^src/application' },
      to: { path: '^src/runtime' },
    },
    {
      name: 'application-no-controllers',
      severity: 'error',
      comment: 'Application MUST NOT depend on controllers (hexagonal boundary).',
      from: { path: '^src/application' },
      to: { path: '^src/controllers' },
    },
    {
      name: 'domain-pure',
      severity: 'error',
      comment: 'Domain MUST NOT depend on adapters, runtime, controllers, application, or sdk.',
      from: { path: '^src/domain' },
      to: { path: '^src/(adapters|runtime|controllers|application|sdk)' },
    },
    {
      name: 'ports-pure',
      severity: 'error',
      comment: 'Ports MUST NOT depend on adapters or runtime.',
      from: { path: '^src/ports' },
      to: { path: '^src/(adapters|runtime)' },
    },
    {
      name: 'protocols-pure',
      severity: 'error',
      comment: 'Protocols MUST NOT depend on adapters, runtime, application, or controllers.',
      from: { path: '^src/protocols' },
      to: { path: '^src/(adapters|runtime|application|controllers)' },
    },
    {
      name: 'no-circular',
      severity: 'error',
      comment: 'Circular dependencies break tree-shaking and confuse the type-checker.',
      from: {},
      to: { circular: true },
    },
    {
      name: 'no-orphans',
      severity: 'warn',
      comment: 'Orphan modules (not imported anywhere) usually indicate dead code.',
      from: {
        orphan: true,
        pathNot: ['(\\.d\\.ts)$', '\\.types\\.ts$', 'src/index\\.ts$'],
      },
      to: {},
    },
  ],
  options: {
    doNotFollow: { path: ['node_modules', 'dist', 'coverage', '.artifacts'] },
    tsConfig: { fileName: 'tsconfig.json' },
    tsPreCompilationDeps: true,
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node'],
    },
    reporterOptions: { dot: { collapsePattern: 'node_modules/[^/]+' } },
  },
};
