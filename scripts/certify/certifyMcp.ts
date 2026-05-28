import { MCP_TOOLS } from '@protocols/index.js';

import { createCertificationResult, isMain, readSeededFixture, runAndReport } from '../lib/scriptHarness.js';

export function runCertifyMcp() {
  const fixture = readSeededFixture();

  const toolNames = MCP_TOOLS.map((tool) => tool.name);

  if (!fixture.mcpTools.every((tool) => toolNames.includes(tool))) {
    throw new Error('seeded fixture contains unknown MCP tool');
  }

  return Promise.resolve(createCertificationResult('mcp'));
}

if (isMain(import.meta.url)) {
  await runAndReport('mcp', runCertifyMcp);
}
