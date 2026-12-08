import type { ReactNode } from 'react';
import type { CircuitComponent, CircuitNode, CircuitSpec } from '@/lib/qbank/types';

/**
 * Circuit diagrams drawn from data, using the standard symbols. A loop runs along `top`
 * and `bottom`; series and parallel groups nest. With an empty `bottom`, a single
 * component is drawn on its own (for "which symbol is this?" questions).
 */

const BOX = 72;
const RAIL = 16;
const BRANCH_GAP = 14;
const SIDE = 26;
const MARGIN = 18;
const LOOP_GAP = 34;

interface Box {
  w: number;
  up: number;
  down: number;
  draw: (x: number, y: number, key: string) => ReactNode;
}

const line = (x1: number, y1: number, x2: number, y2: number, key: string, extra?: Record<string, unknown>) => (
  <line key={key} x1={x1} y1={y1} x2={x2} y2={y2} {...extra} />
);

/** Symbol centred at (cx, y); returns its half-width so leads can reach it. */
function symbol(el: CircuitComponent, cx: number, y: number, open: boolean | undefined, key: string): { half: number; node: ReactNode } {
  const k = (s: string) => `${key}-${s}`;
  switch (el) {
    case 'wire':
      return { half: 0, node: null };
    case 'cell':
      return {
        half: 5,
        node: (
          <g key={key}>
            {line(cx - 5, y - 13, cx - 5, y + 13, k('p'))}
            {line(cx + 5, y - 7, cx + 5, y + 7, k('n'), { strokeWidth: 3.6 })}
          </g>
        ),
      };
    case 'battery':
      return {
        half: 17,
        node: (
          <g key={key}>
            {line(cx - 17, y - 13, cx - 17, y + 13, k('p1'))}
            {line(cx - 9, y - 7, cx - 9, y + 7, k('n1'), { strokeWidth: 3.6 })}
            {line(cx - 9, y, cx + 9, y, k('d'), { strokeDasharray: '2.5 3' })}
            {line(cx + 9, y - 13, cx + 9, y + 13, k('p2'))}
            {line(cx + 17, y - 7, cx + 17, y + 7, k('n2'), { strokeWidth: 3.6 })}
          </g>
        ),
      };
    case 'power-supply':
      return {
        half: 14,
        node: (
          <g key={key}>
            <circle cx={cx - 14} cy={y} r={3.5} className="fill-canvas" />
            <circle cx={cx + 14} cy={y} r={3.5} className="fill-canvas" />
            <text x={cx - 14} y={y - 9} textAnchor="middle" className="fill-current stroke-none text-[12px]">+</text>
            <text x={cx + 14} y={y - 9} textAnchor="middle" className="fill-current stroke-none text-[12px]">−</text>
          </g>
        ),
      };
    case 'resistor':
    case 'variable-resistor':
    case 'thermistor':
    case 'heater':
      return {
        half: el === 'heater' ? 18 : 16,
        node: (
          <g key={key}>
            <rect x={cx - (el === 'heater' ? 18 : 16)} y={y - 6.5} width={el === 'heater' ? 36 : 32} height={13} className="fill-canvas" />
            {el === 'heater' ? [-9, 0, 9].map((dx) => line(cx + dx, y - 6.5, cx + dx, y + 6.5, k(`s${dx}`))) : null}
            {el === 'variable-resistor' ? (
              <>
                {line(cx - 14, y + 12, cx + 12, y - 11, k('a'))}
                <path d={`M ${cx + 13} ${y - 12} l -7.5 1.6 l 4.6 4.8 z`} className="fill-current" />
              </>
            ) : null}
            {el === 'thermistor' ? (
              <>
                {line(cx - 14, y + 12, cx + 14, y - 12, k('t'))}
                {line(cx - 21, y + 12, cx - 14, y + 12, k('f'))}
              </>
            ) : null}
          </g>
        ),
      };
    case 'fuse':
      return {
        half: 16,
        node: (
          <g key={key}>
            <rect x={cx - 16} y={y - 5} width={32} height={10} className="fill-canvas" />
            {line(cx - 16, y, cx + 16, y, k('w'))}
          </g>
        ),
      };
    case 'lamp':
      return {
        half: 11,
        node: (
          <g key={key}>
            <circle cx={cx} cy={y} r={11} className="fill-canvas" />
            {line(cx - 7.8, y - 7.8, cx + 7.8, y + 7.8, k('x1'))}
            {line(cx - 7.8, y + 7.8, cx + 7.8, y - 7.8, k('x2'))}
          </g>
        ),
      };
    case 'ammeter':
    case 'voltmeter':
    case 'motor':
      return {
        half: 12,
        node: (
          <g key={key}>
            <circle cx={cx} cy={y} r={12} className="fill-canvas" />
            <text x={cx} y={y + 4.5} textAnchor="middle" className="fill-current stroke-none text-[13px] font-semibold">
              {el === 'ammeter' ? 'A' : el === 'voltmeter' ? 'V' : 'M'}
            </text>
          </g>
        ),
      };
    case 'switch':
      return {
        half: 15,
        node: (
          <g key={key}>
            {open === false ? line(cx - 15, y, cx + 15, y, k('l')) : line(cx - 15, y, cx + 12, y - 12, k('l'))}
            <circle cx={cx - 15} cy={y} r={2.6} className="fill-canvas" />
            <circle cx={cx + 15} cy={y} r={2.6} className="fill-canvas" />
          </g>
        ),
      };
    case 'diode':
    case 'led':
      return {
        half: 9,
        node: (
          <g key={key}>
            <path d={`M ${cx - 8} ${y - 8} L ${cx - 8} ${y + 8} L ${cx + 6} ${y} Z`} className="fill-canvas" />
            {line(cx + 6, y - 8, cx + 6, y + 8, k('b'))}
            {line(cx - 8, y, cx + 6, y, k('m'))}
            {el === 'led'
              ? [0, 6].map((dx) => (
                  <g key={k(`r${dx}`)}>
                    {line(cx - 2 + dx, y - 10, cx + 4 + dx, y - 17, k(`rl${dx}`))}
                    <path d={`M ${cx + 5.5 + dx} ${y - 18.5} l -5 1 l 3 3.4 z`} className="fill-current" />
                  </g>
                ))
              : null}
          </g>
        ),
      };
    case 'ldr':
      return {
        half: 17,
        node: (
          <g key={key}>
            <circle cx={cx} cy={y} r={17} className="fill-canvas" />
            <rect x={cx - 11} y={y - 5} width={22} height={10} className="fill-canvas" />
            {[0, 7].map((dx) => (
              <g key={k(`a${dx}`)}>
                {line(cx - 22 + dx, y - 22, cx - 13 + dx, y - 13, k(`al${dx}`))}
                <path d={`M ${cx - 12 + dx} ${y - 12} l -1.2 -5.6 l -4.2 4.2 z`} className="fill-current" />
              </g>
            ))}
          </g>
        ),
      };
    default:
      return { half: 0, node: null };
  }
}

