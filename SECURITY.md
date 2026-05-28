# Security Policy

Source-of-truth: `implementation_andrules.md` §10.4 (S-AU-\* table) and §10.5 (D-1).

This document is the OpenSSF-compatible security policy for `va-op-alpha-ts`.
It satisfies BACKLOG.md item **P0-05** and supports OpenSSF Best Practices
Gold tier criteria (`vulnerability-report-process`, `vulnerability-disclosure`).

---

## 1. Supported Versions

We support the **two most recent minor versions** of `va-op-alpha-ts` and apply
security fixes according to the table below. Versions outside the supported
window receive **no security updates** — upgrade promptly.

| Version                | Status             | Until                     | Security fixes?    |
| ---------------------- | ------------------ | ------------------------- | ------------------ |
| `0.x` (pre-1.0)        | Active development | GA                        | Yes — best-effort  |
| `1.x` (latest minor)   | Supported          | 24 months from GA         | Yes                |
| `1.x` (previous minor) | Supported          | 6 months after next minor | Critical/High only |
| `< 1.0` (after GA)     | EOL                | n/a                       | No                 |

> **GA target:** post-P5 (v1.0.0). Until GA, all versions are pre-release and
> may receive breaking changes between minor bumps.

---

## 2. Reporting a Vulnerability

**Please do NOT open a public GitHub issue for security vulnerabilities.**

### Preferred channel — GitHub private vulnerability reporting

1. Visit <https://github.com/Agentic-IT-Operations-RnD/va-op-alpha-ts/security/advisories/new>
2. Fill in the advisory form (CVSS scoring is optional but appreciated).
3. We acknowledge within **2 business days** and confirm a CVE ID within 5.

### Alternate channel — encrypted email

For reporters who do not have a GitHub account, send an encrypted email to:

