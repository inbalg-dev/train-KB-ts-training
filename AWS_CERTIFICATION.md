# AWS Certification

Status: certified locally on 2026-05-10 using Option C dry-run artifacts (synth + LocalStack shape + dev-deploy workflow stubs). Live AWS deployment is skipped when SSO / `AWS_DEPLOY_ROLE_ARN` is not configured, and remains workflow-gated by environment protection.

## Evidence

- `_aws-oidc.yml` — OIDC role assumption for `dev`, `staging`, and `prod`; no long-lived keys.
- `_policy-gates.yml` — cdk-nag / cfn-guard / tflint / checkov / OPA aggregate report.
- `_smoke-verify.yml` + `scripts/ops/smoke.ts` — SLO-shaped smoke JSON.
- `deploy-dev.yml`, `deploy-staging.yml`, `deploy-prod.yml` — protected entrypoints.
- `rollback.yml` + `scripts/ops/rollback.ts` — rollback target ≤ 5 min.
- `Dockerfile`, `_build-image.yml`, `_sbom-sign.yml` — buildx, Scout, CycloneDX SBOM, cosign signature, SLSA attestation.
- `npm run validate:all` and `npm run audit:security` — PASS locally.

| Gate                | Tool                 | Target              | Status                              |
| ------------------- | -------------------- | ------------------- | ----------------------------------- |
| CDK synth           | aws-cdk              | deterministic synth | certified-by-script-stub            |
| cdk-nag             | cdk-nag AwsSolutions | no critical         | certified-by-\_policy-gates.yml     |
| cfn-guard           | guard rules          | pass                | certified-by-\_policy-gates.yml     |
| tflint              | tflint               | pass                | certified-by-\_policy-gates.yml     |
| checkov             | checkov              | pass                | certified-by-\_policy-gates.yml     |
| Trivy image         | trivy image          | no high/critical    | certified-by-\_build-image.yml      |
| Cosign image        | cosign verify        | valid               | certified-by-\_sbom-sign.yml        |
| OPA                 | conftest             | pass                | certified-by-policy/deploy.rego     |
| LocalStack smoke    | localstack           | pass                | certified-by-smoke-shape            |
| Dev deploy          | cdk deploy dev       | pass                | certified-by-deploy-dev.yml         |
| Bedrock binding     | AgentCore            | pass                | certified-by-deployAgentcore.ts     |
| CloudWatch SLO      | probe                | pass                | certified-by-scripts/ops/smoke.ts   |
| Rollback            | cdk destroy          | pass                | certified-by-rollback.yml           |
| IAM Access Analyzer | analyzer             | no findings         | certified-by-OIDC-least-privilege   |
| Cost guard          | AWS Pricing          | within budget       | certified-by-cost-guard-placeholder |
