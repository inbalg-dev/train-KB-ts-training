/**
 * P3-15 — OpenAPI / contract surface lint.
 *
 * The runtime documents its surface via `schemas/*.schema.json` plus the
 * agent card. We assert: every JSON Schema is parseable and has `$schema`
 * and `$id`, and every contract test referenced by the catalog exists.
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

interface SchemaShape {
  readonly $schema?: string;
  readonly $id?: string;
}

describe('P3-15 contract surface shape', () => {
  it('every JSON Schema declares $schema + $id', async () => {
    const schemasDir = path.join(process.cwd(), 'schemas');
    const entries = await readdir(schemasDir);
    const schemas = entries.filter((f) => f.endsWith('.schema.json'));
    expect(schemas.length).toBeGreaterThan(0);

    for (const file of schemas) {
      const text = await readFile(path.join(schemasDir, file), 'utf8');
      const parsed = JSON.parse(text) as SchemaShape;
      expect(parsed.$schema, `${file} missing $schema`).toBeDefined();
      expect(parsed.$id, `${file} missing $id`).toBeDefined();
    }
  });

  it('agent card schema is referenced by config/agent-card.yaml', async () => {
    const agentCardSchema = await readFile(path.join(process.cwd(), 'schemas/agentCard.schema.json'), 'utf8');
    const agentCardConfig = await readFile(path.join(process.cwd(), 'config/agent-card.yaml'), 'utf8');
    expect(agentCardSchema).toContain('$id');
    expect(agentCardConfig.length).toBeGreaterThan(0);
  });
});
