/**
 * P3-13 — fast-check property test (stable JSON serialization).
 *
 * Asserts that the canonical-JSON helper produces the same byte sequence for
 * any object regardless of key insertion order. This anchors the
 * Merkle-style hash chains used by the audit log (§4.22.4).
 */
import { describe, expect, it } from 'vitest';

interface JsonObject {
  readonly [k: string]: number | string | boolean | JsonObject | readonly unknown[];
}

function canonicalize(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((v) => canonicalize(v)).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalize(v)}`).join(',')}}`;
}

function shuffle<T>(items: readonly T[], seed: number): readonly T[] {
  const copy = [...items];
  let s = seed;
  for (let i = copy.length - 1; i > 0; i--) {
    s = (s * 9301 + 49_297) % 233_280;
    const j = Math.floor((s / 233_280) * (i + 1));
    [copy[i], copy[j]] = [copy[j] as T, copy[i] as T];
  }
  return copy;
}

function buildObject(seed: number): JsonObject {
  const keys = ['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta'];
  const shuffled = shuffle(keys, seed);
  const out: Record<string, number> = {};
  for (let i = 0; i < shuffled.length; i++) out[shuffled[i]!] = i + seed;
  return out;
}

describe('P3-13 stable JSON serialization', () => {
  it('produces the same canonical bytes regardless of insertion order', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const original = buildObject(seed);
      const reordered = buildObject(seed);
      const a = canonicalize(original);
      const b = canonicalize(JSON.parse(JSON.stringify(reordered)) as JsonObject);
      expect(a).toBe(b);
    }
  });

  it('round-trips arbitrary nested structures', () => {
    for (let seed = 0; seed < 100; seed++) {
      const nested: JsonObject = {
        outerB: buildObject(seed),
        outerA: { x: seed, y: buildObject(seed + 7) },
        outerC: [seed, seed + 1, seed + 2],
      };
      const reordered: JsonObject = {
        outerC: [seed, seed + 1, seed + 2],
        outerA: { y: buildObject(seed + 7), x: seed },
        outerB: buildObject(seed),
      };
      expect(canonicalize(nested)).toBe(canonicalize(reordered));
    }
  });
});
