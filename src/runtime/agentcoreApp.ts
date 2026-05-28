/**
 * Optional AWS Bedrock Agent Runtime CLIENT adapter. This file wraps
 * `@aws-sdk/client-bedrock-agent-runtime` so the pod can INVOKE an
 * existing Bedrock Agent (the `bedrock:InvokeAgent` API) from inside
 * its application code. It does NOT host the TS pod as a Bedrock
 * AgentCore Runtime container — that's the role of
 * `agentcoreEntrypoint.ts` (`createAgentCoreRuntimeFastify`,
 * `mainAgentCore`).
 * @public
 */

/**
 * AgentCore unavailable error kind.
 * @public
 */
export type AgentCoreUnavailableKind = 'sdk_not_installed';

/**
 * Typed AgentCore availability error.
 * @public
 */
export class AgentCoreUnavailableError extends Error {
  readonly kind: AgentCoreUnavailableKind;
  readonly packageName: string;

  /**
   * Creates an AgentCore availability error.
   * @param packageName - Missing optional package.
   * @param cause - Underlying module load failure.
   */
  public constructor(packageName: string, cause?: unknown) {
    super(`Optional AWS SDK package is unavailable: ${packageName}`, { cause });
    this.name = 'AgentCoreUnavailableError';
    this.kind = 'sdk_not_installed';
    this.packageName = packageName;
  }
}

/**
 * Minimal AgentCore invoke input.
 * @public
 */
export interface AgentCoreInvokeInput {
  readonly agentAliasId: string;
  readonly agentId: string;
  readonly inputText: string;
  readonly sessionId: string;
}

/**
 * Minimal AgentCore invoke output.
 * @public
 */
export interface AgentCoreInvokeOutput {
  readonly response: unknown;
}

/**
 * Minimal Bedrock Agent Runtime client shape required by the adapter.
 * @public
 */
export interface BedrockAgentRuntimeClient {
  readonly send: (command: unknown) => Promise<unknown>;
}

/**
 * Minimal shape loaded from the optional AWS Bedrock Agent Runtime SDK.
 * @public
 */
export interface BedrockAgentRuntimeModule {
  readonly BedrockAgentRuntimeClient: new (options: { readonly region: string }) => BedrockAgentRuntimeClient;
  readonly InvokeAgentCommand: new (input: AgentCoreInvokeInput) => unknown;
}

/**
 * Loader for the optional AWS SDK module.
 * @public
 */
export type AgentCoreModuleLoader = () => Promise<BedrockAgentRuntimeModule>;

/**
 * AgentCore runtime app options.
 * @public
 */
export interface AgentCoreRuntimeAppOptions {
  readonly loader?: AgentCoreModuleLoader;
  readonly region: string;
}

const bedrockAgentRuntimePackageName = '@aws-sdk/client-bedrock-agent-runtime';

const defaultLoader: AgentCoreModuleLoader = () =>
  import('@aws-sdk/client-bedrock-agent-runtime') as Promise<BedrockAgentRuntimeModule>;

/**
 * Optional AgentCore runtime adapter.
 * @public
 */
export class AgentCoreRuntimeApp {
  readonly #loader: AgentCoreModuleLoader;
  readonly #region: string;

  /**
   * Creates an AgentCore runtime app.
   * @param options - Runtime app options.
   */
  public constructor(options: AgentCoreRuntimeAppOptions) {
    this.#loader = options.loader ?? defaultLoader;
    this.#region = options.region;
  }

  /**
   * Invokes an AgentCore agent.
   * @param input - Invoke input.
   * @returns Invoke output.
   * @throws {@link AgentCoreUnavailableError} When optional AWS SDK is unavailable.
   */
  public async invoke(input: AgentCoreInvokeInput): Promise<AgentCoreInvokeOutput> {
    const runtimeModule = await this.#loadModule();
    const client = new runtimeModule.BedrockAgentRuntimeClient({ region: this.#region });
    const command = new runtimeModule.InvokeAgentCommand(input);

    return { response: await client.send(command) };
  }

  async #loadModule(): Promise<BedrockAgentRuntimeModule> {
    try {
      return await this.#loader();
    } catch (error) {
      throw new AgentCoreUnavailableError(bedrockAgentRuntimePackageName, error);
    }
  }
}

/**
 * Creates an optional AgentCore runtime adapter.
 * @param options - Runtime app options.
 * @returns AgentCore runtime app.
 */
export function createAgentCoreRuntimeApp(options: AgentCoreRuntimeAppOptions): AgentCoreRuntimeApp {
  return new AgentCoreRuntimeApp(options);
}
