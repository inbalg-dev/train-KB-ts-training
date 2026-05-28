/**
 * Runtime server entrypoint for Docker and local process smoke tests.
 *
 * Mirrors the Python pod's canonical run command (uvicorn
 * va_op_alpha.runtime.app:create_app --factory --host 0.0.0.0 --port
 * 8000): the default entrypoint starts the runtime **with the pod-wide
 * agent registry plugged in**, so POST /jsonrpc immediately dispatches
 * A2A methods like hello/say and hello/status without any extra wiring.
 *
 * Authentication: /jsonrpc is gated by a bearer authenticator. The
 * runtime is configurable via environment variables so secrets stay
 * out of source:
 *
 *   VA_OP_BEARER_SECRET    HS256 secret used to verify JWTs (required
 *                          in non-local envs; defaults to a clearly
 *                          marked local-dev secret otherwise).
 *   VA_OP_BEARER_ISSUER    Expected iss claim. Defaults to
 *                          urn:va-op-alpha-ts:local.
 *   VA_OP_BEARER_AUDIENCE  Expected aud claim. Defaults to
 *                          urn:va-op-alpha-ts:pod.
 *   VA_OP_REQUIRE_AUTH     'false' disables the bearer check and
 *                          dispatches calls as an anonymous principal.
 *                          Defaults to 'true'. Intended only for local
 *                          smoke tests.
 * @public
 */
import 'dotenv/config';

import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createConfiguredLlmProvider, RegexPiiRedactor } from '@adapters/index.js';
import {
  extractAgentSummaryFromBundle,
  loadAgentContractBundles,
  toAgentContractsReference,
  verifyBearerToken,
} from '@application/index.js';
import type { AgentContractsReference, ContractBundle, ContractDerivedAgentSummary } from '@application/index.js';
import { loadParsedConfigBundleFromFilesystem } from '@configs/index.js';
import type { LoadedConfigBundle } from '@configs/index.js';
import { OrchestratorEntryPoint } from '@orchestration/index.js';
import type { OrchestrationLlmProvider, OrchestrationLlmMessage } from '@orchestration/index.js';
import { HashChainedAuditSink } from '@policy/index.js';
import { createRuntimeApp } from '@runtime/index.js';
import type { RuntimeAgentContractsReference } from '@runtime/index.js';

import {
  createAgentRegistry,
  EchoAgentService,
  HelloAgentService,
  buildHelloAgentOrchestrationEntry,
  buildEchoAgentOrchestrationEntry,
} from '@/agents/index.js';

const defaultPort = 8080;
const defaultHost = '0.0.0.0';
const defaultLocalBearerSecret = 'local-dev-secret-do-not-use-in-prod';

/* eslint-disable n/no-process-env -- Executable entrypoint reads deployment environment once at process start. */
const env = process.env;
/* eslint-enable n/no-process-env */
const port = Number.parseInt(env['PORT'] ?? String(defaultPort), 10);
const host = env['HOST'] ?? defaultHost;
const requireAuth = (env['VA_OP_REQUIRE_AUTH'] ?? 'true').toLowerCase() !== 'false';

const serverDirectory = path.dirname(fileURLToPath(import.meta.url));

/**
 * Resolves the absolute path of the deployed `config/` directory.
 *
 * Search order:
 *
 * 1. `VA_OP_CONFIG_DIR` env when set (operator override).
 * 2. `<dist>/config/` mirror (production container layout).
 * 3. Repo-root `config/` (dev / `npm run dev`).
 *
 * Each candidate is tried in turn by `loadParsedConfigBundleFromFilesystem`;
 * the first directory that exists and parses wins. Failing all three
 * is a fatal startup error so the runtime never silently falls back
 * to defaults that no operator approved.
 */
const distributionConfigDirectory = path.resolve(serverDirectory, 'config');
const repoConfigDirectory = path.resolve(serverDirectory, '..', 'config');
const configDirectoryCandidates: readonly string[] = [
  env['VA_OP_CONFIG_DIR'],
  distributionConfigDirectory,
  repoConfigDirectory,
].filter((candidate): candidate is string => typeof candidate === 'string' && candidate.length > 0);

