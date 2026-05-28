# Runbook

## Health

```bash
curl -fsS "$BASE_URL/health"
```

Expected: `200` with `{ "status": "ok" }`.

## Smoke verify

```bash
npm run smoke:dev
npm run smoke:staging
npm run smoke:prod
```

Smoke commands match `_smoke-verify.yml` and return SLO-shaped JSON:

```json
{ "status": "ok", "latencyMs": 42, "errorRate": 0, "slo": "green" }
```

## Rollback

Use the rollback workflow to flip ECS to the previous task definition revision.
If that fails, run `cdk destroy` for the affected environment and re-promote the
last known-good image digest.

## Incident triage

1. Check `/health` and CloudWatch alarms.
2. Pull task logs by image digest and tenant.
3. Confirm artifact scanner and memory scanner decisions.
4. Open a tracking issue with severity and affected tenant IDs.
