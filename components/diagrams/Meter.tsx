import type { MeterSpec, ScaleSpec } from '@/lib/qbank/types';

/** Analogue meters and straight scales to read, as in an alternative-to-practical paper. */

function steps(min: number, max: number, minor: number, major: number): { value: number; isMajor: boolean }[] {
  const count = Math.round((max - min) / minor);
  return Array.from({ length: count + 1 }, (_, i) => {
    const value = Number((min + i * minor).toFixed(6));
    const ratio = (value - min) / major;
    return { value, isMajor: Math.abs(ratio - Math.round(ratio)) < 1e-6 };
  });
}

const label = (value: number) => String(Number(value.toFixed(4)));

export function MeterDiagram({ spec, className }: { spec: MeterSpec; className?: string }) {
  const W = 260;
  const H = 170;
  const cx = W / 2;
  const cy = 150;
  const r = 118;
  const value = Math.min(spec.max, Math.max(spec.min, Number(spec.value)));
  const angle = (v: number) => ((-50 + (100 * (v - spec.min)) / (spec.max - spec.min)) * Math.PI) / 180;
  const at = (v: number, radius: number) => ({ x: cx + radius * Math.sin(angle(v)), y: cy - radius * Math.cos(angle(v)) });
  const needle = at(value, r - 8);
  const ticks = steps(spec.min, spec.max, spec.minor, spec.major);
  return (
    <figure className={className}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ maxWidth: 300 }} className="mx-auto block text-ink" role="img" aria-label={spec.caption ?? `${spec.label} meter, scale ${spec.min} to ${spec.max} ${spec.unit}`}>
        <rect x={4} y={4} width={W - 8} height={H - 8} rx={14} className="fill-surface stroke-hairline-strong" strokeWidth={1.5} />
        <g stroke="currentColor" strokeLinecap="round">
          {ticks.map((tick) => {
            const outer = at(tick.value, r);
            const inner = at(tick.value, r - (tick.isMajor ? 13 : 7));
            return <line key={tick.value} x1={outer.x} y1={outer.y} x2={inner.x} y2={inner.y} strokeWidth={tick.isMajor ? 1.6 : 0.9} />;
          })}
        </g>
        <g className="fill-current text-[11px] tabular-nums" textAnchor="middle">
          {ticks
            .filter((tick) => tick.isMajor)
            .map((tick) => {
              const p = at(tick.value, r - 25);
              return (
                <text key={tick.value} x={p.x} y={p.y + 4}>
                  {label(tick.value)}
                </text>
              );
            })}
        </g>
        <text x={cx} y={cy - 38} textAnchor="middle" className="fill-current text-[22px] font-semibold">
          {spec.label}
        </text>
        <line x1={cx} y1={cy} x2={needle.x} y2={needle.y} className="stroke-red-500" strokeWidth={2} strokeLinecap="round" />
        <circle cx={cx} cy={cy} r={5} className="fill-current" />
      </svg>
      {spec.caption ? <figcaption className="mt-2 text-center text-[13px] text-muted">{spec.caption}</figcaption> : null}
    </figure>
  );
}

export function ScaleDiagram({ spec, className }: { spec: ScaleSpec; className?: string }) {
  const W = 380;
  const H = 96;
  const left = 22;
  const right = W - 22;
  const base = 62;
  const x = (v: number) => left + ((v - spec.min) / (spec.max - spec.min)) * (right - left);
  const value = Math.min(spec.max, Math.max(spec.min, Number(spec.value)));
  const ticks = steps(spec.min, spec.max, spec.minor, spec.major);
  const half = (v: number) => {
    const ratio = (v - spec.min) / (spec.major / 2);
    return Math.abs(ratio - Math.round(ratio)) < 1e-6;
  };
  return (
    <figure className={className}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ maxWidth: 520 }} className="mx-auto block text-ink" role="img" aria-label={spec.caption ?? `${spec.label}, ${spec.min} to ${spec.max} ${spec.unit}`}>
        <rect x={8} y={34} width={W - 16} height={42} rx={6} className="fill-surface stroke-hairline-strong" strokeWidth={1.2} />
        <g stroke="currentColor">
          {ticks.map((tick) => (
            <line key={tick.value} x1={x(tick.value)} y1={base} x2={x(tick.value)} y2={base - (tick.isMajor ? 22 : half(tick.value) ? 15 : 9)} strokeWidth={tick.isMajor ? 1.3 : 0.8} />
          ))}
        </g>
        <g className="fill-current text-[11px] tabular-nums" textAnchor="middle">
          {ticks
            .filter((tick) => tick.isMajor)
            .map((tick) => (
              <text key={tick.value} x={x(tick.value)} y={base + 12}>
                {label(tick.value)}
              </text>
            ))}
        </g>
        <path d={`M ${x(value)} 32 l -6 -11 h 12 z`} className="fill-red-500" />
        <line x1={x(value)} y1={32} x2={x(value)} y2={base} className="stroke-red-500" strokeWidth={1.4} />
        <text x={8} y={14} className="fill-muted text-[12px]">
          {spec.label} ({spec.unit})
        </text>
      </svg>
      {spec.caption ? <figcaption className="mt-2 text-center text-[13px] text-muted">{spec.caption}</figcaption> : null}
    </figure>
  );
}
