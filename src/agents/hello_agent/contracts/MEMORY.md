# MEMORY — hello_agent

The agent keeps a per-process map keyed by `runId` of the last
LangGraph run. There is no cross-process persistence and no tenant
scoping beyond the `tenantId` echoed back in the response. Memory
artifacts MUST be added here before they appear in `application.ts`.
