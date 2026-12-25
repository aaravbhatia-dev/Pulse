/**
 * StudyFit Question Bank: original practice questions written in the Cambridge style.
 * Real Cambridge papers are only ever a private reference for style and topic weighting;
 * no real question, mark scheme or diagram is copied into the app.
 */
import type { SubjectCode } from '../types';

export type QuestionType = 'mcq' | 'structured' | 'calc' | 'data' | 'reading' | 'writing';
export type QuestionStatus = 'draft' | 'review' | 'live' | 'retired';
export type Tier = 'core' | 'extended';
export type RpnToken = number | string;

// ── Calculation templates: numbers change per attempt, answers are computed in code ──

export interface TemplateVar {
  name: string;
  min: number;
  max: number;
  step: number;
}

export interface TemplateDerived {
  name: string;
  /** Infix formula over earlier names, e.g. "V / R". Trig functions use degrees. */
  expr: string;
  /** Compiled by the import; the database evaluates this form. */
  rpn?: RpnToken[];
}

export interface TemplateSpec {
  vars: TemplateVar[];
  derived?: TemplateDerived[];
}

// ── Parts and marking ─────────────────────────────────────────────────────────

export interface MarkPoint {
  /** Cambridge-style code: B1 (independent), M1 (method), C1 (compensatory), A1 (accuracy). */
  code?: string;
  text: string;
  alternatives?: string[];
}

interface PartBase {
  /** "a", "b(i)"… Omit for single-part questions. */
  label?: string;
  prompt?: string;
  marks: number;
  /** A diagram shown with this part only (e.g. a meter to read in a practical question). */
  diagram?: DiagramSpec;
}

export interface McqPart extends PartBase {
  kind: 'mcq';
  options: string[];
  /** Index of the one correct option. */
  key: number;
  /** Optional feedback per option, shown after answering. */
  why?: string[];
  /** Keep the authored order (e.g. numbers in ascending order); otherwise options are shuffled per attempt. */
  fixedOrder?: boolean;
}

export interface NumericPart extends PartBase {
  kind: 'numeric';
  /** A template name (var or derived) or a fixed number. */
  answer: string | number;
  unit?: string;
  /** Significant figures used when showing the answer (default 3). */
  sf?: number;
  tolerance?: { rel?: number; abs?: number };
  /** Marking points; a correct final answer earns all marks. */
  points: MarkPoint[];
  /** Worked solution; may use {{name}} placeholders. */
  working?: string;
}

export interface SelfPart extends PartBase {
  kind: 'self';
  points: MarkPoint[];
  accept?: string[];
  reject?: string[];
  ignore?: string[];
  model?: string;
  /** Answer box height hint (lines). */
  lines?: number;
}

export type QuestionPart = McqPart | NumericPart | SelfPart;

// ── Diagrams are data; the app draws them ─────────────────────────────────────

export type CircuitComponent =
  | 'cell'
  | 'battery'
  | 'power-supply'
  | 'resistor'
  | 'variable-resistor'
  | 'lamp'
  | 'switch'
  | 'ammeter'
  | 'voltmeter'
  | 'diode'
  | 'led'
  | 'ldr'
  | 'thermistor'
  | 'fuse'
  | 'heater'
  | 'motor'
  | 'wire';

export type CircuitNode =
  | { el: CircuitComponent; label?: string; value?: string; open?: boolean }
  | { series: CircuitNode[] }
  | { parallel: CircuitNode[] };

/** A loop: `top` runs left to right along the top wire, `bottom` along the bottom wire. */
export interface CircuitSpec {
  kind: 'circuit';
  top: CircuitNode[];
  bottom: CircuitNode[];
  caption?: string;
}

export interface GraphAxis {
  label: string;
  min: number;
  max: number;
  step: number;
}

export interface GraphSeries {
  points: [number, number][];
  style?: 'line' | 'curve' | 'points';
  label?: string;
}

export interface GraphSpec {
  kind: 'graph';
  x: GraphAxis;
  y: GraphAxis;
  series: GraphSeries[];
  caption?: string;
}

export interface TableSpec {
  kind: 'table';
  headers: string[];
  rows: (string | number)[][];
  caption?: string;
}

/** An analogue meter (ammeter, voltmeter) with a needle to read. */
export interface MeterSpec {
  kind: 'meter';
  /** Letter on the dial, e.g. "A" or "V". */
  label: string;
  unit: string;
  min: number;
  max: number;
  major: number;
  minor: number;
  /** Needle position: a number or a {{name}} placeholder. */
  value: number | string;
  caption?: string;
}

/** A straight scale to read: ruler, thermometer, measuring cylinder. */
export interface ScaleSpec {
  kind: 'scale';
  label: string;
  unit: string;
  min: number;
  max: number;
  major: number;
  minor: number;
  value: number | string;
  caption?: string;
}

/** Shading for closed shapes in a figure: glass, water and three greys. */
export type FigureFill = 'none' | 'light' | 'mid' | 'dark' | 'water' | 'glass';

