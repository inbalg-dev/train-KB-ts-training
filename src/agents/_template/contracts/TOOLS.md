---
agent: '_template'
vertical: 'tools'
version: '0.0.1'
---

# TOOLS — \_template

> Every external surface the agent reaches (HTTP, file system,
> subprocess, MCP server, sandbox, vector store, …) MUST be listed
> here. Reviewers use this file to spot un-sandboxed side effects.
>
> Each tool corresponds to one module under
> `src/agents/<this_agent>/tools/<surface>.ts` (the implementation)
> and one `## Tool:` block in this file (the contract). The strict
> skeleton requires both.

## Tool: \<tool_name>

- Module: `@/agents/<this_agent>/tools/<surface>`
- Adapter class: `<PascalCaseName>` (re-exported from
  `tools/index.ts`).
- Side effects: what the tool does outside the agent process.
- Sandboxing: what isolates the side effects (network policy,
  workspace URI, allow-listed commands, container profile, …).
- Required scopes: OAuth scopes / policy actions the caller MUST hold
  (defined as `<NAME>_SCOPES` in the agent's `constants.ts`).
- Failure behavior: how the tool fails closed (timeout class, missing
  binary, blocked profile, …).

## Tool: \<another_tool>

- Module: …
- Adapter class: …
- Side effects: …
- Sandboxing: …
- Required scopes: …
- Failure behavior: …
