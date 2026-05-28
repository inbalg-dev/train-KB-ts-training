/**
 * PostgreSQL session persistence for the `infra_validate` agent.
 *
 * Uses `pg.Pool` for connection pooling. Port of the Python
 * `PostgresSessionTool` which uses `asyncpg`.
 * @public
 */
import pg from 'pg';

import { PG_DATABASE, PG_HOST, PG_PASSWORD, PG_PORT, PG_USER, SESSION_TABLE } from '../constants.js';

const CREATE_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS ${SESSION_TABLE} (
    session_id   TEXT PRIMARY KEY,
    input_hash   TEXT NOT NULL,
    output       TEXT NOT NULL,
    executed_at  TIMESTAMPTZ DEFAULT NOW(),
    cache_hit    BOOLEAN NOT NULL
);
`;

const INSERT_SQL = `
INSERT INTO ${SESSION_TABLE} (session_id, input_hash, output, cache_hit)
VALUES ($1, $2, $3, $4)
ON CONFLICT (session_id) DO UPDATE
SET input_hash  = EXCLUDED.input_hash,
    output      = EXCLUDED.output,
    cache_hit   = EXCLUDED.cache_hit,
    executed_at = NOW();
`;

const LAST_EXEC_SQL = `
SELECT session_id, input_hash, output, executed_at, cache_hit
FROM ${SESSION_TABLE}
ORDER BY executed_at DESC
LIMIT 1;
`;

/**
 * Row shape returned by {@link PostgresSessionTool.getLastExecution}.
 * @public
 */
export interface SessionExecutionRecord {
  readonly session_id: string;
  readonly input_hash: string;
  readonly output: string;
  readonly executed_at: Date;
  readonly cache_hit: boolean;
}

/**
 * Options for constructing a {@link PostgresSessionTool}.
 * @public
 */
export interface PostgresSessionToolOptions {
  readonly host?: string;
  readonly port?: number;
  readonly database?: string;
  readonly user?: string;
  readonly password?: string;
}

/**
 * Async PostgreSQL adapter for persisting infra_validate sessions.
 * @public
 */
export class PostgresSessionTool {
  readonly #pool: pg.Pool;
  #tableEnsured = false;

  /**
   * Creates the PostgreSQL connection pool from explicit options or constant defaults.
   * @param options - Connection configuration overrides.
   */
  public constructor(options: PostgresSessionToolOptions = {}) {
    /* eslint-disable n/no-process-env -- Tool constructor reads deployment config once at init. */
    this.#pool = new pg.Pool({
      host: options.host ?? process.env['PG_HOST'] ?? PG_HOST,
      port: options.port ?? Number(process.env['PG_PORT'] ?? PG_PORT),
      database: options.database ?? process.env['PG_DATABASE'] ?? PG_DATABASE,
      user: options.user ?? process.env['PG_USER'] ?? PG_USER,
      password: options.password ?? process.env['PG_PASSWORD'] ?? PG_PASSWORD,
      max: 5,
    });
    /* eslint-enable n/no-process-env */
  }

  /**
   * Creates the sessions table if it does not exist.
   */
  public async ensureTable(): Promise<void> {
    if (this.#tableEnsured) return;
    await this.#pool.query(CREATE_TABLE_SQL);
    this.#tableEnsured = true;
  }

  /**
   * Inserts or upserts a session execution record.
   * @param sessionId - Session identifier.
   * @param inputHash - SHA-256 hash of the input.
   * @param output - Computed output string.
   * @param cacheHit - Whether the result came from cache.
   */
  public async persistSession(sessionId: string, inputHash: string, output: string, cacheHit: boolean): Promise<void> {
    await this.ensureTable();
    await this.#pool.query(INSERT_SQL, [sessionId, inputHash, output, cacheHit]);
  }

  /**
   * Returns the most recent execution record, or `undefined`.
   * @returns The latest session row, or `undefined` when none exist.
   */
  public async getLastExecution(): Promise<SessionExecutionRecord | undefined> {
    await this.ensureTable();
    const result = await this.#pool.query<SessionExecutionRecord>(LAST_EXEC_SQL);
    return result.rows[0];
  }

  /**
   * Gracefully shuts down the connection pool.
   */
  public async close(): Promise<void> {
    await this.#pool.end();
  }
}
