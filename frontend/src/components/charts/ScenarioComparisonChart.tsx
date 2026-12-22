import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatCurrencyCompact, formatCurrencyFull } from '../../utils/currency';

export interface ScenarioComparisonPoint {
  period: string;
  baseline: number;
  scenario?: number;
}

interface ScenarioComparisonChartProps {
  data: ScenarioComparisonPoint[];
  currency?: string;
  showScenario: boolean;
}

/** Baseline is dashed and the scenario solid, so they can be told apart without colour. */
export function ScenarioComparisonChart({
  data,
  currency = 'INR',
  showScenario,
}: ScenarioComparisonChartProps) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data} margin={{ top: 8, right: 12, left: 4, bottom: 4 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
        <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#475569' }} />
        <YAxis
          tickFormatter={(v) => formatCurrencyCompact(v, currency)}
          tick={{ fontSize: 11, fill: '#475569' }}
          width={80}
        />
        <Tooltip
          formatter={(value, name) => [formatCurrencyFull(Number(value), currency), name]}
          contentStyle={{ fontSize: '12px', borderRadius: '8px', borderColor: '#dde3ea' }}
        />
        <Legend wrapperStyle={{ fontSize: '12px' }} />
        <ReferenceLine y={0} stroke="#94a3b8" />
        <Line
          type="linear"
          dataKey="baseline"
          name="Baseline forecast"
          stroke="#0f5f73"
          strokeWidth={2}
          strokeDasharray="5 4"
          dot={{ r: 3, strokeDasharray: '' }}
        />
        {showScenario && (
          <Line
            type="linear"
            dataKey="scenario"
            name="Your scenario"
            stroke="#b45309"
            strokeWidth={2}
            dot={{ r: 4 }}
          />
        )}
      </LineChart>
    </ResponsiveContainer>
  );
}
