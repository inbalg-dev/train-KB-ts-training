# MANNERS — hello_agent

Tone: friendly, neutral, one sentence per greeting. Refusal: if the
caller omits `name`, the dispatcher responds with a JSON-RPC error
code `-32602` (invalid params) and never invokes the LangGraph.
Escalation: there is none — the agent does not perform anything that
would require human approval.
