import {
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  Bar,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatCurrencyCompact, formatCurrencyFull } from '../../utils/currency';

export interface RevenueExpensePoint {
  period: string;
  revenue: number;
  expenses: number;
}

interface RevenueVsExpensesChartProps {
  data: RevenueExpensePoint[];
  currency?: string;
}

export function RevenueVsExpensesChart({ data, currency = 'INR' }: RevenueVsExpensesChartProps) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <ComposedChart data={data} margin={{ top: 8, right: 12, left: 4, bottom: 4 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
        <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#475569' }} />
        <YAxis
          tickFormatter={(v) => formatCurrencyCompact(v, currency)}
          tick={{ fontSize: 11, fill: '#475569' }}
          width={72}
        />
        <Tooltip
          formatter={(value, name) => [
            formatCurrencyFull(Number(value), currency),
            name === 'revenue' ? 'Revenue' : 'Expenses',
          ]}
          contentStyle={{
            fontSize: '12px',
            borderRadius: '8px',
            borderColor: '#dde3ea',
          }}
        />
        <Legend wrapperStyle={{ fontSize: '12px' }} />
        <Bar dataKey="revenue" name="Revenue" fill="#0f5f73" radius={[4, 4, 0, 0]} maxBarSize={36} />
        <Line
          type="monotone"
          dataKey="expenses"
          name="Expenses"
          stroke="#b45309"
          strokeWidth={2.5}
          dot={{ r: 3.5 }}
          activeDot={{ r: 5 }}
        />
      </ComposedChart>
    </ResponsiveContainer>
  );
}
