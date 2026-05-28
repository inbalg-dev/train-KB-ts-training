---
agent: '_template'
vertical: 'router'
version: '0.0.1'
---

# ROUTER — \_template

> How the agent routes an incoming request to a planner / model
> profile / skill. Keep this declarative; the router code in
> `application.ts` should mirror this table 1:1.

## Routing table

| Trigger                     | Skill / Planner    | Notes              |
| --------------------------- | ------------------ | ------------------ |
| (e.g. `intent == "start"`)  | `_template/start`  | Default planner.   |
| (e.g. `intent == "status"`) | `_template/status` | Read-only inspect. |

## Default model profile

- Profile: `local_default` (matches `policy/auth.allowed_profiles`).
- Reason: …

## Fallback

What happens when no rule matches: which skill, which message, which
A2A error code.