/**
 * One drawing instruction in a figure. Coordinates are in the figure's own units (x right,
 * y down, like SVG). Text may use {{name}} placeholders.
 */
export type FigureShape =
  | { t: 'line'; p: [number, number, number, number]; arrow?: 'end' | 'start' | 'both' | 'mid'; dash?: boolean; thin?: boolean; bold?: boolean }
  /** A polyline or polygon through x1, y1, x2, y2, … */
  | { t: 'poly'; p: number[]; closed?: boolean; fill?: FigureFill; dash?: boolean; arrow?: 'end' }
  | { t: 'circle'; p: [number, number, number]; fill?: FigureFill; dash?: boolean }
  | { t: 'rect'; p: [number, number, number, number]; fill?: FigureFill; dash?: boolean; r?: number }
  /** An arc: centre x, centre y, radius, start and end angle in degrees (0° = right, 90° = up), drawn anticlockwise. */
  | { t: 'arc'; p: [number, number, number, number, number]; arrow?: 'end'; dash?: boolean }
  /** SVG path data using only M L H V C S Q T A Z and numbers. */
  | { t: 'path'; d: string; fill?: FigureFill; dash?: boolean; arrow?: 'end' }
  | { t: 'text'; p: [number, number]; s: string; anchor?: 'start' | 'middle' | 'end'; size?: 's' | 'm' | 'l'; bold?: boolean; italic?: boolean }
  | { t: 'dot'; p: [number, number] };

/** A drawn figure: apparatus, ray diagram, geometry figure, force diagram, food web… */
export interface FigureSpec {
  kind: 'figure';
  w: number;
  h: number;
  shapes: FigureShape[];
  /** What the figure shows, for screen readers and the similarity check. */
  alt: string;
  caption?: string;
}

/** A bar chart or histogram (equal-width classes). */
export interface BarSpec {
  kind: 'bar';
  categories: string[];
  series: { label?: string; values: number[] }[];
  xLabel: string;
  y: GraphAxis;
  /** Bars touching, as in a histogram or a frequency diagram for grouped data. */
  touching?: boolean;
  caption?: string;
}

/** A pie chart. */
export interface PieSpec {
  kind: 'pie';
  slices: { label: string; value: number }[];
  /** Show each slice's angle (e.g. for "measure the angle") or percentage. */
  show?: 'none' | 'angle' | 'percent';
  caption?: string;
}

export type DiagramSpec = CircuitSpec | GraphSpec | TableSpec | MeterSpec | ScaleSpec | FigureSpec | BarSpec | PieSpec;

/** Which paper a question is written for: multiple choice, theory, or alternative to practical. */
export type PaperStyle = 'mcq' | 'theory' | 'practical';

// ── Questions ─────────────────────────────────────────────────────────────────

export interface QuestionDoc {
  /** Stable id: `${topicId}-NNN`, e.g. "0625-4.2.4-003". */
  id: string;
  subject: SubjectCode;
  topicId: string;
  subtopic?: string;
  tier: Tier;
  type: QuestionType;
  difficulty: number;
  commandWords: string[];
  /** Plain text; **bold**, line breaks and {{name}} / {{name:2}} placeholders. */
  stem: string;
  diagram?: DiagramSpec;
  template?: TemplateSpec;
  parts: QuestionPart[];
  /** Paper style; defaults from the type (mcq → mcq, everything else → theory). */
  style?: PaperStyle;
  /** Shown after answering (not before). */
  explanation?: string;
  status?: QuestionStatus;
}

export type AuthoredQuestion = Omit<QuestionDoc, 'subject' | 'topicId'> & Partial<Pick<QuestionDoc, 'subject' | 'topicId'>>;

/** One authoring file: content/qbank/<subject>/<topic number>-<slug>.json */
export interface QuestionFile {
  subject: SubjectCode;
  topicId: string;
  questions: AuthoredQuestion[];
}

// ── Attempts ──────────────────────────────────────────────────────────────────

export interface PartResponse {
  choice?: number;
  value?: string;
  selfMarks?: number;
  /** What the student wrote for self-marked parts. Kept on the device only. */
  text?: string;
  /** Mark-scheme points the student ticked (device only; the server receives selfMarks). */
  ticks?: number[];
}

export interface PartResult {
  awarded: number;
  max: number;
  correct: boolean | null;
  expected: number | null;
}

export interface AttemptResult {
  id: string;
  marksAwarded: number;
  maxMarks: number;
  autoMarks: number;
  selfMarks: number;
  xp: number;
  date: string;
  parts: PartResult[];
}

export interface QuestionAttempt {
  id: string;
  questionId: string;
  subject: SubjectCode | null;
  topicId: string | null;
  seed: number;
  marksAwarded: number;
  maxMarks: number;
  xp: number;
  date: string;
  at: string;
  setId: string | null;
}

export interface QualityCheck {
  name: string;
  ok: boolean;
  detail?: string;
}

export interface QualityReport {
  passed: boolean;
  confidence: 'high' | 'medium' | 'low';
  checks: QualityCheck[];
  warnings: string[];
  checkedAt: string;
}