- **security@agentic-it-operations.example** _(placeholder — populate with your org's security mailbox before public release)_
- PGP fingerprint: _(populate before public release; OpenSSF Gold requires a valid GPG key here)_
- Public key: _(host at `https://agentic-it-operations.example/.well-known/security-pubkey.asc`)_

### What to include

- Affected version(s) and commit SHA if known.
- Reproduction steps (minimal repro + environment details).
- Impact assessment (data exposure, privilege escalation, DoS, etc.).
- Suggested remediation if you have one.
- Whether you intend to publish details after embargo.

---

## 3. Severity Classification + Response Windows

We classify vulnerabilities using **CVSS v4.0** (CVSS v3.1 fallback for
incompatible CVE entries) and respond to each severity tier within the
following windows:

| Severity     | CVSS range | Acknowledge      | Triage           | Patch released     | Public disclosure      |
| ------------ | ---------- | ---------------- | ---------------- | ------------------ | ---------------------- |
| **Critical** | 9.0–10.0   | 24 h             | 48 h             | 7 days             | 14 days from triage    |
| **High**     | 7.0–8.9    | 2 business days  | 5 business days  | 30 days            | 45 days from triage    |
| **Medium**   | 4.0–6.9    | 5 business days  | 10 business days | 60 days            | 90 days from triage    |
| **Low**      | 0.1–3.9    | 10 business days | next sprint      | next minor release | with the release notes |

The **maximum embargo** for any severity is **90 days from triage**
(coordinated-disclosure default). Reporters who require a longer embargo
must request it explicitly when filing — we evaluate case-by-case.

---

## 4. Key Rotation Policy

Bearer credentials and signing keys used by the agent must be rotated on the
following cadence (mirrors implementation_andrules.md §10.4 S-AU-1):

| Asset                            | Rotation cadence                | Trigger                                 | Owner         |
| -------------------------------- | ------------------------------- | --------------------------------------- | ------------- |
| `BEARER_TOKEN` (legacy)          | 90 days                         | Suspected leak / 90-day timer           | Platform team |
| JWT signing keys (`kid`-rotated) | 30 days (overlap window 7 days) | Scheduled / on suspected leak           | Platform team |
| Cognito client secret            | 180 days                        | Scheduled / on advisory                 | Auth team     |
| `AUDIT_HMAC_KEY`                 | 365 days                        | Scheduled / on suspected leak           | Platform team |
| AWS access keys (CI / CD only)   | 90 days                         | OIDC-based (no long-lived keys in prod) | DevOps team   |
| GPG / SSH commit-signing keys    | 365 days or on user offboarding | Scheduled / immediately on offboarding  | Per-developer |

When an asset is rotated, the old version remains valid for the **overlap
window** (7 days for JWT, 0 days for compromised assets) before being purged.
Rotation events are logged in `docs/security/rotation-log.md` (created in P5).

---

## 5. Past Advisories

| ID         | Date | Severity | Affected | Fixed in | Notes                                        |
| ---------- | ---- | -------- | -------- | -------- | -------------------------------------------- |
| _none yet_ | —    | —        | —        | —        | First advisory will be published here at GA. |

GitHub Security Advisories: <https://github.com/Agentic-IT-Operations-RnD/va-op-alpha-ts/security/advisories>

---

## 6. Hardening + Defense-in-Depth Posture

The repository implements **multiple layers of pre-incident security**, each
mechanically enforced:

| Layer                    | Tool / Control                                                                               | Enforced where                     |
| ------------------------ | -------------------------------------------------------------------------------------------- | ---------------------------------- |
| Pre-commit secret scan   | `gitleaks@8.19.x` (P0-06)                                                                    | `.husky/pre-commit`                |
| CI deep secret scan      | `trufflehog@3.x` (P3-12)                                                                     | `.github/workflows/security.yml`   |
| Dependency vulns         | `npm audit --audit-level=high --omit=dev`                                                    | `npm run audit:security` + CI      |
| Cross-source vulns       | `osv-scanner --recursive` (P3-13)                                                            | `.github/workflows/security.yml`   |
| SAST (TypeScript)        | `semgrep --config=p/typescript` (P3-13)                                                      | `.github/workflows/security.yml`   |
| SAST (OWASP top-10)      | `semgrep --config=p/owasp-top-ten` (P3-13)                                                   | `.github/workflows/security.yml`   |
| Container scan           | `trivy@0.66.x` (SHA-pinned per C-2)                                                          | `.github/workflows/build.yml` (P4) |
| Supply-chain provenance  | SLSA v1.0 build attestations (P4-04)                                                         | Build / release workflow           |
| SBOM                     | CycloneDX via `@cyclonedx/cyclonedx-npm` (P3-23)                                             | `npm run audit:sbom` + release     |
| Branch protection        | GitHub Rulesets — required checks, signed commits, linear history, CODEOWNERS review (P0-07) | `main` branch                      |
| Pre-merge boundary check | `dependency-cruiser@17.4.0` (hexagonal)                                                      | `npm run boundaries` + CI          |
| Pre-merge type/lint      | ESLint 10 strict + `tsc --noEmit` (P0-04)                                                    | `npm run check` + CI               |

---

## 7. Out of Scope

- Vulnerabilities in **third-party dependencies** that have not yet been
  exploited via this codebase — please report those upstream first; we will
  pin / override / replace as soon as the upstream advisory lands.
- Reports requiring **physical access** to a developer's machine.
- Reports based on **misconfiguration of a downstream deployment** that does
  not follow the operator runbook (`RUNBOOK.md`, lands P5).
- Reports requiring **non-default configuration** that violates the operator
  guidance in `implementation_andrules.md` §6 / §10.

---

## 8. Coordinated Disclosure Acknowledgements

We credit reporters by name (or alias, on request) in:

- the GitHub Security Advisory `Credits` block,
- the `CHANGELOG.md` entry for the patch release,
- the `docs/security/hall-of-fame.md` page (P5-08).

If you would prefer to remain anonymous, please say so when filing.

---

_Document version: 1.0 (P0). To propose changes, open a PR against this file
and request review from the security team owners listed in `.github/CODEOWNERS`._
