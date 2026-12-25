import { expectedValue, markQuestion } from './marking';
import { signature, similarity } from './minhash';
import { fillText, templateValues } from './template';
import type { CircuitNode, DiagramSpec, McqPart, QualityCheck, QualityReport, QuestionDoc } from './types';
import { validateQuestion } from './validate';

/**
 * Automated checks run by the import. Results go into question_bank.quality and drive the
 * review queue: high-confidence auto-marked questions may be bulk-approved; anything written,
 * data-heavy or flagged is reviewed one by one.
 */

const SWEEP_SEEDS = 250;

function diagramText(diagram: DiagramSpec | undefined): string {
  if (!diagram) return '';
  if (diagram.kind === 'circuit') {
    const words: string[] = [];
    const walk = (node: CircuitNode): void => {
      if ('el' in node) words.push(node.el.replace(/-/g, ' '), node.label ?? '');
      else ('series' in node ? node.series : node.parallel).forEach(walk);
    };
    [...diagram.top, ...diagram.bottom].forEach(walk);
    return `circuit ${words.join(' ')}`;
  }
  if (diagram.kind === 'graph') return `graph ${diagram.x.label} ${diagram.y.label} ${diagram.series.map((s) => s.style ?? 'line').join(' ')}`;
  if (diagram.kind === 'meter' || diagram.kind === 'scale') return `${diagram.kind} ${diagram.label} ${diagram.unit}`;
  // Figures and charts count by their words only, so shared drawing structure never looks like a copy.
  if (diagram.kind === 'figure') return `figure ${diagram.alt} ${diagram.shapes.map((s) => (s.t === 'text' ? s.s : '')).join(' ')}`;
  if (diagram.kind === 'bar') return `bar chart ${diagram.xLabel} ${diagram.y.label} ${diagram.categories.join(' ')} ${diagram.series.map((s) => s.label ?? '').join(' ')}`;
  if (diagram.kind === 'pie') return `pie chart ${diagram.slices.map((s) => s.label).join(' ')}`;
  return `table ${diagram.headers.join(' ')} ${diagram.rows.flat().join(' ')}`;
}

export function questionText(question: QuestionDoc): string {
  return [
    diagramText(question.diagram),
    question.stem,
    ...question.parts.flatMap((part) => [diagramText(part.diagram), part.prompt ?? '', ...(part.kind === 'mcq' ? part.options : [])]),
  ].join(' ');
}

/**
 * Runs the calculation template across many seeds: every answer finite, sensible, self-consistent,
 * and every multiple-choice question with computed options shows four different options.
 */
function sweepTemplate(question: QuestionDoc): QualityCheck {
  const numeric = question.parts.filter((part) => part.kind === 'numeric');
  const computedOptions = question.template ? question.parts.filter((part): part is McqPart => part.kind === 'mcq' && part.options.some((o) => o.includes('{{'))) : [];
  if (numeric.length === 0 && computedOptions.length === 0) return { name: 'template', ok: true, detail: 'no calculations' };
  const seeds = question.template ? Array.from({ length: SWEEP_SEEDS }, (_, i) => 1 + i * 8_589_869) : [1];
  for (const seed of seeds) {
    let values: Record<string, number>;
    try {
      values = templateValues(question.template, seed);
    } catch (error) {
      return { name: 'template', ok: false, detail: `seed ${seed}: ${(error as Error).message}` };
    }
    for (const [name, value] of Object.entries(values)) {
      if (!Number.isFinite(value)) return { name: 'template', ok: false, detail: `seed ${seed}: ${name} is not finite` };
    }
    for (const part of computedOptions) {
      const shown = part.options.map((option) => fillText(option, question.template, values).trim().toLowerCase());
      if (new Set(shown).size !== shown.length) return { name: 'template', ok: false, detail: `seed ${seed}: two options read the same (${shown.join(' | ')})` };
    }
    for (const part of numeric) {
      const expected = expectedValue(part, values);
      if (expected === null) return { name: 'template', ok: false, detail: `seed ${seed}: no answer` };
      const magnitude = Math.abs(expected);
      if (magnitude !== 0 && (magnitude < 1e-9 || magnitude > 1e12)) {
        return { name: 'template', ok: false, detail: `seed ${seed}: answer ${expected} is an unrealistic size` };
      }
      // The answer as the mark scheme shows it must itself be marked right.
      const shown = expected.toPrecision(part.sf ?? 3);
      const index = question.parts.indexOf(part);
      const responses = question.parts.map((_, i) => (i === index ? { value: shown } : undefined));
      if (markQuestion(question, seed, responses).parts[index].correct !== true) {
        return { name: 'template', ok: false, detail: `seed ${seed}: the shown answer ${shown} would be marked wrong` };
      }
    }
  }
  return { name: 'template', ok: true, detail: question.template ? `${SWEEP_SEEDS} seeds` : 'fixed answer' };
}

