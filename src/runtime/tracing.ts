/**
 * OpenTelemetry-shaped tracing primitives for runtime certification.
 *
 * Includes W3C Trace Context (`traceparent` / `tracestate` /
 * `baggage`) helpers used to project agent-to-agent calls into a
 * single distributed trace, and a standard set of OTel span
 * attributes the pod emits on every A2A invocation.
 *
 * The HOTL extension URI documents the metadata shape on the wire (see
 * `@schemas/a2aModels/extensions.js::EXT_HOTL_OBSERVABILITY_V1`).
 * @public
 */
import { randomBytes, randomUUID } from 'node:crypto';

// ---------------------------------------------------------------------------
// Standard OTel span attribute names emitted on every A2A invocation
// ---------------------------------------------------------------------------

/** @public */
export const OTEL_ATTR_A2A_METHOD = 'a2a.method' as const;
/** @public */
export const OTEL_ATTR_A2A_TASK_ID = 'a2a.task.id' as const;
/** @public */
export const OTEL_ATTR_A2A_CONTEXT_ID = 'a2a.context.id' as const;
/** @public */
export const OTEL_ATTR_A2A_AGENT_ID = 'a2a.agent.id' as const;
/** @public */
export const OTEL_ATTR_A2A_AGENT_VERSION = 'a2a.agent.version' as const;
/** @public */
export const OTEL_ATTR_A2A_TENANT_ID = 'a2a.tenant.id' as const;
/** @public */
export const OTEL_ATTR_A2A_RPC_ID = 'a2a.rpc.id' as const;
/** @public */
export const OTEL_ATTR_A2A_TASK_STATE = 'a2a.task.state' as const;
/** @public */
export const OTEL_ATTR_A2A_TOKENS_INPUT = 'a2a.tokens.input' as const;
/** @public */
export const OTEL_ATTR_A2A_TOKENS_OUTPUT = 'a2a.tokens.output' as const;
/** @public */
export const OTEL_ATTR_A2A_COST_USD = 'a2a.cost.usd' as const;
/** @public */
export const OTEL_ATTR_A2A_LATENCY_MS = 'a2a.latency.ms' as const;
/** @public */
export const OTEL_ATTR_A2A_RISK_SCORE = 'a2a.risk.score' as const;
/** @public */
export const OTEL_ATTR_A2A_GUARDRAILS_FIRED = 'a2a.guardrails.fired' as const;

// ---------------------------------------------------------------------------
// W3C Trace Context primitives
// ---------------------------------------------------------------------------

const TRACEPARENT_RE =
  /^(?<version>[0-9a-f]{2})-(?<traceId>[0-9a-f]{32})-(?<parentId>[0-9a-f]{16})-(?<flags>[0-9a-f]{2})$/u;
const ZERO_TRACE_ID = '0'.repeat(32);
const ZERO_PARENT_ID = '0'.repeat(16);

/**
 * Inputs accepted by {@link TraceContext.fromTraceparent}.
 * @public
 */
export interface TraceContextFromHeaders {
  readonly traceparent: string;
  readonly tracestate?: string;
  readonly baggage?: string;
}

/**
 * Field initializer for {@link TraceContext}.
 * @public
 */
export interface TraceContextInit {
  /** Hex-encoded 16-byte trace identifier. */
  readonly traceId: string;
  /** Hex-encoded 8-byte parent span identifier. */
  readonly parentSpanId: string;
  /** Two-hex-digit W3C trace flags (defaults to `01`). */
  readonly flags?: string;
  /** Opaque W3C `tracestate` value. */
  readonly traceState?: string;
  /** Opaque W3C `baggage` value. */
  readonly baggage?: string;
  /** Two-hex-digit W3C version byte (defaults to `00`). */
  readonly version?: string;
}

/**
 * Construction options for {@link InMemoryTracer}.
 * @public
 */
export interface InMemoryTracerOptions {
  /** Inbound W3C trace context. When set, takes priority over `traceId`. */
  readonly context?: TraceContext;
  /** Raw hex-encoded 16-byte trace identifier. Used when no `context` is supplied. */
  readonly traceId?: string;
}

/**
 * Input to {@link InMemoryTracer.recordSpan}.
 * @public
 */
export interface RecordSpanInput {
  /** Span name (e.g. `planner`, `tool-call`). */
  readonly name: string;
  /** Owning task identifier (required identity attribute). */
  readonly taskId: string;
  /** Owning tenant identifier (required identity attribute). */
  readonly tenantId: string;
  /** Standard OTel attributes recorded with the span. */
  readonly attributes: Readonly<Record<string, unknown>>;
}

