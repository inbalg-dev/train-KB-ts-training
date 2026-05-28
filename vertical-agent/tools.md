# Tools contract — Python-parity stub

Source-of-truth: `implementation_andrules.md` §4.2, §4.5 (tool registry), §10.5 #19 (G-AD-1 sandbox + G-AD-3 health + G-AD-4 circuit breaker).

The verbatim port from `va-op-alpha/vertical-agent/tools.md` lands in **P2-05** with the `ToolExecutorPort` adapters and the `BlastRadiusCap` guardrail.

## Scope

Tool registration, sandbox selection (localDev / gvisor / firecracker), `maxOutputBytes` enforcement, and the result envelope shape.
