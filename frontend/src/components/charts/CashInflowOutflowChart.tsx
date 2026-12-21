import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatCurrencyCompact, formatCurrencyFull } from '../../utils/currency';

export interface CashInflowOutflowPoint {
  period: string;
  inflow: number;
  outflow: number;
  netCashFlow: number;
}

interface CashInflowOutflowChartProps {
  data: CashInflowOutflowPoint[];
  currency?: string;
}

export function CashInflowOutflowChart({ data, currency = 'INR' }: CashInflowOutflowChartProps) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 8, right: 12, left: 4, bottom: 4 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
        <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#475569' }} />
        <YAxis
          tickFormatter={(v) => formatCurrencyCompact(v, currency)}
          tick={{ fontSize: 11, fill: '#475569' }}
          width={72}
        />
        <Tooltip
          content={({ active, payload, label }) => {
            if (!active || !payload?.length) return null;
            const row = payload[0]?.payload as CashInflowOutflowPoint | undefined;
            if (!row) return null;
            return (
              <div className="rounded-lg border border-border bg-surface px-3 py-2 text-xs shadow-md">
                <p className="font-semibold text-ink">{label}</p>
                <p className="mt-1 text-positive">
                  Inflow: {formatCurrencyFull(row.inflow, currency)}
                </p>
                <p className="text-danger">Outflow: {formatCurrencyFull(row.outflow, currency)}</p>
                <p className="mt-1 border-t border-border pt-1 font-semibold text-ink">
                  Net Cash Flow: {formatCurrencyFull(row.netCashFlow, currency)}
                </p>
              </div>
            );
          }}
        />
        <Legend wrapperStyle={{ fontSize: '12px' }} />
        <Bar dataKey="inflow" name="Cash Inflow" fill="#15803d" radius={[4, 4, 0, 0]} maxBarSize={28} />
        <Bar dataKey="outflow" name="Cash Outflow" fill="#b91c1c" radius={[4, 4, 0, 0]} maxBarSize={28} />
      </BarChart>
    </ResponsiveContainer>
  );
}