const loadFirstAvailableConfigBundle = async (): Promise<LoadedConfigBundle> => {
  const failures: { directory: string; reason: string }[] = [];
  for (const candidate of configDirectoryCandidates) {
    try {
      return await loadParsedConfigBundleFromFilesystem(candidate);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      failures.push({ directory: candidate, reason });
    }
  }
  throw new Error(`unable to load config bundle from any candidate directory: ${JSON.stringify(failures)}`);
};

const loadedConfig = await loadFirstAvailableConfigBundle();
const { bundle: configBundle, parsed: parsedConfig } = loadedConfig;

// `parsedConfig.auth.{issuer,audience}` are guaranteed non-empty
// strings by `AuthManifestSchema`; the env override wins when set.
const bearerIssuer = env['VA_OP_BEARER_ISSUER'] ?? parsedConfig.auth.issuer;
const bearerAudience = env['VA_OP_BEARER_AUDIENCE'] ?? parsedConfig.auth.audience;
const bearerSecret = env['VA_OP_BEARER_SECRET'] ?? defaultLocalBearerSecret;

const auditSink = new HashChainedAuditSink();
const piiRedactor = new RegexPiiRedactor();
const llmProvider = await createConfiguredLlmProvider();
const helloAgent = new HelloAgentService({ piiRedactor, llmProvider });
const echoAgent = new EchoAgentService();
const registry = createAgentRegistry({ helloAgent, echoAgent, auditSink });

const defaultAgentsContractsDirectory = path.resolve(serverDirectory, 'agents-contracts');
const fallbackAgentsContractsDirectory = path.resolve(serverDirectory, '..', 'src', 'agents');
const agentsContractsDirectory = env['VA_OP_AGENT_CONTRACTS_DIR'] ?? defaultAgentsContractsDirectory;

const registeredAgentNames = registry.agents.map((agent) => agent.name);

interface LoadedAgentContracts {
  readonly references: readonly AgentContractsReference[];
  readonly bundlesByAgent: ReadonlyMap<string, ContractBundle>;
}

const buildAgentContractsReferences = async (rootDirectory: string): Promise<LoadedAgentContracts> => {
  const bundles = await loadAgentContractBundles(rootDirectory, registeredAgentNames);
  const references = registeredAgentNames.map((name) => {
    const bundle = bundles.get(name);
    if (bundle === undefined) {
      throw new Error(`contract bundle missing for registered agent: ${name}`);
    }
    return toAgentContractsReference(name, bundle);
  });
  return { references, bundlesByAgent: bundles };
};

let loadedAgentContracts: LoadedAgentContracts = { references: [], bundlesByAgent: new Map() };
try {
  loadedAgentContracts = await buildAgentContractsReferences(agentsContractsDirectory);
} catch (primaryError) {
  // Dev/test entrypoints run from source where the bundled
  // `dist/agents-contracts/` mirror does not exist; fall back to
  // `src/agents/<name>/contracts/` so `npm run dev` and Vitest
  // smoke harnesses still surface real contract bundles.
  try {
    loadedAgentContracts = await buildAgentContractsReferences(fallbackAgentsContractsDirectory);
  } catch {
    const message = primaryError instanceof Error ? primaryError.message : String(primaryError);
    console.error(
      JSON.stringify({
        event: 'runtime.contracts.unavailable',
        agentsContractsDirectory,
        fallbackAgentsContractsDirectory,
        error: message,
      }),
    );
    throw primaryError;
  }
}
const agentContractsReferences = loadedAgentContracts.references;

const derivedSummaryByAgent = new Map<string, ContractDerivedAgentSummary>();
for (const [name, bundle] of loadedAgentContracts.bundlesByAgent) {
  derivedSummaryByAgent.set(name, extractAgentSummaryFromBundle(bundle));
}

const buildContractsFor = (
  agentName: string,
): { readonly bundleSha256: string; readonly derived?: ContractDerivedAgentSummary } | undefined => {
  const reference = agentContractsReferences.find((entry) => entry.agentName === agentName);
  if (reference === undefined) {
    return undefined;
  }
  const derived = derivedSummaryByAgent.get(agentName);
  return derived === undefined
    ? { bundleSha256: reference.bundleSha256 }
    : { bundleSha256: reference.bundleSha256, derived };
};

const runtimeContractsReference: readonly RuntimeAgentContractsReference[] = agentContractsReferences.map(
  (reference) => ({
    agentName: reference.agentName,
    bundleSha256: reference.bundleSha256,
    files: reference.files.map((entry) => ({
      relativePath: entry.relativePath,
      contentSha256: entry.contentSha256,
    })),
  }),
);

