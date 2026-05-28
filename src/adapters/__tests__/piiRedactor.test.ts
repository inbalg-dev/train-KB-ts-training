import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { InMemoryRcaCodefixRepository, RcaCodefixService } from '@application/index.js';
import { LocalSqliteMemoryAdapter } from '@memory/index.js';
import { afterEach, describe, expect, it } from 'vitest';

import { LocalObjectArtifactAdapter, RegexPiiRedactor } from '../index.js';

const temporaryDirectories: string[] = [];

const piiExamples = [
  'user alice@example.com',
  'ssn 123-45-6789',
  'ssn 123456789',
  'phone +1 (212) 555-0199',
  'card 4111 1111 1111 1111',
  'ip 192.168.0.1',
  'ipv6 2001:0db8:85a3:0000:0000:8a2e:0370:7334',
  'aws AKIAIOSFODNN7EXAMPLE',
  'aws ASIAIOSFODNN7EXAMPLE',
  'github ghp_abcdefghijklmnopqrstuvwxyz0123456789',
  'openai sk-abcdefghijklmnopqrstuvwxyz0123456789',
  'slack xoxb-1234567890-abcdefghi',
  'jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.signature',
  'password=super-secret',
  'secret:super-secret',
  'api_key=super-secret',
  'Bearer super-secret',
  'zip 12345-6789',
  'passport A12345678',
  'account eu-prod-123456789012',
] as const;

async function makeTemporaryDirectory(): Promise<string> {
  const directory = await mkdtemp(path.join(tmpdir(), 'pii-redactor-'));
  temporaryDirectories.push(directory);

  return directory;
}

describe('P2-15 RegexPiiRedactor', () => {
  afterEach(async () => {
    await Promise.all(
      temporaryDirectories.splice(0).map((directory) => rm(directory, { force: true, recursive: true })),
    );
  });

  it('redacts common PII patterns and high-entropy opaque tokens', () => {
    const redactor = new RegexPiiRedactor();

    for (const example of piiExamples) {
      expect(redactor.redact(example)).toContain('[REDACTED');
    }

    expect(redactor.redact('token A1b2C3d4E5f6G7h8I9j0K1l2M3n4')).toContain('[REDACTED_SECRET]');
  });

  it('redacts memory writes, log payloads, and RCA artifacts', async () => {
    const directory = await makeTemporaryDirectory();
    const redactor = new RegexPiiRedactor();
    const memory = new LocalSqliteMemoryAdapter({
      databasePath: path.join(directory, 'memory.sqlite'),
      piiRedactor: redactor,
    });
    const rca = new RcaCodefixService({
      piiRedactor: redactor,
      repository: new InMemoryRcaCodefixRepository(),
      seededPatch: 'email alice@example.com',
    });

    const written = await memory.write({
      key: 'pii',
      metadata: {},
      tenantId: 'tenant-a',
      text: 'call +1 (212) 555-0199',
      tier: 'working',
    });
    const workflow = await rca.start({ problem: 'redact', runId: 'run-1', tenantId: 'tenant-a' });

    expect(written.text).toBe('call [REDACTED_PHONE]');
    expect(redactor.redact('log password=super-secret')).toBe('log password=[REDACTED_PASSWORD]');
    expect(workflow.artifacts[0]?.content).toBe('email [REDACTED_EMAIL]');
  });

  it('catches expanded secret patterns and redacts text artifact writes', async () => {
    const directory = await makeTemporaryDirectory();
    const redactor = new RegexPiiRedactor();
    const artifacts = new LocalObjectArtifactAdapter({ piiRedactor: redactor, root: directory });
    const samples = [
      ['aws AKIAIOSFODNN7EXAMPLE', '[REDACTED_AWS_ACCESS_KEY]'],
      ['aws ASIAIOSFODNN7EXAMPLE', '[REDACTED_AWS_SESSION_KEY]'],
      ['github ghp_abcdefghijklmnopqrstuvwxyz0123456789', '[REDACTED_GITHUB_TOKEN]'],
      ['github gho_abcdefghijklmnopqrstuvwxyz0123456789', '[REDACTED_GITHUB_OAUTH_TOKEN]'],
      ['jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.signature', '[REDACTED_JWT]'],
      ['openai sk-abcdefghijklmnopqrstuvwxyz0123456789', '[REDACTED_API_KEY]'],
      ['openai sk-proj-abcdefghijklmnopqrstuvwxyz0123456789abcdef', '[REDACTED_OPENAI_PROJECT_KEY]'],
      ['anthropic sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789abcdef', '[REDACTED_ANTHROPIC_KEY]'],
      ['Bearer super-secret', 'Bearer [REDACTED_TOKEN]'],
    ] as const;

    for (const [sample, expected] of samples) {
      expect(redactor.redact(sample)).toContain(expected);
    }

    await artifacts.write({
      artifactId: 'secret-diff',
      content: Buffer.from('diff + Authorization: Bearer super-secret'),
      contentType: 'text/plain',
      tenantId: 'tenant-a',
    });

    await expect(artifacts.read({ artifactId: 'secret-diff', tenantId: 'tenant-a' })).resolves.toEqual(
      Buffer.from('diff + Authorization: Bearer [REDACTED_TOKEN]'),
    );
  });
});
