import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ExpenseBreakdownPoint } from '../../features/dashboard/adapters';
import { formatCurrencyCompact, formatCurrencyFull } from '../../utils/currency';
import { formatEnumLabel } from '../../utils/format';

const CATEGORY_COLORS = [
  '#0f5f73',
  '#b45309',
  '#0f766e',
  '#1d4ed8',
  '#7c3aed',
  '#b91c1c',
  '#64748b',
];

interface ExpenseBreakdownChartProps {
  data: ExpenseBreakdownPoint[];
  currency?: string;
}

export function ExpenseBreakdownChart({ data, currency = 'INR' }: ExpenseBreakdownChartProps) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} layout="vertical" margin={{ top: 8, right: 20, left: 8, bottom: 4 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
        <XAxis
          type="number"
          tickFormatter={(v) => formatCurrencyCompact(v, currency)}
          tick={{ fontSize: 11, fill: '#475569' }}
        />
        <YAxis
          type="category"
          dataKey="category"
          tickFormatter={formatEnumLabel}
          width={118}
          tick={{ fontSize: 11, fill: '#334155' }}
        />
        <Tooltip
          content={({ active, payload }) => {
            if (!active || !payload?.length) return null;
            const row = payload[0].payload as ExpenseBreakdownPoint;
            return (
              <div className="rounded-lg border border-border bg-surface px-3 py-2 text-xs shadow-sm">
                <p className="font-semibold text-ink">{formatEnumLabel(row.category)}</p>
                <p className="mt-1 text-ink-muted">
                  Amount:{' '}
                  <span className="font-semibold text-ink tabular-nums">
                    {formatCurrencyFull(row.amount, currency)}
                  </span>
                </p>
                <p className="text-ink-subtle">
                  {row.sharePercent}% of expenses · {row.count}{' '}
                  {row.count === 1 ? 'record' : 'records'}
                </p>
              </div>
            );
          }}
        />
        <Bar dataKey="amount" name="Expenses" radius={[0, 4, 4, 0]} maxBarSize={24}>
          {data.map((entry, idx) => (
            <Cell
              key={entry.category}
              fill={CATEGORY_COLORS[idx % CATEGORY_COLORS.length]}
            />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
