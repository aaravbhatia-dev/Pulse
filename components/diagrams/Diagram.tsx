import { useMemo } from 'react';
import { fillText } from '@/lib/qbank/template';
import type { DiagramSpec, TableSpec, TemplateSpec } from '@/lib/qbank/types';
import { BarChart, PieChart } from './Charts';
import { CircuitDiagram } from './CircuitDiagram';
import { Figure } from './Figure';
import { Graph } from './Graph';
import { MeterDiagram, ScaleDiagram } from './Meter';

/** Replaces {{name}} placeholders in every string of a diagram spec. */
function fillDiagram<T>(value: T, template: TemplateSpec | undefined, values: Record<string, number>): T {
  if (typeof value === 'string') return fillText(value, template, values) as T;
  if (Array.isArray(value)) return value.map((item) => fillDiagram(item, template, values)) as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fillDiagram(v, template, values)])) as T;
  }
  return value;
}

export function DataTable({ spec, className }: { spec: TableSpec; className?: string }) {
  return (
    <figure className={className}>
      <div className="overflow-x-auto">
        <table className="mx-auto min-w-[16rem] border-collapse text-[14px] tabular-nums text-ink">
          <thead>
            <tr>
              {spec.headers.map((header) => (
                <th key={header} scope="col" className="border border-hairline-strong bg-fill px-3 py-2 text-left font-semibold">
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {spec.rows.map((row, i) => (
              <tr key={i}>
                {row.map((cell, j) => (
                  <td key={j} className="border border-hairline-strong px-3 py-2">
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {spec.caption ? <figcaption className="mt-2 text-center text-[13px] text-muted">{spec.caption}</figcaption> : null}
    </figure>
  );
}

export function Diagram({ spec, template, values, className }: { spec: DiagramSpec; template?: TemplateSpec; values: Record<string, number>; className?: string }) {
  const filled = useMemo(() => fillDiagram(spec, template, values), [spec, template, values]);
  if (filled.kind === 'circuit') return <CircuitDiagram spec={filled} className={className} />;
  if (filled.kind === 'graph') return <Graph spec={filled} className={className} />;
  if (filled.kind === 'meter') return <MeterDiagram spec={filled} className={className} />;
  if (filled.kind === 'scale') return <ScaleDiagram spec={filled} className={className} />;
  if (filled.kind === 'figure') return <Figure spec={filled} className={className} />;
  if (filled.kind === 'bar') return <BarChart spec={filled} className={className} />;
  if (filled.kind === 'pie') return <PieChart spec={filled} className={className} />;
  return <DataTable spec={filled} className={className} />;
}
