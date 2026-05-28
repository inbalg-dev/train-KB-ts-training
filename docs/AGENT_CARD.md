# Agent Card

The public agent card is served from `GET /.well-known/agent.json`.
Unauthenticated callers receive a minimal card; authenticated callers receive
full skills and contract details.

## Public shape

```json
{
  "name": "va-op-alpha-ts",
  "version": "0.0.0",
  "capabilities": ["tasks", "rca-codefix"]
}
```

## Authenticated shape

```json
{
  "name": "va-op-alpha-ts",
  "version": "0.0.0",
  "capabilities": ["tasks", "rca-codefix"],
  "authentication": { "type": "bearer" },
  "contracts": ["tasks/create", "tasks/get", "tasks/cancel"],
  "skills": [{ "id": "rca-codefix", "name": "RCA Codefix" }]
}
```

This matches A2A v0.5+ discovery expectations while avoiding unauthenticated
leakage of internal contract details.
