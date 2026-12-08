'use client';

import { Check, X } from 'lucide-react';
import { Fragment, useMemo } from 'react';
import { Diagram } from '@/components/diagrams/Diagram';
import { cn } from '@/lib/cn';
import { expectedValue, markPart } from '@/lib/qbank/marking';
import { fillText, formatValue, optionOrder, templateValues } from '@/lib/qbank/template';
import type { AttemptResult, MarkPoint, McqPart, NumericPart, PartResponse, PartResult, QuestionDoc, SelfPart } from '@/lib/qbank/types';

/** answer → (mark: tick the mark scheme) → done (server verdict). */
export type QuestionStage = 'answer' | 'mark' | 'done';

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

/** Plain text with **bold** and line breaks. */
export function RichText({ text, className }: { text: string; className?: string }) {
  return (
    <p className={className}>
      {text.split('\n').map((line, i) => (
        <Fragment key={i}>
          {i > 0 ? <br /> : null}
          {line.split(/(\*\*[^*]+\*\*)/g).map((chunk, j) =>
            chunk.startsWith('**') && chunk.endsWith('**') && chunk.length > 4 ? (
              <strong key={j} className="font-semibold">
                {chunk.slice(2, -2)}
              </strong>
            ) : (
              <Fragment key={j}>{chunk}</Fragment>
            ),
          )}
        </Fragment>
      ))}
    </p>
  );
}

/** Seed for a part's option order, so (a) and (b) shuffle differently. */
export function partOrder(part: McqPart, seed: number, index: number): number[] {
  return optionOrder(seed + index * 7919, part.options.length, part.fixedOrder);
}

export function questionNeedsMarking(question: QuestionDoc, preview: PartResult[]): boolean {
  return question.parts.some((part, i) => part.kind === 'self' || (part.kind === 'numeric' && preview[i]?.correct !== true && part.marks > 1));
}

interface QuestionViewProps {
  question: QuestionDoc;
  seed: number;
  number?: number;
  responses: PartResponse[];
  onResponse?: (index: number, patch: Partial<PartResponse>) => void;
  stage: QuestionStage;
  result?: AttemptResult | null;
  /** Show answers and mark schemes up front (admin preview). */
  revealAll?: boolean;
}

export function QuestionView({ question, seed, number, responses, onResponse, stage, result, revealAll = false }: QuestionViewProps) {
  const values = useMemo(() => templateValues(question.template, seed), [question.template, seed]);
  const fill = (text: string) => fillText(text, question.template, values);
  const total = question.parts.reduce((sum, part) => sum + part.marks, 0);
  const update = onResponse ?? (() => undefined);

  return (
    <article className="space-y-5">
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] font-semibold uppercase tracking-[0.06em] text-faint">
        {number ? <span>Question {number}</span> : null}
        <span>
          {number ? '· ' : ''}
          {total} {total === 1 ? 'mark' : 'marks'}
        </span>
        {question.tier === 'extended' ? <span className="rounded-full bg-fill px-2 py-0.5 normal-case tracking-normal text-muted">Extended</span> : null}
        {question.style === 'practical' ? <span className="rounded-full bg-fill px-2 py-0.5 normal-case tracking-normal text-muted">Practical skills</span> : null}
      </header>

      <RichText text={fill(question.stem)} className="text-[16px] leading-relaxed text-ink" />

      {question.diagram ? (
        <div className="rounded-2xl border border-hairline bg-surface p-4">
          <Diagram spec={question.diagram} template={question.template} values={values} />
        </div>
      ) : null}

      <div className="space-y-7">
        {question.parts.map((part, index) => {
          const response = responses[index];
          const preview = markPart(part, response, values);
          const verdict = result?.parts[index] ?? null;
          const reveal = stage !== 'answer' || revealAll;
          return (
            <section key={index} aria-label={part.label ? `Part ${part.label}` : 'Answer'} className="space-y-3">
              {part.label || part.prompt ? (
                <div className="flex gap-3">
                  {part.label ? <span className="pt-px font-semibold text-ink">({part.label})</span> : null}
                  <div className="min-w-0 flex-1">{part.prompt ? <RichText text={fill(part.prompt)} className="text-[15px] leading-relaxed text-ink" /> : null}</div>
                  <span className="shrink-0 pt-px text-[13px] tabular-nums text-faint">[{part.marks}]</span>
                </div>
              ) : null}
              {part.diagram ? (
                <div className="rounded-2xl border border-hairline bg-surface p-3">
                  <Diagram spec={part.diagram} template={question.template} values={values} />
                </div>
              ) : null}
              {part.kind === 'mcq' ? (
                <McqOptions part={part} order={partOrder(part, seed, index)} choice={response?.choice} reveal={reveal} disabled={stage !== 'answer'} fill={fill} onChoose={(choice) => update(index, { choice })} />
              ) : part.kind === 'numeric' ? (
                <NumericAnswer
                  part={part}
                  value={response?.value ?? ''}
                  expected={expectedValue(part, values)}
                  correct={verdict ? verdict.correct === true : preview.correct === true}
                  stage={stage}
                  revealAll={revealAll}
                  ticks={response?.ticks ?? []}
                  awarded={verdict?.awarded ?? null}
                  fill={fill}
                  onValue={(value) => update(index, { value })}
                  onTicks={(ticks) => update(index, { ticks, selfMarks: Math.min(ticks.length, Math.max(part.marks - 1, 0)) })}
                />
              ) : (
                <SelfAnswer
                  part={part}
                  text={response?.text ?? ''}
                  stage={stage}
                  revealAll={revealAll}
                  ticks={response?.ticks ?? []}
                  awarded={verdict?.awarded ?? null}
                  fill={fill}
                  onText={(text) => update(index, { text })}
                  onTicks={(ticks) => update(index, { ticks, selfMarks: Math.min(ticks.length, part.marks) })}
                />
              )}
            </section>
          );
        })}
      </div>

      {(stage === 'done' || revealAll) && question.explanation ? (
        <div className="rounded-2xl bg-fill p-4">
          <p className="mb-1 text-[12px] font-semibold uppercase tracking-[0.06em] text-faint">Why</p>
          <RichText text={fill(question.explanation)} className="text-[14px] leading-relaxed text-ink" />
        </div>
      ) : null}
      <p className="text-[11px] text-faint">StudyFit practice question · Cambridge-style, not an official past paper</p>
    </article>
  );
}