/**
 * W3C Trace Context propagation envelope.
 *
 * See https://www.w3.org/TR/trace-context/ for the wire format. The
 * pod accepts any well-formed `traceparent` and forwards both
 * `tracestate` and `baggage` opaque values unchanged so downstream
 * agents/services keep their vendor-specific data.
 * @public
 */
export class TraceContext {
  public readonly traceId: string;
  public readonly parentSpanId: string;
  public readonly flags: string;
  public readonly traceState: string;
  public readonly baggage: string;
  public readonly version: string;

  /**
   * Builds a context.
   * @param init - Field initializer.
   */
  public constructor(init: TraceContextInit) {
    this.traceId = init.traceId;
    this.parentSpanId = init.parentSpanId;
    this.flags = init.flags ?? '01';
    this.traceState = init.traceState ?? '';
    this.baggage = init.baggage ?? '';
    this.version = init.version ?? '00';
  }

  /**
   * Generate a fresh trace context for the start of a new trace.
   * @returns Newly minted context.
   */
  public static newRoot(): TraceContext {
    return new TraceContext({
      traceId: randomBytes(16).toString('hex'),
      parentSpanId: randomBytes(8).toString('hex'),
    });
  }

  /**
   * Parse a `traceparent` header; return `undefined` if malformed.
   *
   * Per W3C spec, callers seeing an invalid `traceparent` SHOULD
   * treat the call as the start of a new trace. Returning
   * `undefined` lets the caller decide between rejecting the request
   * or starting a fresh trace via {@link TraceContext.newRoot}.
   * @param input - Header values.
   * @returns Parsed context or `undefined` when malformed.
   */
  public static fromTraceparent(input: TraceContextFromHeaders): TraceContext | undefined {
    const match = TRACEPARENT_RE.exec(input.traceparent.trim());
    if (match?.groups === undefined) {
      return undefined;
    }
    const { traceId, parentId, flags, version } = match.groups as {
      version: string;
      traceId: string;
      parentId: string;
      flags: string;
    };
    if (traceId === ZERO_TRACE_ID || parentId === ZERO_PARENT_ID) {
      return undefined;
    }
    return new TraceContext({
      traceId,
      parentSpanId: parentId,
      flags,
      traceState: input.tracestate ?? '',
      baggage: input.baggage ?? '',
      version,
    });
  }

  /**
   * Serialize to a `traceparent` header value.
   * @returns Header value.
   */
  public toTraceparent(): string {
    return `${this.version}-${this.traceId}-${this.parentSpanId}-${this.flags}`;
  }

  /**
   * Create a child context for the next span.
   * @returns New context with a fresh `parentSpanId`.
   */
  public child(): TraceContext {
    return new TraceContext({
      traceId: this.traceId,
      parentSpanId: randomBytes(8).toString('hex'),
      flags: this.flags,
      traceState: this.traceState,
      baggage: this.baggage,
      version: this.version,
    });
  }
}

/**
 * Pull a {@link TraceContext} out of an A2A metadata bag.
 *
 * The pod accepts the W3C-canonical lowercase keys and a friendlier
 * capitalised alias; either is fine on the wire.
 * @param metadata - Metadata bag to inspect.
 * @returns Parsed context or `undefined`.
 * @public
 */
export function extractTraceContext(metadata: Readonly<Record<string, unknown>> | undefined): TraceContext | undefined {
  if (metadata === undefined) {
    return undefined;
  }
  const traceparent = stringOrUndefined(metadata['traceparent']) ?? stringOrUndefined(metadata['traceParent']);
  if (traceparent === undefined) {
    return undefined;
  }
  const tracestate = stringOrUndefined(metadata['tracestate']) ?? stringOrUndefined(metadata['traceState']) ?? '';
  const baggage = stringOrUndefined(metadata['baggage']) ?? '';
  const init: TraceContextFromHeaders = { traceparent, tracestate, baggage };
  return TraceContext.fromTraceparent(init);
}

/**
 * Write the W3C trace headers into a metadata dict (returned for
 * chaining).
 *
 * Used when the pod is the originating side of an A2A call: builds a
 * metadata bag downstream agents can read back via
 * {@link extractTraceContext}.
 * @param context - Trace context to serialize.
 * @param metadata - Existing metadata bag (copied).
 * @returns New metadata bag with `traceparent` / `tracestate` / `baggage`.
 * @public
 */
