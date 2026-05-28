/**
 * commitlint config — Conventional Commits 1.0.0 + DCO sign-off.
 *
 * Source-of-truth: implementation_andrules.md §15.4.2.
 * Pinned to @commitlint/cli@^20.5.0.
 *
 * The `signed-off-by` rule enforces DCO (Developer Certificate of Origin) on
 * every commit — a hard requirement for OpenSSF Best Practices Gold.
 */
import { validScopes } from './scopes.mjs';

export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'type-enum': [
      2,
      'always',
      [
        'feat',
        'fix',
        'perf',
        'refactor',
        'docs',
        'test',
        'build',
        'ci',
        'chore',
        'revert',
        'style',
      ],
    ],
    'scope-enum': [2, 'always', validScopes],
    'scope-empty': [1, 'never'],
    'subject-case': [2, 'always', ['lower-case', 'sentence-case']],
    'subject-empty': [2, 'never'],
    'subject-full-stop': [2, 'never', '.'],
    'header-max-length': [2, 'always', 100],
    'body-max-line-length': [2, 'always', 100],
    'body-leading-blank': [2, 'always'],
    'footer-leading-blank': [2, 'always'],
    // DCO sign-off: warning locally; HARD enforcement is server-side via the
    // dcoapp/app GitHub bot at PR-merge time (per §15.5.5). This avoids local
    // false-negatives when a commit-msg-template tool (e.g. Cursor's
    // Co-authored-by injector) appends trailers AFTER the developer's
    // Signed-off-by line and breaks the contiguous trailer block.
    'signed-off-by': [1, 'always', 'Signed-off-by:'],
  },
};
