import { TOPICS } from '../syllabus';
import type { SubjectCode } from '../types';
import { toRpn } from './expr';
import { placeholderNames, templateNames } from './template';
import type { AuthoredQuestion, CircuitNode, DiagramSpec, QuestionDoc, QuestionFile, QuestionPart, TemplateSpec } from './types';

/**
 * The strict schema every authored question must pass before import. Errors block the
 * import; warnings are stored in `quality` and shown in the review queue.
 */

export const SUBJECTS: SubjectCode[] = ['0580', '0607', '0625', '0620', '0610', '0417', '0450', '0500', '0520', '0530'];
export const QUESTION_TYPES = ['mcq', 'structured', 'calc', 'data', 'reading', 'writing'] as const;
export const COMMAND_WORDS = [
  'Calculate', 'Compare', 'Complete', 'Deduce', 'Define', 'Describe', 'Determine', 'Draw', 'Estimate', 'Evaluate',
  'Explain', 'Give', 'Identify', 'Justify', 'Name', 'Outline', 'Plot', 'Predict', 'Record', 'Show', 'Sketch', 'State', 'Suggest', 'Write',
];
const CIRCUIT_PARTS = new Set([
  'cell', 'battery', 'power-supply', 'resistor', 'variable-resistor', 'lamp', 'switch', 'ammeter', 'voltmeter',
  'diode', 'led', 'ldr', 'thermistor', 'fuse', 'heater', 'motor', 'wire',
]);
const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const RESERVED = new Set(['pi', 'sqrt', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'log10', 'ln', 'abs']);

export interface ValidationResult {
  errors: string[];
  warnings: string[];
}

const isText = (value: unknown, max: number): value is string => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
const isInt = (value: unknown, min: number, max: number): value is number => Number.isInteger(value) && (value as number) >= min && (value as number) <= max;
const isNum = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

function validateTemplate(template: TemplateSpec, errors: string[]): void {
  if (!Array.isArray(template.vars) || template.vars.length === 0 || template.vars.length > 8) {
    errors.push('template.vars must list 1–8 variables');
    return;
  }
  const names = new Set<string>();
  for (const v of template.vars) {
    if (!NAME.test(String(v?.name)) || RESERVED.has(v.name) || names.has(v.name)) {
      errors.push(`template var "${String(v?.name)}" needs a unique name`);
      continue;
    }
    names.add(v.name);
    if (!isNum(v.min) || !isNum(v.max) || !isNum(v.step) || v.step <= 0 || v.min > v.max) {
      errors.push(`template var ${v.name}: needs min ≤ max and step > 0`);
      continue;
    }
    const steps = (v.max - v.min) / v.step;
    if (Math.abs(steps - Math.round(steps)) > 1e-9 || steps > 10_000) errors.push(`template var ${v.name}: (max − min) must be a whole number of steps (≤ 10,000)`);
  }
  for (const d of template.derived ?? []) {
    if (!NAME.test(String(d?.name)) || RESERVED.has(d.name) || names.has(d.name)) {
      errors.push(`template result "${String(d?.name)}" needs a unique name`);
      continue;
    }
    try {
      toRpn(String(d.expr), names);
    } catch (error) {
      errors.push(`template result ${d.name}: ${(error as Error).message}`);
    }
    names.add(d.name);
  }
}

function validateCircuitNode(node: CircuitNode, errors: string[], depth = 0): void {
  if (depth > 4) {
    errors.push('circuit nests too deeply');
    return;
  }
  if ('el' in node) {
    if (!CIRCUIT_PARTS.has(node.el)) errors.push(`circuit: unknown component "${String(node.el)}"`);
  } else if ('series' in node && Array.isArray(node.series) && node.series.length > 0) {
    node.series.forEach((child) => validateCircuitNode(child, errors, depth + 1));
  } else if ('parallel' in node && Array.isArray(node.parallel) && node.parallel.length >= 2) {
    node.parallel.forEach((child) => validateCircuitNode(child, errors, depth + 1));
  } else {
    errors.push('circuit: each node needs el, series[] or parallel[] (2+ branches)');
  }
}

