# Threat Model

## Scope

This STRIDE model covers all six production layers: domain, ports, application,
adapters, controllers/protocols, and runtime/deployment.

## STRIDE coverage

| Category | Representative threat | Control |
| -------- | --------------------- | ------- |
| Spoofing | Bearer token reuse | Fastify JWT verification + timing-safe comparison |
| Tampering | Artifact mutation after scan | SHA-256 scan result + WORM audit append |
| Repudiation | Missing task audit trail | Hash-chained audit records |
| Information disclosure | Secret leakage in artifacts | Regex + entropy PII redactor |
| Denial of service | JSON-RPC batch bomb | batch/depth/body limits + token bucket |
| Elevation of privilege | Prompt injection via memory | Jailbreak scanner on retrieval |

## Layer risks

1. Domain: invalid task transitions; mitigated by FSM exhaustiveness tests.
2. Ports: unsafe adapter contracts; mitigated by strict TypeScript and TSDoc.
3. Application: tenant mixups; mitigated by tenant-scoped inputs and tests.
4. Adapters: storage leakage; mitigated by path normalization and redaction.
5. Controllers: protocol smuggling; mitigated by schema and JSON-RPC gates.
6. Runtime: public exposure; mitigated by Helmet, CORS, body limits, rate limits.
