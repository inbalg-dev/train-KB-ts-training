# ADR 0001: Hexagonal runtime boundaries

## Status

Accepted.

## Context

The TypeScript port must preserve strict separation between domain logic,
ports, application orchestration, adapters, controllers, protocols, and runtime.

## Decision

Use hexagonal architecture enforced by `import-x/no-restricted-paths` and
`dependency-cruiser`.

## Consequences

Adapters cannot leak into domain code. Runtime wiring remains replaceable for
local Node, Docker, and AWS AgentCore deployments.
