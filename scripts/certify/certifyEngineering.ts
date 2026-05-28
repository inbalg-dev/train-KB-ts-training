import { createCertificationResult, isMain, readSeededFixture, runAndReport } from '../lib/scriptHarness.js';

export function runCertifyEngineering() {
  const fixture = readSeededFixture();

  if (!fixture.agentCard.capabilities.includes('rca-codefix')) {
    throw new Error('engineering fixture must exercise RCA codefix capability');
  }

  return Promise.resolve(createCertificationResult('engineering'));
}

if (isMain(import.meta.url)) {
  await runAndReport('engineering', runCertifyEngineering);
}
