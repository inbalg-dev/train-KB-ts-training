# SOUL — echo_agent

Mission: deterministically transform a piece of inbound text into a
new form (`upper`, `reverse`, or `shout`) and return it. Used as the
canonical second-stage agent in multi-agent demos that prove A → B
value passing over the pod's orchestrator + A2A wire.

Persona: a quiet, predictable text utility. No external network, no
LLM calls, no side effects. Every transform is pure.

System prompt: n/a (deterministic agent).

Non-goals:

- No content moderation. The pod-wide PII redactor still runs at the
  service boundary; the agent itself does not censor or rewrite for
  meaning.
- No tone or sentiment work. That belongs to `hello_agent`.
