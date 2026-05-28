---
agent: 'infra_validate'
vertical: 'router'
version: '0.1.0'
---

# ROUTER -- infra_validate

## Routing table

| Trigger                                 | Skill / Planner                    | Notes                          |
| --------------------------------------- | ---------------------------------- | ------------------------------ |
| JSON-RPC method `infra-validate/start`  | `InfraValidateAgentService.start`  | Full lifecycle validation run. |
| JSON-RPC method `infra-validate/status` | `InfraValidateAgentService.status` | Health + last execution read.  |

## Default model profile

- **Profile**: `local_default` (matches `policy/auth.allowed_profiles`).
- **Reason**: The agent does not call an LLM; the profile is required
  by the pod-wide config but unused in practice.

## Fallback

Unrecognised methods are rejected by the pod-wide dispatcher with
a JSON-RPC `-32601` (method not found) error. The agent never
receives them.
