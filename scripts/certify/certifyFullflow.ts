import { createCertificationResult, isMain, runAndReport } from '../lib/scriptHarness.js';
import { runCertifyAgentCard } from './certifyAgentCard.js';
import { runCertifyContracts } from './certifyContracts.js';
import { runCertifyMcp } from './certifyMcp.js';
import { runCertifyRcaCodefix } from './certifyRcaCodefix.js';

export async function runCertifyFullflow() {
  const results = await Promise.all([
    runCertifyAgentCard(),
    runCertifyContracts(),
    runCertifyMcp(),
    runCertifyRcaCodefix(),
  ]);

  if (!results.every((result) => result.ok)) {
    throw new Error('fullflow certification failed');
  }

  return createCertificationResult('fullflow');
}

if (isMain(import.meta.url)) {
  await runAndReport('fullflow', runCertifyFullflow);
}
