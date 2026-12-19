import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  type ChartOptions,
  Filler,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  Tooltip,
} from 'chart.js';
import { Bar, Doughnut, Line } from 'react-chartjs-2';

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  ArcElement,
  Filler,
  Tooltip,
  Legend
);

const GRID_COLOR = 'rgba(63, 63, 70, 0.45)';
const TICK_COLOR = '#a1a1aa';

export function LatencyLineChart({
  labels,
  values,
  p95Ms,
  label = 'Latency (ms)',
  heightClass = 'h-56',
}: {
  labels: string[];
  values: number[];
  p95Ms?: number;
  label?: string;
  heightClass?: string;
}) {
  const data = {
    labels,
    datasets: [
      {
        label,
        data: values,
        borderColor: '#818cf8',
        backgroundColor: 'rgba(99, 102, 241, 0.16)',
        borderWidth: 2,
        fill: true,
        tension: 0.28,
        pointRadius: values.length > 60 ? 1.5 : 3,
        pointHoverRadius: 5,
        pointBackgroundColor: values.map((v) =>
          p95Ms !== undefined && v > p95Ms ? '#f59e0b' : '#818cf8'
        ),
      },
      ...(p95Ms !== undefined
        ? [
            {
              label: `p95 (${p95Ms} ms)`,
              data: labels.map(() => p95Ms),
              borderColor: 'rgba(245, 158, 11, 0.7)',
              borderDash: [5, 5],
              borderWidth: 1.5,
              pointRadius: 0,
              fill: false,
            },
          ]
        : []),
    ],
  };

  const options: ChartOptions<'line'> = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: {
        display: true,
        labels: { color: TICK_COLOR, boxWidth: 10, font: { size: 11 } },
      },
      tooltip: {
        backgroundColor: '#09090b',
        borderColor: '#27272a',
        borderWidth: 1,
      },
    },
    scales: {
      x: {
        grid: { color: GRID_COLOR },
        ticks: { color: TICK_COLOR, maxTicksLimit: 12, font: { size: 10 } },
      },
      y: {
        beginAtZero: true,
        grid: { color: GRID_COLOR },
        ticks: {
          color: TICK_COLOR,
          font: { size: 10 },
          callback: (v) => `${v} ms`,
        },
      },
    },
  };

  return (
    <div className={heightClass}>
      <Line data={data} options={options} />
    </div>
  );
}

export function BarMetricChart({
  labels,
  datasets,
  unit = '',
  heightClass = 'h-56',
}: {
  labels: string[];
  datasets: Array<{
    label: string;
    data: number[];
    backgroundColor: string | string[];
  }>;
  unit?: string;
  heightClass?: string;
}) {
  const options: ChartOptions<'bar'> = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        display: datasets.length > 1,
        labels: { color: TICK_COLOR, boxWidth: 10, font: { size: 11 } },
      },
      tooltip: {
        backgroundColor: '#09090b',
        borderColor: '#27272a',
        borderWidth: 1,
      },
    },
    scales: {
      x: {
        grid: { display: false },
        ticks: { color: TICK_COLOR, font: { size: 10 } },
      },
      y: {
        beginAtZero: true,
        grid: { color: GRID_COLOR },
        ticks: {
          color: TICK_COLOR,
          font: { size: 10 },
          callback: (v) => (unit ? `${v} ${unit}` : String(v)),
        },
      },
    },
  };

  return (
    <div className={heightClass}>
      <Bar data={{ labels, datasets }} options={options} />
    </div>
  );
}

export function StatusDoughnutChart({
  statusCounts,
  heightClass = 'h-52',
}: {
  statusCounts: Record<string, number>;
  heightClass?: string;
}) {
  const entries = Object.entries(statusCounts);
  const colors = entries.map(([code]) => {
    const n = Number(code);
    if (n >= 200 && n < 300) return '#10b981';
    if (n >= 300 && n < 400) return '#38bdf8';
    if (n >= 400 && n < 500) return '#f59e0b';
    return '#f43f5e';
  });

  const data = {
    labels: entries.map(([code]) => `HTTP ${code}`),
    datasets: [
      {
        data: entries.map(([, count]) => count),
        backgroundColor: colors,
        borderColor: '#09090b',
        borderWidth: 2,
      },
    ],
  };

  const options: ChartOptions<'doughnut'> = {
    responsive: true,
    maintainAspectRatio: false,
    cutout: '62%',
    plugins: {
      legend: {
        position: 'right',
        labels: { color: TICK_COLOR, boxWidth: 10, font: { size: 11 } },
      },
      tooltip: {
        backgroundColor: '#09090b',
        borderColor: '#27272a',
        borderWidth: 1,
      },
    },
  };

  return (
    <div className={heightClass}>
      <Doughnut data={data} options={options} />
    </div>
  );
}
