# Tasks contract — Python-parity stub

Source-of-truth: `implementation_andrules.md` §4.2, §4.4 (durable task FSM), §10.5 #19 (G-RT-7 — per-task locks + CAS transitions).

The verbatim port from `va-op-alpha/vertical-agent/tasks.md` lands in **P2-06** with the tasks application service.

## Scope

The 9-state durable FSM (created → planned → in_progress → awaiting_human / paused / failed / completed / cancelled, plus failed → compensated), version-bumped CAS transitions, and the per-task lock policy.
