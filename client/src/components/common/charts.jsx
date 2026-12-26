import { useState } from 'react';
import { BarChart3, Table2 } from 'lucide-react';
import { Card, CardDescription, CardTitle } from '@/components/ui/card';
import { Tooltip } from '@/components/ui/menu';
import { cn } from '@/utils/cn';

/**
 * Chart chrome shared by every chart (dataviz rules):
 * recessive grid/axes, text in text tokens, thin marks, hover tooltip by default,
 * legend for 2+ series, and a table view for every chart.
 */
export const axisProps = {
  stroke: 'var(--chart-axis)',
  tick: { fill: 'var(--chart-ink-2)', fontSize: 12 },
  tickLine: false,
  axisLine: { stroke: 'var(--chart-axis)' },
};
export const gridProps = { stroke: 'var(--chart-grid)', strokeDasharray: '0', vertical: false };
export const barCursor = { fill: 'var(--muted)', fillOpacity: 0.6 };
export const lineCursor = { stroke: 'var(--chart-axis)', strokeWidth: 1, strokeDasharray: '4 4' };
export const activeDot = { r: 5, strokeWidth: 2, stroke: 'var(--card)' };

/** Recharts tooltip content: swatch carries identity, text stays in ink tokens. */
export function ChartTooltip({ active, payload, label, formatter, labelFormatter }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-popover text-popover-foreground min-w-36 rounded-xl border px-3 py-2 text-xs shadow-[var(--shadow-lift)]">
      {label !== undefined && <p className="mb-1.5 font-semibold">{labelFormatter ? labelFormatter(label, payload) : label}</p>}
      <div className="space-y-1">
        {payload.map((p) => (
          <div key={p.dataKey ?? p.name} className="flex items-center justify-between gap-4">
            <span className="text-muted-foreground flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm" style={{ background: p.color || p.payload?.fill }} />
              {p.name}
            </span>
            <span className="tabular font-semibold">{formatter ? formatter(p.value, p.name, p) : p.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ChartLegend({ items, className }) {
  if (!items || items.length < 2) return null;
  return (
    <ul className={cn('flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs', className)} aria-label="Legend">
      {items.map((it) => (
        <li key={it.label} className="text-muted-foreground flex items-center gap-1.5">
          <span className={cn('shrink-0', it.line ? 'h-0.5 w-3.5 rounded-full' : 'size-2.5 rounded-sm')} style={{ background: it.color, ...(it.dashed ? { background: 'transparent', borderTop: `2px dashed ${it.color}` } : {}) }} />
          {it.label}
        </li>
      ))}
    </ul>
  );
}

/**
 * Card wrapper with a chart/table toggle.
 * table = { columns: [{ key, label, align?, format? }], rows: [] }
 */
export function ChartCard({ title, description, actions, legend, table, children, className, bodyClassName, height = 260, empty }) {
  const [view, setView] = useState('chart');
  return (
    <Card className={cn('flex flex-col', className)}>
      <div className="flex flex-wrap items-start justify-between gap-3 p-5 pb-2 sm:px-6">
        <div className="min-w-0">
          <CardTitle>{title}</CardTitle>
          {description && <CardDescription className="mt-0.5">{description}</CardDescription>}
        </div>
        <div className="flex items-center gap-2">
          {actions}
          {table && !empty && (
            <div className="bg-muted flex rounded-lg p-0.5" role="radiogroup" aria-label="View">
              {[
                ['chart', BarChart3, 'Chart view'],
                ['table', Table2, 'Table view'],
              ].map(([v, Icon, label]) => (
                <Tooltip key={v} content={label}>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={view === v}
                    aria-label={label}
                    onClick={() => setView(v)}
                    className={cn('cursor-pointer rounded-md p-1.5 transition-colors', view === v ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}
                  >
                    <Icon className="size-3.5" />
                  </button>
                </Tooltip>
              ))}
            </div>
          )}
        </div>
      </div>
      {legend && view === 'chart' && !empty && <ChartLegend items={legend} className="px-5 pb-1 sm:px-6" />}
      <div className={cn('flex-1 px-3 pt-2 pb-4 sm:px-4', bodyClassName)}>
        {empty ? (
          empty
        ) : view === 'chart' ? (
          <div style={{ height }}>{children}</div>
        ) : (
          <DataTable columns={table.columns} rows={table.rows} maxHeight={height + 40} />
        )}
      </div>
    </Card>
  );
}

export function DataTable({ columns, rows, maxHeight, className }) {
  return (
    <div className={cn('scrollbar-thin overflow-auto rounded-xl border', className)} style={{ maxHeight }}>
      <table className="w-full text-sm">
        <thead className="bg-muted/60 sticky top-0">
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col" className={cn('text-muted-foreground px-3 py-2 text-xs font-semibold whitespace-nowrap', c.align === 'right' ? 'text-right' : 'text-left')}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.id ?? i} className="border-t">
              {columns.map((c) => (
                <td key={c.key} className={cn('px-3 py-2 whitespace-nowrap', c.align === 'right' && 'tabular text-right')}>
                  {c.format ? c.format(r[c.key], r) : r[c.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
