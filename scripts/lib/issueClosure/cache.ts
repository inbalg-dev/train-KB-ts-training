/**
 * Persistent state for the issue-closure loop. Crash-safe: read at boot, write
 * after every transition.
 *
 * @file scripts/lib/issueClosure/cache.ts
 * @public
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

import type { ClosureCache, IssueState, Phase } from './types.js';

/** Default cache path, relative to repo root. */
export const DEFAULT_CACHE_PATH = 'scripts/.issue-closure-cache.json';

/** Load the closure cache, returning an empty map if absent. */
export function loadCache(path: string): ClosureCache {
  if (!existsSync(path)) return {};
  const raw = readFileSync(path, 'utf8');
  if (raw.trim().length === 0) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    return parsed as ClosureCache;
  } catch {
    return {};
  }
}

/** Persist the closure cache to disk. */
export function saveCache(path: string, cache: ClosureCache): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(cache, null, 2));
}

/** Build the initial state for a freshly discovered issue. */
export function initialState(id: string): IssueState {
  return {
    id,
    phase: 'pending',
    attempts: 0,
    gates: [],
    updatedAt: new Date().toISOString(),
  };
}

/** Pure helper to advance an issue state across phases. */
export function transition(
  prev: IssueState,
  phase: Phase,
  patch: Partial<Omit<IssueState, 'id' | 'phase' | 'updatedAt'>> = {},
): IssueState {
  return {
    ...prev,
    ...patch,
    phase,
    updatedAt: new Date().toISOString(),
  };
}

/** Convenience: write one row + flush. */
export function writeState(path: string, cache: ClosureCache, state: IssueState): ClosureCache {
  const next: ClosureCache = { ...cache, [state.id]: state };
  saveCache(path, next);
  return next;
}
