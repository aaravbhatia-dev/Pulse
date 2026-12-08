/**
 * Marking typed numbers. Mirrors private.numeric_correct: an answer is right if it is within
 * 0.5% (or the part's tolerance), or if the exact answer rounds to it at the precision the
 * student wrote, given at least 2 significant figures (2.7 for 2.666… is right; 3 is not).
 */

export interface ParsedNumber {
  value: number;
  sigFigs: number;
  /** Place value of the last digit written (2.70 → 0.01). */
  place: number;
}

const NUMBER = /^([+-]?)([0-9]*)(?:\.([0-9]*))?(?:[eE]([+-]?[0-9]{1,3}))?$/;

export function parseNumber(raw: string | null | undefined): ParsedNumber | null {
  if (raw == null) return null;
  const text = raw.trim().replace(/\s+/g, '').replace(/[x×]10\^?/i, 'e').replace(/,/g, '');
  const match = NUMBER.exec(text);
  if (!match || (!match[2] && !match[3])) return null;
  const whole = match[2] ?? '';
  const fraction = match[3] ?? '';
  const exponent = match[4] ? Number(match[4]) : 0;
  if (Math.abs(exponent) > 300 || whole.length + fraction.length > 30) return null;
  const value = Number(`${match[1]}${whole || '0'}.${fraction || '0'}e${exponent}`);
  return {
    value,
    sigFigs: (whole + fraction).replace(/^0+/, '').length,
    // Parsed, not Math.pow: 10^-4 must be exactly the double nearest 0.0001, like Postgres.
    place: Number(`1e${exponent - fraction.length}`),
  };
}

export function numericCorrect(raw: string | null | undefined, expected: number | null, tolerance?: { rel?: number; abs?: number }): boolean {
  if (expected == null || !Number.isFinite(expected)) return false;
  const parsed = parseNumber(raw);
  if (!parsed) return false;
  const diff = Math.abs(parsed.value - expected);
  if (diff <= Math.max(tolerance?.abs ?? 0, (tolerance?.rel ?? 0.005) * Math.abs(expected)) + 1e-12) return true;
  return parsed.sigFigs >= 2 && diff <= parsed.place / 2 + 1e-12 * Math.max(1, Math.abs(expected));
}
