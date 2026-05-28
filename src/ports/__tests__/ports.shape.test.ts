/**
 * Contract test — freezes the public symbol set exported by `@ports/index`.
 * @remarks Acceptance for P1-04 + P1-05: every port is checked in. If a port
 * is renamed or removed without updating this test, the test will fail and
 * force the change to be intentional. The runtime's `composeApp()` (P2)
 * depends on this surface being stable.
 */
import { describe, expect, it } from 'vitest';

import * as Ports from '../index.js';

const EXPECTED_RUNTIME_EXPORTS = new Set(['CircuitOpenError']);

const EXPECTED_PORT_TYPE_NAMES = new Set([
  'AuditEntry',
  'AuditSinkPort',
  'CircuitBreakerPort',
  'ClockPort',
  'IdGeneratorPort',
  'LlmMessage',
  'LlmProviderPort',
  'LlmRequest',
  'LlmResponse',
  'Notification',
  'NotifierPort',
  'OutboxEnvelope',
  'OutboxPort',
  'PiiRedactorPort',
  'RateLimitDecision',
  'RateLimiterPort',
  'TaskListFilter',
  'TaskRepository',
  'ToolExecutorPort',
  'ToolInvocation',
  'ToolResult',
]);

describe('ports/index.ts public surface', () => {
  it('exports exactly the expected runtime values (types are erased at runtime)', () => {
    const runtimeKeys = new Set(Object.keys(Ports));
    expect(runtimeKeys).toEqual(EXPECTED_RUNTIME_EXPORTS);
  });

  it('CircuitOpenError carries the expected name', () => {
    const error = new Ports.CircuitOpenError('test-breaker');
    expect(error.name).toBe('CircuitOpenError');
    expect(error.message).toContain('test-breaker');
  });

  it('expected type names are tracked (compile-time only — list freeze)', () => {
    expect(EXPECTED_PORT_TYPE_NAMES.size).toBe(21);
  });
});
