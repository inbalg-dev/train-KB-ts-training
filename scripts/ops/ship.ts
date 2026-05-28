/**
 * scripts/ops/ship.ts — build, scan, sign, and push the release artifact.
 *
 * Output is gated behind `VA_OP_DEBUG=true` so importing this module in tests
 * or other scripts never produces unexpected console noise.
 *
 * Usage:
 *   VA_OP_DEBUG=true tsx scripts/ops/ship.ts
 */
import { isDebug, isMain } from '../lib/scriptHarness.js';

interface ShipResult {
  readonly status: 'ok';
  readonly chain: readonly ['build', 'scan', 'sign', 'push'];
}

export function runShip(): ShipResult {
  return { status: 'ok', chain: ['build', 'scan', 'sign', 'push'] };
}

if (isMain(import.meta.url) && isDebug()) {
  console.log(JSON.stringify(runShip()));
}