const bearerAuthenticator = (
  authorization: string | undefined,
): { id: string; tenantId: string; roles: readonly string[] } => {
  const verified = verifyBearerToken(authorization ?? '', {
    audience: bearerAudience,
    issuer: bearerIssuer,
    nowEpochSeconds: Math.floor(Date.now() / 1000),
    secret: bearerSecret,
  });
  return {
    id: verified.principalId,
    tenantId: verified.tenantId,
    roles: [verified.role],
  };
};

class ServerOrchestrationLlmAdapter implements OrchestrationLlmProvider {
  readonly #provider: typeof llmProvider;
  readonly #model: string;

  constructor(provider: typeof llmProvider, model: string) {
    this.#provider = provider;
    this.#model = model;
  }

  async invoke(messages: readonly OrchestrationLlmMessage[]): Promise<string> {
    const response = await this.#provider.complete({
      model: this.#model,
      messages: messages.map((m) => ({ role: m.role, content: m.content })),
    });
    return response.content;
  }
}

const llmModel = env['VA_OP_ALPHA_LLM_MODEL'] ?? env['LLM_MODEL'] ?? 'us.anthropic.claude-sonnet-4-20250514-v1:0';
const orchestrationLlm = new ServerOrchestrationLlmAdapter(llmProvider, llmModel);

const helloAgentContracts = buildContractsFor('hello_agent');
const echoAgentContracts = buildContractsFor('echo_agent');

const orchestrator = new OrchestratorEntryPoint({
  agents: [
    buildHelloAgentOrchestrationEntry({
      service: helloAgent,
      ...(helloAgentContracts === undefined ? {} : { contracts: helloAgentContracts }),
    }),
    buildEchoAgentOrchestrationEntry({
      service: echoAgent,
      ...(echoAgentContracts === undefined ? {} : { contracts: echoAgentContracts }),
    }),
  ],
  llmProvider: orchestrationLlm,
  model: llmModel,
});

const baseAppOptions = {
  agentCard: {
    authentication: parsedConfig.agentCard.authentication ?? { type: 'bearer' },
    capabilities: [...registry.capabilities],
    contracts: ['tasks/create', 'tasks/get', 'tasks/cancel'],
    contractsRef: runtimeContractsReference,
    name: parsedConfig.agentCard.agent.name,
    skills: registry.skills,
    version: parsedConfig.agentCard.agent.version,
  },
  agentRegistry: registry,
  bundleHash: env['VA_OP_BUNDLE_HASH'] ?? configBundle.bundleSha256,
  corsAllowedOrigins: [],
  orchestrator,
  runtimeReady: true,
} as const;

const app = await createRuntimeApp(requireAuth ? { ...baseAppOptions, bearerAuthenticator } : baseAppOptions);

await app.listen({ host, port });

const registeredMethods = [...registry.methods].toSorted((a, b) => a.localeCompare(b));
const enabledGuardrails = parsedConfig.guardrails.chain.filter((entry) => entry.enabled).map((entry) => entry.id);
console.log(
  JSON.stringify({
    event: 'runtime.listening',
    host,
    port,
    auth: requireAuth ? 'bearer' : 'disabled',
    bundleSha256: configBundle.bundleSha256,
    agentName: parsedConfig.agentCard.agent.name,
    agentVersion: parsedConfig.agentCard.agent.version,
    bearerIssuer,
    bearerAudience,
    loggerLevel: parsedConfig.observability.logger?.level,
    otelEnabled: parsedConfig.observability.otel?.enabled === true,
    enabledGuardrails,
    agents: registry.agents.map((agent) => {
      const reference = agentContractsReferences.find((entry) => entry.agentName === agent.name);
      const derived = derivedSummaryByAgent.get(agent.name);
      return {
        name: agent.name,
        version: agent.version,
        contractsBundleSha256: reference?.bundleSha256,
        plannerCapabilityCount: derived?.capabilities.length ?? 0,
        plannerDescriptionLength: derived?.description.length ?? 0,
        plannerRelationshipCount: derived?.relationships.length ?? 0,
      };
    }),
    methods: registeredMethods,
  }),
);

const shutdown = async (): Promise<void> => {
  await app.close();
};

process.once('SIGINT', () => {
  void shutdown();
});
process.once('SIGTERM', () => {
  void shutdown();
});
