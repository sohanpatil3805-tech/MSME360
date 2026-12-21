import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatCurrencyCompact, formatCurrencyFull } from '../../utils/currency';

export interface CustomerExposurePoint {
  customerId: string;
  customerName: string;
  outstandingReceivables: number;
  totalBilled: number;
}

interface CustomerExposureChartProps {
  data: CustomerExposurePoint[];
  currency?: string;
  onSelectCustomer?: (customerId: string) => void;
}

export function CustomerExposureChart({
  data,
  currency = 'INR',
  onSelectCustomer,
}: CustomerExposureChartProps) {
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
          dataKey="customerName"
          tick={{ fontSize: 11, fill: '#0f172a' }}
          width={140}
        />
        <Tooltip
          content={({ active, payload }) => {
            if (!active || !payload?.length) return null;
            const row = payload[0]?.payload as CustomerExposurePoint | undefined;
            if (!row) return null;
            return (
              <div className="rounded-lg border border-border bg-surface px-3 py-2 text-xs shadow-md">
                <p className="font-semibold text-ink">{row.customerName}</p>
                <p className="mt-1 text-brand">
                  Outstanding Exposure: {formatCurrencyFull(row.outstandingReceivables, currency)}
                </p>
                <p className="text-ink-muted">
                  Total Billed: {formatCurrencyFull(row.totalBilled, currency)}
                </p>
              </div>
            );
          }}
        />
        <Bar
          dataKey="outstandingReceivables"
          name="Outstanding Exposure"
          fill="#0f5f73"
          radius={[0, 4, 4, 0]}
          maxBarSize={24}
          className={onSelectCustomer ? 'cursor-pointer' : undefined}
          onClick={(entry) => {
            const payload = entry as unknown as CustomerExposurePoint;
            if (onSelectCustomer && payload?.customerId) {
              onSelectCustomer(payload.customerId);
            }
          }}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}
