/**
 * Text fingerprints for similarity checks. Reference papers are reduced to MinHash
 * signatures (numbers only), so no question text from a real paper is ever stored.
 */

const SIGNATURE_SIZE = 64;

function normalise(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/\{\{[^}]*\}\}/g, ' # ')
    .replace(/[0-9]+(\.[0-9]+)?/g, ' # ')
    .replace(/[^a-z#\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

/** Word 3-grams (numbers collapsed, so changing values doesn't hide a copy). */
export function shingles(text: string, size = 3): string[] {
  const words = normalise(text);
  if (words.length <= size) return words.length ? [words.join(' ')] : [];
  const out = new Set<string>();
  for (let i = 0; i + size <= words.length; i += 1) out.add(words.slice(i, i + size).join(' '));
  return [...out];
}

function fnv1a(text: string, seed: number): number {
  let hash = (0x811c9dc5 ^ seed) >>> 0;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

export function signature(text: string): number[] {
  const grams = shingles(text);
  const sig = new Array<number>(SIGNATURE_SIZE).fill(0xffffffff);
  for (const gram of grams) {
    for (let i = 0; i < SIGNATURE_SIZE; i += 1) {
      const hash = fnv1a(gram, Math.imul(i + 1, 0x9e3779b1));
      if (hash < sig[i]) sig[i] = hash;
    }
  }
  return sig;
}

/** Estimated Jaccard similarity of two signatures (0–1). */
export function similarity(a: readonly number[], b: readonly number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  if (a.every((v) => v === 0xffffffff) || b.every((v) => v === 0xffffffff)) return 0;
  let same = 0;
  for (let i = 0; i < a.length; i += 1) if (a[i] === b[i]) same += 1;
  return same / a.length;
}