function validateDiagram(diagram: DiagramSpec, errors: string[]): void {
  if (diagram.kind === 'circuit') {
    if (!Array.isArray(diagram.top) || !Array.isArray(diagram.bottom) || diagram.top.length + diagram.bottom.length === 0) {
      errors.push('circuit needs top[] and bottom[]');
      return;
    }
    [...diagram.top, ...diagram.bottom].forEach((node) => validateCircuitNode(node, errors));
  } else if (diagram.kind === 'graph') {
    for (const axis of [diagram.x, diagram.y]) {
      if (!axis || !isText(axis.label, 60) || !isNum(axis.min) || !isNum(axis.max) || !isNum(axis.step) || axis.min >= axis.max || axis.step <= 0) {
        errors.push('graph axes need a label, min < max and step > 0');
        return;
      }
      if ((axis.max - axis.min) / axis.step > 20) errors.push(`graph axis "${axis.label}" has more than 20 ticks`);
    }
    if (!Array.isArray(diagram.series) || diagram.series.length === 0) errors.push('graph needs at least one series');
    for (const series of diagram.series ?? []) {
      for (const point of series.points ?? []) {
        const [x, y] = point;
        if (!isNum(x) || !isNum(y) || x < diagram.x.min || x > diagram.x.max || y < diagram.y.min || y > diagram.y.max) {
          errors.push(`graph point (${String(x)}, ${String(y)}) is outside the axes`);
          break;
        }
      }
    }
  } else if (diagram.kind === 'table') {
    if (!Array.isArray(diagram.headers) || diagram.headers.length === 0) errors.push('table needs headers');
    else if (!Array.isArray(diagram.rows) || diagram.rows.some((row) => !Array.isArray(row) || row.length !== diagram.headers.length)) {
      errors.push('table rows must match the number of headers');
    }
  } else if (diagram.kind === 'meter' || diagram.kind === 'scale') {
    const okValue = typeof diagram.value === 'number' ? isNum(diagram.value) : typeof diagram.value === 'string' && /^\{\{[A-Za-z_][A-Za-z0-9_]*\}\}$/.test(diagram.value);
    if (!isText(diagram.label, 40) || !isText(diagram.unit, 12)) errors.push(`${diagram.kind} needs a label and a unit`);
    if (!isNum(diagram.min) || !isNum(diagram.max) || diagram.min >= diagram.max) errors.push(`${diagram.kind} needs min < max`);
    else if (!isNum(diagram.major) || !isNum(diagram.minor) || diagram.major <= 0 || diagram.minor <= 0 || diagram.minor > diagram.major) errors.push(`${diagram.kind} needs major ≥ minor > 0`);
    else if ((diagram.max - diagram.min) / diagram.minor > 120) errors.push(`${diagram.kind} has too many divisions`);
    if (!okValue) errors.push(`${diagram.kind} value must be a number or a {{name}} placeholder`);
    else if (typeof diagram.value === 'number' && (diagram.value < diagram.min || diagram.value > diagram.max)) errors.push(`${diagram.kind} value is off the scale`);
  } else {
    errors.push(`unknown diagram kind "${String((diagram as { kind?: unknown }).kind)}"`);
  }
}

