'use client';

import { motion } from 'framer-motion';
import { Check, ChevronRight, Search, X, type LucideIcon } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { INTENSITY_COLOR, INTENSITY_ICON } from '@/components/today/TrainingQueue';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { cn } from '@/lib/cn';
import { INTENSITY_ORDER, MODES, RAG_META } from '@/lib/constants';
import { SPRING } from '@/lib/motion';
import type { PaperSpec } from '@/lib/qbank/sets';
import { CHAPTERS } from '@/lib/syllabus';
import type { Intensity, SubjectCode, TopicMastery } from '@/lib/types';
import { formatMinutes } from './useTraining';

// ── Grouped list (iOS "inset grouped" style) ──────────────────────────────────

export function Group({ label, footer, children, className }: { label?: ReactNode; footer?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn('min-w-0', className)}>
      {label ? <h3 className="mb-1.5 px-1 text-[12px] font-semibold uppercase tracking-[0.06em] text-faint">{label}</h3> : null}
      <div className="overflow-hidden rounded-[20px] border border-hairline bg-surface [&>*+*]:border-t [&>*+*]:border-hairline">{children}</div>
      {footer ? <div className="mt-2 px-1 text-[12px] leading-relaxed text-muted">{footer}</div> : null}
    </section>
  );
}

export function RowIcon({ icon: Icon, tint }: { icon: LucideIcon; tint: string }) {
  return (
    <span className="grid size-8 shrink-0 place-items-center rounded-[10px]" style={{ backgroundColor: `${tint}1F`, color: tint }}>
      <Icon className="size-[17px]" strokeWidth={2.2} aria-hidden />
    </span>
  );
}

/** One row: icon, label (with an optional detail line), value, and a chevron when it opens something. */
export function Row({
  icon,
  tint = '#8E8E93',
  label,
  labelId,
  detail,
  detailId,
  value,
  onClick,
  ariaLabel,
  children,
}: {
  icon?: LucideIcon;
  tint?: string;
  label: ReactNode;
  labelId?: string;
  detail?: ReactNode;
  detailId?: string;
  value?: ReactNode;
  onClick?: () => void;
  ariaLabel?: string;
  children?: ReactNode;
}) {
  const content = (
    <>
      {icon ? <RowIcon icon={icon} tint={tint} /> : null}
      <span className="min-w-0 flex-1">
        <span id={labelId} className="block text-[15px] leading-snug text-ink">
          {label}
        </span>
        {detail ? (
          <span id={detailId} className="mt-0.5 block text-[12px] leading-snug text-muted">
            {detail}
          </span>
        ) : null}
      </span>
      {value != null ? <span className="min-w-0 max-w-[58%] text-right text-[15px] leading-snug text-muted">{value}</span> : null}
      {children}
      {onClick ? <ChevronRight className="-mr-1 size-4 shrink-0 text-faint" aria-hidden /> : null}
    </>
  );
  const base = 'flex min-h-[52px] w-full items-center gap-3 px-4 py-2.5 text-left';
  if (!onClick) return <div className={base}>{content}</div>;
  return (
    <button type="button" onClick={onClick} aria-label={ariaLabel} className={cn(base, 'outline-none transition-colors hover:bg-ink/[0.03] focus-visible:bg-ink/[0.05] active:bg-ink/[0.06]')}>
      {content}
    </button>
  );
}

/** iOS-style switch in the app's tint. */
export function Switch({ checked, onChange, labelledBy, describedBy, disabled }: { checked: boolean; onChange: (next: boolean) => void; labelledBy?: string; describedBy?: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative h-[31px] w-[51px] shrink-0 rounded-full outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-focus/60 disabled:opacity-40',
        checked ? 'bg-brand' : 'bg-ink/15',
      )}
    >
      <motion.span
        layout
        transition={SPRING.snappy}
        className={cn('absolute top-[2px] size-[27px] rounded-full bg-white shadow-[0_2px_6px_rgba(0,0,0,0.28)]', checked ? 'right-[2px]' : 'left-[2px]')}
      />
    </button>
  );
}

export function SwitchRow({ icon, tint, label, detail, checked, onChange, disabled, badge }: { icon: LucideIcon; tint: string; label: string; detail?: ReactNode; checked: boolean; onChange: (next: boolean) => void; disabled?: boolean; badge?: ReactNode }) {
  const id = useId();
  return (
    <Row icon={icon} tint={tint} label={<>{label}{badge}</>} labelId={`${id}-label`} detail={detail} detailId={detail ? `${id}-detail` : undefined}>
      <Switch checked={checked} onChange={onChange} labelledBy={`${id}-label`} describedBy={detail ? `${id}-detail` : undefined} disabled={disabled} />
    </Row>
  );
}

