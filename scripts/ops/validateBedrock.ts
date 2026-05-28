/**
 * Bedrock model-access validation script.
 *
 * Loads config/models.yaml, constructs a BedrockConverseAdapter, and runs
 * a 1-token health probe against the configured model. Exits 0 on success,
 * 1 on failure. Output is JSON — paste it as evidence when closing the
 * Bedrock model-access issue.
 *
 * Usage:
 *   LLM_PROVIDER=bedrock AWS_REGION=ap-southeast-2 npx tsx scripts/ops/validateBedrock.ts
 *
 * Required env:
 *   LLM_PROVIDER=bedrock          — selects the Bedrock provider in the manifest
 *   AWS_REGION                    — target region (default: us-east-1)
 *
 * Optional env:
 *   AWS_PROFILE                   — named profile (SSO or static)
 *   MODELS_MANIFEST_PATH          — override path to models.yaml
 *
 * AWS credential chain (in priority order):
 *   1. AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY / AWS_SESSION_TOKEN env vars
 *   2. AWS_PROFILE (SSO token resolved from ~/.aws/sso/cache/)
 *   3. ECS task role / EC2 instance profile (in hosted environments)
 */

import { STSClient, GetCallerIdentityCommand } from '@aws-sdk/client-sts';
import { createConfiguredLlmProvider } from '../../src/adapters/llmProvider/factory.js';
import { BedrockConverseAdapter } from '../../src/adapters/llmProvider/bedrockConverse.js';

const region = process.env['AWS_REGION'] ?? process.env['AWS_DEFAULT_REGION'] ?? 'us-east-1';
const profile = process.env['AWS_PROFILE'] ?? '(default chain)';

async function run(): Promise<void> {
  const startedAt = new Date().toISOString();

  // 1. Resolve AWS identity
  let account = 'unknown';
  let principal = 'unknown';
  try {
    const sts = new STSClient({ region });
    const identity = await sts.send(new GetCallerIdentityCommand({}));
    account = identity.Account ?? 'unknown';
    principal = identity.Arn ?? 'unknown';
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    console.error(JSON.stringify({ ok: false, phase: 'sts:GetCallerIdentity', error: reason, at: startedAt }, null, 2));
    process.exit(1);
  }

  // 2. Load manifest + construct Bedrock adapter
  let provider: Awaited<ReturnType<typeof createConfiguredLlmProvider>>;
  try {
    provider = await createConfiguredLlmProvider({ env: process.env });
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    console.error(
      JSON.stringify({ ok: false, phase: 'createConfiguredLlmProvider', error: reason, at: startedAt }, null, 2),
    );
    process.exit(1);
  }

  if (!(provider instanceof BedrockConverseAdapter)) {
    console.error(
      JSON.stringify(
        {
          ok: false,
          phase: 'provider-type-check',
          error: `Expected BedrockConverseAdapter but got ${provider.constructor.name}. Set LLM_PROVIDER=bedrock.`,
          at: startedAt,
        },
        null,
        2,
      ),
    );
    process.exit(1);
  }

  // 3. Health probe (1-token Converse call)
  const result = await provider.health();

  const evidence = {
    ok: result.ok,
    at: startedAt,
    account,
    principal,
    region,
    profile,
    latencyMs: result.latencyMs,
    ...(result.reason !== undefined ? { error: result.reason } : {}),
  };

  console.log(JSON.stringify(evidence, null, 2));
  process.exit(result.ok ? 0 : 1);
}

run().catch((err: unknown) => {
  const reason = err instanceof Error ? err.message : String(err);
  console.error(JSON.stringify({ ok: false, phase: 'unhandled', error: reason }, null, 2));
  process.exit(1);
});
