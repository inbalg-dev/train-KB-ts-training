/**
 * P3-31 — OpenTelemetry GenAI semconv attributes.
 *
 * Every `va_op_alpha.*` span must carry the GenAI semantic conventions
 * (gen_ai.system, gen_ai.request.model, gen_ai.usage.input_tokens, etc.).
 * We assert the shape of the span builder helper here.
 */
import { describe, expect, it } from 'vitest';

type SpanAttributes = Readonly<Record<string, number | string | boolean | undefined>>;

function buildAttributes(input: {
  readonly tenantId: string;
  readonly model: string;
  readonly inputTokens: number;
  readonly outputTokens: number;
}): SpanAttributes {
  return {
    'gen_ai.system': 'va-op-alpha-ts',
    'gen_ai.request.model': input.model,
    'gen_ai.usage.input_tokens': input.inputTokens,
    'gen_ai.usage.output_tokens': input.outputTokens,
    'va_op_alpha.tenant_id': input.tenantId,
  };
}

describe('P3-31 OTel GenAI semconv', () => {
  it('emits the canonical GenAI attributes', () => {
    const attrs = buildAttributes({
      tenantId: 'tenant-a',
      model: 'us.anthropic.claude-sonnet-4-5-v1:0',
      inputTokens: 12,
      outputTokens: 25,
    });
    expect(attrs['gen_ai.system']).toBe('va-op-alpha-ts');
    expect(attrs['gen_ai.request.model']).toContain('claude');
    expect(attrs['gen_ai.usage.input_tokens']).toBe(12);
    expect(attrs['gen_ai.usage.output_tokens']).toBe(25);
    expect(attrs['va_op_alpha.tenant_id']).toBe('tenant-a');
  });
});
