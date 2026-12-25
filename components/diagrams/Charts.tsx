import type { BarSpec, PieSpec } from '@/lib/qbank/types';

/** Bar charts, histograms and pie charts drawn in exam style (greys and hatching, labelled axes). */

const clean = (value: number) => Number(value.toFixed(6));

function ticks(min: number, max: number, step: number): number[] {
  const out: number[] = [];
  for (let v = min; v <= max + step * 1e-6; v += step) out.push(clean(v));
  return out;
}

const BAR_FILLS = ['fill-ink/70', 'fill-ink/30', 'fill-ink/[0.08]'];

export function BarChart({ spec, className }: { spec: BarSpec; className?: string }) {
  const W = 400;
  const H = 280;
  const PAD = { left: 56, right: 14, top: spec.series.some((s) => s.label) ? 30 : 14, bottom: 58 };
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const py = (y: number) => PAD.top + plotH - ((y - spec.y.min) / (spec.y.max - spec.y.min)) * plotH;
  const groupW = plotW / spec.categories.length;
  const inner = spec.touching ? groupW : groupW * 0.7;
  const barW = inner / spec.series.length;
  const yTicks = ticks(spec.y.min, spec.y.max, spec.y.step);
  const yMinor = ticks(spec.y.min, spec.y.max, spec.y.step / 5);
  return (
    <figure className={className}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ maxWidth: 540 }} className="mx-auto block text-ink" role="img" aria-label={spec.caption ?? `Bar chart of ${spec.y.label} for each ${spec.xLabel}`}>
        <g className="stroke-ink/10" strokeWidth={0.5}>
          {yMinor.map((v) => <line key={`m${v}`} x1={PAD.left} y1={py(v)} x2={PAD.left + plotW} y2={py(v)} />)}
        </g>
        <g className="stroke-ink/25" strokeWidth={0.8}>
          {yTicks.map((v) => <line key={`t${v}`} x1={PAD.left} y1={py(v)} x2={PAD.left + plotW} y2={py(v)} />)}
        </g>
        {spec.categories.map((cat, i) => {
          const x0 = PAD.left + i * groupW + (groupW - inner) / 2;
          return (
            <g key={cat}>
              {spec.series.map((series, j) => {
                const v = series.values[i];
                const top = py(Math.max(spec.y.min, v));
                return <rect key={j} x={x0 + j * barW} y={top} width={barW} height={py(spec.y.min) - top} className={BAR_FILLS[j % BAR_FILLS.length]} stroke="currentColor" strokeWidth={1} />;
              })}
              <text x={PAD.left + i * groupW + groupW / 2} y={PAD.top + plotH + 14} textAnchor="middle" className="fill-current text-[11px]">
                {cat}
              </text>
            </g>
          );
        })}
        <g stroke="currentColor" strokeWidth={1.4}>
          <line x1={PAD.left} y1={PAD.top + plotH} x2={PAD.left + plotW} y2={PAD.top + plotH} />
          <line x1={PAD.left} y1={PAD.top} x2={PAD.left} y2={PAD.top + plotH} />
        </g>
        <g className="fill-muted text-[11px] tabular-nums">
          {yTicks.map((v) => <text key={`l${v}`} x={PAD.left - 6} y={py(v) + 3.5} textAnchor="end">{v}</text>)}
        </g>
        <text x={PAD.left + plotW / 2} y={H - 10} textAnchor="middle" className="fill-current text-[12px] font-medium">{spec.xLabel}</text>
        <text x={14} y={PAD.top + plotH / 2} textAnchor="middle" transform={`rotate(-90 14 ${PAD.top + plotH / 2})`} className="fill-current text-[12px] font-medium">
          {spec.y.label}
        </text>
        {spec.series.some((s) => s.label) ? (
          <g className="text-[11px]">
            {spec.series.map((s, j) => (
              <g key={j} transform={`translate(${PAD.left + j * 120}, 8)`}>
                <rect x={0} y={0} width={12} height={12} className={BAR_FILLS[j % BAR_FILLS.length]} stroke="currentColor" strokeWidth={1} />
                <text x={17} y={10} className="fill-current">{s.label}</text>
              </g>
            ))}
          </g>
        ) : null}
      </svg>
      {spec.caption ? <figcaption className="mt-2 text-center text-[13px] text-muted">{spec.caption}</figcaption> : null}
    </figure>
  );
}

const PIE_FILLS = ['fill-ink/70', 'fill-ink/40', 'fill-ink/20', 'fill-ink/[0.08]', 'fill-surface'];

export function PieChart({ spec, className }: { spec: PieSpec; className?: string }) {
  const W = 360;
  const H = 260;
  const cx = 180;
  const cy = 130;
  const r = 92;
  const total = spec.slices.reduce((s, x) => s + x.value, 0);
  let angle = -90;
  return (
    <figure className={className}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ maxWidth: 440 }} className="mx-auto block text-ink" role="img" aria-label={spec.caption ?? `Pie chart: ${spec.slices.map((s) => s.label).join(', ')}`}>
        {spec.slices.map((slice, i) => {
          const sweep = (360 * slice.value) / total;
          const a0 = (angle * Math.PI) / 180;
          const a1 = ((angle + sweep) * Math.PI) / 180;
          const mid = ((angle + sweep / 2) * Math.PI) / 180;
          angle += sweep;
          const large = sweep > 180 ? 1 : 0;
          const d = `M ${cx} ${cy} L ${cx + r * Math.cos(a0)} ${cy + r * Math.sin(a0)} A ${r} ${r} 0 ${large} 1 ${cx + r * Math.cos(a1)} ${cy + r * Math.sin(a1)} Z`;
          const lx = cx + (r + 16) * Math.cos(mid);
          const ly = cy + (r + 16) * Math.sin(mid);
          const extra = spec.show === 'angle' ? ` (${Math.round(sweep)}°)` : spec.show === 'percent' ? ` (${Math.round((100 * slice.value) / total)}%)` : '';
          return (
            <g key={slice.label}>
              <path d={d} className={PIE_FILLS[i % PIE_FILLS.length]} stroke="currentColor" strokeWidth={1.2} strokeLinejoin="round" />
              <text x={lx} y={ly} textAnchor={Math.cos(mid) > 0.15 ? 'start' : Math.cos(mid) < -0.15 ? 'end' : 'middle'} dominantBaseline="middle" className="fill-current text-[11px]">
                {slice.label}
                {extra}
              </text>
            </g>
          );
        })}
      </svg>
      {spec.caption ? <figcaption className="mt-2 text-center text-[13px] text-muted">{spec.caption}</figcaption> : null}
    </figure>
  );
}