function validatePart(part: QuestionPart, index: number, names: Set<string>, errors: string[], warnings: string[]): void {
  const at = `part ${index + 1}`;
  if (!part || typeof part !== 'object') {
    errors.push(`${at}: missing`);
    return;
  }
  if (part.prompt !== undefined && !isText(part.prompt, 600)) errors.push(`${at}: prompt must be 1–600 characters`);
  if (part.diagram) validateDiagram(part.diagram, errors);
  if (part.kind === 'mcq') {
    if (part.marks !== 1) errors.push(`${at}: multiple choice is worth 1 mark`);
    if (!Array.isArray(part.options) || part.options.length !== 4 || !part.options.every((o) => isText(o, 200))) {
      errors.push(`${at}: needs exactly 4 options`);
      return;
    }
    const distinct = new Set(part.options.map((o) => o.trim().toLowerCase()));
    if (distinct.size !== 4) errors.push(`${at}: options must all be different`);
    if (!isInt(part.key, 0, 3)) errors.push(`${at}: key must be 0–3`);
    if (part.why !== undefined && (!Array.isArray(part.why) || part.why.length !== 4)) errors.push(`${at}: why[] needs one line per option`);
    return;
  }
  if (part.kind === 'numeric') {
    if (!isInt(part.marks, 1, 6)) errors.push(`${at}: calculations are worth 1–6 marks`);
    if (typeof part.answer === 'string') {
      if (!names.has(part.answer)) errors.push(`${at}: answer "${part.answer}" is not a template name`);
    } else if (!isNum(part.answer)) {
      errors.push(`${at}: answer must be a number or a template name`);
    }
    if (!Array.isArray(part.points) || part.points.length === 0 || !part.points.every((p) => isText(p?.text, 300))) {
      errors.push(`${at}: needs marking points`);
    }
    if (part.unit !== undefined && !isText(part.unit, 16)) errors.push(`${at}: unit must be short text`);
    if (part.sf !== undefined && !isInt(part.sf, 1, 6)) errors.push(`${at}: sf must be 1–6`);
    if (part.tolerance?.rel !== undefined && !(isNum(part.tolerance.rel) && part.tolerance.rel >= 0 && part.tolerance.rel <= 0.1)) {
      errors.push(`${at}: tolerance.rel must be between 0 and 0.1`);
    }
    if (part.tolerance?.abs !== undefined && !(isNum(part.tolerance.abs) && part.tolerance.abs >= 0)) errors.push(`${at}: tolerance.abs must be ≥ 0`);
    if (!part.working) warnings.push(`${at}: no worked solution`);
    return;
  }
  if (part.kind === 'self') {
    if (!isInt(part.marks, 1, 12)) errors.push(`${at}: written parts are worth 1–12 marks`);
    if (!Array.isArray(part.points) || part.points.length < part.marks || !part.points.every((p) => isText(p?.text, 300))) {
      errors.push(`${at}: needs at least as many marking points as marks`);
    }
    if (!part.prompt) errors.push(`${at}: written parts need a prompt`);
    return;
  }
  errors.push(`${at}: unknown kind "${String((part as { kind?: unknown }).kind)}"`);
}