function leafBox(node: { el: CircuitComponent; label?: string; value?: string; open?: boolean }): Box {
  return {
    w: BOX,
    up: node.label ? 26 : 20,
    down: node.value ? 28 : 20,
    draw: (x, y, key) => {
      const cx = x + BOX / 2;
      const { half, node: shape } = symbol(node.el, cx, y, node.open, key);
      return (
        <g key={key}>
          {half > 0 ? (
            <>
              {line(x, y, cx - half, y, `${key}-l`)}
              {line(cx + half, y, x + BOX, y, `${key}-r`)}
            </>
          ) : (
            line(x, y, x + BOX, y, `${key}-w`)
          )}
          {shape}
          {node.label ? (
            <text x={cx} y={y - (node.el === 'ldr' ? 24 : 17)} textAnchor="middle" className="fill-current stroke-none text-[12px] font-medium">
              {node.label}
            </text>
          ) : null}
          {node.value ? (
            <text x={cx} y={y + (node.el === 'ldr' ? 32 : 24)} textAnchor="middle" className="fill-muted stroke-none text-[12px] tabular-nums">
              {node.value}
            </text>
          ) : null}
        </g>
      );
    },
  };
}

function layout(node: CircuitNode): Box {
  if ('el' in node) return leafBox(node);
  if ('series' in node) return seriesBox(node.series.map(layout));
  const branches = node.parallel.map(layout);
  const inner = Math.max(...branches.map((b) => b.w));
  const offsets: number[] = [0];
  for (let i = 1; i < branches.length; i += 1) offsets.push(offsets[i - 1] + branches[i - 1].down + BRANCH_GAP + branches[i].up);
  const last = offsets[offsets.length - 1];
  return {
    w: inner + RAIL * 2,
    up: branches[0].up,
    down: last + branches[branches.length - 1].down,
    draw: (x, y, key) => {
      const left = x + RAIL;
      const right = x + RAIL + inner;
      return (
        <g key={key}>
          {line(x, y, left, y, `${key}-in`)}
          {line(right, y, x + RAIL * 2 + inner, y, `${key}-out`)}
          {line(left, y, left, y + last, `${key}-lr`)}
          {line(right, y, right, y + last, `${key}-rr`)}
          {branches.map((branch, i) => {
            const by = y + offsets[i];
            const bx = left + (inner - branch.w) / 2;
            return (
              <g key={`${key}-b${i}`}>
                {bx > left ? line(left, by, bx, by, `${key}-b${i}-l`) : null}
                {branch.draw(bx, by, `${key}-b${i}-n`)}
                {bx + branch.w < right ? line(bx + branch.w, by, right, by, `${key}-b${i}-r`) : null}
                {i < branches.length - 1 ? (
                  <>
                    <circle cx={left} cy={by} r={2.8} className="fill-current stroke-none" />
                    <circle cx={right} cy={by} r={2.8} className="fill-current stroke-none" />
                  </>
                ) : null}
              </g>
            );
          })}
        </g>
      );
    },
  };
}

