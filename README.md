# train-kb-ts-training

> **Training fork.** This repository is a clean snapshot of
> [`Agentic-IT-Operations-RnD/va-op-alpha-ts`](https://github.com/Agentic-IT-Operations-RnD/va-op-alpha-ts)
> used to practice the Agentic IT Operations onboarding labs. The bootstrap and
> intentional divergences are tracked in [`docs/provenance.md`](./docs/provenance.md).
> The original starter-kit content begins below.
>
> Lab tracker: [`Agentic-IT-Operations-RnD/train-KB#1`](https://github.com/Agentic-IT-Operations-RnD/train-KB/issues/1)

---

# va-op-alpha-ts

[![CI](https://github.com/Agentic-IT-Operations-RnD/va-op-alpha-ts/actions/workflows/ci.yml/badge.svg)](https://github.com/Agentic-IT-Operations-RnD/va-op-alpha-ts/actions/workflows/ci.yml)
[![Node 22 LTS](https://img.shields.io/badge/node-%3E%3D22.19-brightgreen)](https://nodejs.org)
[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)
[![Conventional Commits](https://img.shields.io/badge/Conventional%20Commits-1.0.0-yellow.svg)](https://conventionalcommits.org)
[![Security: OSV-Scanner](https://img.shields.io/badge/security-osv--scanner-informational)](https://osv.dev)
[![Coverage: ≥ 80%](https://img.shields.io/badge/coverage-%E2%89%A580%25-brightgreen)](./.github/workflows/ci.yml)
[![OpenSSF Best Practices](https://img.shields.io/badge/OpenSSF-Best%20Practices%20Gold-gold)](https://www.bestpractices.dev/)
[![SLSA Level 3](https://img.shields.io/badge/SLSA-L3-blue)](https://slsa.dev)
[![SBOM: CycloneDX](https://img.shields.io/badge/SBOM-CycloneDX-orange)](https://cyclonedx.org/)
[![REUSE compliant](https://img.shields.io/badge/REUSE-compliant-success)](https://reuse.software)
[![DCO](https://img.shields.io/badge/DCO-required-yellow)](https://developercertificate.org/)
[![Sigstore signed](https://img.shields.io/badge/Sigstore-signed-blueviolet)](https://www.sigstore.dev)

IT Operations Agent — pure-TypeScript port of [`va-op-alpha`](https://github.com/Agentic-IT-Operations-RnD/va-op-alpha) with identical capabilities.

## Overview

`va-op-alpha-ts` is a single-tenant-per-runtime, hexagonally-architected
TypeScript agent for IT Operations — task ingestion, RCA, codefix, change
requests, and remediation — that exposes A2A v0.5+ and MCP 2025-06-18 over
JSON-RPC and runs unchanged on local Node 22, in a hardened OCI image, and on
AWS Bedrock AgentCore.

The runtime is opinionated about safety: every memory write is scanned for
prompt-injection patterns, every artifact is layered-scanned (size + MIME +
hash + EICAR + zip-bomb + YARA), every JSON-RPC batch is depth- and
size-bounded, and every secret is redacted before persistence using a hybrid
regex + Shannon-entropy redactor.

## Architecture

The full architecture lives in [`implementation_andrules.md`](implementation_andrules.md)
(authoritative §1–§15). High-level layer diagram:

```mermaid
flowchart LR
  subgraph Outer["External I/O"]
    A[A2A JSON-RPC] -->|bearer| C
    M[MCP 2025-06-18] -->|bearer| C
    Cloud[AWS Bedrock AgentCore] --> R
  end
  subgraph Runtime["Runtime"]
    R[Fastify + Helmet + CORS] --> C[Controllers]
    C --> App[Application services]
    App --> D[Domain]
    App --> P[Ports]
    P -->|impls| Ad[Adapters]
  end
  Ad -->|sqlite/s3/bedrock| Out[(External resources)]
  D -.->|policy| Sec[ContentSafetyScanner / PII redactor / ArtifactScanner]
```

Layer rules (enforced by `import-x/no-restricted-paths` and
`dependency-cruiser`):

- `domain/` is pure; depends only on stdlib.
- `ports/` may depend on `domain/`.
- `application/` may depend on `domain/` and `ports/` only.
- `adapters/` may depend on `domain/`, `ports/`, and `application/`.
- `controllers/`, `protocols/`, `runtime/` sit on top.

## Quick start

### Local Node 22

Requires Node 22.19.0 LTS (see `.nvmrc`).

```bash
nvm use            # or: corepack enable && nvm install
npm ci --ignore-scripts
npm run check      # format:check + lint + typecheck + boundaries
npm test           # unit + contract + e2e
```

### Local Docker

```bash
docker build -t va-op-alpha-ts:dev .
docker run --rm -p 8080:8080 \
  -e VA_OP_TENANT_ID=tenant-a \
  -e VA_OP_BUNDLE_HASH=$(git rev-parse HEAD) \
  va-op-alpha-ts:dev
curl -fsS http://localhost:8080/health
```

### AWS production

```bash
# OIDC-assumed role; no long-lived keys required.
npm run cdk:deploy:prod    # synth → cfn-guard → cdk-nag → deploy
npm run smoke:prod         # post-deploy SLO probe
```

## HelloITWorld

A 60-second walkthrough exercising the full `hello/say → hello/status`
A2A round-trip on a fresh checkout. Two equivalent paths — the first is
fully in-process (no port, no tokens), the second matches what a deployed
pod looks like and is the parity counterpart to Python's
`uvicorn va_op_alpha.runtime.app:create_app`:

```bash
git clone https://github.com/Agentic-IT-Operations-RnD/va-op-alpha-ts.git
cd va-op-alpha-ts
nvm use
npm ci --ignore-scripts

# Option A — single command, in-process Fastify + agent registry:
npm run verify:hello-agent

# Option B — live HTTP server (mirrors production):
npm run dev &                  # starts the runtime on :8080 with hello_agent registered
sleep 2
npm run smoke:dev-server       # issues real HTTP hello/say + hello/status calls
```

Both paths print the resulting JSON-RPC envelopes and exit 0 on success.
`scripts/helloItworld.ts` is the seeded-fixture variant the CI contract
test runs against, and it now exercises the same `hello/say` flow
in-process.

## Multi-agent walkthrough

The pod ships two registered agents (`hello_agent`, `echo_agent`) and a
deterministic demo that proves the orchestrator can route one user
request across both — passing `hello_agent`'s greeting into
`echo_agent`'s transform via the orchestrator's `{{step:N}}`
substitution:

```bash
npm run run:two-agents-orchestrated
```

The plan is fixed (no LLM keys required):

```text
step 0: hello_agent.hello/say     input="greet enthusiastically to Ada Lovelace"
step 1: echo_agent.echo/transform input='{"text": "{{step:0}}", "mode": "shout"}'
                                  dependsOn=[0]
```

The script prints every per-step result and the final transformed
greeting, asserting that the upstream agent's output really flowed into
the downstream one (`output.toUpperCase()` contains `ADA LOVELACE` and
ends with `!`).

## Status

103 backlog issues are closing in this release sweep — see
[`BACKLOG.md`](BACKLOG.md) for the priority-ordered roadmap and the matching
[GitHub Issues](https://github.com/Agentic-IT-Operations-RnD/va-op-alpha-ts/issues).

## Documents

| Document                                                   | Purpose                                                     |
| ---------------------------------------------------------- | ----------------------------------------------------------- |
| [`implementation_andrules.md`](implementation_andrules.md) | Authoritative architecture + rules (15 sections, 14k lines) |
| [`BACKLOG.md`](BACKLOG.md)                                 | Priority-ordered backlog of every planned feature/task      |
| [`CHANGELOG.md`](CHANGELOG.md)                             | Release notes, Keep-a-Changelog format                      |
| [`docs/adr/index.md`](docs/adr/index.md)                   | Architecture Decision Records                               |
| [`docs/THREAT_MODEL.md`](docs/THREAT_MODEL.md)             | STRIDE-coverage threat model                                |
| [`docs/RUNBOOK.md`](docs/RUNBOOK.md)                       | Production operations runbook                               |
| [`docs/AGENT_CARD.md`](docs/AGENT_CARD.md)                 | A2A v0.5+ agent card spec                                   |
| [`docs/COMPLIANCE.md`](docs/COMPLIANCE.md)                 | Compliance matrix (SOC2/ISO27001/HIPAA mappings)            |
| [`OSS_CERTIFICATION.md`](OSS_CERTIFICATION.md)             | OSS certification gates (Scorecard, REUSE, BPB Gold, …)     |
| [`AWS_CERTIFICATION.md`](AWS_CERTIFICATION.md)             | AWS certification gates (cdk-nag, cfn-guard, OPA, …)        |

## Contributing

See [`CONTRIBUTING.md`](CONTRIBUTING.md) and our
[`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md). All commits must be DCO
signed-off and follow [Conventional Commits](https://conventionalcommits.org).

## Citation

If you use this software academically, please cite us — see
[`CITATION.cff`](CITATION.cff).

## License

Apache-2.0. See [LICENSE](LICENSE).
