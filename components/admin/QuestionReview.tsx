'use client';

import { AlertTriangle, CheckCircle2, CloudUpload, RefreshCw, ShieldCheck, XCircle } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { QuestionView } from '@/components/questions/QuestionView';
import { PageHeader } from '@/components/shell/PageHeader';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Segmented } from '@/components/ui/Segmented';
import { Sheet } from '@/components/ui/Sheet';
import { useToast } from '@/components/ui/Toast';
import { useIsAdmin } from '@/hooks/useIsAdmin';
import { cn } from '@/lib/cn';
import {
  adminCloseReports,
  adminImportBundled,
  adminListQuestions,
  adminOpenReports,
  adminSaveQuestion,
  adminSetStatus,
  bundledContentSummary,
  type AdminQuestion,
  type BundledSummary,
  type OpenReport,
} from '@/lib/qbank/source';
import { randomSeed } from '@/lib/qbank/template';
import type { QuestionDoc, QuestionStatus } from '@/lib/qbank/types';
import { validateQuestion } from '@/lib/qbank/validate';
import { useStudyFit } from '@/lib/state/studyfit-store';
import { SUBJECTS, topicLabel } from '@/lib/syllabus';

const STATUS_LABEL: Record<QuestionStatus, string> = { draft: 'Drafts', review: 'In review', live: 'Live', retired: 'Retired' };
const REASON_LABEL: Record<string, string> = { wrong_answer: 'Wrong answer', unclear: 'Unclear', typo: 'Typo', diagram: 'Diagram', other: 'Other' };

function Confidence({ row }: { row: AdminQuestion }) {
  const q = row.quality;
  if (q.passed === false) return <span className="rounded-full bg-red-500/10 px-2 py-0.5 text-[11px] font-semibold text-red-500">Failing</span>;
  const tone = q.confidence === 'high' ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' : q.confidence === 'medium' ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400' : 'bg-fill text-muted';
  return <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize', tone)}>{q.confidence ?? 'Unchecked'}</span>;
}