function mcqStructure(question: QuestionDoc, warnings: string[]): QualityCheck {
  const mcqs = question.parts.filter((part) => part.kind === 'mcq');
  if (mcqs.length === 0) return { name: 'mcq', ok: true, detail: 'no multiple choice' };
  for (const part of mcqs) {
    if (part.kind !== 'mcq') continue;
    const lengths = part.options.map((o) => o.length);
    const keyLength = lengths[part.key] ?? 0;
    const others = lengths.filter((_, i) => i !== part.key);
    if (keyLength > Math.max(...others) * 1.6 && keyLength > 30) warnings.push('the correct option is much longer than the others');
  }
  return { name: 'mcq', ok: true, detail: '4 distinct options, one key' };
}

function readingLoad(question: QuestionDoc, warnings: string[]): QualityCheck {
  const words = question.stem.split(/\s+/).filter(Boolean).length;
  const limit = question.type === 'mcq' ? 90 : 160;
  if (words > limit) warnings.push(`stem is long (${words} words)`);
  return { name: 'length', ok: true, detail: `${words} words` };
}

export interface BankContext {
  /** Signatures of every other question in the bank, by id. */
  bank?: Map<string, number[]>;
  /** Signatures of reference questions (hashes only). */
  reference?: number[][];
}

export function checkQuestion(question: QuestionDoc, context: BankContext = {}): QualityReport {
  const warnings: string[] = [];
  const checks: QualityCheck[] = [];
  const validation = validateQuestion(question);
  checks.push({ name: 'schema', ok: validation.errors.length === 0, detail: validation.errors.join('; ') || undefined });
  warnings.push(...validation.warnings);
  if (validation.errors.length === 0) {
    checks.push(sweepTemplate(question));
    checks.push(mcqStructure(question, warnings));
    checks.push(readingLoad(question, warnings));
  }

  const sig = signature(questionText(question));
  let closest = { id: '', score: 0 };
  for (const [id, other] of context.bank ?? []) {
    if (id === question.id) continue;
    const score = similarity(sig, other);
    if (score > closest.score) closest = { id, score };
  }
  checks.push({
    name: 'duplicate',
    ok: closest.score < 0.8,
    detail: closest.score >= 0.5 ? `${Math.round(closest.score * 100)}% like ${closest.id}` : undefined,
  });
  const reference = Math.max(0, ...(context.reference ?? []).map((other) => similarity(sig, other)));
  checks.push({ name: 'reference', ok: reference < 0.6, detail: reference >= 0.3 ? `${Math.round(reference * 100)}% like a reference question` : undefined });

  const passed = checks.every((check) => check.ok);
  const autoMarked = question.parts.every((part) => part.kind !== 'self');
  const dataHeavy = question.type === 'data' || question.type === 'reading' || question.type === 'writing' || question.style === 'practical';
  const confidence: QualityReport['confidence'] = !passed || warnings.length > 0 ? 'low' : autoMarked && !dataHeavy ? 'high' : 'medium';
  return { passed, confidence, checks, warnings, checkedAt: new Date().toISOString() };
}

/**
 * Checks a whole bank, including duplicates between questions. Duplicates are looked for
 * within one subject only: a student studies 0580 or 0607, never both, so two syllabuses
 * that share content may share a question (as import.ts and the review screen already assume).
 */
export function checkBank(questions: QuestionDoc[], reference: number[][] = []): Map<string, QualityReport> {
  const banks = new Map<string, Map<string, number[]>>();
  for (const q of questions) {
    const bank = banks.get(q.subject) ?? new Map<string, number[]>();
    bank.set(q.id, signature(questionText(q)));
    banks.set(q.subject, bank);
  }
  return new Map(questions.map((q) => [q.id, checkQuestion(q, { bank: banks.get(q.subject), reference })]));
}
