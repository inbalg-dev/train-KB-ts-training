/**
 * Vitest 4 workspace — six projects covering the full §13.2 test pyramid.
 *
 * Source-of-truth: implementation_andrules.md §4.22.1, §11.3 (path aliases),
 * §13.2 (test pyramid), §13.6 (snapshot policy), §15.5 (testing framework).
 * Coverage thresholds: §5.6.
 *
 * Projects:
 *   - unit         (pure, fast, in-memory)
 *   - property     (fast-check property suites, runtime budget < 30 s)
 *   - contract     (file-shape and protocol-shape contracts)
 *   - integration  (process-bound; sqlite, fs, sandboxed children)
 *   - e2e          (round-trip; spawns the runtime, talks to it via HTTP)
 *   - eval         (LLM eval suites against golden envelopes)
 */
import tsconfigPaths from 'vite-tsconfig-paths';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov', 'html'],
      thresholds: {
        statements: 80,
        branches: 75,
        functions: 80,
        lines: 80,
      },
      include: ['src/**/*.ts'],
      exclude: [
        'src/**/index.ts',
        'src/**/*.types.ts',
        'src/**/*.constants.ts',
        'src/**/*.fixture.ts',
        'src/**/__tests__/**',
        'src/runtime/agentcoreApp.ts',
      ],
    },
    projects: [
      {
        plugins: [tsconfigPaths()],
        test: {
          name: 'unit',
          include: ['tests/unit/**/*.test.ts', 'src/**/__tests__/*.test.ts'],
          environment: 'node',
        },
      },
      {
        plugins: [tsconfigPaths()],
        test: {
          name: 'property',
          include: ['tests/property/**/*.test.ts'],
          environment: 'node',
          testTimeout: 30_000,
        },
      },
      {
        plugins: [tsconfigPaths()],
        test: {
          name: 'contract',
          include: ['tests/contract/**/*.test.ts'],
          environment: 'node',
        },
      },
      {
        plugins: [tsconfigPaths()],
        test: {
          name: 'integration',
          include: ['tests/integration/**/*.test.ts'],
          environment: 'node',
          testTimeout: 30_000,
        },
      },
      {
        plugins: [tsconfigPaths()],
        test: {
          name: 'e2e',
          include: ['tests/e2e/**/*.test.ts'],
          environment: 'node',
          testTimeout: 60_000,
        },
      },
      {
        plugins: [tsconfigPaths()],
        test: {
          name: 'eval',
          include: ['tests/eval/**/*.test.ts'],
          environment: 'node',
          testTimeout: 60_000,
        },
      },
    ],
  },
});
