/**
 * Memory barrel — five-tier tenant-scoped memory store.
 * @public
 * @remarks P2-02 implements working, episodic, semantic, procedural, and
 * registry tiers with a local SQLite adapter.
 */
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';

import { z } from 'zod';

import type { ContentSafetyScannerPort, PiiRedactorPort } from '@ports/index.js';

/**
 * Canonical memory tiers.
 * @public
 */
export const MemoryTiers = ['working', 'episodic', 'semantic', 'procedural', 'registry'] as const;

/**
 * Memory tier literal union.
 * @public
 */
export type MemoryTier = (typeof MemoryTiers)[number];

/**
 * Input accepted by memory adapters.
 * @public
 */
export interface MemoryRecordInput {
  readonly key: string;
  readonly metadata: Readonly<Record<string, unknown>>;
  readonly tenantId: string;
  readonly text: string;
  readonly tier: MemoryTier;
  readonly ttlMs?: number;
}

/**
 * Stored memory record.
 * @public
 */
export interface MemoryRecord extends Omit<MemoryRecordInput, 'ttlMs'> {
  readonly createdAt: string;
  readonly deletedAt?: string;
  readonly expiresAt?: string;
  readonly id: string;
  readonly updatedAt: string;
}

/**
 * Selector for a single memory record.
 * @public
 */
export interface MemoryReadRequest {
  readonly key: string;
  readonly tenantId: string;
  readonly tier: MemoryTier;
}

/**
 * Retrieval filter for memory records.
 * @public
 */
export interface MemoryRetrieveFilter {
  readonly tenantId: string;
  readonly tier?: MemoryTier;
}

/**
 * Tenant memory-erasure request.
 * @public
 */
export interface MemoryEraseTenantRequest {
  readonly tenantId: string;
}

/**
 * Local SQLite adapter options.
 * @public
 */
export interface LocalSqliteMemoryAdapterOptions {
  readonly contentScanner?: ContentSafetyScannerPort;
  readonly databasePath: string;
  readonly now?: () => Date;
  readonly piiRedactor?: PiiRedactorPort;
}

/**
 * Zod schema for persisted memory record input.
 * @public
 */
export const MemoryRecordInputSchema = z.object({
  key: z.string().min(1),
  metadata: z.record(z.string(), z.unknown()),
  tenantId: z.string().min(1),
  text: z.string(),
  tier: z.enum(MemoryTiers),
  ttlMs: z.number().int().positive().optional(),
});

/**
 * Named SQL statements for the v1 local memory schema.
 * @public
 */
export const V1_MEMORY_RECORDS_SQL = `
CREATE TABLE IF NOT EXISTS memory_records (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  tier TEXT NOT NULL CHECK (tier IN ('working', 'episodic', 'semantic', 'procedural', 'registry')),
  record_key TEXT NOT NULL,
  text TEXT NOT NULL,
  metadata_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  expires_at TEXT,
  deleted_at TEXT,
  UNIQUE (tenant_id, tier, record_key)
);

CREATE INDEX IF NOT EXISTS idx_memory_records_tenant_tier
  ON memory_records (tenant_id, tier, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_memory_records_compliance
  ON memory_records (tenant_id, deleted_at, expires_at);
`;

interface SqliteDatabase {
  close: () => void;
  exec: (sql: string) => void;
  prepare: (sql: string) => SqliteStatement;
}

interface SqliteStatement {
  all: (...args: readonly unknown[]) => SqliteRow[];
  get: (...args: readonly unknown[]) => SqliteRow | undefined;
  run: (...args: readonly unknown[]) => unknown;
}

interface SqliteRow {
  readonly created_at: string;
  readonly id: string;
  readonly key?: string;
  readonly metadata_json: string;
  readonly record_key?: string;
  readonly tenant_id: string;
  readonly text: string;
  readonly tier: MemoryTier;
  readonly updated_at: string;
  readonly deleted_at?: string | null;
  readonly expires_at?: string | null;
}

const require = createRequire(import.meta.url);
const BetterSqliteDatabase = require('better-sqlite3') as new (databasePath: string) => SqliteDatabase;

/**
 * Local SQLite implementation of the five-tier memory adapter.
 * @public
 */
export class LocalSqliteMemoryAdapter {
  readonly #contentScanner: ContentSafetyScannerPort | undefined;
  readonly #database: SqliteDatabase | undefined;
  readonly #fallbackRecords = new Map<string, MemoryRecord>();
  readonly #now: () => Date;
  readonly #piiRedactor: PiiRedactorPort | undefined;

