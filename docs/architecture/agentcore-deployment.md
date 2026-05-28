# AgentCore deployment

This pod is deployable as a Bedrock AgentCore Runtime. The TypeScript
entrypoint mirrors the Python pod's `va_op_alpha.runtime.agentcore_app`
one-for-one: same payload contract, same lifecycle checkpoints, same
`profile: aws_agentcore` evidence in invocation results.

## Components

| Path                                  | Role                                                                                                                        |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `src/runtime/agentcoreEntrypoint.ts`  | Fastify app exposing `GET /ping` + `POST /invocations`. Routes JSON-RPC envelopes through the agent registry; routes flat payloads through `InvocationService`. |
| `src/application/invocation.ts`       | Protocol-neutral `InvocationService` with snake_case wire shape (`tenant_id`, `task_id`, `task_status`, lifecycle checkpoints). Python parity. |
| `Dockerfile.agentcore`                | Container image; `CMD` is `node dist/runtime/agentcoreEntrypoint.js`.                                                       |
| `infra/bin/app.ts`                    | **CDK app entry** — instantiates one `AgentCoreRuntimeStack` per environment (context-driven).                              |
| `infra/lib/agentcore-runtime-stack.ts`| **CDK stack** — DockerImageAsset + IAM role + `AWS::BedrockAgentCore::Runtime` + `RuntimeEndpoint`. Handles versioning.     |
| `cdk.json`                            | CDK configuration — default context values (account, region, env).                                                          |
| `scripts/cdk/deploy.ts`              | Thin wrapper that invokes `cdk deploy` with environment context.                                                            |
| `scripts/ops/deployAgentcore.ts`      | **(Legacy, deprecated)** Bespoke deploy script. Lacks versioning/endpoints.                                                 |
| `scripts/ops/smokeAgentcore.ts`       | Invokes the deployed runtime with a flat payload AND a `hello/say` JSON-RPC envelope; asserts both pass.                    |
| `npm run cdk:diff:dev`                | Preview changes before deploying (CDK).                                                                                     |
| `npm run cdk:deploy:dev`              | Deploy via CDK. Requires AWS SSO, Docker.                                                                                   |
| `npm run agentcore:smoke`             | Smoke-tests the deployed runtime ARN from CDK outputs or legacy artifact file.                                              |

## HTTP contract on the container

```mermaid
flowchart TD
    Caller["AgentCore Runtime caller"]
    Ping["GET /ping"]
    Invocations["POST /invocations"]
    Entry["agentcoreEntrypoint.ts<br/>(Fastify on PORT 8080)"]
    Invoke["invokeAgentCorePayload<br/>(Python parity)"]
    A2A["jsonrpc==2.0?"]
    JR["createA2AJsonRpcHandlerWithExtensions"]
    Inv["InvocationService<br/>(flat payload)"]
    Reg["createAgentRegistry<br/>hello_agent + echo_agent"]

    Caller --> Ping
    Caller --> Invocations
    Invocations --> Entry
    Entry --> Invoke
    Invoke --> A2A
    A2A -->|"yes"| JR
    A2A -->|"no"| Inv
    JR --> Reg
    Inv --> Reg
```

## Deployment flow

```mermaid
flowchart LR
    Build["docker build<br/>Dockerfile.agentcore"]
    ECR["ECR: bedrock-agentcore-va-op-alpha-ts-dev"]
    Stack["CreateAgentRuntime<br/>(or UpdateAgentRuntime)"]
    Runtime["AgentCore Runtime:<br/>va_op_alpha_ts_dev"]
    Smoke["smokeAgentcore.ts:<br/>flat + JSON-RPC probes"]

    Build --> ECR
    ECR --> Stack
    Stack --> Runtime
    Runtime --> Smoke
```

## Runbook (CDK — recommended)

### Prerequisites

- Node 22.x, npm 10.x.
- Docker (with `buildx`).
- AWS CLI v1.42+ with SSO configured, e.g.
  `aws sso login --profile 975050352202_AWSAdministratorAccess`.
- CDK bootstrap completed once per account/region:
  `npm run cdk:bootstrap`.

### Diff (preview changes)

```bash
npm run cdk:diff:dev
```

Shows the CloudFormation changeset without deploying.

### Deploy

```bash
npm run cdk:deploy:dev
# Or with explicit profile:
npm run cdk:deploy:dev -- --profile=975050352202_AWSAdministratorAccess
```

What CDK does on each deploy:

1. Builds the Docker image (`Dockerfile.agentcore`, linux/arm64).
2. Pushes the image to a CDK-managed ECR repository.
3. Creates/updates the IAM execution role
   (`BedrockAgentCoreExecutionRole-va-op-alpha-ts-dev`).
4. Creates/updates `AWS::BedrockAgentCore::Runtime` with the new
   image URI, env vars, and A2A protocol config.
5. Creates/updates `AWS::BedrockAgentCore::RuntimeEndpoint` pinned
   to the new runtime version (enables rollback to prior versions).
6. Writes stack outputs to `.artifacts/cdk-outputs-dev.json`
   (gitignored under `/.artifacts/`).

