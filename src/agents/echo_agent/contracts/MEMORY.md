# MEMORY — echo_agent

Stored shapes:

- `EchoAgentRun` — `{ runId, tenantId, text, mode, output, completedAt }`.

Retention: in-memory only. Runs live for the lifetime of the process.

Tenant scoping: every run carries a `tenantId` and `echo/status`
lookups SHOULD be tenant-checked at the controller boundary (the
pod-wide guardrail chain handles this in the JSON-RPC dispatcher).