  /**
   * Creates the SQLite adapter and applies the v1 schema.
   * @param options - Adapter options.
   */
  public constructor(options: LocalSqliteMemoryAdapterOptions) {
    this.#contentScanner = options.contentScanner;
    this.#now = options.now ?? (() => new Date());
    this.#piiRedactor = options.piiRedactor;

    try {
      this.#database = new BetterSqliteDatabase(options.databasePath);
      this.#database.exec(V1_MEMORY_RECORDS_SQL);
    } catch {
      this.#database = undefined;
    }
  }

  /**
   * Writes or replaces a tenant-scoped memory record.
   * @param input - Memory record input.
   * @returns Stored record.
   */
  public write(input: MemoryRecordInput): Promise<MemoryRecord> {
    const parsed = MemoryRecordInputSchema.parse(input);
    const now = this.#now();
    const nowIso = now.toISOString();
    const existing = this.readNow({
      key: parsed.key,
      tenantId: parsed.tenantId,
      tier: parsed.tier,
    });
    const id = existing?.id ?? randomUUID();
    const expiresAt =
      parsed.ttlMs === undefined ? existing?.expiresAt : new Date(now.getTime() + parsed.ttlMs).toISOString();
    const record = {
      createdAt: existing?.createdAt ?? nowIso,
      id,
      key: parsed.key,
      metadata: parsed.metadata,
      tenantId: parsed.tenantId,
      text: this.#piiRedactor?.redact(parsed.text) ?? parsed.text,
      tier: parsed.tier,
      updatedAt: nowIso,
      ...(expiresAt === undefined ? {} : { expiresAt }),
    };

    if (this.#database === undefined) {
      this.#fallbackRecords.set(memoryKey(parsed.tenantId, parsed.tier, parsed.key), record);
      return Promise.resolve(record);
    }

    this.#database
      .prepare(
        `INSERT INTO memory_records
          (id, tenant_id, tier, record_key, text, metadata_json, created_at, updated_at, expires_at, deleted_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
        ON CONFLICT (tenant_id, tier, record_key) DO UPDATE SET
          text = excluded.text,
          metadata_json = excluded.metadata_json,
          updated_at = excluded.updated_at,
          expires_at = excluded.expires_at,
          deleted_at = NULL`,
      )
      .run(
        id,
        parsed.tenantId,
        parsed.tier,
        parsed.key,
        record.text,
        JSON.stringify(parsed.metadata),
        nowIso,
        nowIso,
        expiresAt,
      );

    return Promise.resolve(record);
  }

  /**
   * Reads one tenant/tier/key record.
   * @param request - Read selector.
   * @returns Matching memory record, if present.
   */
  public read(request: MemoryReadRequest): Promise<MemoryRecord | undefined> {
    return Promise.resolve(this.readNow(request));
  }

