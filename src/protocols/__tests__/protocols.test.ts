import { afterEach, describe, expect, it } from 'vitest';

import {
  A2A_ERROR_MESSAGES,
  A2A_METHODS,
  A2AErrorCode,
  CANONICAL_A2A_METHODS,
  HITL_PAUSE_STATES,
  MCP_TOOLS,
  TaskState,
  TERMINAL_TASK_STATES,
  createJsonRpcError,
  createJsonRpcRequest,
  createJsonRpcSuccess,
  registerExtension,
  registeredExtensions,
  resetExtensionRegistry,
  stableProtocolJson,
  supportedMethods,
  validateMethod,
} from '../index.js';

describe('A2A wire-protocol surface', () => {
  afterEach(() => {
    resetExtensionRegistry();
  });

  it('serializes A2A method and MCP tool registries byte-for-byte', () => {
    expect(stableProtocolJson(A2A_METHODS)).toBe(
      '["agent/getAuthenticatedExtendedCard","message/send","message/stream","tasks/cancel","tasks/get","tasks/pushNotificationConfig/delete","tasks/pushNotificationConfig/get","tasks/pushNotificationConfig/list","tasks/pushNotificationConfig/set","tasks/resubscribe"]',
    );
    expect(stableProtocolJson(MCP_TOOLS)).toBe(
      '[{"description":"Start an RCA codefix workflow","name":"rca_codefix_start"},{"description":"Read RCA codefix workflow status","name":"rca_codefix_status"},{"description":"Fetch RCA codefix artifacts","name":"rca_codefix_artifacts"},{"description":"Approve RCA codefix pull request proposal","name":"rca_codefix_approve_pr"}]',
    );
  });

  it('creates JSON-RPC request, success, and error envelopes', () => {
    expect(createJsonRpcRequest('tasks/get', { id: 'task-1' }, '1')).toEqual({
      id: '1',
      jsonrpc: '2.0',
      method: 'tasks/get',
      params: { id: 'task-1' },
    });
    expect(createJsonRpcSuccess({ ok: true }, '1')).toEqual({
      id: '1',
      jsonrpc: '2.0',
      result: { ok: true },
    });
    expect(createJsonRpcError({ code: A2AErrorCode.MethodNotFound, message: 'not found' }, '1')).toEqual({
      error: { code: -32_601, message: 'not found' },
      id: '1',
      jsonrpc: '2.0',
    });
  });

  it('exposes the A2A v0.3.x wire task-state enum (kebab-case, American spelling)', () => {
    expect(TaskState.Completed).toBe('completed');
    expect(TaskState.Canceled).toBe('canceled');
    expect(TaskState.InputRequired).toBe('input-required');
    expect(TaskState.AuthRequired).toBe('auth-required');
    expect(Object.values(TaskState)).toEqual([
      'submitted',
      'working',
      'input-required',
      'auth-required',
      'completed',
      'canceled',
      'failed',
      'rejected',
      'unknown',
    ]);
  });

  it('classifies HITL pause states and terminal states', () => {
    expect(HITL_PAUSE_STATES.has('input-required')).toBe(true);
    expect(HITL_PAUSE_STATES.has('auth-required')).toBe(true);
    expect(HITL_PAUSE_STATES.has('completed')).toBe(false);
    expect(TERMINAL_TASK_STATES.has('completed')).toBe(true);
    expect(TERMINAL_TASK_STATES.has('canceled')).toBe(true);
    expect(TERMINAL_TASK_STATES.has('failed')).toBe(true);
    expect(TERMINAL_TASK_STATES.has('rejected')).toBe(true);
    expect(TERMINAL_TASK_STATES.has('working')).toBe(false);
  });

  it('exposes the canonical A2A v0.3.x method registry verbatim', () => {
    expect(CANONICAL_A2A_METHODS.has('message/send')).toBe(true);
    expect(CANONICAL_A2A_METHODS.has('tasks/resubscribe')).toBe(true);
    expect(CANONICAL_A2A_METHODS.has('tasks/pushNotificationConfig/list')).toBe(true);
    expect(CANONICAL_A2A_METHODS.has('tasks/pushNotificationConfig/delete')).toBe(true);
    expect(CANONICAL_A2A_METHODS.has('agent/getAuthenticatedExtendedCard')).toBe(true);
    expect(CANONICAL_A2A_METHODS.has('tasks/pushNotification/set')).toBe(false);
  });

  it('registers agent-extension methods and folds them into supportedMethods', () => {
    expect(registeredExtensions().size).toBe(0);
    expect(validateMethod('hello/say')).toBe(false);

    registerExtension(['hello/say', 'hello/status']);

    expect(registeredExtensions().has('hello/say')).toBe(true);
    expect(validateMethod('hello/say')).toBe(true);
    expect(validateMethod('message/send')).toBe(true);
    expect(validateMethod('does/not/exist')).toBe(false);
    expect(supportedMethods().has('hello/say')).toBe(true);
  });

  it('exposes the full A2A error code set with default messages', () => {
    expect(A2AErrorCode.TaskNotFound).toBe(-32_001);
    expect(A2AErrorCode.MessageValidationError).toBe(-32_009);
    expect(A2AErrorCode.TimeoutError).toBe(-32_010);
    expect(A2AErrorCode.InsufficientCredentials).toBe(-32_011);
    expect(A2A_ERROR_MESSAGES[A2AErrorCode.MessageValidationError]).toBe('Message validation error');
    expect(A2A_ERROR_MESSAGES[A2AErrorCode.TimeoutError]).toBe('Timeout');
  });
});
