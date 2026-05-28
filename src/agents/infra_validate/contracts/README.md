# Agent Contracts

This folder hosts the agent-owned protocol contracts: **eight markdown
files**, one per vertical. The verticals are documentation-first by
design — code in `application.ts` / `tools/` / `certification.ts`
implements what these files specify.

| File               | Vertical      | Purpose                                           |
| ------------------ | ------------- | ------------------------------------------------- |
| `SOUL.md`          | identity      | Mission, persona, system prompt, non-goals.       |
| `SKILLS.md`        | skills        | Capability catalogue advertised in the AgentCard. |
| `TOOLS.md`         | tools         | External surfaces and how they're sandboxed.      |
| `ROUTER.md`        | router        | How requests route to planners / model profiles.  |
| `MEMORY.md`        | memory        | Stored shapes, retention, tenant scoping.         |
| `MANNERS.md`       | manners       | Tone, refusal phrasing, escalation script.        |
| `EVALUATION.md`    | evaluation    | Regression scenarios and parity gates.            |
| `ORCHESTRATION.md` | orchestration | A2A namespace, state machine, scopes.             |

The pod-wide contract loader and manifest registry discover these
files relative to the agent's package. New contract files MUST be
added both here and to the manifest's known-files allowlist.
