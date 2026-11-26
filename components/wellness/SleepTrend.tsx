'use client';

import { BedDouble } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Card, CardHeader } from '@/components/ui/Card';
import { SLEEP_TARGET_HOURS } from '@/lib/constants';
import { addDays, formatDayMonth, formatWeekday } from '@/lib/dates';
import { useStudyFitData } from '@/lib/state/studyfit-store';

const NIGHTS = 14;
const HEIGHT = 168;
const AXIS_W = 28;
const X_AXIS_H = 22;
const TOP_PAD = 10;
const MAX_H = 12;

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(element);
    setWidth(element.getBoundingClientRect().width);
    return () => observer.disconnect();
  }, []);
  return { ref, width };
}

/**
 * Single-series column chart (no legend: the title names it). Columns ≤24px,
 * 4px rounded data-ends square at the baseline, solid hairline grid, a labelled
 * 8h target, the latest night directly labelled, and a per-column tooltip on
 * hover/focus. Bar color #D97706 is validated against both card surfaces.
 */
export function SleepTrend() {
  const { data, metrics } = useStudyFitData();
  const { ref, width } = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);

  const nights = Array.from({ length: NIGHTS }, (_, i) => {
    const date = addDays(metrics.today, i - NIGHTS + 1);
    return { date, hours: data.wellness[date]?.sleepHours ?? null };
  });
  const logged = nights.filter((n) => n.hours != null) as { date: string; hours: number }[];
  const average = logged.length ? logged.reduce((s, n) => s + n.hours, 0) / logged.length : null;
  const lastIndex = nights.map((n) => n.hours != null).lastIndexOf(true);

  const plotW = Math.max(0, width - AXIS_W);
  const plotH = HEIGHT - X_AXIS_H;
  const slot = plotW / NIGHTS;
  const barW = Math.max(4, Math.min(24, slot - 2));
  const y = (hours: number) => plotH - (Math.min(hours, MAX_H) / MAX_H) * (plotH - TOP_PAD);
  const ticks = [0, 4, 8, 12];

  const columnPath = (x: number, top: number) => {
    const h = plotH - top;
    const r = Math.min(4, barW / 2, h);
    return `M${x},${plotH} L${x},${top + r} Q${x},${top} ${x + r},${top} L${x + barW - r},${top} Q${x + barW},${top} ${x + barW},${top + r} L${x + barW},${plotH} Z`;
  };

  return (
    <Card>
      <CardHeader
        icon={BedDouble}
        iconColor="#D97706"
        eyebrow="Last 14 nights"
        title="Sleep trend"
        action={
          <p className="text-right text-[12px] text-muted">
            avg <span className="text-base font-semibold tabular-nums text-ink">{average != null ? `${average.toFixed(1)}h` : '—'}</span>
          </p>
        }
      />
      <div ref={ref} className="relative w-full" style={{ height: HEIGHT }} onPointerLeave={() => setActive(null)}>
        {width > 0 ? (
          <svg width={width} height={HEIGHT} role="img" aria-label={`Sleep over the last ${NIGHTS} nights. Average ${average != null ? average.toFixed(1) : 'unknown'} hours.`}>
            {ticks.map((tick) => (
              <g key={tick}>
                <line x1={AXIS_W} x2={width} y1={y(tick)} y2={y(tick)} stroke="var(--hairline)" strokeWidth={1} />
                <text x={AXIS_W - 6} y={y(tick)} dy="0.32em" textAnchor="end" className="fill-[var(--faint)] text-[10px] tabular-nums">
                  {tick}h
                </text>
              </g>
            ))}
            <line x1={AXIS_W} x2={width} y1={y(SLEEP_TARGET_HOURS)} y2={y(SLEEP_TARGET_HOURS)} stroke="var(--muted)" strokeOpacity={0.6} strokeWidth={1} />
            <text x={width - 2} y={y(SLEEP_TARGET_HOURS) - 5} textAnchor="end" className="fill-[var(--muted)] text-[10px] font-medium">
              8h target
            </text>
            {nights.map((night, index) => {
              const x = AXIS_W + index * slot + (slot - barW) / 2;
              const hovered = active === index;
              return (
                <g key={night.date}>
                  {night.hours != null ? (
                    <path d={columnPath(x, y(night.hours))} fill="#D97706" opacity={active == null || hovered ? 1 : 0.45} style={{ transition: 'opacity 120ms' }} />
                  ) : (
                    <circle cx={x + barW / 2} cy={plotH - 3} r={1.5} fill="var(--faint)" />
                  )}
                  {index === lastIndex && night.hours != null && active == null ? (
                    <text x={x + barW / 2} y={y(night.hours) - 6} textAnchor="middle" className="fill-[var(--ink)] text-[11px] font-semibold tabular-nums">
                      {night.hours}h
                    </text>
                  ) : null}
                  {index % 2 === 1 || NIGHTS <= 7 ? (
                    <text x={x + barW / 2} y={HEIGHT - 6} textAnchor="middle" className="fill-[var(--faint)] text-[10px]">
                      {formatWeekday(night.date).slice(0, 2)}
                    </text>
                  ) : null}
                  <rect
                    x={AXIS_W + index * slot}
                    y={0}
                    width={slot}
                    height={plotH}
                    fill="transparent"
                    tabIndex={0}
                    role="button"
                    aria-label={`${formatWeekday(night.date)} ${formatDayMonth(night.date)}: ${night.hours != null ? `${night.hours} hours` : 'not logged'}`}
                    onPointerEnter={() => setActive(index)}
                    onFocus={() => setActive(index)}
                    onBlur={() => setActive(null)}
                    className="outline-none"
                  />
                </g>
              );
            })}
          </svg>
        ) : null}
        {active != null && width > 0 ? (
          <div
            className="pointer-events-none absolute z-10 -translate-x-1/2 rounded-xl border border-hairline bg-elevated px-3 py-2 text-[12px] shadow-[0_10px_30px_-10px_rgba(0,0,0,0.6)]"
            style={{
              left: Math.min(Math.max(AXIS_W + (active + 0.5) * slot, 60), width - 60),
              top: 0,
            }}
            role="tooltip"
          >
            <p className="font-semibold tabular-nums text-ink">{nights[active].hours != null ? `${nights[active].hours} h` : 'Not logged'}</p>
            <p className="text-muted">
              {formatWeekday(nights[active].date)} {formatDayMonth(nights[active].date)}
            </p>
          </div>
        ) : null}
      </div>
    </Card>
  );
}
