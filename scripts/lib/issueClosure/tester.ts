/**
 * Run every command in a `FixPlan` (acceptance + baseline gates) in the local
 * checkout and capture structured `GateReport`s.
 *
 * The runner is injectable so tests can simulate pass / fail / timeout matrices
 * without spawning real `npm` / `vitest` processes.
 *
 * @file scripts/lib/issueClosure/tester.ts
 * @public
 */

import { execFile } from 'node:child_process';

import type { FixPlan, GateReport } from './types.js';

/** Pluggable command runner. */
export interface CommandRunner {
  run(
    cmd: string,
    opts: { cwd: string; signal: AbortSignal; timeoutMs: number },
  ): Promise<{ exitCode: number; stdout: string; stderr: string; durationMs: number }>;
}

/** Default runner: invokes the system shell via `node:child_process`. */
export const SHELL_COMMAND_RUNNER: CommandRunner = {
  run(cmd, opts) {
    return new Promise((resolveResult) => {
      const start = Date.now();
      const isVitestPath = cmd.startsWith('tests/') && cmd.endsWith('.test.ts');
      const finalArgv = isVitestPath ? ['npx', 'vitest', 'run', cmd] : cmd.split(' ').filter((tok) => tok.length > 0);
      const program = finalArgv[0] ?? 'echo';
      const args = finalArgv.slice(1);
      execFile(
        program,
        args,
        {
          cwd: opts.cwd,
          signal: opts.signal,
          timeout: opts.timeoutMs,
          maxBuffer: 32 * 1024 * 1024,
          shell: false,
          encoding: 'utf8',
        },
        (err, stdout, stderr) => {
          const failure = err;
          let exitCode = 0;
          if (failure) {
            const codeRaw = (failure as { code?: number | string | null }).code;
            const codeNum = typeof codeRaw === 'number' ? codeRaw : Number(codeRaw);
            exitCode = Number.isFinite(codeNum) && codeNum !== 0 ? codeNum : 1;
          }
          resolveResult({
            exitCode,
            stdout: typeof stdout === 'string' ? stdout : '',
            stderr: typeof stderr === 'string' ? stderr : '',
            durationMs: Date.now() - start,
          });
        },
      );
    });
  },
};

/** A deterministic dry-run / contract-test runner — every command "passes" instantly. */
export const DRY_RUN_COMMAND_RUNNER: CommandRunner = {
  run(cmd) {
    return Promise.resolve({ exitCode: 0, stdout: `[dry-run] ${cmd}`, stderr: '', durationMs: 0 });
  },
};

const TAIL_BYTES = 2048;

/** Run every command in the plan; returns the full GateReport list in order. */
export async function runGates(
  plan: FixPlan,
  opts: { runner: CommandRunner; cwd: string; signal: AbortSignal; timeoutMsPerCmd: number },
): Promise<readonly GateReport[]> {
  const reports: GateReport[] = [];
  for (const command of plan.commands) {
    const res = await opts.runner.run(command, {
      cwd: opts.cwd,
      signal: opts.signal,
      timeoutMs: opts.timeoutMsPerCmd,
    });
    reports.push({
      command,
      exitCode: res.exitCode,
      durationMs: res.durationMs,
      stdoutTail: tail(res.stdout),
      stderrTail: tail(res.stderr),
      passed: res.exitCode === 0,
    });
  }
  return reports;
}

/** Return only the gates that failed. */
export function failingGates(reports: readonly GateReport[]): readonly GateReport[] {
  return reports.filter((r) => !r.passed);
}

/** Pretty-print a markdown table of gate reports for PR bodies / logs. */
export function formatGateMatrix(reports: readonly GateReport[]): string {
  const header = '| Command | Exit | Duration | Status |\n|---|--:|--:|---|';
  const rows = reports
    .map(
      (r) =>
        `| \`${escapePipe(r.command)}\` | ${String(r.exitCode)} | ${formatMs(r.durationMs)} | ${r.passed ? 'PASS' : 'FAIL'} |`,
    )
    .join('\n');
  return [header, rows].join('\n');
}

function escapePipe(s: string): string {
  return s.replace(/\|/g, '\\|');
}

function formatMs(ms: number): string {
  return ms < 1000 ? `${String(ms)}ms` : `${(ms / 1000).toFixed(1)}s`;
}

function tail(text: string): string {
  return text.length <= TAIL_BYTES ? text : `…\n${text.slice(text.length - TAIL_BYTES)}`;
}