/** Two choices inside a row (e.g. Core | Extended, Whole syllabus | Chosen topics). */
export function MiniSegmented<T extends string>({ options, value, onChange, ariaLabel }: { options: { value: T; label: string; locked?: boolean }[]; value: T; onChange: (value: T) => void; ariaLabel: string }) {
  const id = useId();
  return (
    <div role="radiogroup" aria-label={ariaLabel} className="relative flex shrink-0 rounded-[11px] bg-ink/[0.06] p-0.5">
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(option.value)}
            className={cn('relative z-0 h-7 whitespace-nowrap rounded-[9px] px-2.5 text-[13px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-focus/60', selected ? 'text-ink' : 'text-muted')}
          >
            {selected ? <motion.span layoutId={`mini-${id}`} transition={SPRING.snappy} className="absolute inset-0 -z-10 rounded-[9px] bg-surface shadow-[0_1px_3px_rgba(0,0,0,0.2)]" /> : null}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

// ── The three drills ─────────────────────────────────────────────────────────

/** "1 h 15 min" → "75", "15–25 min" → "15–25": the board shows minutes as one big number. */
function bigMinutes(text: string): string {
  const range = text.match(/^(\d+)–(\d+) min$/);
  if (range) return `${range[1]}–${range[2]}`;
  const hours = text.match(/^(\d+) h(?: (\d+) min)?$/);
  if (hours) return String(Number(hours[1]) * 60 + Number(hours[2] ?? 0));
  return text.replace(/ min$/, '');
}

const INTENSITY_LEVEL: Record<Intensity, number> = { warmup: 1, drill: 2, match: 3 };

/**
 * The workout board: three workouts side by side like a scoreboard, each with its length in big
 * condensed numerals and an intensity meter. One is selected; Start below runs it.
 */
export function DrillPicker({ value, onChange, lengths, soon }: { value: Intensity; onChange: (next: Intensity) => void; lengths: Record<Intensity, string>; soon?: boolean }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = INTENSITY_ORDER[(INTENSITY_ORDER.indexOf(value) + step + INTENSITY_ORDER.length) % INTENSITY_ORDER.length];
    onChange(next);
    refs.current[INTENSITY_ORDER.indexOf(next)]?.focus();
  };
  return (
    <div role="radiogroup" aria-label="Workout" data-tour="drill-picker" onKeyDown={onKeyDown} className="grid grid-cols-3 overflow-hidden rounded-[24px] border border-hairline bg-surface">
      {INTENSITY_ORDER.map((mode, index) => {
        const selected = mode === value;
        const Icon = INTENSITY_ICON[mode];
        const color = INTENSITY_COLOR[mode];
        const level = INTENSITY_LEVEL[mode];
        return (
          <motion.button
            key={mode}
            ref={(node) => {
              refs.current[index] = node;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={`${MODES[mode].label}, ${lengths[mode]}${soon ? ', coming soon' : ''}`}
            tabIndex={selected ? 0 : -1}
            whileTap={{ scale: 0.97 }}
            transition={SPRING.snappy}
            onClick={() => onChange(mode)}
            className={cn('relative flex min-h-[148px] flex-col justify-between px-3.5 pb-3.5 pt-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus/60', index > 0 && 'border-l border-hairline')}
          >
            {selected ? (
              <motion.span layoutId="training-drill-highlight" transition={SPRING.smooth} className="absolute inset-0" style={{ background: `linear-gradient(180deg, ${color}2B, ${color}0A 70%)` }}>
                <span className="absolute inset-x-0 top-0 h-[3px]" style={{ backgroundColor: color }} />
              </motion.span>
            ) : null}
            <span className="relative flex items-center justify-between">
              <span className={cn('type-label text-[15px] transition-colors', selected ? 'text-ink' : 'text-muted')}>{MODES[mode].label}</span>
              <Icon className="size-4" style={{ color: selected ? color : 'var(--faint)' }} strokeWidth={2.4} aria-hidden />
            </span>
            <span className="relative">
              <span className={cn('type-score block text-[44px] transition-colors sm:text-[52px]', selected ? 'text-ink' : 'text-muted', soon && 'opacity-40')}>{bigMinutes(lengths[mode])}</span>
              <span className="mt-1 flex items-center justify-between gap-2">
                <span className="text-[12px] text-faint">{soon ? 'Coming soon' : 'min'}</span>
                <span className="flex items-end gap-[3px]" aria-hidden>
                  {[1, 2, 3].map((bar) => (
                    <span key={bar} className="w-[5px] rounded-full" style={{ height: 6 + bar * 4, backgroundColor: bar <= level ? (selected ? color : 'var(--muted)') : 'var(--hairline-strong)' }} />
                  ))}
                </span>
              </span>
            </span>
          </motion.button>
        );
      })}
    </div>
  );
}

/** "Paper 4 · Theory (Extended)" → ["Paper 4", "Theory"]. The tier is chosen separately. */
export function splitPaperName(name: string): [string, string] {
  const [title, ...rest] = name.split(' · ');
  const kind = rest.join(' · ').replace(/\s*\((Core|Extended)\)\s*$/, '');
  return [title, kind ? kind.charAt(0) + kind.slice(1).replace(/\bChoice\b/, 'choice') : ''];
}

export function PaperPicker({ papers, value, onChange, soon }: { papers: readonly PaperSpec[]; value: string | null; onChange: (code: string) => void; soon?: ReadonlySet<string> }) {
  return (
    <div role="radiogroup" aria-label="Paper" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {papers.map((paper) => {
        const [title, kind] = splitPaperName(paper.name);
        const selected = paper.code === value;
        return (
          <motion.button
            key={paper.code}
            type="button"
            role="radio"
            aria-checked={selected}
            whileTap={{ scale: 0.97 }}
            transition={SPRING.snappy}
            onClick={() => onChange(paper.code)}
            className={cn(
              'shrink-0 rounded-2xl border px-3.5 py-2.5 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-focus/60',
              selected ? 'border-transparent bg-ink text-canvas' : 'border-hairline bg-surface text-ink hover:border-ink/25',
            )}
          >
            <span className="block text-[14px] font-semibold leading-tight">{title}</span>
            <span className={cn('mt-0.5 block whitespace-nowrap text-[12px] tabular-nums', selected ? 'text-canvas/70' : 'text-muted')}>
              {kind} · {formatMinutes(paper.minutes)}
            </span>
            {soon ? (
              <span className={cn('mt-1.5 block text-[11px] font-semibold', soon.has(paper.code) ? (selected ? 'text-canvas/60' : 'text-faint') : selected ? 'text-canvas' : 'text-mastery')}>
                {soon.has(paper.code) ? 'Coming soon' : 'Ready'}
              </span>
            ) : null}
          </motion.button>
        );
      })}
    </div>
  );
}

export function MinutePicker({ options, value, onChange }: { options: readonly number[]; value: number; onChange: (minutes: number) => void }) {
  return (
    <div role="radiogroup" aria-label="Paper length" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {options.map((minutes) => {
        const selected = minutes === value;
        return (
          <button
            key={minutes}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(minutes)}
            className={cn(
              'h-10 shrink-0 rounded-full border px-4 text-[14px] font-medium tabular-nums outline-none transition-colors focus-visible:ring-2 focus-visible:ring-focus/60',
              selected ? 'border-transparent bg-ink text-canvas' : 'border-hairline bg-surface text-ink hover:border-ink/25',
            )}
          >
            {formatMinutes(minutes)}
          </button>
        );
      })}
    </div>
  );
}

// ── Topic sheet ──────────────────────────────────────────────────────────────

/**
 * Pick one topic (Drill, timer sessions) or several (Match Sim). With `counts`, only topics
 * that have questions are listed, each with its count.
 */
export function TopicSheet({
  open,
  onClose,
  subject,
  mastery,
  multiple,
  selected,
  onChange,
  counts,
  title,
  note,
  showSoon,
}: {
  open: boolean;
  onClose: () => void;
  subject: SubjectCode;
  mastery: Record<string, TopicMastery>;
  multiple?: boolean;
  selected: readonly string[];
  onChange: (topicIds: string[]) => void;
  counts?: ReadonlyMap<string, number>;
  title: string;
  note?: ReactNode;
  /** With counts: also list topics without questions, greyed out as Coming soon. */
  showSoon?: boolean;
}) {
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState<string[]>([...selected]);
  useEffect(() => {
    if (open) {
      setQuery('');
      setDraft([...selected]);
    }
    // Start from the current choice each time the sheet opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const chapters = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (CHAPTERS[subject] ?? [])
      .map((chapter) => ({
        ...chapter,
        topics: chapter.topics.filter((topic) => (!counts || showSoon || (counts.get(topic.id) ?? 0) > 0) && (q.length < 2 || `${topic.number} ${topic.title}`.toLowerCase().includes(q))),
      }))
      .filter((chapter) => chapter.topics.length > 0);
  }, [counts, query, showSoon, subject]);
  const listed = chapters.flatMap((chapter) => chapter.topics.filter((topic) => !counts || (counts.get(topic.id) ?? 0) > 0).map((topic) => topic.id));

  const toggle = (id: string) => {
    if (!multiple) {
      onChange([id]);
      onClose();
      return;
    }
    setDraft((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      footer={
        multiple ? (
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="md" onClick={() => setDraft(draft.length >= listed.length ? [] : listed)}>
              {draft.length >= listed.length && listed.length > 0 ? 'Clear' : 'Select all'}
            </Button>
            <Button
              variant="primary"
              className="flex-1"
              disabled={draft.length === 0}
              onClick={() => {
                onChange(draft);
                onClose();
              }}
            >
              {draft.length === 0 ? 'Choose at least one' : `Use ${draft.length} ${draft.length === 1 ? 'topic' : 'topics'}`}
            </Button>
          </div>
        ) : undefined
      }
    >
      <label className="relative mb-3 block">
        <span className="sr-only">Search topics</span>
        <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search topics"
          className="h-11 w-full rounded-xl border border-hairline bg-fill pl-10 pr-10 text-base text-ink placeholder:text-faint focus:border-focus/60 focus:outline-none focus:ring-4 focus:ring-focus/15 sm:text-[15px]"
        />
        {query ? (
          <button type="button" onClick={() => setQuery('')} aria-label="Clear search" className="absolute right-2.5 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-full text-faint hover:text-ink">
            <X className="size-4" aria-hidden />
          </button>
        ) : null}
      </label>
      {note ? <p className="mb-3 text-[12px] leading-relaxed text-muted">{note}</p> : null}
      {chapters.length === 0 ? (
        <p className="py-8 text-center text-[14px] text-muted">{query.trim().length >= 2 ? `No topics match “${query.trim()}”.` : 'No topics yet.'}</p>
      ) : (
        <div className="space-y-4 pb-2">
          {chapters.map((chapter) => (
            <section key={chapter.id}>
              <h4 className="mb-1.5 px-1 text-[12px] font-semibold text-faint">
                {chapter.number} · {chapter.title}
              </h4>
              <ul className="overflow-hidden rounded-2xl border border-hairline bg-surface [&>*+*]:border-t [&>*+*]:border-hairline" role={multiple ? 'group' : 'listbox'} aria-label={chapter.title}>
                {chapter.topics.map((topic) => {
                  const on = (multiple ? draft : selected).includes(topic.id);
                  const rag = mastery[topic.id]?.rag;
                  const count = counts?.get(topic.id);
                  const soon = Boolean(counts) && !count;
                  return (
                    <li key={topic.id} role={multiple ? undefined : 'option'} aria-selected={multiple ? undefined : on} aria-disabled={soon || undefined}>
                      <button
                        type="button"
                        role={multiple ? 'checkbox' : undefined}
                        aria-checked={multiple ? on : undefined}
                        disabled={soon}
                        onClick={() => toggle(topic.id)}
                        className="flex min-h-[48px] w-full items-center gap-3 px-3.5 py-2 text-left outline-none transition-colors hover:bg-ink/[0.03] focus-visible:bg-ink/[0.05] disabled:cursor-default disabled:opacity-50 disabled:hover:bg-transparent"
                      >
                        <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: rag ? RAG_META[rag].color : 'var(--hairline-strong)' }} aria-label={rag ? RAG_META[rag].label : 'Not rated yet'} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[15px] text-ink">
                            <span className="tabular-nums text-muted">{topic.number}</span> {topic.title}
                          </span>
                          {count ? (
                            <span className="text-[12px] tabular-nums text-faint">
                              {count} {count === 1 ? 'question' : 'questions'}
                            </span>
                          ) : soon ? (
                            <span className="text-[12px] text-faint">Coming soon</span>
                          ) : null}
                        </span>
                        <span className={cn('grid size-6 shrink-0 place-items-center rounded-full transition-colors', on ? 'bg-brand text-white' : multiple ? 'border border-hairline-strong' : '')}>
                          {on ? <Check className="size-3.5" strokeWidth={3} aria-hidden /> : null}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </Sheet>
  );
}