function McqOptions({ part, order, choice, reveal, disabled, fill, onChoose }: { part: McqPart; order: number[]; choice: number | undefined; reveal: boolean; disabled: boolean; fill: (t: string) => string; onChoose: (choice: number) => void }) {
  return (
    <div role="radiogroup" aria-label="Options" className="grid gap-2">
      {order.map((optionIndex, position) => {
        const selected = choice === optionIndex;
        const isKey = optionIndex === part.key;
        const state = reveal ? (isKey ? 'right' : selected ? 'wrong' : 'idle') : selected ? 'selected' : 'idle';
        return (
          <button
            key={optionIndex}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={disabled}
            onClick={() => onChoose(optionIndex)}
            className={cn(
              'flex min-h-12 items-start gap-3 rounded-2xl border px-4 py-3 text-left text-[15px] leading-snug transition',
              state === 'idle' && 'border-hairline bg-surface text-ink enabled:hover:border-ink/25',
              state === 'selected' && 'border-ink bg-ink/[0.06] text-ink',
              state === 'right' && 'border-emerald-500/60 bg-emerald-500/10 text-ink',
              state === 'wrong' && 'border-red-500/60 bg-red-500/10 text-ink',
              disabled && 'cursor-default',
            )}
          >
            <span className={cn('grid size-7 shrink-0 place-items-center rounded-full border text-[13px] font-semibold', selected ? 'border-current' : 'border-hairline-strong text-muted')}>
              {LETTERS[position]}
            </span>
            <span className="min-w-0 flex-1 pt-0.5">{fill(part.options[optionIndex])}</span>
            {reveal && isKey ? <Check className="mt-0.5 size-5 shrink-0 text-emerald-500" aria-label="Correct answer" /> : null}
            {reveal && selected && !isKey ? <X className="mt-0.5 size-5 shrink-0 text-red-500" aria-label="Your answer" /> : null}
          </button>
        );
      })}
      {reveal && part.why && choice !== undefined && part.why[choice] ? <p className="px-1 text-[13px] leading-relaxed text-muted">{part.why[choice]}</p> : null}
    </div>
  );
}

function PointsChecklist({ points, max, ticks, fill, onTicks }: { points: MarkPoint[]; max: number; ticks: number[]; fill: (t: string) => string; onTicks: (ticks: number[]) => void }) {
  const count = Math.min(ticks.length, max);
  return (
    <div className="space-y-2">
      <p className="text-[13px] font-semibold text-ink">
        Tick each point your answer makes · <span className="tabular-nums">{count}/{max}</span> {max === 1 ? 'mark' : 'marks'}
      </p>
      {points.map((point, i) => {
        const on = ticks.includes(i);
        return (
          <label key={i} className={cn('flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 transition', on ? 'border-emerald-500/50 bg-emerald-500/[0.07]' : 'border-hairline')}>
            <input type="checkbox" checked={on} onChange={() => onTicks(on ? ticks.filter((t) => t !== i) : [...ticks, i])} className="mt-1 size-4 shrink-0 accent-emerald-500" />
            <PointText point={point} fill={fill} />
          </label>
        );
      })}
    </div>
  );
}

function PointText({ point, fill }: { point: MarkPoint; fill: (t: string) => string }) {
  return (
    <span className="text-[14px] leading-relaxed text-ink">
      {point.code ? <span className="mr-1.5 font-mono text-[12px] text-faint">{point.code}</span> : null}
      {fill(point.text)}
      {point.alternatives?.length ? <span className="block text-[12px] text-muted">Also accept: {point.alternatives.join('; ')}</span> : null}
    </span>
  );
}

