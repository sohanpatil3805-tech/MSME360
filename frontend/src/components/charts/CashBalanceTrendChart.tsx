import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatCurrencyCompact, formatCurrencyFull } from '../../utils/currency';

export interface CashBalancePoint {
  date: string;
  closingBalance: number;
}

interface CashBalanceTrendChartProps {
  data: CashBalancePoint[];
  currency?: string;
  valueLabel?: string;
}

export function CashBalanceTrendChart({
  data,
  currency = 'INR',
  valueLabel = 'Closing Balance',
}: CashBalanceTrendChartProps) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={data} margin={{ top: 8, right: 12, left: 4, bottom: 4 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
        <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#475569' }} />
        <YAxis
          tickFormatter={(v) => formatCurrencyCompact(v, currency)}
          tick={{ fontSize: 11, fill: '#475569' }}
          width={84}
        />
        <Tooltip
          formatter={(value) => [formatCurrencyFull(Number(value), currency), valueLabel]}
          contentStyle={{ fontSize: '12px', borderRadius: '8px', borderColor: '#dde3ea' }}
        />
        <ReferenceLine y={0} stroke="#b91c1c" strokeDasharray="4 4" />
        <Area
          type="monotone"
          dataKey="closingBalance"
          name={valueLabel}
          stroke="#0f5f73"
          fill="#0f5f73"
          fillOpacity={0.14}
          strokeWidth={2}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}
