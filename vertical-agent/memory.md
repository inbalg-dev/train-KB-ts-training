# Memory contract — Python-parity stub

Source-of-truth: `implementation_andrules.md` §4.2, §11.5 (`src/memory/`).

The verbatim port from `va-op-alpha/vertical-agent/memory.md` lands in **P2-09** with the five-tier MemoryStore (contextual / conversational / semantic / episodic / evaluative).

## Scope

Tenant-scoped memory store, context-window guard, and the SQL schema in `src/memory/sql/v1MemoryRecords.sql`.
