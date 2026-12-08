'use client';

import { ArrowLeft, Printer } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { Diagram } from '@/components/diagrams/Diagram';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { expectedValue } from '@/lib/qbank/marking';
import { pickWorksheet, seededRandom } from '@/lib/qbank/sets';
import { getBank } from '@/lib/qbank/source';
import { fillText, formatValue, templateValues } from '@/lib/qbank/template';
import type { QuestionDoc, Tier } from '@/lib/qbank/types';
import { useStudyFit } from '@/lib/state/studyfit-store';
import { getTopic, isSubjectCode, SUBJECTS } from '@/lib/syllabus';
import type { SubjectCode } from '@/lib/types';
import { WORKSHEET_LEVELS, type WorksheetLevel } from '@/components/training/WorksheetSheet';
import { partOrder, RichText } from './QuestionView';

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

interface Params {
  subject: SubjectCode;
  topics: string[];
  count: number;
  tier: Tier;
  level: WorksheetLevel;
  seed: number;
}

function readParams(): Params | null {
  const p = new URLSearchParams(window.location.search);
  const subject = p.get('subject');
  const seed = Number(p.get('seed'));
  const level = (p.get('level') ?? 'any') as WorksheetLevel;
  if (!isSubjectCode(subject) || !Number.isFinite(seed)) return null;
  return {
    subject,
    topics: (p.get('topics') ?? '').split(',').filter(Boolean),
    count: Math.min(40, Math.max(1, Number(p.get('count')) || 10)),
    tier: p.get('tier') === 'core' ? 'core' : 'extended',
    level: level in WORKSHEET_LEVELS ? level : 'any',
    seed,
  };
}

