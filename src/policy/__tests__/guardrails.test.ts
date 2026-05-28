import { describe, expect, it } from 'vitest';

import { GUARDRAIL_DATAPART_MIME_TYPE } from '@schemas/index.js';

import { GuardrailEvent, GuardrailRecommendedAction, GuardrailSeverity } from '../guardrails.js';

describe('GuardrailEvent', () => {
  const baseInit = {
    guardrailId: 'g-1',
    severity: GuardrailSeverity.High,
    recommendedAction: GuardrailRecommendedAction.PauseForReview,
    violationData: { redactedFields: ['ssn'] },
    description: 'PII detected',
  };

  it('emits a DataPart with the canonical mime type', () => {
    const event = new GuardrailEvent(baseInit);
    const part = event.asDataPart();
    expect(part.kind).toBe('data');
    expect(part.metadata.mimeType).toBe(GUARDRAIL_DATAPART_MIME_TYPE);
    expect(part.data['guardrailId']).toBe('g-1');
    expect(part.data['severity']).toBe('high');
    expect(part.data['recommendedAction']).toBe('pause-for-review');
    expect(part.data['violationData']).toEqual({ redactedFields: ['ssn'] });
  });

  it('emits a status.message metadata bag with canonical keys', () => {
    const event = new GuardrailEvent(baseInit);
    const meta = event.asStatusMessageMetadata();
    expect(meta['guardrailId']).toBe('g-1');
    expect(meta['severity']).toBe('high');
    expect(meta['recommendedAction']).toBe('pause-for-review');
  });

  it('emits an AOS stream message that wraps the DataPart', () => {
    const event = new GuardrailEvent(baseInit);
    const aos = event.asAosEvent('msg-7');
    expect(aos.kind).toBe('message');
    expect(aos.message.role).toBe('agent');
    expect(aos.message.messageId).toBe('msg-7');
    expect(aos.message.metadata.source).toBe('guardian-agent');
    expect(aos.message.parts).toHaveLength(1);
    expect(aos.message.parts[0]?.metadata.mimeType).toBe(GUARDRAIL_DATAPART_MIME_TYPE);
  });

  it('freezes payloads so consumers cannot accidentally mutate the wire shape', () => {
    const event = new GuardrailEvent(baseInit);
    const payload = event.toPayload();
    expect(Object.isFrozen(payload)).toBe(true);
    expect(Object.isFrozen(event.violationData)).toBe(true);
  });
});
