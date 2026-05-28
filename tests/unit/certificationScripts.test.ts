import { describe, expect, it } from 'vitest';

import { runCertifyAgentCard } from '../../scripts/certify/certifyAgentCard.js';
import { runCertifyAll } from '../../scripts/certify/certifyAll.js';
import { runCertifyContracts } from '../../scripts/certify/certifyContracts.js';
import { runCertifyEngineering } from '../../scripts/certify/certifyEngineering.js';
import { runCertifyFullflow } from '../../scripts/certify/certifyFullflow.js';
import { runCertifyLocal } from '../../scripts/certify/certifyLocal.js';
import { runCertifyMcp } from '../../scripts/certify/certifyMcp.js';
import { runCertifyRcaCodefix } from '../../scripts/certify/certifyRcaCodefix.js';
import { runHelloItworld } from '../../scripts/run/helloItworld.js';

describe('P2-11 certification scripts', () => {
  it('passes each seeded fixture script entrypoint', async () => {
    await expect(runHelloItworld()).resolves.toEqual({ message: 'hello-itworld' });
    await expect(runCertifyLocal()).resolves.toMatchObject({ ok: true });
    await expect(runCertifyContracts()).resolves.toMatchObject({ ok: true });
    await expect(runCertifyAgentCard()).resolves.toMatchObject({ ok: true });
    await expect(runCertifyMcp()).resolves.toMatchObject({ ok: true });
    await expect(runCertifyRcaCodefix()).resolves.toMatchObject({ ok: true });
    await expect(runCertifyEngineering()).resolves.toMatchObject({ ok: true });
    await expect(runCertifyFullflow()).resolves.toMatchObject({ ok: true });
    await expect(runCertifyAll()).resolves.toMatchObject({ ok: true });
  });
});
