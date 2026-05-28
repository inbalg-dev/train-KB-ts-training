import { describe, expect, it } from 'vitest';

import {
  AgentCardSchema,
  ArtifactSchema,
  DataPartSchema,
  EXT_GUARDRAIL_EVENT_V1,
  EXT_HITL_V1,
  EXT_HOTL_OBSERVABILITY_V1,
  GUARDRAIL_DATAPART_MIME_TYPE,
  HITL_APPROVAL_RECEIPT_JWT,
  HITL_FORM_SCHEMA,
  MessageSchema,
  PartSchema,
  PushNotificationConfigSchema,
  StreamEventSchema,
  TaskSchema,
  TaskStatusSchema,
  TextPartSchema,
  TRACEPARENT,
} from '../index.js';

describe('A2A wire-shape Zod models', () => {
  it('parses a text part and an artifact', () => {
    const text = TextPartSchema.parse({ kind: 'text', text: 'hello' });
    expect(text.kind).toBe('text');
    const artifact = ArtifactSchema.parse({
      artifactId: 'a-1',
      parts: [{ kind: 'text', text: 'hi' }],
    });
    expect(artifact.parts).toHaveLength(1);
  });

  it('discriminates parts by kind', () => {
    expect(PartSchema.parse({ kind: 'text', text: 'x' }).kind).toBe('text');
    expect(
      PartSchema.parse({ kind: 'data', data: { ok: true }, metadata: { mimeType: 'application/json' } }).kind,
    ).toBe('data');
    expect(PartSchema.parse({ kind: 'file', file: { uri: 'https://example.com/x.pdf' } }).kind).toBe('file');
    expect(() => PartSchema.parse({ kind: 'unknown', text: 'x' })).toThrow();
  });

  it('parses a message with a HITL metadata bag', () => {
    const msg = MessageSchema.parse({
      role: 'agent',
      messageId: 'm-1',
      taskId: 't-1',
      parts: [{ kind: 'text', text: 'awaiting approval' }],
      metadata: {
        [HITL_FORM_SCHEMA]: { type: 'object' },
        [HITL_APPROVAL_RECEIPT_JWT]: 'eyJ...',
        [TRACEPARENT]: '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01',
      },
    });
    expect(msg.role).toBe('agent');
    expect(msg.metadata?.['formSchema']).toEqual({ type: 'object' });
  });

  it('parses a task with status + history + artifacts', () => {
    const task = TaskSchema.parse({
      id: 't-1',
      status: { state: 'working' },
      history: [{ role: 'user', messageId: 'm-1', parts: [{ kind: 'text', text: 'hi' }] }],
      artifacts: [{ artifactId: 'a-1', parts: [{ kind: 'text', text: 'ok' }] }],
    });
    expect(task.status.state).toBe('working');
    expect(task.artifacts).toHaveLength(1);
  });

  it('rejects an unknown wire task state', () => {
    expect(() => TaskStatusSchema.parse({ state: 'in_progress' })).toThrow();
    expect(() => TaskStatusSchema.parse({ state: 'input_required' })).toThrow();
    expect(() => TaskStatusSchema.parse({ state: 'cancelled' })).toThrow();
  });

  it('parses streaming events under the discriminated union', () => {
    const update = StreamEventSchema.parse({
      kind: 'status-update',
      taskId: 't-1',
      status: { state: 'completed' },
      final: true,
    });
    expect(update.kind).toBe('status-update');
    expect(() => StreamEventSchema.parse({ kind: 'unknown', taskId: 't-1' })).toThrow();
  });

  it('parses an AgentCard with extensions', () => {
    const card = AgentCardSchema.parse({
      name: 'demo',
      description: 'demo agent',
      url: 'https://example.com/agent',
      version: '0.1.0',
      capabilities: {
        streaming: true,
        extensions: [
          { id: 'hitl', uri: EXT_HITL_V1 },
          { id: 'hotl', uri: EXT_HOTL_OBSERVABILITY_V1 },
          { id: 'guardrail', uri: EXT_GUARDRAIL_EVENT_V1 },
        ],
      },
      skills: [{ id: 'say', name: 'say', description: 'say hello' }],
    });
    expect(card.capabilities.extensions).toHaveLength(3);
  });

  it('parses a push-notification config', () => {
    const cfg = PushNotificationConfigSchema.parse({
      url: 'https://example.com/cb',
      token: 't',
      authentication: { schemes: ['Bearer'] },
    });
    expect(cfg.url).toBe('https://example.com/cb');
  });

  it('exposes the canonical guardrail mime type', () => {
    const part = DataPartSchema.parse({
      kind: 'data',
      data: { guardrailId: 'g-1' },
      metadata: { mimeType: GUARDRAIL_DATAPART_MIME_TYPE },
    });
    expect(part.metadata?.['mimeType']).toBe(GUARDRAIL_DATAPART_MIME_TYPE);
  });
});
