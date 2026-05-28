/**
 * `ToolExecutorPort` — runs a single registered tool inside a sandbox.
 * @public
 * @remarks Source-of-truth: implementation_andrules.md §4.4 + §10.5 #19
 * (G-AD-1: switch from `execSync` to `spawn` + maxBuffer). Implementations
 * (`@adapters/sandbox/localDev`, `@adapters/sandbox/gvisor`,
 * `@adapters/sandbox/firecracker`) are wired by the runtime per
 * `BlastRadiusCap`.
 */
import type { TenantId, ToolId } from '@domain/index.js';

/**
 * Input passed to {@link ToolExecutorPort.execute}.
 * @public
 */
export interface ToolInvocation {
  readonly tenantId: TenantId;
  readonly toolId: ToolId;
  readonly arguments: Readonly<Record<string, unknown>>;
  readonly timeoutMs: number;
  readonly maxOutputBytes: number;
}

/**
 * Result envelope returned by {@link ToolExecutorPort.execute}.
 * @public
 */
export interface ToolResult {
  readonly toolId: ToolId;
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly truncated: boolean;
  readonly durationMs: number;
}

/**
 * Tool execution port. Adapters MUST honour `timeoutMs` and `maxOutputBytes`
 * (overflow throws; never silently truncates without flagging `truncated`).
 * @public
 */
export interface ToolExecutorPort {
  /**
   * Executes a tool inside the configured sandbox.
   * @param invocation - The tool invocation envelope.
   * @returns Result envelope.
   */
  execute: (invocation: ToolInvocation) => Promise<ToolResult>;

  /**
   * Health probe (G-AD-3) — distinguishes "OK" from "slow" from "dead".
   * @returns Liveness indicator with optional latency and reason fields.
   */
  health: () => Promise<{
    readonly ok: boolean;
    readonly latencyMs?: number;
    readonly reason?: string;
  }>;
}
