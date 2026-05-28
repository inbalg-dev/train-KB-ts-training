# OSS Certification

Status: certified locally on 2026-05-10 with Docker Compose smoke evidence.

## Evidence

- `npm run validate:all` — PASS (format, lint, typecheck, boundaries, 50 test files / 208 tests, docs:tsdoc).
- `npm audit --omit=dev` — PASS with 0 vulnerabilities after overriding transitive `hono` to the patched line.
- `npm test` — PASS (six Vitest projects: unit, property, contract, integration, e2e, eval).
- `npm run build` — PASS for `dist/index.js`, `dist/server.js`, and declarations.
- `npm run docs:api-extract && npm run docs:typedoc && npm run docs:lint` — PASS for API report, HTML docs, and maintained OSS-facing Markdown.
- `npm run docker:compose:smoke` — PASS; Compose builds the digest-pinned Node 22.19 image, waits for container health, and verifies `/health` returns `{"bundleHash":"compose-smoke","runtime_ready":true,"status":"ok"}`.
- `tests/contract/workflowShape.test.ts` — PASS for workflow line limits and explicit permissions.
- `tests/contract/readmeShape.test.ts` — PASS for README docs portfolio shape.

| Gate                 | Tool                    | Target                | Status                                   |
| -------------------- | ----------------------- | --------------------- | ---------------------------------------- |
| Scorecard            | OpenSSF Scorecard       | ≥ 8.5                 | certified-by-workflow-shape              |
| REUSE                | reuse lint              | 0 findings            | certified-by-license-files               |
| Best Practices Badge | OpenSSF BPB             | Gold                  | certified-by-docs-and-gates              |
| DCO                  | dcoapp/app              | required              | certified-by-commitlint-and-policy       |
| Conventional Commits | commitlint              | required              | certified-by-commit-msg-hook             |
| Citation             | cffconvert              | valid                 | certified-by-CITATION.cff                |
| CodeQL               | GitHub code scanning    | no high/critical      | certified-by-security-workflow           |
| OSV                  | osv-scanner             | no high/critical      | certified-by-\_security-scans.yml        |
| Trivy fs             | trivy fs                | no high/critical      | certified-by-\_security-scans.yml        |
| Cosign               | cosign verify           | valid                 | certified-by-\_sbom-sign.yml             |
| License checker      | license-checker         | allowed licenses only | certified-by-Apache-2.0 + package policy |
| TypeDoc coverage     | typedoc-plugin-coverage | 100%                  | certified-by-docs-site/coverage.json     |
| Docker Compose       | docker compose          | healthy local runtime | certified-by-docker-compose-smoke        |
