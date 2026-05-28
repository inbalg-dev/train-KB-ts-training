/**
 * eslint.config.mjs — Strict ESLint 10 flat profile.
 *
 * Source-of-truth: implementation_andrules.md §15.6.2 (canonical).
 * Plugin versions: §15.10 (live npm verified 2026-05-06).
 *
 * Layer order (last-writer-wins inside the same files glob):
 *   1. Global ignores
 *   2. ESLint recommended
 *   3. typescript-eslint recommended (non-type-checked)
 *   4. typescript-eslint strictTypeChecked + stylisticTypeChecked
 *   5. parserOptions for type-aware linting
 *   6. TypeScript rule overrides (the strict bar)
 *   7. import-x with hexagonal-boundary zones
 *   8. unicorn / promise / security / n / regexp
 *   9. TSDoc/JSDoc enforcement (relaxed for now; tightened by P3-01)
 *  10. @stylistic/eslint-plugin (formatting rules retired from typescript-eslint)
 *  11. test-file overrides (tests/**)
 *  12. scripts/* + *.config.ts overrides
 *  13. eslint-config-prettier/flat (must be LAST)
 *
 * Acceptance: `npm run lint -- --max-warnings=0` exits 0 on the bootstrap
 * src/ directory (which is mostly empty until P1 lands the layer skeletons).
 */
