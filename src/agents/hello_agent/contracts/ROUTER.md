# ROUTER — hello_agent

There is no model router yet. Every request enters the LangGraph at
the `plan` node, transitions deterministically to `respond`, then
exits. When LLM calls are added, the router contract here MUST list
the allowed model profiles (mirrors `policy.allowed_profiles` in the
Python pod).