/** /admin/questions: the review queue for the StudyFit question bank. */
export function QuestionReview() {
  const { mode, userId } = useStudyFit();
  const admin = useIsAdmin(userId, mode === 'cloud');
  const toast = useToast();
  const [rows, setRows] = useState<AdminQuestion[] | null>(null);
  const [reports, setReports] = useState<OpenReport[]>([]);
  const [bundled, setBundled] = useState<BundledSummary[]>([]);
  const [status, setStatus] = useState<QuestionStatus>('draft');
  const [failingOnly, setFailingOnly] = useState(false);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [list, open, summary] = await Promise.all([adminListQuestions(), adminOpenReports(), bundledContentSummary()]);
      setRows(list);
      setReports(open);
      setBundled(summary);
    } catch (error) {
      toast(`Couldn't load the question bank. ${(error as Error).message}`, 'error');
      setRows([]);
    }
  }, [toast]);

  useEffect(() => {
    if (admin) void load();
  }, [admin, load]);

  const reportsBy = useMemo(() => {
    const map = new Map<string, OpenReport[]>();
    for (const r of reports) map.set(r.questionId, [...(map.get(r.questionId) ?? []), r]);
    return map;
  }, [reports]);
  const counts = useMemo(() => {
    const c: Record<QuestionStatus, number> = { draft: 0, review: 0, live: 0, retired: 0 };
    for (const r of rows ?? []) c[r.status] += 1;
    return c;
  }, [rows]);
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (rows ?? []).filter(
      (r) => r.status === status && (!failingOnly || r.quality.passed === false) && (!q || r.doc.id.toLowerCase().includes(q) || r.doc.stem.toLowerCase().includes(q)),
    );
  }, [rows, status, failingOnly, query]);
  const highConfidenceDrafts = useMemo(() => (rows ?? []).filter((r) => r.status === 'draft' && r.quality.passed === true && r.quality.confidence === 'high').map((r) => r.doc.id), [rows]);
  const open = rows?.find((r) => r.doc.id === openId) ?? null;

  const setMany = async (ids: string[], next: QuestionStatus, label: string) => {
    if (ids.length === 0) return;
    setBusy(true);
    try {
      const n = await adminSetStatus(ids, next);
      toast(`${n} ${n === 1 ? 'question' : 'questions'} ${label}.`, 'success');
      setSelected(new Set());
      await load();
    } catch (error) {
      toast(`Couldn't update. ${(error as Error).message}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  if (mode !== 'cloud') return <EmptyState icon={ShieldCheck} title="Sign in to review questions" body="The review queue works on the live question bank, so it needs an admin account." />;
  if (!admin) return <EmptyState icon={ShieldCheck} title="Admins only" body="This page is for the people who check StudyFit's questions." />;

  return (
    <>
      <PageHeader eyebrow="Admin" title="Question review" />

      <Card className="mb-5">
        <div className="flex flex-wrap items-center gap-3">
          <span className="grid size-10 place-items-center rounded-2xl bg-brand/10 text-brand">
            <CloudUpload className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-semibold text-ink">Content in the app</p>
            <p className="text-[13px] text-muted">
              {bundled.length === 0
                ? 'Checking…'
                : bundled.map((b) => `${SUBJECTS[b.subject]?.short ?? b.subject}: ${b.questions.length} questions${b.failing ? ` (${b.failing} failing checks)` : ''}`).join(' · ')}
              {rows ? ` · ${rows.length} in the bank` : ''}
            </p>
          </div>
          <Button
            variant="primary"
            disabled={busy || bundled.length === 0}
            onClick={async () => {
              setBusy(true);
              try {
                const r = await adminImportBundled();
                toast(`${r.inserted} new, ${r.updated} updated, ${r.unchanged} unchanged.`, 'success');
                await load();
              } catch (error) {
                toast(`Import failed. ${(error as Error).message}`, 'error');
              } finally {
                setBusy(false);
              }
            }}
          >
            Import into the bank
          </Button>
        </div>
        <p className="mt-3 text-[12px] text-faint">New questions arrive as drafts. A changed live question goes back to review. Your edits here stay unless the question's JSON changes.</p>
      </Card>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segmented
          ariaLabel="Status"
          value={status}
          onChange={(value) => {
            setStatus(value);
            setSelected(new Set());
          }}
          options={(Object.keys(STATUS_LABEL) as QuestionStatus[]).map((s) => ({ value: s, label: `${STATUS_LABEL[s]} ${counts[s]}` }))}
        />
        <button
          type="button"
          aria-pressed={failingOnly}
          onClick={() => setFailingOnly((v) => !v)}
          className={cn('h-9 rounded-full border px-3 text-[13px] font-medium', failingOnly ? 'border-red-500/50 bg-red-500/10 text-red-500' : 'border-hairline text-muted')}
        >
          Failing checks only
        </button>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search id or text"
          aria-label="Search questions"
          className="h-9 min-w-0 flex-1 rounded-full border border-hairline bg-surface px-4 text-[14px] text-ink outline-none placeholder:text-faint focus:border-ink/40"
        />
        <Button variant="ghost" size="sm" icon={RefreshCw} onClick={() => void load()} aria-label="Refresh" />
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        {selected.size > 0 ? (
          <>
            <span className="text-[13px] font-semibold text-ink">{selected.size} selected</span>
            <Button size="sm" variant="primary" disabled={busy} onClick={() => setMany([...selected], 'live', 'approved')}>
              Approve
            </Button>
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => setMany([...selected], 'draft', 'moved to drafts')}>
              Back to draft
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => setMany([...selected], 'retired', 'retired')}>
              Retire
            </Button>
          </>
        ) : status === 'draft' && highConfidenceDrafts.length > 0 ? (
          <Button size="sm" variant="secondary" icon={CheckCircle2} disabled={busy} onClick={() => setMany(highConfidenceDrafts, 'live', 'approved')}>
            Approve all high-confidence drafts ({highConfidenceDrafts.length})
          </Button>
        ) : null}
      </div>

      {rows === null ? (
        <div className="h-48 rounded-[20px] bg-fill motion-safe:animate-pulse" aria-busy="true" />
      ) : visible.length === 0 ? (
        <EmptyState icon={ShieldCheck} title={`No ${STATUS_LABEL[status].toLowerCase()} questions`} body={rows.length === 0 ? 'Import the content in the app to start reviewing.' : 'Nothing here right now.'} />
      ) : (
        <Card className="overflow-hidden p-0">
          <ul>
            {visible.map((row) => {
              const open = reportsBy.get(row.doc.id)?.length ?? 0;
              const on = selected.has(row.doc.id);
              return (
                <li key={row.doc.id} className="flex items-center gap-3 border-b border-hairline px-4 py-3 last:border-b-0">
                  <input
                    type="checkbox"
                    checked={on}
                    aria-label={`Select ${row.doc.id}`}
                    onChange={() =>
                      setSelected((current) => {
                        const next = new Set(current);
                        if (on) next.delete(row.doc.id);
                        else next.add(row.doc.id);
                        return next;
                      })
                    }
                    className="size-4 accent-emerald-500"
                  />
                  <button type="button" onClick={() => setOpenId(row.doc.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] text-ink">{row.doc.stem.replace(/\{\{[^}]+\}\}/g, '…')}</span>
                      <span className="block truncate font-mono text-[11px] text-faint">
                        {row.doc.id} · {topicLabel(row.doc.topicId)} · {row.doc.type} · {row.doc.parts.reduce((s, p) => s + p.marks, 0)}m · {row.doc.tier}
                      </span>
                    </span>
                    {open > 0 ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                        <AlertTriangle className="size-3" aria-hidden /> {open}
                      </span>
                    ) : null}
                    <Confidence row={row} />
                  </button>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      <ReviewSheet
        row={open}
        reports={open ? reportsBy.get(open.doc.id) ?? [] : []}
        busy={busy}
        onClose={() => setOpenId(null)}
        onStatus={(next, label) => open && setMany([open.doc.id], next, label)}
        onCloseReports={async (outcome) => {
          if (!open) return;
          try {
            await adminCloseReports(open.doc.id, outcome);
            toast(outcome === 'resolved' ? 'Reports marked resolved.' : 'Reports dismissed.', 'success');
            await load();
          } catch (error) {
            toast(`Couldn't update reports. ${(error as Error).message}`, 'error');
          }
        }}
        onSave={async (doc) => {
          try {
            await adminSaveQuestion(doc);
            toast('Saved and re-checked.', 'success');
            await load();
          } catch (error) {
            toast(`Not saved: ${(error as Error).message}`, 'error');
          }
        }}
      />
    </>
  );
}

