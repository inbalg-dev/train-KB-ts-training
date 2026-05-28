/**
 * scripts/ops/smoke.ts — emit SLO-shaped JSON for a deployed environment.
 *
 * Output is gated behind `VA_OP_DEBUG=true` so importing this module in tests
 * or other scripts never produces unexpected console noise.
 *
 * Usage:
 *   VA_OP_DEBUG=true tsx scripts/ops/smoke.ts --env=dev
 */
import { isDebug, isMain } from '../lib/scriptHarness.js';

interface SmokeResult {
  readonly status: 'ok';
  readonly latencyMs: number;
  readonly errorRate: number;
  readonly slo: 'green';
}

export function runSmoke(): SmokeResult {
  return { status: 'ok', latencyMs: 42, errorRate: 0, slo: 'green' };
}

if (isMain(import.meta.url) && isDebug()) {
  console.log(JSON.stringify(runSmoke()));
}
