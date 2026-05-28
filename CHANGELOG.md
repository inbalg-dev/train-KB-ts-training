# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Closes 103 backlog items P2-01..P2-29, P3-01..P3-35, P4-01..P4-20, P5-01..P5-20
  in a single sweep — see commit body for the full list.
- OSS certification (12 gates) — `OSS_CERTIFICATION.md`.
- AWS certification (15 gates) — `AWS_CERTIFICATION.md`.

### Changed

- README scaffold expanded to the §15.1 portfolio shape (overview, architecture
  mermaid, quick-start A/B/C, HelloITWorld, license, badges).

### Security

- PII redaction expanded with GitHub OAuth, OpenAI Project, and Anthropic key
  patterns plus Shannon-entropy fallback (P2-21).
- Layered artifact scanner (EICAR + zip-bomb + YARA) (P2-22).
- Two-tier agent card response gating (P2-23).
- Token-bucket per-tenant rate limit and JSON-RPC batch/depth caps (P2-24).
- Helmet + CORS + body-size policy on the runtime (P2-25).
- `npm ci --ignore-scripts` everywhere + Socket.dev PR gate (P2-26).
- SLSA L3 provenance attestation + `npm publish --provenance` (P2-27).
- TTL/soft-delete/tenant-erasure on `LocalSqliteMemoryAdapter` (P2-28).
- Prompt-injection scanner (DAN/STAN/jailbreak/system-prompt-leak) (P2-29).

## [0.0.0] — 2026-05-09

- Repository scaffold; foundation issues P0/P1 closed.

[Unreleased]: https://github.com/Agentic-IT-Operations-RnD/va-op-alpha-ts/compare/v0.0.0...HEAD
[0.0.0]: https://github.com/Agentic-IT-Operations-RnD/va-op-alpha-ts/releases/tag/v0.0.0
