import { InMemoryRcaCodefixRepository, RcaCodefixService } from '@application/index.js';

import { createCertificationResult, isMain, runAndReport } from '../lib/scriptHarness.js';

export async function runCertifyRcaCodefix() {
  const service = new RcaCodefixService({
    repository: new InMemoryRcaCodefixRepository(),
    seededPatch: 'diff --git a/README.md b/README.md\n',
  });
  const started = await service.start({
    problem: 'P2-11 seeded fixture',
    runId: 'run-1',
    tenantId: 'tenant-a',
  });
  const status = await service.status({ tenantId: 'tenant-a', workflowId: started.workflowId });

  if (status.state !== 'patch_ready') {
    throw new Error(`unexpected RCA state: ${status.state}`);
  }

  return createCertificationResult('rca-codefix');
}

if (isMain(import.meta.url)) {
  await runAndReport('rca-codefix', runCertifyRcaCodefix);
}
