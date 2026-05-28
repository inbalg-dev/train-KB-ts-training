# TOOLS — hello_agent

The first iteration of `hello_agent` reaches **no external surfaces**.
The graph runs entirely in-process. When real tools are introduced,
each MUST live under `tools/<surface>.ts` and be re-exported from
`tools/index.ts`. Side effects, sandboxing, and failure modes MUST be
documented here before merge.
