import type { RpnToken } from './types';

/**
 * Formulas for calculation templates. Authors write infix ("V / R"); the import compiles
 * it to reverse Polish notation, which both this file and private.rpn_eval (SQL) evaluate.
 * No eval(), no dynamic SQL. Trig functions work in degrees, like a school calculator.
 */

export const FUNCTIONS = new Set(['sqrt', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'log10', 'ln', 'abs']);

const BINARY: Record<string, { prec: number; right: boolean }> = {
  '+': { prec: 1, right: false },
  '-': { prec: 1, right: false },
  '*': { prec: 2, right: false },
  '/': { prec: 2, right: false },
  '^': { prec: 4, right: true },
};
/** Unary minus binds tighter than * and / but looser than ^, so -x^2 = -(x^2). */
const NEG_PREC = 3;

type Token = { t: 'num'; v: number } | { t: 'id'; v: string } | { t: 'op'; v: string } | { t: 'lp' } | { t: 'rp' };

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < source.length) {
    const char = source[i];
    if (char === ' ' || char === '\t') {
      i += 1;
      continue;
    }
    const rest = source.slice(i);
    const number = /^(?:[0-9]+\.?[0-9]*|\.[0-9]+)(?:[eE][+-]?[0-9]+)?/.exec(rest);
    if (number) {
      tokens.push({ t: 'num', v: Number(number[0]) });
      i += number[0].length;
      continue;
    }
    const name = /^[A-Za-z_][A-Za-z0-9_]*/.exec(rest);
    if (name) {
      tokens.push({ t: 'id', v: name[0] });
      i += name[0].length;
      continue;
    }
    if ('+-*/^'.includes(char)) tokens.push({ t: 'op', v: char });
    else if (char === '(') tokens.push({ t: 'lp' });
    else if (char === ')') tokens.push({ t: 'rp' });
    else throw new Error(`Unexpected "${char}" in "${source}"`);
    i += 1;
  }
  return tokens;
}

/** Compiles an infix formula. Every name must be in `names` (or be `pi`). */
export function toRpn(source: string, names: ReadonlySet<string>): RpnToken[] {
  const tokens = tokenize(source);
  const output: RpnToken[] = [];
  const stack: string[] = [];
  let expectOperand = true;

  for (let k = 0; k < tokens.length; k += 1) {
    const token = tokens[k];
    if (token.t === 'num' || token.t === 'id') {
      if (!expectOperand) throw new Error(`Missing operator before "${token.v}" in "${source}"`);
      if (token.t === 'id' && FUNCTIONS.has(token.v)) {
        if (tokens[k + 1]?.t !== 'lp') throw new Error(`${token.v} needs brackets in "${source}"`);
        stack.push(token.v);
        continue;
      }
      if (token.t === 'id' && token.v !== 'pi' && !names.has(token.v)) throw new Error(`Unknown name "${token.v}" in "${source}"`);
      output.push(token.v);
      expectOperand = false;
      continue;
    }
    if (token.t === 'op') {
      if (expectOperand) {
        if (token.v === '-') stack.push('neg');
        else if (token.v !== '+') throw new Error(`Unexpected "${token.v}" in "${source}"`);
        continue;
      }
      const incoming = BINARY[token.v];
      while (stack.length > 0) {
        const top = stack[stack.length - 1];
        if (top === '(' || FUNCTIONS.has(top)) break;
        const prec = top === 'neg' ? NEG_PREC : BINARY[top].prec;
        if (prec > incoming.prec || (prec === incoming.prec && !incoming.right)) output.push(stack.pop() as string);
        else break;
      }
      stack.push(token.v);
      expectOperand = true;
      continue;
    }
    if (token.t === 'lp') {
      if (!expectOperand) throw new Error(`Missing operator before "(" in "${source}"`);
      stack.push('(');
      continue;
    }
    if (expectOperand) throw new Error(`Missing value before ")" in "${source}"`);
    while (stack.length > 0 && stack[stack.length - 1] !== '(') output.push(stack.pop() as string);
    if (stack.length === 0) throw new Error(`Unbalanced ")" in "${source}"`);
    stack.pop();
    if (stack.length > 0 && FUNCTIONS.has(stack[stack.length - 1])) output.push(stack.pop() as string);
    expectOperand = false;
  }
  if (expectOperand) throw new Error(`"${source}" ends early`);
  while (stack.length > 0) {
    const op = stack.pop() as string;
    if (op === '(') throw new Error(`Unbalanced "(" in "${source}"`);
    output.push(op);
  }
  return output;
}

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;

/** Mirrors private.rpn_eval. */
export function evalRpn(tokens: readonly RpnToken[], vars: Readonly<Record<string, number>>): number {
  const stack: number[] = [];
  for (const token of tokens) {
    if (typeof token === 'number') {
      stack.push(token);
      continue;
    }
    if (token in BINARY) {
      if (stack.length < 2) throw new Error('Formula is missing a value');
      const b = stack.pop() as number;
      const a = stack.pop() as number;
      stack.push(token === '+' ? a + b : token === '-' ? a - b : token === '*' ? a * b : token === '/' ? a / b : Math.pow(a, b));
      continue;
    }
    if (token === 'neg' || FUNCTIONS.has(token)) {
      if (stack.length < 1) throw new Error('Formula is missing a value');
      const a = stack.pop() as number;
      switch (token) {
        case 'neg': stack.push(-a); break;
        case 'sqrt': stack.push(Math.sqrt(a)); break;
        case 'sin': stack.push(Math.sin(a * RAD)); break;
        case 'cos': stack.push(Math.cos(a * RAD)); break;
        case 'tan': stack.push(Math.tan(a * RAD)); break;
        case 'asin': stack.push(Math.asin(a) * DEG); break;
        case 'acos': stack.push(Math.acos(a) * DEG); break;
        case 'atan': stack.push(Math.atan(a) * DEG); break;
        case 'log10': stack.push(Math.log10(a)); break;
        case 'ln': stack.push(Math.log(a)); break;
        default: stack.push(Math.abs(a));
      }
      continue;
    }
    if (token === 'pi') {
      stack.push(Math.PI);
      continue;
    }
    if (Object.prototype.hasOwnProperty.call(vars, token)) {
      stack.push(vars[token]);
      continue;
    }
    throw new Error(`Unknown name "${token}"`);
  }
  if (stack.length !== 1) throw new Error('Formula is malformed');
  return stack[0];
}