function seriesBox(children: Box[]): Box {
  return {
    w: children.reduce((s, c) => s + c.w, 0),
    up: Math.max(0, ...children.map((c) => c.up)),
    down: Math.max(0, ...children.map((c) => c.down)),
    draw: (x, y, key) => {
      let cursor = x;
      return (
        <g key={key}>
          {children.map((child, i) => {
            const node = child.draw(cursor, y, `${key}-${i}`);
            cursor += child.w;
            return node;
          })}
        </g>
      );
    },
  };
}

export function CircuitDiagram({ spec, className }: { spec: CircuitSpec; className?: string }) {
  const top = seriesBox(spec.top.map(layout));
  const bottom = seriesBox(spec.bottom.map(layout));
  const symbolOnly = spec.bottom.length === 0;

  let width: number;
  let height: number;
  let content: ReactNode;
  if (symbolOnly) {
    width = top.w + MARGIN * 2 + 24;
    height = top.up + top.down + MARGIN;
    const y = MARGIN / 2 + top.up;
    content = (
      <>
        {line(MARGIN / 2, y, MARGIN / 2 + 12, y, 'lead-l')}
        {top.draw(MARGIN / 2 + 12, y, 't')}
        {line(MARGIN / 2 + 12 + top.w, y, width - MARGIN / 2, y, 'lead-r')}
      </>
    );
  } else {
    const inner = Math.max(top.w, bottom.w) + SIDE * 2;
    const x0 = MARGIN;
    const x1 = MARGIN + inner;
    const yTop = MARGIN + top.up;
    const yBottom = yTop + top.down + LOOP_GAP + bottom.up;
    const topStart = x0 + (inner - top.w) / 2;
    const bottomStart = x0 + (inner - bottom.w) / 2;
    width = inner + MARGIN * 2;
    height = yBottom + bottom.down + MARGIN;
    content = (
      <>
        {line(x0, yTop, x0, yBottom, 'left')}
        {line(x1, yTop, x1, yBottom, 'right')}
        {line(x0, yTop, topStart, yTop, 'top-l')}
        {top.draw(topStart, yTop, 't')}
        {line(topStart + top.w, yTop, x1, yTop, 'top-r')}
        {line(x0, yBottom, bottomStart, yBottom, 'bottom-l')}
        {bottom.draw(bottomStart, yBottom, 'b')}
        {line(bottomStart + bottom.w, yBottom, x1, yBottom, 'bottom-r')}
      </>
    );
  }

  return (
    <figure className={className}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        style={{ maxWidth: Math.max(width, 160) * 1.25 }}
        className="mx-auto block text-ink"
        stroke="currentColor"
        strokeWidth={1.8}
        strokeLinecap="round"
        fill="none"
        role="img"
        aria-label={spec.caption ?? 'Circuit diagram'}
      >
        {content}
      </svg>
      {spec.caption ? <figcaption className="mt-2 text-center text-[13px] text-muted">{spec.caption}</figcaption> : null}
    </figure>
  );
}