function PointsList({ points, fill }: { points: MarkPoint[]; fill: (t: string) => string }) {
  return (
    <ul className="space-y-1.5">
      {points.map((point, i) => (
        <li key={i} className="flex gap-2">
          <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-faint" />
          <PointText point={point} fill={fill} />
        </li>
      ))}
    </ul>
  );
}

function NumericAnswer(props: {
  part: NumericPart;
  value: string;
  expected: number | null;
  correct: boolean;
  stage: QuestionStage;
  revealAll: boolean;
  ticks: number[];
  awarded: number | null;
  fill: (t: string) => string;
  onValue: (value: string) => void;
  onTicks: (ticks: number[]) => void;
}) {
  const { part, value, expected, correct, stage, revealAll, ticks, awarded, fill } = props;
  const reveal = stage !== 'answer' || revealAll;
  return (
    <div className="space-y-3">
      <label className="flex flex-wrap items-center gap-2">
        <input
          inputMode="decimal"
          autoComplete="off"
          spellCheck={false}
          value={value}
          onChange={(event) => props.onValue(event.target.value.slice(0, 40))}
          disabled={stage !== 'answer'}
          placeholder="Answer"
          aria-label={`Answer${part.unit ? ` in ${part.unit}` : ''}`}
          className="h-12 w-44 rounded-xl border border-hairline bg-surface px-3 text-[17px] tabular-nums text-ink outline-none transition placeholder:text-faint focus:border-ink/40 disabled:opacity-80"
        />
        {part.unit ? <span className="text-[15px] text-muted">{part.unit}</span> : null}
        {stage !== 'answer' ? correct ? <Check className="size-5 text-emerald-500" aria-label="Correct" /> : <X className="size-5 text-red-500" aria-label="Not correct" /> : null}
      </label>
      {reveal ? (
        <div className="space-y-3 rounded-2xl border border-hairline p-4">
          <p className="text-[14px] text-ink">
            <span className="font-semibold">Answer:</span> <span className="tabular-nums">{expected === null ? '—' : formatValue(expected, part.sf ?? 3)}</span> {part.unit ?? ''}
          </p>
          {part.working ? <RichText text={fill(part.working)} className="font-mono text-[13px] leading-relaxed text-muted" /> : null}
          {stage === 'mark' && !correct && part.marks > 1 ? (
            <>
              <p className="text-[13px] text-muted">A wrong final answer can still earn method marks.</p>
              <PointsChecklist points={part.points} max={part.marks - 1} ticks={ticks} fill={fill} onTicks={props.onTicks} />
            </>
          ) : (
            <PointsList points={part.points} fill={fill} />
          )}
          {stage === 'done' && awarded !== null ? (
            <p className="text-[13px] font-semibold tabular-nums text-ink">
              {awarded}/{part.marks} {part.marks === 1 ? 'mark' : 'marks'}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function SelfAnswer(props: {
  part: SelfPart;
  text: string;
  stage: QuestionStage;
  revealAll: boolean;
  ticks: number[];
  awarded: number | null;
  fill: (t: string) => string;
  onText: (text: string) => void;
  onTicks: (ticks: number[]) => void;
}) {
  const { part, text, stage, revealAll, ticks, awarded, fill } = props;
  const reveal = stage !== 'answer' || revealAll;
  return (
    <div className="space-y-3">
      <textarea
        rows={part.lines ?? 3}
        value={text}
        onChange={(event) => props.onText(event.target.value.slice(0, 2000))}
        disabled={stage !== 'answer'}
        placeholder="Write your answer, then check it against the mark scheme."
        aria-label="Your answer"
        className="w-full resize-y rounded-2xl border border-hairline bg-surface px-4 py-3 text-[15px] leading-relaxed text-ink outline-none transition placeholder:text-faint focus:border-ink/40 disabled:opacity-80"
      />
      {reveal ? (
        <div className="space-y-3 rounded-2xl border border-hairline p-4">
          {stage === 'mark' ? <PointsChecklist points={part.points} max={part.marks} ticks={ticks} fill={fill} onTicks={props.onTicks} /> : <PointsList points={part.points} fill={fill} />}
          {part.accept?.length ? <p className="text-[13px] text-muted">Accept: {part.accept.join('; ')}</p> : null}
          {part.reject?.length ? <p className="text-[13px] text-muted">Do not accept: {part.reject.join('; ')}</p> : null}
          {part.ignore?.length ? <p className="text-[13px] text-muted">Ignore: {part.ignore.join('; ')}</p> : null}
          {part.model ? (
            <details className="text-[14px]">
              <summary className="cursor-pointer font-semibold text-ink">Model answer</summary>
              <RichText text={fill(part.model)} className="mt-2 leading-relaxed text-muted" />
            </details>
          ) : null}
          {stage === 'done' && awarded !== null ? (
            <p className="text-[13px] font-semibold tabular-nums text-ink">
              You gave yourself {awarded}/{part.marks}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
