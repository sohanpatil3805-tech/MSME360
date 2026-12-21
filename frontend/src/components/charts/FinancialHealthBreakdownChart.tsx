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

export interface HealthDimensionScore {
  dimension: string;
  score: number;
}

interface FinancialHealthBreakdownChartProps {
  data: HealthDimensionScore[];
}

export function FinancialHealthBreakdownChart({ data }: FinancialHealthBreakdownChartProps) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, left: 16, bottom: 4 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
        <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11, fill: '#475569' }} />
        <YAxis type="category" dataKey="dimension" tick={{ fontSize: 11, fill: '#0f172a' }} width={120} />
        <Tooltip
          formatter={(value) => [`${value} / 100`, 'Score']}
          contentStyle={{ fontSize: '12px', borderRadius: '8px', borderColor: '#dde3ea' }}
        />
        <Bar dataKey="score" radius={[0, 4, 4, 0]} maxBarSize={22}>
          {data.map((entry) => (
            <Cell
              key={entry.dimension}
              fill={entry.score >= 70 ? '#15803d' : entry.score >= 45 ? '#b45309' : '#b91c1c'}
            />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