/** A printable worksheet with its mark scheme on a separate page (Print → Save as PDF works too). */
export function WorksheetPrint() {
  const { mode } = useStudyFit();
  const router = useRouter();
  const [params, setParams] = useState<Params | null | undefined>(undefined);
  const [questions, setQuestions] = useState<QuestionDoc[] | null>(null);

  useEffect(() => setParams(readParams()), []);
  useEffect(() => {
    if (!params) return;
    getBank(mode, params.subject)
      .then((bank) => setQuestions(pickWorksheet(bank, { topicIds: params.topics, tier: params.tier, count: params.count, difficulty: WORKSHEET_LEVELS[params.level], random: seededRandom(params.seed) })))
      .catch(() => setQuestions([]));
  }, [mode, params]);

  const seeds = useMemo(() => (questions ?? []).map((_, i) => (params?.seed ?? 1) + i * 7919), [questions, params]);
  const marks = (questions ?? []).reduce((s, q) => s + q.parts.reduce((m, p) => m + p.marks, 0), 0);

  if (params === null) return <EmptyState icon={Printer} title="This worksheet link is incomplete" body="Build a new worksheet from Training → Worksheet." />;
  if (!params || questions === null) return <div className="h-64 rounded-[20px] bg-fill motion-safe:animate-pulse" aria-busy="true" />;
  if (questions.length === 0) return <EmptyState icon={Printer} title="No questions match" body="Try other topics or a different difficulty." />;

  const topicNames = params.topics.map((id) => getTopic(id)).filter(Boolean).map((t) => `${t!.number} ${t!.title}`);

  return (
    <div className="mx-auto max-w-3xl pb-16 text-ink print:max-w-none print:pb-0 print:text-black">
      <div className="mb-6 flex items-center gap-2 pt-6 print:hidden">
        <Button variant="ghost" icon={ArrowLeft} onClick={() => router.back()}>
          Back
        </Button>
        <span className="flex-1" />
        <Button variant="primary" icon={Printer} onClick={() => window.print()}>
          Print or save as PDF
        </Button>
      </div>

      <header className="mb-8 border-b border-hairline-strong pb-5 print:border-black/40">
        <h1 className="font-display text-[26px] font-semibold">StudyFit worksheet · {SUBJECTS[params.subject]?.name}</h1>
        <p className="mt-1 text-[14px] text-muted print:text-black/70">
          {topicNames.join(' · ')} · {questions.length} questions · {marks} marks
        </p>
        <div className="mt-5 grid grid-cols-2 gap-6 text-[14px]">
          <p>Name ______________________</p>
          <p>Date ____________</p>
        </div>
        <p className="mt-4 text-[11px] text-faint print:text-black/60">StudyFit practice questions · Cambridge-style, not an official past paper.</p>
      </header>

      <ol className="space-y-9">
        {questions.map((question, i) => (
          <li key={question.id} className="break-inside-avoid">
            <PrintQuestion question={question} seed={seeds[i]} number={i + 1} />
          </li>
        ))}
      </ol>

      <section className="mt-14 break-before-page border-t border-hairline-strong pt-8 print:mt-0 print:border-0 print:pt-0">
        <h2 className="font-display text-[22px] font-semibold">Mark scheme</h2>
        <p className="mt-1 text-[13px] text-muted print:text-black/70">A correct final answer to a calculation earns all its marks unless the scheme says otherwise.</p>
        <ol className="mt-6 space-y-6">
          {questions.map((question, i) => (
            <li key={question.id} className="break-inside-avoid">
              <PrintScheme question={question} seed={seeds[i]} number={i + 1} />
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

function PrintQuestion({ question, seed, number }: { question: QuestionDoc; seed: number; number: number }) {
  const values = useMemo(() => templateValues(question.template, seed), [question.template, seed]);
  const fill = (text: string) => fillText(text, question.template, values);
  return (
    <div className="space-y-3">
      <div className="flex gap-3">
        <span className="font-semibold">{number}</span>
        <RichText text={fill(question.stem)} className="min-w-0 flex-1 text-[15px] leading-relaxed" />
      </div>
      {question.diagram ? <Diagram spec={question.diagram} template={question.template} values={values} className="py-2" /> : null}
      {question.parts.map((part, index) => (
        <div key={index} className="space-y-2 pl-6">
          {part.label || part.prompt ? (
            <div className="flex gap-3 text-[15px]">
              {part.label ? <span className="font-semibold">({part.label})</span> : null}
              <span className="min-w-0 flex-1">{part.prompt ? fill(part.prompt) : null}</span>
              <span className="shrink-0 tabular-nums">[{part.marks}]</span>
            </div>
          ) : null}
          {part.diagram ? <Diagram spec={part.diagram} template={question.template} values={values} className="py-1" /> : null}
          {part.kind === 'mcq' ? (
            <ol className="space-y-1 text-[15px]">
              {partOrder(part, seed, index).map((optionIndex, position) => (
                <li key={optionIndex} className="flex gap-3">
                  <span className="font-semibold">{LETTERS[position]}</span>
                  <span>{fill(part.options[optionIndex])}</span>
                </li>
              ))}
            </ol>
          ) : part.kind === 'numeric' ? (
            <p className="pt-6 text-right text-[15px]">
              answer ............................................ {part.unit ?? ''}
            </p>
          ) : (
            <div aria-hidden className="space-y-7 pt-5">
              {Array.from({ length: part.lines ?? part.marks + 1 }, (_, i) => (
                <div key={i} className="border-b border-dotted border-ink/40 print:border-black/50" />
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function PrintScheme({ question, seed, number }: { question: QuestionDoc; seed: number; number: number }) {
  const values = useMemo(() => templateValues(question.template, seed), [question.template, seed]);
  const fill = (text: string) => fillText(text, question.template, values);
  return (
    <div className="space-y-2 text-[14px]">
      {question.parts.map((part, index) => (
        <div key={index} className="flex gap-3">
          <span className="w-12 shrink-0 font-semibold">
            {number}
            {part.label ? `(${part.label})` : ''}
          </span>
          <div className="min-w-0 flex-1 space-y-1">
            {part.kind === 'mcq' ? (
              <p className="font-semibold">{LETTERS[partOrder(part, seed, index).indexOf(part.key)]}</p>
            ) : part.kind === 'numeric' ? (
              <>
                <p className="font-semibold tabular-nums">
                  {(() => {
                    const expected = expectedValue(part, values);
                    return expected === null ? '—' : formatValue(expected, part.sf ?? 3);
                  })()}{' '}
                  {part.unit ?? ''}
                </p>
                {part.working ? <RichText text={fill(part.working)} className="font-mono text-[12px] leading-relaxed text-muted print:text-black/70" /> : null}
                <ul className="list-inside list-disc text-muted print:text-black/80">
                  {part.points.map((point, i) => (
                    <li key={i}>
                      {point.code ? `${point.code} ` : ''}
                      {fill(point.text)}
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <ul className="list-inside list-disc text-muted print:text-black/80">
                {part.points.map((point, i) => (
                  <li key={i}>
                    {point.code ? `${point.code} ` : ''}
                    {fill(point.text)}
                  </li>
                ))}
                {part.accept?.length ? <li>Accept: {part.accept.join('; ')}</li> : null}
                {part.reject?.length ? <li>Do not accept: {part.reject.join('; ')}</li> : null}
              </ul>
            )}
          </div>
          <span className="shrink-0 tabular-nums text-muted print:text-black/70">[{part.marks}]</span>
        </div>
      ))}
    </div>
  );
}
