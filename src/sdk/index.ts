/**
 * SDK barrel — the published public surface.
 * @public
 */
import { createJsonRpcRequest } from '@protocols/index.js';
import type { JsonRpcId } from '@protocols/index.js';
import type { RuntimeHealth } from '@runtime/index.js';

/**
 * SDK fetch implementation.
 * @public
 */
export type SdkFetch = (request: Request) => Promise<Response>;

/**
 * Vertical agent client options.
 * @public
 */
export interface VerticalAgentClientOptions {
  readonly baseUrl: string;
  readonly bearerToken: string;
  readonly fetchImpl?: SdkFetch;
}

/**
 * SDK request error.
 * @public
 */
export class SdkRequestError extends Error {
  readonly status: number;

  /**
   * Creates an SDK request error.
   * @param status - HTTP status.
   * @param message - Error message.
   */
  public constructor(status: number, message: string) {
    super(message);
    this.name = 'SdkRequestError';
    this.status = status;
  }
}

/**
 * Fetch-based client for the vertical agent API.
 * @public
 */
export class VerticalAgentClient {
  readonly #baseUrl: URL;
  readonly #bearerToken: string;
  readonly #fetch: SdkFetch;

  /**
   * Creates a client.
   * @param options - Client options.
   * @throws Error when the base URL is not HTTP(S).
   */
  public constructor(options: VerticalAgentClientOptions) {
    this.#baseUrl = new URL(options.baseUrl);

    if (this.#baseUrl.protocol !== 'http:' && this.#baseUrl.protocol !== 'https:') {
      throw new Error(`unsupported protocol: ${this.#baseUrl.protocol}`);
    }

    this.#bearerToken = options.bearerToken;
    this.#fetch = options.fetchImpl ?? fetch;
  }

  /**
   * Calls an A2A JSON-RPC method.
   * @param method - A2A method.
   * @param parameters - Method parameters.
   * @param id - JSON-RPC id.
   * @returns JSON-RPC result payload.
   */
  public async a2a(method: string, parameters: unknown, id: JsonRpcId): Promise<unknown> {
    const response = await this.#request('/a2a', createJsonRpcRequest(method, parameters, id));

    if ('error' in response) {
      throw new SdkRequestError(200, JSON.stringify(response['error']));
    }

    return response['result'];
  }

  /**
   * Reads runtime health.
   * @returns Runtime health response.
   */
  public async health(): Promise<RuntimeHealth> {
    return (await this.#request('/health')) as unknown as RuntimeHealth;
  }

  async #request(pathname: string, body?: unknown): Promise<Record<string, unknown>> {
    const url = new URL(pathname, this.#baseUrl);
    const requestInit: RequestInit =
      body === undefined
        ? {
            headers: {
              authorization: `Bearer ${this.#bearerToken}`,
              'content-type': 'application/json',
            },
            method: 'GET',
          }
        : {
            body: JSON.stringify(body),
            headers: {
              authorization: `Bearer ${this.#bearerToken}`,
              'content-type': 'application/json',
            },
            method: 'POST',
          };
    const response = await this.#fetch(new Request(url, requestInit));
    const payload = (await response.json()) as Record<string, unknown>;

    if (!response.ok) {
      throw new SdkRequestError(response.status, JSON.stringify(payload));
    }

    return payload;
  }
}