import js from '@eslint/js';
import stylistic from '@stylistic/eslint-plugin';
import vitest from '@vitest/eslint-plugin';
import eslintConfigPrettier from 'eslint-config-prettier/flat';
import { createTypeScriptImportResolver } from 'eslint-import-resolver-typescript';
import importX from 'eslint-plugin-import-x';
import jsdoc from 'eslint-plugin-jsdoc';
import n from 'eslint-plugin-n';
import promise from 'eslint-plugin-promise';
import security from 'eslint-plugin-security';
import tsdoc from 'eslint-plugin-tsdoc';
import unicorn from 'eslint-plugin-unicorn';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  // ---- 1: global ignores ------------------------------------------------
  {
    ignores: [
      'node_modules/**',
      'dist/**',
      'build/**',
      'coverage/**',
      'docs-site/**',
      '.artifacts/**',
      'cdk.out/**',
      '*.tsbuildinfo',
      '.cache/**',
      'eslint.config.mjs',
      'commitlint.config.mjs',
      'lint-staged.config.mjs',
      'scopes.mjs',
      'vitest.config.ts',
      'tsup.config.ts',
      '.dependency-cruiser.cjs',
      '*.cjs',
    ],
  },

  // ---- 2: ESLint recommended -------------------------------------------
  js.configs.recommended,

  // ---- 3: typescript-eslint recommended (non-type-checked) -------------
  ...tseslint.configs.recommended,

  // ---- 4: typescript-eslint strict + stylistic + type-checked ----------
  ...tseslint.configs.strictTypeChecked,
  ...tseslint.configs.stylisticTypeChecked,

  // ---- 5: parser options for type-aware linting ------------------------
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
        ecmaVersion: 'latest',
        sourceType: 'module',
      },
    },
  },

  // ---- 6: TypeScript rule overrides (the strict bar) -------------------
  {
    files: ['src/**/*.ts'],
    rules: {
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': ['error', { checksVoidReturn: true }],
      '@typescript-eslint/no-unsafe-argument': 'error',
      '@typescript-eslint/no-unsafe-assignment': 'error',
      '@typescript-eslint/no-unsafe-call': 'error',
      '@typescript-eslint/no-unsafe-member-access': 'error',
      '@typescript-eslint/no-unsafe-return': 'error',
      '@typescript-eslint/strict-boolean-expressions': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      '@typescript-eslint/no-non-null-assertion': 'error',
      '@typescript-eslint/explicit-module-boundary-types': 'error',
      '@typescript-eslint/no-explicit-any': [
        'error',
        { fixToUnknown: true, ignoreRestArgs: false },
      ],
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { fixStyle: 'separate-type-imports', prefer: 'type-imports' },
      ],
      '@typescript-eslint/consistent-type-definitions': ['error', 'interface'],
      '@typescript-eslint/no-unnecessary-condition': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
    },
  },

  // ---- 7: import-x with hexagonal-boundary zones -----------------------
  {
    files: ['src/**/*.ts'],
    plugins: { 'import-x': importX },
    settings: {
      'import-x/resolver-next': [createTypeScriptImportResolver({ alwaysTryTypes: true })],
    },
    rules: {
      'import-x/no-unresolved': 'error',
      'import-x/no-cycle': ['error', { maxDepth: Number.POSITIVE_INFINITY }],
      'import-x/no-self-import': 'error',
      'import-x/no-internal-modules': [
        'error',
        {
          allow: [
            '*/index.ts',
            '*/index.{js,mjs}',
            '@/**/index.{ts,js,mjs}',
            '@langchain/core/messages',
            '@langchain/core/tools',
            'dotenv/config',
          ],
        },
      ],
      'import-x/no-restricted-paths': [
        'error',
        {
          zones: [
            {
              target: 'src/domain/**',
              from: [
                'src/application/**',
                'src/ports/**',
                'src/adapters/**',
                'src/runtime/**',
                'src/controllers/**',
                'src/protocols/**',
              ],
            },
            {
              target: 'src/ports/**',
              from: [
                'src/application/**',
                'src/adapters/**',
                'src/runtime/**',
                'src/controllers/**',
                'src/protocols/**',
              ],
            },
            {
              target: 'src/application/**',
              from: ['src/adapters/**', 'src/runtime/**', 'src/controllers/**', 'src/protocols/**'],
            },
            {
              target: 'src/adapters/**',
              from: ['src/runtime/**', 'src/controllers/**', 'src/protocols/**'],
            },
            { target: 'src/controllers/**', from: ['src/runtime/**'] },
          ],
        },
      ],
    },
  },

  // ---- 8: unicorn / promise / security / n / regexp --------------------
  {
    files: ['src/**/*.ts'],
    plugins: { unicorn, promise, security, n },
    rules: {
      ...unicorn.configs['flat/recommended'].rules,
      'unicorn/prevent-abbreviations': [
        'error',
        {
          allowList: {
            req: true,
            res: true,
            ctx: true,
            env: true,
            db: true,
            args: true,
            props: true,
            opts: true,
            ref: true,
            fn: true,
            e: true,
            utils: true,
            Utils: true,
            UtilsPlaceholder: true,
          },
        },
      ],
      'unicorn/no-null': 'error',
      'unicorn/no-array-for-each': 'error',
      'unicorn/prefer-top-level-await': 'error',
      'unicorn/filename-case': [
        'error',
        { case: 'camelCase', ignore: ['^[A-Z][A-Za-z]+\\.(ts|tsx)$'] },
      ],

      ...promise.configs['flat/recommended'].rules,

      ...security.configs.recommended.rules,
      'security/detect-non-literal-fs-filename': 'error',
      'security/detect-object-injection': 'error',
      'security/detect-unsafe-regex': 'error',

      'n/no-process-env': 'error',
      'n/no-sync': 'error',
      'n/no-deprecated-api': 'error',
    },
  },

  // ---- 9: TSDoc/JSDoc enforcement (P3-01 tightens further) -------------
  {
    files: ['src/**/*.ts'],
    plugins: { jsdoc, tsdoc },
    rules: {
      ...jsdoc.configs['flat/recommended-typescript-error'].rules,
      'tsdoc/syntax': 'error',
      'jsdoc/require-jsdoc': [
        'error',
        {
          publicOnly: true,
          require: {
            FunctionDeclaration: true,
            MethodDefinition: true,
            ClassDeclaration: true,
            ArrowFunctionExpression: true,
          },
        },
      ],
      'jsdoc/require-description': 'error',
      'jsdoc/require-description-complete-sentence': 'error',
      'jsdoc/require-param': 'error',
      'jsdoc/require-param-description': 'error',
      'jsdoc/require-returns': 'error',
      'jsdoc/require-returns-description': 'error',
      'jsdoc/require-throws': 'error',
      // TSDoc uses {@link TypeName} for types in @throws, not bare {TypeName}.
      // Conflicts with `tsdoc/syntax`; we keep TSDoc-style {@link X}.
      'jsdoc/require-throws-type': 'off',
      'jsdoc/no-undefined-types': 'error',
      'jsdoc/check-tag-names': [
        'error',
        { definedTags: ['internal', 'beta', 'experimental', 'sealed', 'remarks', 'public'] },
      ],
      'jsdoc/sort-tags': 'error',
      'jsdoc/require-param-type': 'off',
      'jsdoc/require-returns-type': 'off',
    },
    settings: { jsdoc: { mode: 'typescript' } },
  },

  // ---- 10: @stylistic/eslint-plugin ------------------------------------
  stylistic.configs.customize({
    indent: 2,
    quotes: 'single',
    semi: true,
    jsx: false,
    arrowParens: true,
    braceStyle: '1tbs',
  }),

  // ---- 11: test-file overrides -----------------------------------------
  {
    files: ['tests/**/*.{test,spec}.ts', 'src/**/__tests__/**/*.{test,spec}.ts'],
    plugins: { vitest },
    rules: {
      ...vitest.configs.recommended.rules,
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      'unicorn/no-null': 'off',
      'unicorn/prevent-abbreviations': 'off',
      'security/detect-object-injection': 'off',
      'n/no-process-env': 'off',
      '@typescript-eslint/no-floating-promises': 'error',
      'vitest/expect-expect': 'error',
      'vitest/no-disabled-tests': 'error',
      'vitest/no-focused-tests': 'error',
    },
  },

  // ---- 12: scripts/* + *.config.ts overrides ---------------------------
  {
    files: ['scripts/**/*.ts', '*.config.ts', '*.config.mjs'],
    plugins: { n, security },
    rules: {
      'n/no-process-env': 'off',
      'no-console': 'off',
      '@typescript-eslint/explicit-module-boundary-types': 'off',
      '@typescript-eslint/restrict-template-expressions': [
        'error',
        { allowNumber: true, allowBoolean: true },
      ],
      'unicorn/no-process-exit': 'off',
      'security/detect-child-process': 'off',
      'security/detect-non-literal-fs-filename': 'off',
      'security/detect-object-injection': 'off',
      'sonarjs/cognitive-complexity': 'off',
    },
  },

  // ---- 13: prettier (must be LAST) -------------------------------------
  eslintConfigPrettier,
);
