import { readFile } from 'node:fs/promises';
import path from 'node:path';

import yaml from 'js-yaml';
import { describe, expect, it } from 'vitest';

interface WorkflowStep {
  readonly name?: string;
  readonly run?: string;
  readonly uses?: string;
}

interface WorkflowJob {
  readonly if?: string;
  readonly steps: readonly WorkflowStep[];
}

interface WorkflowDocument {
  readonly jobs: {
    readonly 'provenance-verify': WorkflowJob;
  };
  readonly on: {
    readonly pull_request: unknown;
  };
}

describe('P2-20 provenance verification workflow', () => {
  it('runs for RCA-generated PRs and fails when attestation files are missing', async () => {
    const source = await readFile(path.join(process.cwd(), '.github/workflows/provenance-verify.yml'), 'utf8');
    const workflow = yaml.load(source) as WorkflowDocument;
    const job = workflow.jobs['provenance-verify'];

    expect(workflow.on.pull_request).toBeDefined();
    expect(job.if).toContain("startsWith(github.head_ref, 'rca/')");
    expect(job.steps.map((step) => step.name)).toContain('Require RCA provenance attestation');
    expect(job.steps.map((step) => step.name)).toContain('Require human approval invariant marker');
    expect(source).toContain('test -s .artifacts/provenance/rca-attestation.intoto.jsonl');
    expect(source).toContain('test -s .artifacts/provenance/requires-human-approval.txt');
  });
});
