import { useId } from 'react';
import type { FigureFill, FigureShape, FigureSpec } from '@/lib/qbank/types';

/**
 * Drawn exam figures (apparatus, ray diagrams, geometry, force diagrams…) from a small list of
 * shapes. Only fixed SVG elements are produced, so content files can never inject markup.
 */

const FILL: Record<FigureFill, string> = {
  none: 'fill-none',
  light: 'fill-ink/[0.06]',
  mid: 'fill-ink/15',
  dark: 'fill-ink/60',
  water: 'fill-sky-400/25',
  glass: 'fill-slate-400/15',
};

const SIZE = { s: 11, m: 13, l: 16 } as const;

/** A filled arrowhead pointing from (x1, y1) towards (x2, y2), tip at (x2, y2). */
function head(x1: number, y1: number, x2: number, y2: number, key: string) {
  const a = Math.atan2(y2 - y1, x2 - x1);
  const len = 9;
  const spread = 0.42;
  const p = [
    [x2, y2],
    [x2 - len * Math.cos(a - spread), y2 - len * Math.sin(a - spread)],
    [x2 - len * Math.cos(a + spread), y2 - len * Math.sin(a + spread)],
  ];
  return <polygon key={key} points={p.map(([x, y]) => `${x},${y}`).join(' ')} className="fill-current" stroke="none" />;
}

const rad = (deg: number) => (deg * Math.PI) / 180;
/** Point on a circle, with angles measured anticlockwise from the right (y up on screen). */
const onCircle = (cx: number, cy: number, r: number, deg: number) => [cx + r * Math.cos(rad(deg)), cy - r * Math.sin(rad(deg))] as const;

function Shape({ shape, index, markerId }: { shape: FigureShape; index: number; markerId: string }) {
  const dash = 'dash' in shape && shape.dash ? '5 4' : undefined;
  const k = `s${index}`;
  switch (shape.t) {
    case 'line': {
      const [x1, y1, x2, y2] = shape.p;
      const width = shape.thin ? 0.9 : shape.bold ? 2.4 : 1.5;
      return (
        <g key={k}>
          <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="currentColor" strokeWidth={width} strokeDasharray={dash} strokeLinecap="round" />
          {shape.arrow === 'end' || shape.arrow === 'both' ? head(x1, y1, x2, y2, `${k}e`) : null}
          {shape.arrow === 'start' || shape.arrow === 'both' ? head(x2, y2, x1, y1, `${k}s`) : null}
          {shape.arrow === 'mid' ? head(x1, y1, (x1 + x2) / 2 + (x2 - x1) * 0.04, (y1 + y2) / 2 + (y2 - y1) * 0.04, `${k}m`) : null}
        </g>
      );
    }
    case 'poly': {
      const pts: [number, number][] = [];
      for (let i = 0; i + 1 < shape.p.length; i += 2) pts.push([shape.p[i], shape.p[i + 1]]);
      const points = pts.map(([x, y]) => `${x},${y}`).join(' ');
      const last = pts[pts.length - 1];
      const prev = pts[pts.length - 2];
      return (
        <g key={k}>
          {shape.closed ? (
            <polygon points={points} className={FILL[shape.fill ?? 'none']} stroke="currentColor" strokeWidth={1.5} strokeDasharray={dash} strokeLinejoin="round" />
          ) : (
            <polyline points={points} fill="none" stroke="currentColor" strokeWidth={1.5} strokeDasharray={dash} strokeLinejoin="round" strokeLinecap="round" />
          )}
          {shape.arrow === 'end' && prev && last ? head(prev[0], prev[1], last[0], last[1], `${k}e`) : null}
        </g>
      );
    }
    case 'circle': {
      const [cx, cy, r] = shape.p;
      return <circle key={k} cx={cx} cy={cy} r={r} className={FILL[shape.fill ?? 'none']} stroke="currentColor" strokeWidth={1.5} strokeDasharray={dash} />;
    }
    case 'rect': {
      const [x, y, w, h] = shape.p;
      return <rect key={k} x={x} y={y} width={w} height={h} rx={shape.r ?? 0} className={FILL[shape.fill ?? 'none']} stroke="currentColor" strokeWidth={1.5} strokeDasharray={dash} />;
    }
    case 'arc': {
      const [cx, cy, r, start, end] = shape.p;
      let sweep = end - start;
      while (sweep <= 0) sweep += 360;
      const [sx, sy] = onCircle(cx, cy, r, start);
      const [ex, ey] = onCircle(cx, cy, r, start + sweep);
      const large = sweep > 180 ? 1 : 0;
      // Anticlockwise on screen (angles measured with y up) is sweep-flag 0.
      const d = `M ${sx} ${sy} A ${r} ${r} 0 ${large} 0 ${ex} ${ey}`;
      const [tx, ty] = onCircle(cx, cy, r, start + sweep - Math.min(8, sweep / 3));
      return (
        <g key={k}>
          <path d={d} fill="none" stroke="currentColor" strokeWidth={1.3} strokeDasharray={dash} />
          {shape.arrow === 'end' ? head(tx, ty, ex, ey, `${k}e`) : null}
        </g>
      );
    }
    case 'path':
      return (
        <path
          key={k}
          d={shape.d}
          className={FILL[shape.fill ?? 'none']}
          stroke="currentColor"
          strokeWidth={1.5}
          strokeDasharray={dash}
          strokeLinejoin="round"
          strokeLinecap="round"
          markerEnd={shape.arrow === 'end' ? `url(#${markerId})` : undefined}
        />
      );
    case 'text': {
      const [x, y] = shape.p;
      return (
        <text
          key={k}
          x={x}
          y={y}
          textAnchor={shape.anchor ?? 'middle'}
          dominantBaseline="middle"
          fontSize={SIZE[shape.size ?? 'm']}
          fontWeight={shape.bold ? 600 : 400}
          fontStyle={shape.italic ? 'italic' : undefined}
          className="fill-current"
        >
          {shape.s}
        </text>
      );
    }
    case 'dot': {
      const [x, y] = shape.p;
      return <circle key={k} cx={x} cy={y} r={2.6} className="fill-current" />;
    }
    default:
      return null;
  }
}

export function Figure({ spec, className }: { spec: FigureSpec; className?: string }) {
  const markerId = `fig-arrow-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return (
    <figure className={className}>
      <svg
        viewBox={`0 0 ${spec.w} ${spec.h}`}
        width="100%"
        style={{ maxWidth: Math.min(560, Math.max(240, spec.w * 1.25)) }}
        className="mx-auto block text-ink"
        role="img"
        aria-label={spec.alt}
      >
        <defs>
          <marker id={markerId} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" className="fill-current" />
          </marker>
        </defs>
        {spec.shapes.map((shape, i) => (
          <Shape key={i} shape={shape} index={i} markerId={markerId} />
        ))}
      </svg>
      {spec.caption ? <figcaption className="mt-2 text-center text-[13px] text-muted">{spec.caption}</figcaption> : null}
    </figure>
  );
}
