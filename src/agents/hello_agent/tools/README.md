# tools/

External-surface adapters live here, one module per surface. The
first iteration of `hello_agent` ships no tools. When you add one,
re-export the public adapter class from `tools/index.ts` and update
`contracts/TOOLS.md` with the surface, sandboxing, and failure
modes.