export function validateQuestion(question: QuestionDoc): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const topic = TOPICS[question.topicId];
  if (!SUBJECTS.includes(question.subject)) errors.push(`unknown subject "${String(question.subject)}"`);
  if (!topic) errors.push(`unknown topic "${question.topicId}"`);
  else if (topic.subject !== question.subject) errors.push(`topic ${question.topicId} is not in ${question.subject}`);
  if (!new RegExp(`^${question.topicId.replace(/[.]/g, '\\.')}-[0-9]{3}$`).test(question.id)) errors.push(`id "${question.id}" must be ${question.topicId}-NNN`);
  if (question.tier !== 'core' && question.tier !== 'extended') errors.push('tier must be core or extended');
  if (!QUESTION_TYPES.includes(question.type)) errors.push(`unknown type "${String(question.type)}"`);
  if (!isInt(question.difficulty, 1, 5)) errors.push('difficulty must be 1–5');
  if (!Array.isArray(question.commandWords) || question.commandWords.length === 0) errors.push('list at least one command word');
  else for (const word of question.commandWords) if (!COMMAND_WORDS.includes(word)) warnings.push(`unusual command word "${word}"`);
  if (!isText(question.stem, 1500)) errors.push('stem must be 1–1500 characters');
  if (question.explanation !== undefined && !isText(question.explanation, 1200)) errors.push('explanation must be 1–1200 characters');
  if (question.subtopic !== undefined && !isText(question.subtopic, 120)) errors.push('subtopic must be short text');

  if (question.template) validateTemplate(question.template, errors);
  const names = new Set(templateNames(question.template));
  if (question.diagram) validateDiagram(question.diagram, errors);

  if (!Array.isArray(question.parts) || question.parts.length === 0 || question.parts.length > 12) {
    errors.push('needs 1–12 parts');
    return { errors, warnings };
  }
  question.parts.forEach((part, index) => validatePart(part, index, names, errors, warnings));
  const marks = question.parts.reduce((sum, part) => sum + (Number(part?.marks) || 0), 0);
  if (marks > 40) errors.push('a question is worth at most 40 marks');
  if (question.parts.length > 1 && question.parts.some((part) => !part.label)) errors.push('multi-part questions need a label on every part');

  // Placeholders must name template values.
  const texts = [
    question.stem,
    question.explanation,
    ...question.parts.flatMap((part) => [
      part.prompt,
      part.kind === 'numeric' ? part.working : undefined,
      part.kind === 'self' ? part.model : undefined,
      ...(part.kind === 'mcq' ? part.options : part.points.map((point) => point.text)),
    ]),
    question.diagram ? JSON.stringify(question.diagram) : undefined,
    ...question.parts.map((part) => (part?.diagram ? JSON.stringify(part.diagram) : undefined)),
  ];
  for (const name of texts.flatMap((text) => placeholderNames(text))) {
    if (!names.has(name)) errors.push(`placeholder {{${name}}} has no template value`);
  }

  // The declared type must match the parts.
  const kinds = new Set(question.parts.map((part) => part?.kind));
  if (question.type === 'mcq' && (kinds.size !== 1 || !kinds.has('mcq'))) errors.push('type mcq: every part must be multiple choice');
  if (question.type === 'calc' && !kinds.has('numeric')) errors.push('type calc: needs a numeric part');
  if (question.style !== undefined && !['mcq', 'theory', 'practical'].includes(question.style)) errors.push('style must be mcq, theory or practical');
  if (question.style === 'practical' && question.type === 'mcq') errors.push('practical (Paper 6) questions are written, not multiple choice');
  if (question.style === 'mcq' && question.type !== 'mcq') errors.push('style mcq needs type mcq');
  const dataDiagrams = [question.diagram, ...question.parts.map((p) => p?.diagram)].filter((d): d is DiagramSpec => Boolean(d));
  if (question.type === 'data' && !dataDiagrams.some((d) => d.kind === 'graph' || d.kind === 'table' || d.kind === 'meter' || d.kind === 'scale')) {
    errors.push('type data: needs a graph, table, meter or scale');
  }
  if (question.type === 'structured' && !kinds.has('self')) warnings.push('type structured usually has a written part');
  if (question.parts.some((part) => part?.kind === 'numeric' && typeof part.answer === 'string') && !question.template) {
    errors.push('numeric answers that name a value need a template');
  }
  return { errors, warnings };
}

/** Expands an authoring file into full questions (inheriting subject and topic). */
export function expandFile(file: QuestionFile): QuestionDoc[] {
  return (file.questions ?? []).map((q: AuthoredQuestion) => ({ ...q, subject: q.subject ?? file.subject, topicId: q.topicId ?? file.topicId }) as QuestionDoc);
}

export function validateFile(file: QuestionFile): { questions: QuestionDoc[]; errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!SUBJECTS.includes(file?.subject)) errors.push(`file: unknown subject "${String(file?.subject)}"`);
  if (!TOPICS[file?.topicId]) errors.push(`file: unknown topic "${String(file?.topicId)}"`);
  if (!Array.isArray(file?.questions)) return { questions: [], errors: [...errors, 'file: questions[] missing'], warnings };
  const questions = expandFile(file);
  const seen = new Set<string>();
  for (const question of questions) {
    if (seen.has(question.id)) errors.push(`${question.id}: duplicate id`);
    seen.add(question.id);
    const result = validateQuestion(question);
    errors.push(...result.errors.map((e) => `${question.id}: ${e}`));
    warnings.push(...result.warnings.map((w) => `${question.id}: ${w}`));
  }
  return { questions, errors, warnings };
}
