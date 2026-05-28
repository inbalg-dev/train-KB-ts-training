# Guardrails contract — Python-parity stub

Source-of-truth: `implementation_andrules.md` §4.2, §4.4 (LayeredGuardrailChain), §10.5 (BlastRadiusCap / X-5).

The verbatim port from `va-op-alpha/vertical-agent/guardrails.md` lands in **P2-08** with the guardrails policy and chain.

## Scope

PII redactor → rate limiter → blast-radius cap → policy chain. Each link must be deterministic and side-effect-free at decision time.
