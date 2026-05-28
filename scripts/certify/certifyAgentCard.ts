import { buildAgentCard } from '@application/index.js';

import { createCertificationResult, isMain, readSeededFixture, runAndReport } from '../lib/scriptHarness.js';

export function runCertifyAgentCard() {
  const fixture = readSeededFixture();
  const card = buildAgentCard({ name: fixture.agentCard.name, version: fixture.agentCard.version });

  if (!card.includes('"name":"vertical-agent"')) {
    throw new Error('seeded agent card is not byte-stable');
  }

  return Promise.resolve(createCertificationResult('agent-card'));
}

if (isMain(import.meta.url)) {
  await runAndReport('agent-card', runCertifyAgentCard);
}
