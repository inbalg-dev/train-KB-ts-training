import { createCertificationResult, isMain, runAndReport } from '../lib/scriptHarness.js';
import { runCertifyAgentCard } from './certifyAgentCard.js';
import { runCertifyContracts } from './certifyContracts.js';
import { runCertifyEngineering } from './certifyEngineering.js';
import { runCertifyFullflow } from './certifyFullflow.js';
import { runCertifyLocal } from './certifyLocal.js';
import { runCertifyMcp } from './certifyMcp.js';
import { runCertifyRcaCodefix } from './certifyRcaCodefix.js';

export async function runCertifyAll() {
  const results = [
    await runCertifyLocal(),
    await runCertifyContracts(),
    await runCertifyAgentCard(),
    await runCertifyMcp(),
    await runCertifyRcaCodefix(),
    await runCertifyEngineering(),
    await runCertifyFullflow(),
  ];

  if (!results.every((result) => result.ok)) {
    throw new Error('certifyAll failed');
  }

  return createCertificationResult('all');
}

if (isMain(import.meta.url)) {
  await runAndReport('all', runCertifyAll);
}
