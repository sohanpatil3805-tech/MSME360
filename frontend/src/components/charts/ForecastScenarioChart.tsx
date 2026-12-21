import {
  Area,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatCurrencyCompact, formatCurrencyFull } from '../../utils/currency';

export interface ForecastScenarioPoint {
  date: string;
  historicalBalance?: number | null;
  forecastBalance?: number | null;
  uncertaintyRange?: [number, number] | null;
  scenarioBalance?: number | null;
}

interface ForecastScenarioChartProps {
  data: ForecastScenarioPoint[];
  currency?: string;
  scenarioLabel?: string;
}

export function ForecastScenarioChart({
  data,
  currency = 'INR',
  scenarioLabel = 'Simulated Scenario',
}: ForecastScenarioChartProps) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <ComposedChart data={data} margin={{ top: 8, right: 12, left: 4, bottom: 4 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
        <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#475569' }} />
        <YAxis
          tickFormatter={(v) => formatCurrencyCompact(v, currency)}
          tick={{ fontSize: 11, fill: '#475569' }}
          width={72}
        />
        <Tooltip
          formatter={(value, name) => {
            if (Array.isArray(value)) {
              return [
                `${formatCurrencyFull(value[0], currency)} – ${formatCurrencyFull(value[1], currency)}`,
                'Uncertainty Band',
              ];
            }
            return [formatCurrencyFull(Number(value), currency), String(name)];
          }}
          contentStyle={{ fontSize: '12px', borderRadius: '8px', borderColor: '#dde3ea' }}
        />
        <Legend wrapperStyle={{ fontSize: '12px' }} />
        <ReferenceLine
          y={0}
          stroke="#b91c1c"
          strokeDasharray="4 4"
          label={{ value: 'Zero Cash', position: 'insideTopRight', fill: '#b91c1c', fontSize: 10 }}
        />
        <Area
          type="monotone"
          dataKey="uncertaintyRange"
          name="Forecast Uncertainty"
          stroke="none"
          fill="#0f5f73"
          fillOpacity={0.12}
        />
        <Line
          type="monotone"
          dataKey="historicalBalance"
          name="Historical Cash"
          stroke="#0f172a"
          strokeWidth={2}
          dot={false}
        />
        <Line
          type="monotone"
          dataKey="forecastBalance"
          name="Baseline Forecast"
          stroke="#0f5f73"
          strokeWidth={2}
          strokeDasharray="5 4"
          dot={false}
        />
        <Line
          type="monotone"
          dataKey="scenarioBalance"
          name={scenarioLabel}
          stroke="#15803d"
          strokeWidth={2}
          dot={false}
        />
      </ComposedChart>
    </ResponsiveContainer>
  );
}