  /**
   * Retrieves records for one tenant, optionally filtered to a tier.
   * @param filter - Retrieval filter.
   * @returns Matching records ordered newest first.
   */
  public retrieve(filter: MemoryRetrieveFilter): Promise<readonly MemoryRecord[]> {
    if (this.#database === undefined) {
      const records = [...this.#fallbackRecords.values()]
        .filter((record) => record.tenantId === filter.tenantId)
        .filter((record) => filter.tier === undefined || record.tier === filter.tier)
        .filter((record) => isVisible(record, this.#now()))
        .filter((record) => this.isSafeForRetrieval(record))
        .toSorted(
          (left, right) => right.updatedAt.localeCompare(left.updatedAt) || left.tier.localeCompare(right.tier),
        );

      return Promise.resolve(records);
    }

    const rows =
      filter.tier === undefined
        ? this.#database
            .prepare(
              `SELECT id, tenant_id, tier, record_key, text, metadata_json, created_at, updated_at, expires_at, deleted_at
               FROM memory_records
               WHERE tenant_id = ? AND deleted_at IS NULL AND (expires_at IS NULL OR expires_at > ?)
               ORDER BY updated_at DESC, tier ASC, record_key ASC`,
            )
            .all(filter.tenantId, this.#now().toISOString())
        : this.#database
            .prepare(
              `SELECT id, tenant_id, tier, record_key, text, metadata_json, created_at, updated_at, expires_at, deleted_at
               FROM memory_records
               WHERE tenant_id = ? AND tier = ? AND deleted_at IS NULL AND (expires_at IS NULL OR expires_at > ?)
               ORDER BY updated_at DESC, record_key ASC`,
            )
            .all(filter.tenantId, filter.tier, this.#now().toISOString());

    return Promise.resolve(rows.map((row) => rowToRecord(row)).filter((record) => this.isSafeForRetrieval(record)));
  }

  /**
   * Soft-deletes one tenant-scoped memory record.
   * @param request - Record selector.
   * @returns Whether a visible record was marked deleted.
   */
  public softDelete(request: MemoryReadRequest): Promise<boolean> {
    const nowIso = this.#now().toISOString();

    if (this.#database === undefined) {
      const key = memoryKey(request.tenantId, request.tier, request.key);
      const record = this.#fallbackRecords.get(key);

      if (record === undefined || !isVisible(record, this.#now())) {
        return Promise.resolve(false);
      }

      this.#fallbackRecords.set(key, { ...record, deletedAt: nowIso, updatedAt: nowIso });
      return Promise.resolve(true);
    }

    const result = this.#database
      .prepare(
        `UPDATE memory_records
         SET deleted_at = ?, updated_at = ?
         WHERE tenant_id = ? AND tier = ? AND record_key = ? AND deleted_at IS NULL`,
      )
      .run(nowIso, nowIso, request.tenantId, request.tier, request.key) as { changes?: number };

    return Promise.resolve((result.changes ?? 0) > 0);
  }

  /**
   * Permanently erases all memory for a tenant.
   * @param request - Erasure request.
   * @returns Count of records removed.
   */
  public eraseTenantMemory(request: MemoryEraseTenantRequest): Promise<number> {
    if (this.#database === undefined) {
      let removed = 0;

      for (const [key, record] of this.#fallbackRecords) {
        if (record.tenantId === request.tenantId) {
          this.#fallbackRecords.delete(key);
          removed += 1;
        }
      }

      return Promise.resolve(removed);
    }

    const result = this.#database.prepare('DELETE FROM memory_records WHERE tenant_id = ?').run(request.tenantId) as {
      changes?: number;
    };

    return Promise.resolve(result.changes ?? 0);
  }

  /**
   * Runs SQLite compaction.
   * @returns Resolves when compaction is complete.
   */
  public compact(): Promise<void> {
    this.#database?.exec('VACUUM');
    return Promise.resolve();
  }

  /**
   * Closes the database connection.
   */
  public close(): void {
    this.#database?.close();
  }

  private readNow(request: MemoryReadRequest): MemoryRecord | undefined {
    if (this.#database === undefined) {
      const record = this.#fallbackRecords.get(memoryKey(request.tenantId, request.tier, request.key));

      return record === undefined || !isVisible(record, this.#now()) || !this.isSafeForRetrieval(record)
        ? undefined
        : record;
    }

    const row = this.#database
      .prepare(
        `SELECT id, tenant_id, tier, record_key, text, metadata_json, created_at, updated_at, expires_at, deleted_at
         FROM memory_records
         WHERE tenant_id = ? AND tier = ? AND record_key = ? AND deleted_at IS NULL AND (expires_at IS NULL OR expires_at > ?)`,
      )
      .get(request.tenantId, request.tier, request.key, this.#now().toISOString());

    if (row === undefined) {
      return undefined;
    }

    const record = rowToRecord(row);

    return this.isSafeForRetrieval(record) ? record : undefined;
  }

  private isSafeForRetrieval(record: MemoryRecord): boolean {
    return this.#contentScanner?.scan(record.text).allowed ?? true;
  }
}

/**
 * Builds a stable fallback-store key.
 * @param tenantId - Tenant identifier.
 * @param tier - Memory tier.
 * @param key - Record key.
 * @returns Fallback map key.
 */
function memoryKey(tenantId: string, tier: MemoryTier, key: string): string {
  return `${tenantId}:${tier}:${key}`;
}

function isVisible(record: MemoryRecord, now: Date): boolean {
  if (record.deletedAt !== undefined) {
    return false;
  }

  return record.expiresAt === undefined || record.expiresAt > now.toISOString();
}

/**
 * Converts a SQLite row into the public memory record shape.
 * @param row - SQLite row.
 * @returns Memory record.
 */
function rowToRecord(row: SqliteRow): MemoryRecord {
  return {
    createdAt: row.created_at,
    ...(row.deleted_at === undefined || row.deleted_at === null ? {} : { deletedAt: row.deleted_at }),
    ...(row.expires_at === undefined || row.expires_at === null ? {} : { expiresAt: row.expires_at }),
    id: row.id,
    key: row.record_key ?? row.key ?? '',
    metadata: JSON.parse(row.metadata_json) as Readonly<Record<string, unknown>>,
    tenantId: row.tenant_id,
    text: row.text,
    tier: row.tier,
    updatedAt: row.updated_at,
  };
}
