# tools/

External-surface adapters live here, one module per surface. The
skeleton ships no tools. When you add one, re-export the public
adapter class from `tools/index.ts` and update `contracts/TOOLS.md`
with the surface, sandboxing, and failure modes.

## Layout

```
tools/
├── index.ts               # re-exports the public tool API
├── README.md              # this file
└── <surface>.ts           # one module per external surface
```

## Conventions (enforced by `.cursor/rules/30-naming-conventions.mdc`)

- One module per external surface. Do not put two unrelated tools in
  the same module.
- Module names are lowercase `camelCase` (`sandboxLifecycle.ts`,
  `httpClient.ts`, `mcpServer.ts`).
- Public adapter classes use `PascalCase` and end in `Tool` or
  `Adapter`.
- Tools should be **deterministic and side-effect-classified** — the
  agent's `contracts/TOOLS.md` documents the side effects, the
  sandbox boundary, and the required scopes for each.
- Tool implementations declare their failure modes explicitly and
  fail closed.

## Adding a new tool

1. Create `tools/<surface>.ts` with the adapter class.
2. Re-export the public class from `tools/index.ts` and add it to
   `TEMPLATE_AGENT_TOOL_NAMES`.
3. Document the tool in `contracts/TOOLS.md` (one `## Tool:` block).
4. Add a unit test under `__tests__/<surface>.test.ts`.

## Where tools belong vs other layers

| Concern                                      | Lives in                  |
| -------------------------------------------- | ------------------------- |
| External I/O (HTTP, FS, subprocess, sandbox) | `tools/<surface>.ts`      |
| Pure business logic / orchestration          | `application.ts`          |
| Single-source-of-truth literals              | `constants.ts`            |
| Golden test scenarios                        | `certification.ts`        |
| Vertical specifications                      | `contracts/<VERTICAL>.md` |
