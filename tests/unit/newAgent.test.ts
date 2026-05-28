/**
 * Unit tests for `scripts/newAgent.ts::rewriteContent`.
 *
 * The rewrite step is pure (no I/O), so we exercise it directly with
 * representative snippets from the `_template/` skeleton. This locks
 * down the substitution rules:
 *
 * - `_template/` (with trailing slash) becomes `<kebab>/` so A2A
 *   method strings render as `<kebab-agent>/<verb>`.
 * - Bare `_template` becomes the agent's snake-case name.
 * - `TemplateAgent` becomes the agent's PascalCase name with `Agent`
 *   appended only when the snake name doesn't already end in
 *   `_agent`.
 * - `TEMPLATE_AGENT_TOOL_NAMES` becomes the upper-snake variant of
 *   the PascalAgent name (e.g. `HELLO_AGENT_TOOL_NAMES`).
 * - `AGENT_VERSION = '0.0.0'` is bumped to `'0.1.0'`.
 */
import { describe, expect, it } from 'vitest';

import { rewriteContent } from '../../scripts/dev/newAgent.js';

const TEMPLATE_SOURCE = `
export const AGENT_NAME = '_template' as const;
export const AGENT_VERSION = '0.0.0' as const;
export const A2A_METHOD_START = '_template/start' as const;
export const A2A_METHOD_STATUS = '_template/status' as const;
export const AGENT_SKILL = Object.freeze({
  id: '_template-skill',
  name: 'TemplateAgent Skill',
} as const);

export class TemplateAgentService {
  public async start(): Promise<TemplateAgentRun> {
    throw new Error('_template run not found');
  }
}

export const TEMPLATE_AGENT_TOOL_NAMES: readonly string[] = Object.freeze([]);
`;

interface NamesFixture {
  readonly snake: string;
  readonly kebab: string;
  readonly pascalAgent: string;
  readonly upperSnakeAgent: string;
  readonly snakeAgent: string;
}

const HELLO_AGENT_NAMES: NamesFixture = {
  snake: 'hello_agent',
  kebab: 'hello-agent',
  pascalAgent: 'HelloAgent',
  upperSnakeAgent: 'HELLO_AGENT',
  snakeAgent: 'hello_agent',
};

const FOO_NAMES: NamesFixture = {
  snake: 'foo',
  kebab: 'foo',
  pascalAgent: 'FooAgent',
  upperSnakeAgent: 'FOO_AGENT',
  snakeAgent: 'foo_agent',
};

describe('newAgent.rewriteContent', () => {
  it('rewrites every placeholder when the name already ends in `_agent`', () => {
    const out = rewriteContent(TEMPLATE_SOURCE, HELLO_AGENT_NAMES);

    expect(out).toContain("AGENT_NAME = 'hello_agent'");
    expect(out).toContain("AGENT_VERSION = '0.1.0'");
    expect(out).toContain("A2A_METHOD_START = 'hello-agent/start'");
    expect(out).toContain("A2A_METHOD_STATUS = 'hello-agent/status'");
    expect(out).toContain("id: 'hello-agent-skill'");
    expect(out).toContain("name: 'HelloAgent Skill'");
    expect(out).toContain('export class HelloAgentService');
    expect(out).toContain('Promise<HelloAgentRun>');
    expect(out).toContain('hello_agent run not found');
    expect(out).toContain('export const HELLO_AGENT_TOOL_NAMES');

    expect(out).not.toContain('_template');
    expect(out).not.toContain('TemplateAgent');
    expect(out).not.toContain('TEMPLATE_AGENT_TOOL_NAMES');
    expect(out).not.toContain("AGENT_VERSION = '0.0.0'");
  });

  it('appends `Agent` when the snake name does not already end in `_agent`', () => {
    const out = rewriteContent(TEMPLATE_SOURCE, FOO_NAMES);

    expect(out).toContain("AGENT_NAME = 'foo'");
    expect(out).toContain("A2A_METHOD_START = 'foo/start'");
    expect(out).toContain("id: 'foo-skill'");
    expect(out).toContain("name: 'FooAgent Skill'");
    expect(out).toContain('export class FooAgentService');
    expect(out).toContain('Promise<FooAgentRun>');
    expect(out).toContain('export const FOO_AGENT_TOOL_NAMES');

    expect(out).not.toContain('_template');
    expect(out).not.toContain('TemplateAgent');
  });
});
