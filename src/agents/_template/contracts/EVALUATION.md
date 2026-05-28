---
agent: '_template'
vertical: 'evaluation'
version: '0.0.1'
---

# EVALUATION — \_template

> Domain-specific evaluators and regression scenarios. The pod-wide
> harness lives in `src/evaluation/`; this file lists the scenarios
> this agent contributes to it.

## Scenarios

| Scenario id              | Inputs                | Expected outcome | Pass criteria |
| ------------------------ | --------------------- | ---------------- | ------------- |
| `_template_smoke`        | minimal happy path    | …                | …             |
| `_template_hitl_deny`    | HITL denies the patch | …                | …             |
| `_template_hitl_approve` | HITL approves         | …                | …             |

## Manners checks

Which `manners.evaluator` rules apply to this agent.

## Parity gates

Which `evaluation.parity` parity gaps this agent must close before
shipping.
