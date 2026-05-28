/**
 * `AuditSinkPort` — append-only audit trail (hash-chained in production).
 * @public
 * @remarks Source-of-truth: implementation_andrules.md §10.5 #19. The
 * `hashChainedAuditSink` adapter chains entries via SHA-256 so tampering is
 * detectable; the `inMemoryAuditSink` adapter is for unit tests and CI.
 */

/**
 * One audit entry. `subjectRef` is typically a task or artifact id.
 * @public
 */
export interface AuditEntry {
  readonly action: string;
  readonly subjectRef: string;
  readonly principalId?: string;
  readonly tenantId?: string;
  readonly payload?: Readonly<Record<string, unknown>>;
}

/**
 * Audit sink port.
 * @public
 */
export interface AuditSinkPort {
  /**
   * Appends an entry to the audit log.
   * @param entry - Audit entry envelope.
   * @returns Resolves when the entry is durable.
   */
  append: (entry: AuditEntry) => Promise<void>;
}
