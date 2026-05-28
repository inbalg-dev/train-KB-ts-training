# EVALUATION — hello_agent

The agent ships one golden scenario implemented in
`certification.ts::runHelloAgentCertification`. The scenario asserts:

1. The compiled LangGraph visits both nodes (`plan`, `respond`).
2. The greeting contains the supplied `name`.
3. The dispatcher routes `hello/say` and `hello/status` correctly.

Run it via `scripts/verifyHelloAgent.ts`. Add new scenarios here as
the agent grows.
