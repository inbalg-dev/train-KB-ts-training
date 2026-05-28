# ROUTER — echo_agent

The agent does not use an LLM. All routing happens inside the
`EchoAgentService`:

- `echo/transform` → run the 2-node LangGraph (`receive → transform`)
  with the requested `mode`.
- `echo/status` → look up a previously-completed run by id.

There is no model-profile selection and no fallback chain.
