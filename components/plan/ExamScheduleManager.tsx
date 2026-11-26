'use client';

import { TriangleAlert, CalendarDays, GraduationCap, Pencil, Plus, Timer, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { ConfirmButton } from '@/components/ui/ConfirmButton';
import { Countdown } from '@/components/ui/Countdown';
import { EmptyState } from '@/components/ui/EmptyState';
import { Field, Input, Select, Textarea } from '@/components/ui/Field';
import { ProgressBar } from '@/components/ui/Progress';
import { Segmented } from '@/components/ui/Segmented';
import { Sheet } from '@/components/ui/Sheet';
import { SubjectDot } from '@/components/ui/SubjectBadge';
import { SERIES_META, SESSION_TIMES } from '@/lib/constants';
import { cn } from '@/lib/cn';
import { addDays, diffDays, examStart, formatLongDate, seriesLabel } from '@/lib/dates';
import { uuid } from '@/lib/id';
import { examClashes, subjectReadiness } from '@/lib/metrics';
import { useStudyFitData } from '@/lib/state/studyfit-store';
import { SUBJECTS } from '@/lib/syllabus';
import type { ExamKind, ExamPaper, ExamSession, SubjectCode } from '@/lib/types';

function ExamSheet({ open, onClose, editing }: { open: boolean; onClose: () => void; editing: ExamPaper | null }) {
  const { data, metrics, actions } = useStudyFitData();
  const subjects = data.profile.subjects.length > 0 ? data.profile.subjects : (['0580'] as SubjectCode[]);
  const [subject, setSubject] = useState<SubjectCode>(subjects[0]);
  const [template, setTemplate] = useState('');
  const [paperCode, setPaperCode] = useState('');
  const [paperName, setPaperName] = useState('');
  const [date, setDate] = useState(addDays(metrics.today, 30));
  const [session, setSession] = useState<ExamSession>('AM');
  const [duration, setDuration] = useState(75);
  const [kind, setKind] = useState<ExamKind>('official');
  const [notes, setNotes] = useState('');

  const applyTemplate = (code: SubjectCode, templateCode: string) => {
    const paper = SUBJECTS[code].papers.find((p) => p.code === templateCode);
    if (!paper) return;
    setTemplate(templateCode);
    setPaperCode(paper.code);
    setPaperName(paper.name);
    setDuration(paper.minutes);
  };

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setSubject(editing.subject);
      setTemplate(SUBJECTS[editing.subject].papers.some((p) => p.code === editing.paperCode) ? editing.paperCode : '');
      setPaperCode(editing.paperCode);
      setPaperName(editing.paperName);
      setDate(editing.date);
      setSession(editing.session);
      setDuration(editing.durationMinutes);
      setKind(editing.kind);
      setNotes(editing.notes ?? '');
    } else {
      const first = subjects[0];
      setSubject(first);
      const paper = SUBJECTS[first].papers.find((p) => p.tier !== 'core') ?? SUBJECTS[first].papers[0];
      setTemplate(paper.code);
      setPaperCode(paper.code);
      setPaperName(paper.name);
      setDuration(paper.minutes);
      setDate(addDays(metrics.today, 30));
      setSession('AM');
      setKind('official');
      setNotes('');
    }
    // Reset each time the sheet opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing]);

  const valid = paperCode.trim().length >= 3 && paperName.trim().length > 0 && Boolean(date) && duration >= 15;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={editing ? 'Edit exam paper' : 'Add exam paper'}
      description="Copy dates from your official Cambridge timetable or school mock schedule."
      footer={
        <Button
          variant="primary"
          className="w-full"
          disabled={!valid}
          onClick={() => {
            actions.saveExam({
              id: editing?.id ?? uuid(),
              subject,
              paperCode: paperCode.trim().toUpperCase(),
              paperName: paperName.trim(),
              date,
              session,
              durationMinutes: duration,
              kind,
              series: kind === 'official' ? data.profile.examSeries : null,
              notes: notes.trim() || null,
            });
            onClose();
          }}
        >
          {editing ? 'Save changes' : 'Add to schedule'}
        </Button>
      }
    >
      <div className="space-y-4">
        <Field label="Subject">
          <div className="flex flex-wrap gap-2">
            {subjects.map((code) => (
              <Chip
                key={code}
                selected={code === subject}
                color={SUBJECTS[code].color}
                onClick={() => {
                  setSubject(code);
                  const paper = SUBJECTS[code].papers.find((p) => p.tier !== 'core') ?? SUBJECTS[code].papers[0];
                  applyTemplate(code, paper.code);
                }}
              >
                {SUBJECTS[code].short}
              </Chip>
            ))}
          </div>
        </Field>
        <Field label="Paper">
          <Select
            value={template}
            onChange={(event) => {
              const value = event.target.value;
              if (value) applyTemplate(subject, value);
              else setTemplate('');
            }}
          >
            {SUBJECTS[subject].papers.map((paper) => (
              <option key={paper.code} value={paper.code}>
                {paper.code} · {paper.name} ({paper.minutes} min)
              </option>
            ))}
            <option value="">Custom paper…</option>
          </Select>
        </Field>
        <div className="grid grid-cols-[7.5rem_1fr] gap-3">
          <Field label="Code">
            <Input value={paperCode} onChange={(e) => setPaperCode(e.target.value)} placeholder="0625/42" className="tabular-nums" />
          </Field>
          <Field label="Name">
            <Input value={paperName} onChange={(e) => setPaperName(e.target.value)} placeholder="Paper 4 · Theory (Extended)" />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Date">
            <Input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
          </Field>
          <Field label="Duration (min)">
            <Input type="number" inputMode="numeric" min={15} max={300} value={duration} onChange={(e) => setDuration(Number(e.target.value) || 0)} className="tabular-nums" />
          </Field>
        </div>
        <Field label="Session">
          <Segmented
            options={[
              { value: 'AM', label: `AM · ${SESSION_TIMES.AM.label}` },
              { value: 'PM', label: `PM · ${SESSION_TIMES.PM.label}` },
            ]}
            value={session}
            onChange={setSession}
            ariaLabel="Exam session"
          />
        </Field>
        <Field label="Type">
          <Segmented
            options={[
              { value: 'official', label: 'Cambridge', icon: GraduationCap },
              { value: 'mock', label: 'School mock', icon: Timer },
            ]}
            value={kind}
            onChange={setKind}
            ariaLabel="Exam type"
          />
        </Field>
        <Field label="Notes" hint="Room, candidate number, equipment…">
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
        </Field>
      </div>
    </Sheet>
  );
}

