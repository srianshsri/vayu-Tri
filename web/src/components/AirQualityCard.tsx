import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Flame,
  ShieldAlert,
  Skull,
} from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useVayuStore } from '../store/useVayuStore';
import type { AqiCategory } from '../types';

const CATEGORY_STYLE: Record<
  AqiCategory,
  { badge: string; text: string; ring: string; bar: string }
> = {
  Good: {
    badge: 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 ring-emerald-500/40',
    text: 'text-emerald-500',
    ring: 'stroke-emerald-500',
    bar: '#10b981',
  },
  Satisfactory: {
    badge: 'bg-teal-500/20 text-teal-700 dark:text-teal-300 ring-teal-500/40',
    text: 'text-teal-400',
    ring: 'stroke-teal-400',
    bar: '#2dd4bf',
  },
  Moderate: {
    badge: 'bg-amber-500/20 text-amber-700 dark:text-amber-300 ring-amber-500/40',
    text: 'text-amber-400',
    ring: 'stroke-amber-400',
    bar: '#fbbf24',
  },
  Poor: {
    badge: 'bg-orange-500/20 text-orange-700 dark:text-orange-300 ring-orange-500/40',
    text: 'text-orange-400',
    ring: 'stroke-orange-400',
    bar: '#fb923c',
  },
  'Very Poor': {
    badge: 'bg-red-500/20 text-red-700 dark:text-red-300 ring-red-500/40',
    text: 'text-red-400',
    ring: 'stroke-red-500',
    bar: '#ef4444',
  },
  Severe: {
    badge: 'bg-rose-700/25 text-rose-700 dark:text-rose-300 ring-rose-500/50',
    text: 'text-rose-500',
    ring: 'stroke-rose-500',
    bar: '#f43f5e',
  },
};

function CategoryIcon({ category }: { category: AqiCategory }) {
  switch (category) {
    case 'Good':
    case 'Satisfactory':
      return <CheckCircle2 className="h-4 w-4" aria-hidden="true" />;
    case 'Moderate':
      return <AlertCircle className="h-4 w-4" aria-hidden="true" />;
    case 'Poor':
      return <ShieldAlert className="h-4 w-4" aria-hidden="true" />;
    case 'Very Poor':
      return <Flame className="h-4 w-4" aria-hidden="true" />;
    case 'Severe':
      return <Skull className="h-4 w-4" aria-hidden="true" />;
  }
}

function PmGauge({
  label,
  value,
  max,
  accentClass,
}: {
  label: string;
  value: number;
  max: number;
  accentClass: string;
}) {
  const pct = Math.min(100, Math.max(0, (value / max) * 100));
  const radius = 36;
  const circumference = Math.PI * radius;
  const dashOffset = circumference * (1 - pct / 100);

  return (
    <div className="flex flex-col items-center rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
      <svg
        viewBox="0 0 96 56"
        className="h-16 w-28"
        role="img"
        aria-label={`${label} gauge: ${value} micrograms per cubic meter`}
      >
        <path
          d="M 12 48 A 36 36 0 0 1 84 48"
          fill="none"
          strokeWidth="8"
          strokeLinecap="round"
          className="stroke-slate-200 dark:stroke-slate-800"
        />
        <path
          d="M 12 48 A 36 36 0 0 1 84 48"
          fill="none"
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          className={`${accentClass} transition-all duration-500`}
        />
      </svg>
      <div className="-mt-3 text-center">
        <div className="text-xl font-bold tabular-nums text-slate-900 dark:text-white">
          {value.toFixed(0)}
          <span className="ml-1 text-xs font-normal text-slate-500 dark:text-slate-400">
            µg/m³
          </span>
        </div>
        <div className="text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400">
          {label}
        </div>
      </div>
    </div>
  );
}

export function AirQualityCard() {
  const status = useVayuStore((s) => s.status);
  const chartHistory = useVayuStore((s) => s.chartHistory);

  const aqi = status?.readings.aqi ?? 0;
  const category = status?.readings.aqiCategory ?? 'Good';
  const pm25 = status?.readings.pm25 ?? 0;
  const pm10 = status?.readings.pm10 ?? 0;
  const style = CATEGORY_STYLE[category];

  return (
    <section
      aria-labelledby="aqi-heading"
      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Activity className="h-5 w-5 text-teal-500" aria-hidden="true" />
          <h2 id="aqi-heading" className="text-sm font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
            Live Air Quality (CPCB)
          </h2>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ring-1 ${style.badge}`}
        >
          <CategoryIcon category={category} />
          {category}
        </span>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            India AQI
          </span>
          <span
            data-testid="aqi-value"
            className={`mt-1 text-5xl font-black tabular-nums tracking-tight ${style.text}`}
          >
            {aqi}
          </span>
          <span className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            Max(PM2.5, PM10)
          </span>
        </div>

        <PmGauge
          label="PM2.5"
          value={pm25}
          max={250}
          accentClass="stroke-cyan-500"
        />
        <PmGauge
          label="PM10"
          value={pm10}
          max={430}
          accentClass="stroke-amber-500"
        />
      </div>

      <div className="mt-4">
        <div className="mb-2 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>Rolling 5-Minute Particulate Trend</span>
          <span>µg/m³</span>
        </div>
        <div className="h-44 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartHistory} margin={{ top: 5, right: 8, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.35} />
              <XAxis
                dataKey="timeLabel"
                tick={{ fontSize: 10, fill: '#94a3b8' }}
                minTickGap={25}
              />
              <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0f172a',
                  borderColor: '#334155',
                  borderRadius: '0.5rem',
                  fontSize: '12px',
                  color: '#f8fafc',
                }}
              />
              <Legend wrapperStyle={{ fontSize: '11px' }} />
              <Line
                type="monotone"
                dataKey="pm25"
                name="PM2.5"
                stroke="#06b6d4"
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="pm10"
                name="PM10"
                stroke="#f59e0b"
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    </section>
  );
}
