import type { GraphSpec } from '@/lib/qbank/types';

/**
 * Graphs on fine "graph paper" (5 minor squares per major division) so values can be read
 * the way they would be in an exam. Lines, smooth curves, or plotted crosses.
 */

const W = 380;
const H = 280;
const PAD = { left: 56, right: 16, top: 14, bottom: 46 };

const clean = (value: number) => Number(value.toFixed(6));

function ticks(min: number, max: number, step: number): number[] {
  const out: number[] = [];
  for (let v = min; v <= max + step * 1e-6; v += step) out.push(clean(v));
  return out;
}

/** Catmull–Rom spline through the points, as cubic Béziers. */
function smoothPath(points: [number, number][]): string {
  if (points.length < 3) return points.map(([x, y], i) => `${i ? 'L' : 'M'} ${x} ${y}`).join(' ');
  let d = `M ${points[0][0]} ${points[0][1]}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C ${c1[0]} ${c1[1]}, ${c2[0]} ${c2[1]}, ${p2[0]} ${p2[1]}`;
  }
  return d;
}

export function Graph({ spec, className }: { spec: GraphSpec; className?: string }) {
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const px = (x: number) => PAD.left + ((x - spec.x.min) / (spec.x.max - spec.x.min)) * plotW;
  const py = (y: number) => PAD.top + plotH - ((y - spec.y.min) / (spec.y.max - spec.y.min)) * plotH;
  const xTicks = ticks(spec.x.min, spec.x.max, spec.x.step);
  const yTicks = ticks(spec.y.min, spec.y.max, spec.y.step);
  const xMinor = ticks(spec.x.min, spec.x.max, spec.x.step / 5);
  const yMinor = ticks(spec.y.min, spec.y.max, spec.y.step / 5);

  return (
    <figure className={className}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ maxWidth: 520 }} className="mx-auto block text-ink" role="img" aria-label={spec.caption ?? `Graph of ${spec.y.label} against ${spec.x.label}`}>
        <g className="stroke-ink/10" strokeWidth={0.5}>
          {xMinor.map((v) => <line key={`xm${v}`} x1={px(v)} y1={PAD.top} x2={px(v)} y2={PAD.top + plotH} />)}
          {yMinor.map((v) => <line key={`ym${v}`} x1={PAD.left} y1={py(v)} x2={PAD.left + plotW} y2={py(v)} />)}
        </g>
        <g className="stroke-ink/25" strokeWidth={0.8}>
          {xTicks.map((v) => <line key={`x${v}`} x1={px(v)} y1={PAD.top} x2={px(v)} y2={PAD.top + plotH} />)}
          {yTicks.map((v) => <line key={`y${v}`} x1={PAD.left} y1={py(v)} x2={PAD.left + plotW} y2={py(v)} />)}
        </g>
        <g stroke="currentColor" strokeWidth={1.4}>
          <line x1={PAD.left} y1={PAD.top + plotH} x2={PAD.left + plotW} y2={PAD.top + plotH} />
          <line x1={PAD.left} y1={PAD.top} x2={PAD.left} y2={PAD.top + plotH} />
        </g>
        <g className="fill-muted text-[11px] tabular-nums">
          {xTicks.map((v) => <text key={`xl${v}`} x={px(v)} y={PAD.top + plotH + 15} textAnchor="middle">{v}</text>)}
          {yTicks.map((v) => <text key={`yl${v}`} x={PAD.left - 6} y={py(v) + 3.5} textAnchor="end">{v}</text>)}
        </g>
        <text x={PAD.left + plotW / 2} y={H - 8} textAnchor="middle" className="fill-current text-[12px] font-medium">{spec.x.label}</text>
        <text x={14} y={PAD.top + plotH / 2} textAnchor="middle" transform={`rotate(-90 14 ${PAD.top + plotH / 2})`} className="fill-current text-[12px] font-medium">
          {spec.y.label}
        </text>
        {spec.series.map((series, i) => {
          const points = series.points.map(([x, y]) => [px(x), py(y)] as [number, number]);
          const style = series.style ?? 'line';
          if (style === 'points') {
            return (
              <g key={`s${i}`} stroke="currentColor" strokeWidth={1.5}>
                {points.map(([x, y], j) => (
                  <g key={j}>
                    <line x1={x - 4} y1={y - 4} x2={x + 4} y2={y + 4} />
                    <line x1={x - 4} y1={y + 4} x2={x + 4} y2={y - 4} />
                  </g>
                ))}
              </g>
            );
          }
          return (
            <path
              key={`s${i}`}
              d={style === 'curve' ? smoothPath(points) : points.map(([x, y], j) => `${j ? 'L' : 'M'} ${x} ${y}`).join(' ')}
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          );
        })}
      </svg>
      {spec.caption ? <figcaption className="mt-2 text-center text-[13px] text-muted">{spec.caption}</figcaption> : null}
    </figure>
  );
}