export function ExamScheduleManager() {
  const { data, metrics, actions } = useStudyFitData();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<ExamPaper | null>(null);
  const clashes = useMemo(() => examClashes(data.exams), [data.exams]);

  const upcoming = data.exams.filter((e) => examStart(e).getTime() + e.durationMinutes * 60_000 > metrics.now.getTime());
  const past = data.exams.length - upcoming.length;
  const byDate = new Map<string, ExamPaper[]>();
  for (const paper of upcoming) {
    if (!byDate.has(paper.date)) byDate.set(paper.date, []);
    byDate.get(paper.date)!.push(paper);
  }
  const next = upcoming[0];
  const doubleDays = [...byDate.values()].filter((papers) => papers.length > 1).length;
  const clashCount = [...clashes.values()].filter((c) => c.type === 'clash').length / 2;

  const openNew = () => {
    setEditing(null);
    setSheetOpen(true);
  };

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-faint">Target series</p>
            <h3 className="mt-1 text-xl font-semibold text-ink">{seriesLabel(data.profile.examSeries, data.profile.examYear)}</h3>
            <p className="text-[13px] text-muted">
              {SERIES_META[data.profile.examSeries].months} · {SERIES_META[data.profile.examSeries].note}
            </p>
          </div>
          <Button variant="primary" icon={Plus} onClick={openNew}>
            Add paper
          </Button>
        </div>
        <div className="mt-5 grid grid-cols-3 gap-3 border-t border-hairline pt-4 text-[12px]">
          <div>
            <p className="text-faint">Next paper</p>
            {next ? <Countdown target={examStart(next)} compact className="text-lg font-semibold text-ink" /> : <p className="text-lg font-semibold text-muted">—</p>}
          </div>
          <div>
            <p className="text-faint">Papers ahead</p>
            <p className="text-lg font-semibold tabular-nums text-ink">{upcoming.length}</p>
          </div>
          <div>
            <p className="text-faint">Double days</p>
            <p className={cn('text-lg font-semibold tabular-nums', doubleDays > 0 ? 'text-wellness' : 'text-ink')}>{doubleDays}</p>
          </div>
        </div>
        {clashCount > 0 ? (
          <p className="mt-3 flex items-start gap-2 rounded-xl bg-red-500/10 p-3 text-[13px] text-ink">
            <TriangleAlert className="mt-0.5 size-4 shrink-0 text-red-500" aria-hidden />
            {clashCount} timetable clash{clashCount === 1 ? '' : 'es'}: two papers in the same session. Tell your exams officer early so Cambridge can arrange supervision.
          </p>
        ) : null}
      </Card>

      {upcoming.length === 0 ? (
        <EmptyState
          icon={CalendarDays}
          title="No exam papers yet"
          body="Add your Cambridge papers (or school mocks). StudyFit shows live countdowns, readiness per paper and switches on Exam Taper Mode 72 hours out."
          action={
            <Button variant="brand" icon={Plus} onClick={openNew}>
              Add paper
            </Button>
          }
        />
      ) : (
        <ol className="space-y-3">
          {[...byDate.entries()].map(([date, papers]) => {
            const days = diffDays(date, metrics.today);
            const isDouble = papers.length > 1;
            return (
              <li key={date}>
                <div className="mb-2 flex items-center justify-between gap-2 px-1">
                  <p className="text-[13px] font-semibold text-ink">
                    {formatLongDate(date)}
                    <span className="ml-2 text-[12px] font-normal tabular-nums text-faint">{days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`}</span>
                  </p>
                  {isDouble ? (
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold text-ink',
                        papers.some((p) => clashes.get(p.id)?.type === 'clash') ? 'bg-red-500/15' : 'bg-wellness/15',
                      )}
                    >
                      <TriangleAlert className={cn('size-3', papers.some((p) => clashes.get(p.id)?.type === 'clash') ? 'text-red-500' : 'text-wellness')} aria-hidden />
                      {papers.some((p) => clashes.get(p.id)?.type === 'clash') ? 'Timetable clash' : 'Double exam day'}
                    </span>
                  ) : null}
                </div>
                <div className="space-y-2">
                  {papers.map((paper) => {
                    const readiness = subjectReadiness(paper.subject, data.mastery);
                    const clash = clashes.get(paper.id);
                    return (
                      <Card key={paper.id} className={cn('p-4 sm:p-4', clash?.type === 'clash' && 'border-red-500/40', clash?.type === 'double' && 'border-wellness/40')}>
                        <div className="flex items-start gap-3">
                          <div className="flex w-14 shrink-0 flex-col items-center rounded-xl bg-ink/[0.05] py-1.5">
                            <span className="text-[11px] font-bold text-muted">{paper.session}</span>
                            <span className="text-[12px] font-semibold tabular-nums text-ink">{SESSION_TIMES[paper.session].label}</span>
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <SubjectDot subject={paper.subject} />
                              <span className="text-[15px] font-semibold tabular-nums text-ink">
                                {SUBJECTS[paper.subject].short} {paper.paperCode}
                              </span>
                              {paper.kind === 'mock' ? (
                                <span className="rounded-full bg-brand/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-brand">Mock</span>
                              ) : null}
                            </div>
                            <p className="truncate text-[13px] text-muted">
                              {paper.paperName} · <span className="tabular-nums">{paper.durationMinutes} min</span>
                            </p>
                            {paper.notes ? <p className="mt-0.5 truncate text-[12px] text-faint">{paper.notes}</p> : null}
                            <div className="mt-2.5 flex items-center gap-3">
                              <ProgressBar value={readiness / 100} color="#10B981" height={4} className="max-w-40" label="Syllabus readiness" />
                              <span className="whitespace-nowrap text-[12px] tabular-nums text-muted">{readiness}% ready</span>
                              <Countdown target={examStart(paper)} compact className="ml-auto whitespace-nowrap text-[13px] font-semibold text-ink" />
                            </div>
                          </div>
                        </div>
                        <div className="mt-3 flex justify-end gap-1 border-t border-hairline pt-2">
                          <Button
                            variant="ghost"
                            size="sm"
                            icon={Pencil}
                            onClick={() => {
                              setEditing(paper);
                              setSheetOpen(true);
                            }}
                          >
                            Edit
                          </Button>
                          <ConfirmButton label="Remove" icon={Trash2} onConfirm={() => actions.deleteExam(paper.id)} />
                        </div>
                      </Card>
                    );
                  })}
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {past > 0 ? <p className="px-1 text-[12px] tabular-nums text-faint">{past} completed paper{past === 1 ? '' : 's'} hidden.</p> : null}
      <ExamSheet open={sheetOpen} onClose={() => setSheetOpen(false)} editing={editing} />
    </div>
  );
}
