import { describe, expect, it } from 'vitest';

import {
  DEFAULT_INVOCATION_DEFAULTS,
  InvocationService,
  parseInvocationPayload,
  toInvocationResultPayload,
} from '../invocation.js';
import type { InvocationOutcome } from '../invocation.js';

describe('parseInvocationPayload', () => {
  it('honors defaults when fields are missing', () => {
    const request = parseInvocationPayload({});

    expect(request).toMatchObject({
      tenantId: DEFAULT_INVOCATION_DEFAULTS.tenantId,
      sessionId: DEFAULT_INVOCATION_DEFAULTS.sessionId,
      prompt: DEFAULT_INVOCATION_DEFAULTS.prompt,
      maxContextTokens: DEFAULT_INVOCATION_DEFAULTS.maxContextTokens,
      modelProfile: DEFAULT_INVOCATION_DEFAULTS.modelProfile,
      modelProvider: DEFAULT_INVOCATION_DEFAULTS.modelProvider,
      modelName: DEFAULT_INVOCATION_DEFAULTS.modelName,
    });
  });

  it('reads snake_case wire fields and falls back from prompt to text', () => {
    const request = parseInvocationPayload({
      tenant_id: 'tenant-x',
      session_id: 'session-y',
      text: 'use text when prompt is absent',
      max_context_tokens: 42,
    });

    expect(request.tenantId).toBe('tenant-x');
    expect(request.sessionId).toBe('session-y');
    expect(request.prompt).toBe('use text when prompt is absent');
    expect(request.maxContextTokens).toBe(42);
  });

  it('rejects unknown model profiles and falls back to the default', () => {
    const allow = new Set(['local_default', 'aws_agentcore']);
    const allowed = parseInvocationPayload({ model_profile: 'aws_agentcore' }, { allowedModelProfiles: allow });
    const rejected = parseInvocationPayload({ model_profile: 'rogue_profile' }, { allowedModelProfiles: allow });

    expect(allowed.modelProfile).toBe('aws_agentcore');
    expect(rejected.modelProfile).toBe(DEFAULT_INVOCATION_DEFAULTS.modelProfile);
  });

  it('ignores non-string and empty-string inputs', () => {
    const request = parseInvocationPayload({
      tenant_id: '   ',
      session_id: 7,
      prompt: '',
      text: '',
      max_context_tokens: -1,
    });

    expect(request.tenantId).toBe(DEFAULT_INVOCATION_DEFAULTS.tenantId);
    expect(request.sessionId).toBe(DEFAULT_INVOCATION_DEFAULTS.sessionId);
    expect(request.prompt).toBe(DEFAULT_INVOCATION_DEFAULTS.prompt);
    expect(request.maxContextTokens).toBe(DEFAULT_INVOCATION_DEFAULTS.maxContextTokens);
  });
});

type Handler = Parameters<typeof InvocationService.prototype.invoke>[0] extends infer R
  ? (request: R) => InvocationOutcome | Promise<InvocationOutcome>
  : never;

const buildService = (handler: Handler): InvocationService =>
  new InvocationService({
    profileName: 'aws_agentcore',
    handler,
    idGenerator: (): string => 'task-fixed-id',
  });

describe('InvocationService', () => {
  it('emits canonical lifecycle checkpoints when the handler succeeds', async () => {
    const service = buildService(() => ({
      passed: true,
      route: 'agentcore.smoke',
      response: 'hello',
      checkpoints: ['handler.invoked'],
      sources: ['source-a'],
      contextStatus: 'ok',
    }));

    const result = await service.invoke(parseInvocationPayload({ prompt: 'hi' }));

    expect(result.taskId).toBe('task-fixed-id');
    expect(result.taskStatus).toBe('completed');
    expect(result.checkpoints).toEqual(['task_submitted', 'task_working', 'handler.invoked', 'task_completed']);
    expect(result.profile).toBe('aws_agentcore');
  });

  it('marks the task as failed when the handler reports passed=false', async () => {
    const service = buildService(() => ({
      passed: false,
      route: 'agentcore.smoke',
      response: 'nope',
      checkpoints: ['handler.invoked'],
      sources: [],
      contextStatus: 'error',
    }));

    const result = await service.invoke(parseInvocationPayload({}));

    expect(result.taskStatus).toBe('failed');
    expect(result.checkpoints.at(-1)).toBe('task_failed');
  });

  it('captures handler exceptions and renders a deterministic failure payload', async () => {
    const service = buildService(() => {
      throw new Error('boom');
    });

    const result = await service.invoke(parseInvocationPayload({}));

    expect(result.taskStatus).toBe('failed');
    expect(result.route).toBe('error');
    expect(result.response).toBe('boom');
    expect(result.checkpoints).toEqual(['task_submitted', 'task_working', 'task_failed']);
  });
});

describe('toInvocationResultPayload', () => {
  it('renders snake_case wire fields for Python parity', async () => {
    const service = new InvocationService({
      profileName: 'aws_agentcore',
      handler: () => ({
        passed: true,
        route: 'agentcore.smoke',
        response: 'hello',
        checkpoints: [],
        sources: [],
        contextStatus: 'ok',
      }),
      idGenerator: (): string => 'task-fixed-id',
    });
    const result = await service.invoke(parseInvocationPayload({}));

    const payload = toInvocationResultPayload(result);

    expect(payload).toMatchObject({
      task_id: 'task-fixed-id',
      task_status: 'completed',
      context_status: 'ok',
      model_profile: DEFAULT_INVOCATION_DEFAULTS.modelProfile,
      model_provider: DEFAULT_INVOCATION_DEFAULTS.modelProvider,
      model_name: DEFAULT_INVOCATION_DEFAULTS.modelName,
    });
  });
});
