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
import { formatCurrencyCompact, formatCurrencyFull } from '../../utils/currency';

export interface AgeingBucketPoint {
  bucket: string;
  amount: number;
  count: number;
  tone: 'ok' | 'brand' | 'warn' | 'danger';
}

interface ReceivablesAgeingChartProps {
  data: AgeingBucketPoint[];
  currency?: string;
}

const COLORS: Record<AgeingBucketPoint['tone'], string> = {
  ok: '#0f766e',
  brand: '#0f5f73',
  warn: '#b45309',
  danger: '#b91c1c',
};

export function ReceivablesAgeingChart({ data, currency = 'INR' }: ReceivablesAgeingChartProps) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, left: 16, bottom: 4 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
        <XAxis
          type="number"
          tickFormatter={(v) => formatCurrencyCompact(v, currency)}
          tick={{ fontSize: 11, fill: '#475569' }}
        />
        <YAxis
          type="category"
          dataKey="bucket"
          tick={{ fontSize: 11, fill: '#0f172a' }}
          width={106}
        />
        <Tooltip
          formatter={(value, _name, item) => [
            `${formatCurrencyFull(Number(value), currency)} (${item.payload.count} invoices)`,
            'Outstanding',
          ]}
          contentStyle={{ fontSize: '12px', borderRadius: '8px', borderColor: '#dde3ea' }}
        />
        <Bar dataKey="amount" name="Outstanding Receivables" radius={[0, 4, 4, 0]} maxBarSize={26}>
          {data.map((entry) => (
            <Cell key={entry.bucket} fill={COLORS[entry.tone]} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
