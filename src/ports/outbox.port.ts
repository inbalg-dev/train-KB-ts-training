/**
 * `OutboxPort` — transactional outbox for at-least-once delivery of domain
 * events to side systems (audit sinks, message buses, webhooks).
 * @public
 * @remarks Source-of-truth: implementation_andrules.md §10.5 #19. The
 * outbox guarantees the domain write and the event enqueue happen in the
 * same transaction; a separate dispatcher drains the outbox.
 */

/**
 * Outbox envelope.
 * @public
 */
export interface OutboxEnvelope {
  readonly envelopeId: string;
  readonly topic: string;
  readonly payload: Readonly<Record<string, unknown>>;
  readonly enqueuedAt: string;
}

/**
 * Outbox port.
 * @public
 */
export interface OutboxPort {
  /**
   * Enqueues an envelope for at-least-once delivery. Adapters must guarantee
   * durability before returning.
   * @param envelope - Envelope to enqueue.
   * @returns Resolves when the envelope is durable.
   */
  enqueue: (envelope: OutboxEnvelope) => Promise<void>;
}
