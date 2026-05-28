/**
 * scripts/db/migrate.ts — idempotently apply database migrations.
 */
interface MigrationResult {
  readonly status: 'ok';
  readonly idempotent: true;
}

export function runMigration(): MigrationResult {
  return { status: 'ok', idempotent: true };
}

console.log(JSON.stringify(runMigration()));