Each deploy creates a new **version** of the runtime. The endpoint
always targets the latest version. Prior versions remain accessible
for rollback via the console or CLI.

### Smoke

```bash
npm run agentcore:smoke -- \
  --region=us-east-1 \
  --profile=975050352202_AWSAdministratorAccess
```

Reads the runtime ARN from `.artifacts/cdk-outputs-dev.json` (CDK)
or `.artifacts/agentcore-runtime-arn.txt` (legacy). Invokes the
runtime with two payloads, asserts both:

1. **Flat invocation**:
   `{ tenant_id, session_id, prompt, max_context_tokens }` →
   `{ task_status: 'completed', profile: 'aws_agentcore', ... }`.
2. **JSON-RPC `hello/say`** envelope → `{ jsonrpc: '2.0', result: { ... } }`.

### Tear-down

```bash
cdk destroy AgentCoreRuntime-dev
```

CloudFormation removes all resources (runtime, endpoint, role). The
CDK-managed ECR repo is retained by default (to avoid data loss);
delete it manually if desired.

### Multi-environment

```bash
npm run cdk:deploy:staging
npm run cdk:deploy:prod -- --require-approval=never
```

Each environment is a separate CloudFormation stack
(`AgentCoreRuntime-dev`, `AgentCoreRuntime-staging`,
`AgentCoreRuntime-prod`) sharing the same CDK app.

---

## Runbook (legacy script — deprecated)

> The bespoke `scripts/ops/deployAgentcore.ts` script is retained for
> backward compatibility but is superseded by the CDK stack above.
> It lacks versioning, endpoints, and drift detection.

### Prerequisites

- Node 22.x, npm 10.x.
- Docker (with `buildx`).
- AWS CLI v1.42+ with `bedrock-agentcore-control` namespace available.
- AWS SSO configured for the target account, e.g.
  `aws sso login --profile 975050352202_AWSAdministratorAccess`.

### Plan (no AWS calls)

```bash
npm run agentcore:plan
```

Prints the deployment plan JSON: runtime name, repo name, role
name, planned steps, expected outputs.

### Deploy

```bash
npm run agentcore:deploy -- \
  --env=dev \
  --region=us-east-1 \
  --profile=975050352202_AWSAdministratorAccess
```

Steps:

1. `sts:GetCallerIdentity` — fails fast if SSO is expired.
2. `npm run build` — produces `dist/runtime/agentcoreEntrypoint.js`.
3. `ecr:DescribeRepositories` / `ecr:CreateRepository` (idempotent).
4. `docker buildx build -f Dockerfile.agentcore` (linux/arm64) +
   `docker push <ECR-URI>`.
5. `iam:GetRole` / `iam:CreateRole` + inline `put-role-policy`
   (idempotent). Role grants ECR pull, CloudWatch Logs, and
   `bedrock:InvokeModel` so the agent can call models.
6. `bedrock-agentcore-control create-agent-runtime` (or
   `update-agent-runtime` when the runtime already exists).
7. Writes `AGENT_RUNTIME_ARN`, `IMAGE_URI`, `ACTION` to
   `.artifacts/agentcore-runtime-arn.txt` (gitignored under `/.artifacts/`).

### Tear-down (legacy)

```bash
aws bedrock-agentcore-control delete-agent-runtime \
  --agent-runtime-id <id> \
  --region us-east-1

aws ecr delete-repository \
  --repository-name bedrock-agentcore-va-op-alpha-ts-dev \
  --force \
  --region us-east-1

aws iam delete-role-policy \
  --role-name BedrockAgentCoreExecutionRole-va-op-alpha-ts-dev \
  --policy-name BedrockAgentCoreExecutionRole-va-op-alpha-ts-dev-inline
aws iam delete-role \
  --role-name BedrockAgentCoreExecutionRole-va-op-alpha-ts-dev
```

## Coexistence with `test_alpha_pod`

`test_alpha_pod` (in account `975050352202`, `us-east-1`) is a separate,
manually-created AgentCore Runtime. The TS deployment is intentionally
named `va_op_alpha_ts_<env>` and uses a separately-named ECR repo
`bedrock-agentcore-va-op-alpha-ts-<env>` so the two never collide.

## Parity with `va-op-alpha` (Python pod)

| Concern | Python (`va_op_alpha.runtime.agentcore_app`) | TypeScript (`agentcoreEntrypoint`) |
|---|---|---|
| HTTP routes | AgentCore SDK provides `/invocations` + `/ping` | `createAgentCoreRuntimeFastify` declares them explicitly |
| Routing logic | `if payload.jsonrpc == '2.0' and isinstance(method, str): handle_a2a_jsonrpc(...)` else `_invoke_flow_payload(...)` | `if (isJsonRpcEnvelope(body)) jsonRpcHandler(body); else InvocationService.invoke(parseInvocationPayload(body))` |
| Lifecycle checkpoints | `task_submitted`, `task_working`, ...handler, `task_completed`/`task_failed` | Same |
| Wire field naming | `snake_case` | `snake_case` (via `toInvocationResultPayload`) |
| Profile evidence | `profile: 'aws_agentcore'` | `profile: 'aws_agentcore'` |
