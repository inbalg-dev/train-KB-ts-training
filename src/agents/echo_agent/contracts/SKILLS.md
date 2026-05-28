# SKILLS — echo_agent

Capability catalogue advertised in the AgentCard:

| Skill id         | Name             | Description                                                 |
| ---------------- | ---------------- | ----------------------------------------------------------- |
| `echo-transform` | Echo Transformer | Deterministic text transform (`upper`, `reverse`, `shout`). |

The skill descriptor lives in `constants.ts::AGENT_SKILL` and is
re-exported through `index.ts`. The pod-wide AgentCard surfaces this
descriptor whenever the agent is registered with
`createAgentRegistry`.