function ReviewSheet(props: {
  row: AdminQuestion | null;
  reports: OpenReport[];
  busy: boolean;
  onClose: () => void;
  onStatus: (status: QuestionStatus, label: string) => void;
  onCloseReports: (outcome: 'resolved' | 'dismissed') => Promise<void>;
  onSave: (doc: QuestionDoc) => Promise<void>;
}) {
  const { row, reports, busy } = props;
  const [seed, setSeed] = useState(1);
  const [editing, setEditing] = useState(false);
  const [json, setJson] = useState('');
  const [jsonError, setJsonError] = useState<string | null>(null);

  useEffect(() => {
    setSeed(1);
    setEditing(false);
    setJsonError(null);
    if (row) setJson(JSON.stringify(row.doc, null, 2));
  }, [row?.doc.id]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Sheet
      open={Boolean(row)}
      onClose={props.onClose}
      width="lg"
      title={row?.doc.id ?? ''}
      description={row ? `${topicLabel(row.doc.topicId)} · ${STATUS_LABEL[row.status]}` : undefined}
      footer={
        row ? (
          <div className="flex flex-wrap gap-2">
            {row.status !== 'live' ? (
              <Button variant="primary" className="flex-1" disabled={busy} onClick={() => props.onStatus('live', 'approved')}>
                Approve
              </Button>
            ) : null}
            {row.status !== 'draft' ? (
              <Button variant="secondary" className="flex-1" disabled={busy} onClick={() => props.onStatus('draft', 'moved to drafts')}>
                Back to draft
              </Button>
            ) : null}
            {row.status !== 'retired' ? (
              <Button variant="ghost" disabled={busy} onClick={() => props.onStatus('retired', 'retired')}>
                Retire
              </Button>
            ) : null}
          </div>
        ) : null
      }
    >
      {row ? (
        <div className="space-y-6">
          {reports.length > 0 ? (
            <div className="rounded-2xl border border-amber-500/40 bg-amber-500/[0.07] p-4">
              <p className="text-[14px] font-semibold text-ink">
                {reports.length} open {reports.length === 1 ? 'report' : 'reports'}
              </p>
              <ul className="mt-2 space-y-1 text-[13px] text-muted">
                {reports.map((r) => (
                  <li key={r.id}>
                    <span className="font-semibold text-ink">{REASON_LABEL[r.reason] ?? r.reason}</span>
                    {r.note ? `: ${r.note}` : ''}
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex gap-2">
                <Button size="sm" variant="secondary" onClick={() => void props.onCloseReports('resolved')}>
                  Mark resolved
                </Button>
                <Button size="sm" variant="ghost" onClick={() => void props.onCloseReports('dismissed')}>
                  Dismiss
                </Button>
              </div>
            </div>
          ) : null}

          <div>
            <p className="mb-2 text-[13px] font-semibold text-ink">Automated checks</p>
            <ul className="space-y-1">
              {(row.quality.checks ?? []).map((check) => (
                <li key={check.name} className="flex items-start gap-2 text-[13px]">
                  {check.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-500" aria-label="Passed" /> : <XCircle className="mt-0.5 size-4 shrink-0 text-red-500" aria-label="Failed" />}
                  <span className="text-ink">
                    {check.name}
                    {check.detail ? <span className="text-muted"> · {check.detail}</span> : null}
                  </span>
                </li>
              ))}
              {(row.quality.warnings ?? []).map((warning) => (
                <li key={warning} className="flex items-start gap-2 text-[13px] text-amber-600 dark:text-amber-400">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden /> {warning}
                </li>
              ))}
              {!row.quality.checks ? <li className="text-[13px] text-muted">Not checked yet. Import or save to run the checks.</li> : null}
            </ul>
          </div>

          <div className="rounded-2xl border border-hairline p-4">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-[13px] font-semibold text-ink">Student view, with the mark scheme</p>
              {row.doc.template ? (
                <Button size="sm" variant="ghost" icon={RefreshCw} onClick={() => setSeed(randomSeed())}>
                  New numbers
                </Button>
              ) : null}
            </div>
            <QuestionView question={row.doc} seed={seed} responses={[]} stage="answer" revealAll />
          </div>

          <div>
            {editing ? (
              <div className="space-y-2">
                <textarea
                  value={json}
                  onChange={(e) => {
                    setJson(e.target.value);
                    setJsonError(null);
                  }}
                  rows={18}
                  spellCheck={false}
                  aria-label="Question JSON"
                  className="w-full rounded-2xl border border-hairline bg-surface p-3 font-mono text-[12px] leading-relaxed text-ink outline-none focus:border-ink/40"
                />
                {jsonError ? <p className="text-[13px] text-red-500">{jsonError}</p> : null}
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={async () => {
                      let doc: QuestionDoc;
                      try {
                        doc = { ...(JSON.parse(json) as QuestionDoc), id: row.doc.id, subject: row.doc.subject, topicId: row.doc.topicId };
                      } catch {
                        setJsonError('That is not valid JSON.');
                        return;
                      }
                      const { errors } = validateQuestion(doc);
                      if (errors.length > 0) {
                        setJsonError(errors.join('; '));
                        return;
                      }
                      await props.onSave(doc);
                      setEditing(false);
                    }}
                  >
                    Validate and save
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>
                Edit question
              </Button>
            )}
          </div>
        </div>
      ) : null}
    </Sheet>
  );
}
