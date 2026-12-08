import { compileTemplate } from './template';
import type { DiagramSpec, MarkPoint, QualityReport, QuestionDoc, QuestionPart, QuestionStatus, TemplateSpec } from './types';

/**
 * Moves a question between the authoring shape (one document) and the database shape
 * (content / answer / mark_scheme columns), so answers and marking live apart from the stem.
 */

export interface QuestionRow {
  id: string;
  subject: string;
  topic_id: string;
  subtopic: string | null;
  tier: string;
  type: string;
  marks: number;
  difficulty: number;
  command_words: string[];
  content: { stem: string; style?: string; parts: Record<string, unknown>[] };
  answer: { parts: Record<string, unknown>[] };
  mark_scheme: { explanation?: string; parts: Record<string, unknown>[] };
  diagram: DiagramSpec | null;
  template: TemplateSpec | null;
  status?: QuestionStatus;
  quality?: QualityReport | Record<string, never>;
  report_count?: number;
}

const strip = <T extends Record<string, unknown>>(value: T): T =>
  Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;

export function toRow(question: QuestionDoc): QuestionRow {
  return {
    id: question.id,
    subject: question.subject,
    topic_id: question.topicId,
    subtopic: question.subtopic ?? null,
    tier: question.tier,
    type: question.type,
    marks: question.parts.reduce((sum, part) => sum + part.marks, 0),
    difficulty: question.difficulty,
    command_words: question.commandWords,
    content: {
      stem: question.stem,
      ...(question.style ? { style: question.style } : {}),
      parts: question.parts.map((part) =>
        strip({
          label: part.label,
          prompt: part.prompt,
          marks: part.marks,
          kind: part.kind,
          options: part.kind === 'mcq' ? part.options : undefined,
          fixedOrder: part.kind === 'mcq' && part.fixedOrder ? true : undefined,
          unit: part.kind === 'numeric' ? part.unit : undefined,
          sf: part.kind === 'numeric' ? part.sf : undefined,
          lines: part.kind === 'self' ? part.lines : undefined,
          diagram: part.diagram,
        }),
      ),
    },
    answer: {
      parts: question.parts.map((part) =>
        part.kind === 'mcq' ? { key: part.key } : part.kind === 'numeric' ? strip({ answer: part.answer, tolerance: part.tolerance }) : {},
      ),
    },
    mark_scheme: strip({
      explanation: question.explanation,
      parts: question.parts.map((part) =>
        part.kind === 'mcq'
          ? strip({ why: part.why })
          : part.kind === 'numeric'
            ? strip({ points: part.points, working: part.working })
            : strip({ points: part.points, accept: part.accept, reject: part.reject, ignore: part.ignore, model: part.model }),
      ),
    }),
    diagram: question.diagram ?? null,
    template: question.template ? compileTemplate(question.template) : null,
    status: question.status,
  };
}

type Loose = Record<string, unknown>;

export function fromRow(row: Loose): QuestionDoc {
  const content = (row.content ?? {}) as Loose;
  const answer = ((row.answer ?? {}) as Loose).parts as Loose[] | undefined;
  const scheme = (row.mark_scheme ?? {}) as Loose;
  const schemeParts = (scheme.parts ?? []) as Loose[];
  const parts = ((content.parts ?? []) as Loose[]).map((raw, i): QuestionPart => {
    const a = answer?.[i] ?? {};
    const s = schemeParts[i] ?? {};
    const base = { label: raw.label as string | undefined, prompt: raw.prompt as string | undefined, marks: Number(raw.marks) || 0, diagram: (raw.diagram as DiagramSpec | undefined) ?? undefined };
    if (raw.kind === 'mcq') {
      return { ...base, kind: 'mcq', options: (raw.options as string[]) ?? [], key: Number(a.key), why: s.why as string[] | undefined, fixedOrder: raw.fixedOrder === true };
    }
    if (raw.kind === 'numeric') {
      return {
        ...base,
        kind: 'numeric',
        answer: a.answer as string | number,
        unit: raw.unit as string | undefined,
        sf: raw.sf as number | undefined,
        tolerance: a.tolerance as { rel?: number; abs?: number } | undefined,
        points: (s.points as MarkPoint[] | undefined) ?? [],
        working: s.working as string | undefined,
      };
    }
    return {
      ...base,
      kind: 'self',
      points: (s.points as MarkPoint[] | undefined) ?? [],
      accept: s.accept as string[] | undefined,
      reject: s.reject as string[] | undefined,
      ignore: s.ignore as string[] | undefined,
      model: s.model as string | undefined,
      lines: raw.lines as number | undefined,
    };
  });
  return {
    id: String(row.id),
    subject: row.subject as QuestionDoc['subject'],
    topicId: String(row.topic_id),
    subtopic: (row.subtopic as string | null) ?? undefined,
    tier: row.tier === 'extended' ? 'extended' : 'core',
    type: row.type as QuestionDoc['type'],
    difficulty: Number(row.difficulty) || 2,
    commandWords: (row.command_words as string[]) ?? [],
    stem: String(content.stem ?? ''),
    diagram: (row.diagram as DiagramSpec | null) ?? undefined,
    template: (row.template as TemplateSpec | null) ?? undefined,
    parts,
    style: content.style === 'practical' || content.style === 'theory' || content.style === 'mcq' ? content.style : undefined,
    explanation: scheme.explanation as string | undefined,
    status: row.status as QuestionStatus | undefined,
  };
}
