import { evalRpn, toRpn } from './expr';
import type { TemplateSpec } from './types';

/**
 * Seeded numbers for calculation questions. Mirrors private.template_values: a Park–Miller
 * generator picks each variable from its range in declared order, so the same seed always
 * rebuilds the same question, here and on the server.
 */

const MODULUS = 2147483647;
const MULTIPLIER = 16807;

export function normaliseSeed(seed: number): number {
  const s = Number.isFinite(seed) ? Math.trunc(seed) : 1;
  return (((s % (MODULUS - 1)) + (MODULUS - 1)) % (MODULUS - 1)) + 1;
}

export function randomSeed(): number {
  return 1 + Math.floor(Math.random() * (MODULUS - 2));
}

/** Decimal places in a number as written (0.25 → 2, 1e-3 → 3). */
export function decimals(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const text = String(value);
  const exp = text.indexOf('e-');
  if (exp >= 0) {
    const dot = text.indexOf('.');
    return Number(text.slice(exp + 2)) + (dot >= 0 ? exp - dot - 1 : 0);
  }
  const dot = text.indexOf('.');
  return dot < 0 ? 0 : text.length - dot - 1;
}

export function varDecimals(variable: { min: number; step: number }): number {
  return Math.max(decimals(variable.min), decimals(variable.step));
}

export function templateNames(template: TemplateSpec | null | undefined): string[] {
  if (!template) return [];
  return [...template.vars.map((v) => v.name), ...(template.derived ?? []).map((d) => d.name)];
}

export function templateValues(template: TemplateSpec | null | undefined, seed: number): Record<string, number> {
  const values: Record<string, number> = {};
  if (!template || !Array.isArray(template.vars)) return values;
  let x = normaliseSeed(seed);
  for (const variable of template.vars) {
    x = (MULTIPLIER * x) % MODULUS;
    const steps = Math.round((variable.max - variable.min) / variable.step);
    values[variable.name] = Number((variable.min + variable.step * (x % (steps + 1))).toFixed(varDecimals(variable)));
  }
  const names = new Set(Object.keys(values));
  for (const derived of template.derived ?? []) {
    values[derived.name] = evalRpn(derived.rpn ?? toRpn(derived.expr, names), values);
    names.add(derived.name);
  }
  return values;
}

/** Fills compiled RPN into a template (done by the import before the database sees it). */
export function compileTemplate(template: TemplateSpec): TemplateSpec {
  const names = new Set(template.vars.map((v) => v.name));
  return {
    vars: template.vars.map((v) => ({ name: v.name, min: v.min, max: v.max, step: v.step })),
    derived: (template.derived ?? []).map((d) => {
      const rpn = toRpn(d.expr, names);
      names.add(d.name);
      return { name: d.name, expr: d.expr, rpn };
    }),
  };
}

/** Display order of MCQ options for one attempt (stable for a seed; the key stays an authored index). */
export function optionOrder(seed: number, count: number, fixed = false): number[] {
  const order = Array.from({ length: count }, (_, i) => i);
  if (fixed) return order;
  let x = normaliseSeed(seed ^ 0x5bd1e995);
  for (let i = count - 1; i > 0; i -= 1) {
    x = (MULTIPLIER * x) % MODULUS;
    const j = x % (i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

const SUPERSCRIPT: Record<string, string> = { '-': '⁻', '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' };

/** Shows a computed value the way a mark scheme would: 3 s.f., standard form when tiny or huge. */
export function formatValue(value: number, sf = 3): string {
  if (!Number.isFinite(value)) return '—';
  if (value === 0) return '0';
  const abs = Math.abs(value);
  if (abs >= 1e-3 && abs < 1e6) {
    const rounded = Number(value.toPrecision(sf));
    return Math.abs(rounded) >= 1e5 ? rounded.toFixed(0) : String(rounded);
  }
  const [mantissa, exponent] = value.toExponential(sf - 1).split('e');
  const power = String(Number(exponent)).split('').map((c) => SUPERSCRIPT[c] ?? c).join('');
  return `${Number(mantissa)} × 10${power}`;
}

const PLACEHOLDER = /\{\{\s*([A-Za-z_][A-Za-z0-9_]*)(?::([1-6]))?\s*\}\}/g;

export function placeholderNames(text: string | undefined): string[] {
  if (!text) return [];
  return [...text.matchAll(PLACEHOLDER)].map((m) => m[1]);
}

/** Replaces {{name}} with template values: inputs as written (9.0), results to 3 s.f. ({{I:2}} for 2). */
export function fillText(text: string, template: TemplateSpec | null | undefined, values: Record<string, number>): string {
  if (!text.includes('{{')) return text;
  const inputs = new Map((template?.vars ?? []).map((v) => [v.name, varDecimals(v)]));
  return text.replace(PLACEHOLDER, (match, name: string, sf?: string) => {
    const value = values[name];
    if (value === undefined) return match;
    if (inputs.has(name) && !sf) return value.toFixed(inputs.get(name));
    return formatValue(value, sf ? Number(sf) : 3);
  });
}
