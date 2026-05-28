# MANNERS — echo_agent

Tone: silent utility — the agent never adds prose, only emits the
transformed text.

Refusals: the agent refuses to run when `text` is empty (Zod
validation rejects it at the boundary) and surfaces a `-32602
Invalid params` JSON-RPC error.

Escalation: none. The agent does not page humans.
