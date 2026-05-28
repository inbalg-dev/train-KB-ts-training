# Invocation contract — Python-parity stub

Source-of-truth: `implementation_andrules.md` §4.2, §4.4 (invocation envelope).

The verbatim port from `va-op-alpha/vertical-agent/invocation.md` lands in **P2-06** with the invocation application service and `controllers/http/invocation`.

## Scope

The `/api/tasks/send` and `/api/tasks/send-subscribe` semantics, including SSE event ordering and the deterministic-by-default repair envelope.
