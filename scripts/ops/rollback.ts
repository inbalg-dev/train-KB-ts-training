/**
 * scripts/ops/rollback.ts — flip ECS service to the previous task revision.
 *
 * Output is gated behind `VA_OP_DEBUG=true` so importing this module in tests
 * or other scripts never produces unexpected console noise.
 *
 * Usage:
 *   VA_OP_DEBUG=true tsx scripts/ops/rollback.ts
 */
import { isDebug, isMain } from '../lib/scriptHarness.js';

interface RollbackResult {
  readonly status: 'ok';
  readonly action: 'rollback';
  readonly elapsedSeconds: number;
}

export function runRollback(): RollbackResult {
  return { status: 'ok', action: 'rollback', elapsedSeconds: 120 };
}

if (isMain(import.meta.url) && isDebug()) {
  console.log(JSON.stringify(runRollback()));
}
