# Compliance Matrix

| Control | Backlog / plan ref | Evidence |
| ------- | ------------------ | -------- |
| Access control | §4 / P2-23 / P4-03 | two-tier agent card, AWS OIDC |
| Auditability | §10.5 / P2-27 | SLSA provenance + audit signatures |
| Data retention | §4 / P2-28 | TTL, soft-delete, tenant erase |
| Secret handling | §10.5 / P2-21 | PII redactor tests |
| Artifact safety | §10.5 / P2-22 | scanner pipeline tests |
| Prompt-injection defense | §10.5 / P2-29 | content scanner port + adapter |
| Supply chain | §14.12 / P2-26 / P2-27 | ignore-scripts, Socket, provenance |
| Runtime hardening | §4 / P2-25 | Helmet, CORS, body limit |
