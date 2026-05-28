import { createCertificationResult, isMain, readSeededFixture, runAndReport } from '../lib/scriptHarness.js';

export function runCertifyLocal() {
  const fixture = readSeededFixture();

  if (!fixture.contracts.includes('tasks/get')) {
    throw new Error('seeded fixture is missing tasks/get contract');
  }

  return Promise.resolve(createCertificationResult('local'));
}

if (isMain(import.meta.url)) {
  await runAndReport('local', runCertifyLocal);
}
