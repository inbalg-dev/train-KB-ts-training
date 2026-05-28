# `_template` — skeleton agent

This package is the **strict per-agent skeleton** every new agent in
the `va-op-alpha-ts` pod follows. It mirrors the canonical pattern
used by `hello_agent` / `echo_agent` so a new agent only has to fill
in the contracts and the application logic.

> Do **not** edit this folder directly to ship a new agent. Run
> `npm run new-agent <agent_name>` instead — the generator copies
> this folder and substitutes every `_template` / `Template` token
> with the new agent's name.

## Layout (created by `scripts/newAgent.ts`)

```
src/agents/<your_name>/
├── index.ts                 # package barrel — re-exports the public API
├── constants.ts             # typed constants — single source of truth
├── application.ts           # protocol-neutral service + LangGraph
├── certification.ts         # golden scenario(s) for the pod harness
├── tools/
│   ├── index.ts             # re-exports the public tool API
│   └── README.md            # tool conventions
├── contracts/               # eight markdown verticals
│   ├── README.md
│   ├── SOUL.md
│   ├── SKILLS.md
│   ├── TOOLS.md
│   ├── ROUTER.md
│   ├── MEMORY.md
│   ├── MANNERS.md
│   ├── EVALUATION.md
│   └── ORCHESTRATION.md
├── __tests__/
│   └── application.test.ts
└── README.md
```

## Steps to scaffold a new agent

1. `npm run new-agent <agent_name>` — `<agent_name>` MUST be
   `snake_case` and start with a letter.
2. Edit `constants.ts` — set `AGENT_VERSION`, the
   `A2A_METHOD_*` literals, scope bundles, and runtime defaults.
3. Fill in the eight vertical markdown contracts under
   `contracts/`.
4. Implement the agent in `application.ts` and add tools to
   `tools/<surface>.ts` (one module per external surface).
5. Register the agent in
   `src/agents/index.ts::createAgentRegistry` (import its constants,
   service, and schemas; add a dispatcher branch and authorization
   action).
6. Add a unit test under `src/agents/<agent_name>/__tests__/`.
7. Run `npm run typecheck && npm run boundaries && npm test`.

## Why a skeleton

The skeleton is documentation-first: the eight verticals are MD-only
by design, and the runtime layers (`constants.ts`, `application.ts`,
`tools/`, `certification.ts`) implement what the contracts specify.
This is enforced by `.cursor/rules` and reviewed at PR time.
