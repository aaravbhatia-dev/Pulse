'use client';

import { LayoutGrid } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Card, CardHeader } from '@/components/ui/Card';
import { formatLongDate } from '@/lib/dates';
import type { HeatCell } from '@/lib/metrics';
import { useStudyFitData } from '@/lib/state/studyfit-store';

// Sequential single-hue ramp (emerald), stepped per theme and validated against
// each card surface: see --heat-* tokens in app/globals.css.
const LEVEL_CLASS = ['bg-heat-0', 'bg-heat-1', 'bg-heat-2', 'bg-heat-3', 'bg-heat-4'] as const;
const LEVEL_LABEL = ['No training', 'Trained, no rings closed', '1 ring closed', '2 rings closed', 'All 3 rings closed'];
const WEEKDAY_LABELS = ['Mon', '', 'Wed', '', 'Fri', '', 'Sun'];

function describe(cell: HeatCell): string {
  const stats = cell.stats;
  if (!stats) return formatLongDate(cell.date);
  return `${formatLongDate(cell.date)} · ${LEVEL_LABEL[cell.level]} · ${stats.focusMinutes} focus min`;
}

export function ConsistencyHeatmap() {
  const { metrics } = useStudyFitData();
  const columns = metrics.heat;
  const [hover, setHover] = useState<{ col: number; row: number } | null>(null);

  const summary = useMemo(() => {
    const cells = columns.flat().filter((c) => !c.future);
    const active = cells.filter((c) => c.level > 0).length;
    const perfect = cells.filter((c) => c.level === 4).length;
    let best = 0;
    let run = 0;
    for (const cell of cells) {
      run = cell.stats && cell.stats.focusPct >= 1 ? run + 1 : 0;
      best = Math.max(best, run);
    }
    return { active, perfect, best, total: cells.length };
  }, [columns]);

  const hovered = hover ? columns[hover.col]?.[hover.row] : null;

  return (
    <Card>
      <CardHeader icon={LayoutGrid} iconColor="#10B981" eyebrow="Last 12 weeks" title="Consistency" />
      <div className="flex gap-2">
        <div className="grid shrink-0 grid-rows-7 gap-[3px] pr-1 text-[10px] leading-none text-faint" aria-hidden>
          {WEEKDAY_LABELS.map((label, index) => (
            <span key={index} className="flex items-center">
              {label}
            </span>
          ))}
        </div>
        <div className="relative min-w-0 flex-1" onPointerLeave={() => setHover(null)}>
          <div className="grid grid-flow-col grid-rows-7 gap-[3px]" style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))` }}>
            {columns.map((column, col) =>
              column.map((cell, row) =>
                cell.future ? (
                  <span key={cell.date} className="aspect-square rounded-[4px]" aria-hidden />
                ) : (
                  <button
                    key={cell.date}
                    type="button"
                    className={`aspect-square rounded-[4px] ${LEVEL_CLASS[cell.level]} outline-offset-1 transition-transform hover:scale-110 focus-visible:scale-110 ${cell.date === metrics.today ? 'ring-1 ring-ink/50' : ''}`}
                    aria-label={describe(cell)}
                    onPointerEnter={() => setHover({ col, row })}
                    onFocus={() => setHover({ col, row })}
                    onBlur={() => setHover(null)}
                  />
                ),
              ),
            )}
          </div>
          {hovered && hover ? (
            <div
              className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-xl border border-hairline bg-elevated px-3 py-2 text-[12px] shadow-[0_10px_30px_-10px_rgba(0,0,0,0.6)]"
              style={{
                left: `${((hover.col + 0.5) / columns.length) * 100}%`,
                top: `calc(${(hover.row / 7) * 100}% - 6px)`,
              }}
              role="tooltip"
            >
              <p className="font-semibold tabular-nums text-ink">
                {hovered.stats ? `${hovered.stats.ringsClosed}/3 rings · ${hovered.stats.focusMinutes} min` : '—'}
              </p>
              <p className="text-muted">{formatLongDate(hovered.date)}</p>
            </div>
          ) : null}
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-[12px] text-muted">
        <p className="tabular-nums">
          <span className="font-semibold text-ink">{summary.perfect}</span> perfect days · best run{' '}
          <span className="font-semibold text-ink">{summary.best}</span> days
        </p>
        <div className="flex items-center gap-1.5" aria-label="Legend: from no training to all three rings closed">
          <span>Less</span>
          {LEVEL_CLASS.map((cls, index) => (
            <span key={cls} className={`size-3 rounded-[3px] ${cls}`} title={LEVEL_LABEL[index]} />
          ))}
          <span>More</span>
        </div>
      </div>
    </Card>
  );
}
