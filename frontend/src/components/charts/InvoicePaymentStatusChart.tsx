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

export interface InvoiceStatusBucket {
  status: string;
  label: string;
  count: number;
  amount: number;
  color: string;
}

interface InvoicePaymentStatusChartProps {
  data: InvoiceStatusBucket[];
  currency?: string;
}

export function InvoicePaymentStatusChart({
  data,
  currency = 'INR',
}: InvoicePaymentStatusChartProps) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 8, right: 12, left: 4, bottom: 4 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
        <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#475569' }} />
        <YAxis
          tickFormatter={(v) => formatCurrencyCompact(v, currency)}
          tick={{ fontSize: 11, fill: '#475569' }}
          width={72}
        />
        <Tooltip
          formatter={(value, _name, item) => [
            `${formatCurrencyFull(Number(value), currency)} (${item.payload.count} invoices)`,
            item.payload.label,
          ]}
          contentStyle={{ fontSize: '12px', borderRadius: '8px', borderColor: '#dde3ea' }}
        />
        <Bar dataKey="amount" name="Invoice Value" radius={[4, 4, 0, 0]} maxBarSize={44}>
          {data.map((entry) => (
            <Cell key={entry.status} fill={entry.color} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