export function injectTraceContext(
  context: TraceContext,
  metadata: Readonly<Record<string, unknown>> = {},
): Record<string, unknown> {
  return {
    ...metadata,
    traceparent: context.toTraceparent(),
    ...(context.traceState.length > 0 ? { tracestate: context.traceState } : {}),
    ...(context.baggage.length > 0 ? { baggage: context.baggage } : {}),
  };
}

function stringOrUndefined(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

// ---------------------------------------------------------------------------
// In-memory tracer (for runtime certification)
// ---------------------------------------------------------------------------

/**
 * Recorded span the {@link InMemoryTracer} returns.
 * @public
 */
export interface RuntimeSpan {
  readonly traceId: string;
  readonly spanId: string;
  readonly name: string;
  readonly taskId: string;
  readonly tenantId: string;
  readonly attributes: Readonly<Record<string, unknown>>;
  readonly parentSpanId: string;
  readonly traceState: string;
  readonly baggage: string;
  readonly flags: string;
}

/**
 * In-memory tracer that propagates W3C Trace Context.
 *
 * Construct with either a plain `traceId` (legacy callers) or a
 * {@link TraceContext} extracted from an inbound A2A call. Each
 * `recordSpan` call attaches the current `parentSpanId` /
 * `tracestate` / `baggage` to the recorded span so downstream tools
 * see the full trace lineage.
 * @public
 */
export class InMemoryTracer {
  readonly #context: TraceContext;
  readonly #spans: RuntimeSpan[] = [];

  /**
   * Builds the tracer.
   * @param options - Either an inbound `TraceContext` or a raw `traceId`.
   */
  public constructor(options: InMemoryTracerOptions = {}) {
    if (options.context === undefined) {
      const traceId = options.traceId ?? randomBytes(16).toString('hex');
      this.#context = new TraceContext({ traceId, parentSpanId: randomBytes(8).toString('hex') });
    } else {
      this.#context = options.context;
    }
  }

  /**
   * Trace identifier for this tracer.
   * @returns Hex-encoded trace id.
   */
  public get traceId(): string {
    return this.#context.traceId;
  }

  /**
   * Spans recorded so far.
   * @returns Frozen snapshot.
   */
  public get spans(): readonly RuntimeSpan[] {
    return Object.freeze([...this.#spans]);
  }

  /**
   * Current trace context (for outbound propagation).
   * @returns Live context.
   */
  public get context(): TraceContext {
    return this.#context;
  }

  /**
   * Record a span.
   * @param input - Span name, identity, and attributes.
   * @returns The recorded span.
   */
  public recordSpan(input: RecordSpanInput): RuntimeSpan {
    const span: RuntimeSpan = Object.freeze({
      traceId: this.#context.traceId,
      spanId: `span-${randomUUID().replaceAll('-', '')}`,
      name: input.name,
      taskId: input.taskId,
      tenantId: input.tenantId,
      attributes: Object.freeze({ ...input.attributes }),
      parentSpanId: this.#context.parentSpanId,
      traceState: this.#context.traceState,
      baggage: this.#context.baggage,
      flags: this.#context.flags,
    });
    this.#spans.push(span);
    return span;
  }
}

/**
 * Assert that `expected` span names appear in `spans` in order
 * (sub-sequence match). Mirrors
 * `va_op_alpha.runtime.tracing.assert_span_sequence`.
 * @param spans - Recorded spans.
 * @param expected - Required span-name sequence.
 * @throws Error When the expected sequence is not present, or any span
 * is missing required identity attributes.
 * @public
 */
export function assertSpanSequence(spans: readonly RuntimeSpan[], expected: readonly string[]): void {
  const observed = spans.map((span) => span.name);
  let cursor = 0;
  for (const name of observed) {
    // eslint-disable-next-line security/detect-object-injection -- `cursor` is bounded by `expected.length` above; `expected` is the caller's frozen array.
    if (cursor < expected.length && name === expected[cursor]) {
      cursor += 1;
    }
  }
  if (cursor !== expected.length) {
    throw new Error(`missing span sequence ${JSON.stringify(expected)}; observed ${JSON.stringify(observed)}`);
  }
  for (const span of spans) {
    if (span.taskId.length === 0 || span.tenantId.length === 0 || span.traceId.length === 0) {
      throw new Error(`span missing required identity attributes: ${span.name}`);
    }
  }
}
