# `infra_validate` -- infrastructure connectivity validation agent

This agent validates infrastructure connectivity by exercising S3
(audit log writes) and PostgreSQL (session persistence) in a single
deterministic lifecycle call. It is a TypeScript port of the Python
`infra_validate` agent from `va-op-alpha`.

## A2A methods

| Method                  | Description                                       |
| ----------------------- | ------------------------------------------------- |
| `infra-validate/start`  | Run the full infrastructure validation lifecycle. |
| `infra-validate/status` | Read agent health and the last execution.         |

## Layout

```
src/agents/infra_validate/
├── index.ts                 # package barrel
├── constants.ts             # typed constants (S3, PG, A2A methods)
├── application.ts           # LangGraph + InfraValidateAgentService
├── certification.ts         # golden scenario (in-memory stubs)
├── tools/
│   ├── index.ts             # re-exports S3AuditTool + PostgresSessionTool
│   ├── s3AuditTool.ts       # S3 audit-log writer (@aws-sdk/client-s3)
│   ├── postgresSessionTool.ts # PostgreSQL session persistence (pg)
│   └── README.md
├── contracts/               # eight markdown verticals
├── __tests__/
│   └── application.test.ts
└── README.md
```

## Infrastructure requirements

- **S3-compatible store**: SeaweedFS, MinIO, or AWS S3. Configure via
  `SEAWEEDFS_S3_ENDPOINT` env var (default: `http://artifact-store:8333`).
- **PostgreSQL**: Configure via `PG_HOST`, `PG_PORT`, `PG_DATABASE`,
  `PG_USER`, `PG_PASSWORD` env vars.

## Testing

Tests use injectable in-memory stubs (`InMemoryS3AuditStub`,
`InMemoryPostgresSessionStub`) so no real infrastructure is needed.
