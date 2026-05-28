/**
 * Unit tests for branded-identifier Zod schemas.
 * @remarks Acceptance: every schema accepts a canonical UUIDv4 and rejects
 * non-UUID inputs (P1-04 acceptance — branded scalars stable).
 */
import { describe, expect, it } from 'vitest';

import {
  ArtifactIdSchema,
  PrincipalIdSchema,
  RunIdSchema,
  TaskIdSchema,
  TenantIdSchema,
  ToolIdSchema,
} from '../index.js';

const sample = '6f6e3b71-4f31-4a18-b1f4-bb7e2af36c89';

describe('branded identifier schemas', () => {
  it.each([
    ['TenantIdSchema', TenantIdSchema],
    ['TaskIdSchema', TaskIdSchema],
    ['ArtifactIdSchema', ArtifactIdSchema],
    ['RunIdSchema', RunIdSchema],
    ['ToolIdSchema', ToolIdSchema],
    ['PrincipalIdSchema', PrincipalIdSchema],
  ])('%s parses a canonical UUIDv4', (_name, schema) => {
    expect(schema.parse(sample)).toBe(sample);
  });

  it('rejects non-UUID input', () => {
    expect(() => TaskIdSchema.parse('not-a-uuid')).toThrow();
    expect(() => TaskIdSchema.parse('')).toThrow();
    expect(() => TaskIdSchema.parse(123)).toThrow();
  });

  it('rejects uppercase-hex UUIDs (canonical form is lowercase)', () => {
    const upper = sample.toUpperCase();
    expect(() => TaskIdSchema.parse(upper)).toThrow();
  });
});
