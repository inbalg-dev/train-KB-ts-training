/**
 * Scaffold a new agent under `src/agents/<agent_name>/`.
 *
 * Copies `src/agents/_template/` into a fresh agent package and
 * substitutes every `_template` / `TemplateAgent` /
 * `TEMPLATE_AGENT` token with the chosen agent name. Refuses to
 * overwrite an existing agent.
 *
 * Usage:
 *
 * ```bash
 * npm run new-agent <agent_name>
 * # or
 * npx tsx scripts/newAgent.ts <agent_name>
 * ```
 *
 * Naming rules (enforced by the script):
 *
 * - `<agent_name>` MUST be `snake_case` and start with a letter.
 * - `<agent_name>` MUST NOT clash with an existing agent.
 * - `<agent_name>` MUST NOT contain hyphens or uppercase letters.
 * - Reserved names `_template` and `index` are rejected.
 *
 * Substitution rules (applied per file under the new agent folder):
 *
 * - `_template/` (with trailing slash, used in A2A method strings) →
 *   `<kebab-case agent name>/`. E.g. `_template/start` becomes
 *   `hello-agent/start`.
 * - Bare `_template` token → `<snake_case agent name>`.
 * - `TemplateAgent` → `<PascalCase agent name with "Agent" appended
 *   when the snake name does not already end in `_agent`>`. E.g. for
 *   `hello_agent`: `HelloAgent`; for `foo`: `FooAgent`.
 * - `TEMPLATE_AGENT` (in tool-name constant) → upper-snake variant of
 *   the PascalAgent above. E.g. for `foo`: `FOO_AGENT`.
 * - `AGENT_VERSION = '0.0.0'` → `AGENT_VERSION = '0.1.0'` (one-shot
 *   bump so the scaffolded agent ships with a non-zero contract
 *   version).
 *
 * After scaffolding the script prints the next steps to integrate
 * the new agent (register methods, wire dispatcher, add tests).
 */
