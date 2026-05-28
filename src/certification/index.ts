/**
 * Certification barrel.
 *
 * The platform-level certification harness lives here. Per-agent
 * certification scenarios are owned by each agent under
 * `src/agents/<name>/certification.ts` and are composed by the
 * pod-wide orchestrator at deploy time.
 * @public
 */
export { runLocalCertification } from './local.js';
export type { CertificationCheck, CertificationReport } from './local.js';