import { cp, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
// HERE is `scripts/dev/`; walk up two levels to the workspace root
// so the template path resolves regardless of where the script is
// invoked from (npm script vs. direct tsx).
const ROOT = path.resolve(HERE, '..', '..');
const AGENTS_ROOT = path.join(ROOT, 'src', 'agents');
const TEMPLATE_DIR = path.join(AGENTS_ROOT, '_template');

const NAME_PATTERN = /^[a-z][a-z0-9_]*$/u;
const RESERVED_NAMES: ReadonlySet<string> = new Set(['_template', 'index']);
const TEMPLATE_VERSION_PLACEHOLDER = '0.0.0';
const SCAFFOLDED_VERSION = '0.1.0';
const AGENT_SUFFIX = '_agent';
const REWRITABLE_EXTENSIONS: ReadonlySet<string> = new Set(['.ts', '.md', '.json', '.yaml', '.yml']);

/**
 * Top-level error raised when the scaffolder rejects the request.
 */
class ScaffoldError extends Error {}

interface AgentNames {
  /** Original `snake_case` name (e.g. `hello_agent`). */
  readonly snake: string;
  /** Kebab-case form for A2A method names (e.g. `hello-agent`). */
  readonly kebab: string;
  /** PascalCase form with `Agent` appended when needed (e.g. `HelloAgent`). */
  readonly pascalAgent: string;
  /** Upper-snake form matching `pascalAgent` (e.g. `HELLO_AGENT`). */
  readonly upperSnakeAgent: string;
  /** Snake-case form with `_agent` appended when needed (e.g. `hello_agent`). */
  readonly snakeAgent: string;
}

function snakeToPascal(name: string): string {
  return name
    .split('_')
    .filter((segment) => segment.length > 0)
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
    .join('');
}

function buildNames(snake: string): AgentNames {
  const snakeAgent = snake.endsWith(AGENT_SUFFIX) ? snake : `${snake}${AGENT_SUFFIX}`;
  return {
    snake,
    kebab: snake.replaceAll('_', '-'),
    pascalAgent: snakeToPascal(snakeAgent),
    upperSnakeAgent: snakeAgent.toUpperCase(),
    snakeAgent,
  };
}

async function pathExists(target: string): Promise<boolean> {
  try {
    await stat(target);
    return true;
  } catch {
    return false;
  }
}

async function validate(name: string): Promise<void> {
  if (!NAME_PATTERN.test(name)) {
    throw new ScaffoldError(
      `invalid agent name "${name}": must be snake_case starting with a letter (pattern=${NAME_PATTERN.source})`,
    );
  }

  if (RESERVED_NAMES.has(name)) {
    throw new ScaffoldError(`cannot use the reserved name "${name}".`);
  }

  const target = path.join(AGENTS_ROOT, name);
  if (await pathExists(target)) {
    throw new ScaffoldError(`agent already exists at ${target}`);
  }

  if (!(await pathExists(TEMPLATE_DIR))) {
    throw new ScaffoldError(`template not found at ${TEMPLATE_DIR}; cannot scaffold.`);
  }
}

async function copyTemplate(target: string): Promise<void> {
  await cp(TEMPLATE_DIR, target, { recursive: true });
}

async function* walkFiles(root: string): AsyncGenerator<string> {
  const entries = await readdir(root, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(root, entry.name);
    if (entry.isDirectory()) {
      yield* walkFiles(full);
    } else if (entry.isFile() && REWRITABLE_EXTENSIONS.has(path.extname(entry.name))) {
      yield full;
    }
  }
}

/**
 * Applies the in-file substitution rules. Order matters — the more
 * specific tokens are rewritten first so they cannot be partially
 * matched by a later substitution.
 * @param source - Original file contents.
 * @param names - Derived agent names.
 * @returns Rewritten file contents.
 */
export function rewriteContent(source: string, names: AgentNames): string {
  let next = source;

  next = next.replaceAll('TEMPLATE_AGENT_TOOL_NAMES', `${names.upperSnakeAgent}_TOOL_NAMES`);

  next = next.replaceAll('TemplateAgent', names.pascalAgent);

  next = next.replaceAll('_template/', `${names.kebab}/`);

  next = next.replaceAll('_template-skill', `${names.kebab}-skill`);
  next = next.replaceAll('_template-', `${names.kebab}-`);

  next = next.replaceAll('_template', names.snake);

  next = next.replaceAll(
    `AGENT_VERSION = '${TEMPLATE_VERSION_PLACEHOLDER}'`,
    `AGENT_VERSION = '${SCAFFOLDED_VERSION}'`,
  );

  return next;
}

async function rewriteTree(target: string, names: AgentNames): Promise<void> {
  for await (const file of walkFiles(target)) {
    const original = await readFile(file, 'utf8');
    const rewritten = rewriteContent(original, names);
    if (rewritten !== original) {
      await writeFile(file, rewritten, 'utf8');
    }
  }
}

function nextSteps(names: AgentNames): string {
  return `
agent scaffolded at src/agents/${names.snake}/

strict skeleton (already created):
  index.ts            — package barrel re-exporting the public API
  constants.ts        — typed constants (single source of truth)
  application.ts      — protocol-neutral service + LangGraph
  certification.ts    — golden scenario for the pod harness
  tools/              — external-surface adapters (one module per surface)
  contracts/          — eight markdown verticals (SOUL, SKILLS, …)
  __tests__/          — vitest suite for the agent

next steps:
  1. expand src/agents/${names.snake}/constants.ts — set the real
     A2A method names (currently '${names.kebab}/start' and
     '${names.kebab}/status' as placeholders), scope bundles
     (<NAME>_SCOPES — reference the canonical Action enum from
     @policy/index.js, NOT raw strings), and runtime defaults the
     agent needs. Other modules import from here; no agent literal
     appears as a string elsewhere.
  2. populate the eight vertical contracts under
     src/agents/${names.snake}/contracts/ (SOUL.md, SKILLS.md,
     TOOLS.md, ROUTER.md, MEMORY.md, MANNERS.md, EVALUATION.md,
     ORCHESTRATION.md). The verticals are MD-only by design.
  3. implement application.ts + tools/<surface>.ts +
     certification.ts to satisfy the contracts. Each external
     surface lives in its own module under tools/ and is re-exported
     from tools/index.ts.
  4. confirm src/agents/${names.snake}/index.ts calls
     registerExtension(A2A_METHOD_NAMESPACE) at import time (the
     template already does this). Mirrors the Python convention
     from .cursor/rules/00-pod-architecture.mdc.
  5. register the agent in src/agents/index.ts::createAgentRegistry
     (import its constants, service, and schemas; add a dispatcher
     branch and authorization action mapping).
  6. add an entry for "${names.snake}" to the agent index in
     AGENTS.md (path, A2A namespace, status, notes).
  7. add unit tests under src/agents/${names.snake}/__tests__/
     covering the A2A surface and any tool adapter you ship.
  8. run: npm run typecheck && npm run boundaries && npm test
`;
}

interface ScaffoldResult {
  readonly target: string;
  readonly names: AgentNames;
}

/**
 * Scaffolds a new agent. Exposed for tests and for programmatic
 * callers; the CLI entrypoint at the bottom of this file delegates
 * here.
 * @param rawName - User-supplied snake_case agent name.
 * @returns Created path and derived names.
 */
export async function scaffoldAgent(rawName: string): Promise<ScaffoldResult> {
  await validate(rawName);
  const names = buildNames(rawName);
  const target = path.join(AGENTS_ROOT, names.snake);
  await copyTemplate(target);
  await rewriteTree(target, names);
  return { target, names };
}

const EXPECTED_ARGV_LEN = 3;

async function main(argv: readonly string[]): Promise<number> {
  if (argv.length !== EXPECTED_ARGV_LEN) {
    console.error('error: expected exactly one argument: <agent_name>');
    console.error('usage: npm run new-agent <agent_name>');
    return 1;
  }

  const rawName = argv[2];
  if (rawName === undefined) {
    console.error('error: missing <agent_name> argument');
    return 1;
  }

  try {
    const { names } = await scaffoldAgent(rawName);
    process.stdout.write(nextSteps(names));
    return 0;
  } catch (error) {
    if (error instanceof ScaffoldError) {
      console.error(`error: ${error.message}`);
      return 1;
    }

    throw error;
  }
}

const invokedDirectly =
  process.argv[1] !== undefined && import.meta.url === new URL(`file://${process.argv[1].replaceAll('\\', '/')}`).href;

if (invokedDirectly) {
  main(process.argv).then(
    (code) => {
      process.exit(code);
    },
    (error: unknown) => {
      console.error(error);
      process.exit(1);
    },
  );
}
