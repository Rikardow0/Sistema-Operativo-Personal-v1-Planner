import { useEffect, useMemo, useRef } from 'react';
import {
  ArcElement,
  BarController,
  BarElement,
  CategoryScale,
  Chart,
  DoughnutController,
  Filler,
  Legend,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Tooltip,
} from 'chart.js';
import { DIAS } from '../constants/catalogs';
import type { Categoria } from '../types/sop';
import type { WeekComplianceMetrics, WeeklyAnalysisData } from '../utils/metrics';

Chart.register(
  ArcElement,
  BarController,
  BarElement,
  CategoryScale,
  DoughnutController,
  Filler,
  Legend,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Tooltip
);

export function ComplianceLineChart({ metrics }: { metrics: WeekComplianceMetrics }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart | null>(null);

  useEffect(() => {
    if (chartRef.current) {
      chartRef.current.destroy();
      chartRef.current = null;
    }
    if (ref.current && metrics?.porDia) {
      chartRef.current = new Chart(ref.current, {
        type: 'line',
        data: {
          labels: DIAS.map((d) => d.slice(0, 3)),
          datasets: [
            {
              label: '% Tablero 24h',
              data: DIAS.map((d) => metrics.porDia[d]?.pct24h || 0),
              borderColor: '#06b6d4',
              backgroundColor: 'rgba(6,182,212,0.12)',
              fill: true,
              tension: 0.3,
            },
            {
              label: '% Objetivos Diarios (X)',
              data: DIAS.map((d) => metrics.porDia[d]?.pctObjetivos || 0),
              borderColor: '#7c3aed',
              backgroundColor: 'rgba(124,58,237,0.12)',
              fill: true,
              tension: 0.3,
            },
            {
              label: 'Meta Óptima 80%',
              data: DIAS.map(() => 80),
              borderColor: '#059669',
              borderDash: [6, 4],
              pointRadius: 0,
              fill: false,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: { y: { beginAtZero: true, max: 100 } },
          plugins: {
            legend: {
              position: 'bottom',
              labels: { boxWidth: 10, font: { size: 11, weight: 'bold' } },
            },
          },
        },
      });
    }
    return () => {
      if (chartRef.current) {
        chartRef.current.destroy();
        chartRef.current = null;
      }
    };
  }, [metrics]);

  return (
    <div className="chart-card">
      <div className="flex justify-between mb-2">
        <h4 className="text-xs font-bold text-emerald-700">4. Cumplimiento Dual % (Meta 80%)</h4>
      </div>
      <div className="chart-canvas-wrap">
        <canvas ref={ref} aria-label="Gráfica de cumplimiento dual semanal" />
      </div>
    </div>
  );
}

interface AnalyticsChartsPanelProps {
  analysisData: WeeklyAnalysisData;
  categorias: Record<string, Categoria>;
}

export function AnalyticsChartsPanel({ analysisData, categorias }: AnalyticsChartsPanelProps) {
  const doughnutRef = useRef<HTMLCanvasElement | null>(null);
  const barRef = useRef<HTMLCanvasElement | null>(null);
  const curveRef = useRef<HTMLCanvasElement | null>(null);
  const dChart = useRef<Chart | null>(null);
  const bChart = useRef<Chart | null>(null);
  const cChart = useRef<Chart | null>(null);

  const activeCategories = useMemo(
    () =>
      Object.keys(categorias).filter(
        (c) =>
          c !== 'Sin Asignar' &&
          ((analysisData.currentByCat[c] || 0) > 0 || (analysisData.prevByCat[c] || 0) > 0)
      ),
    [categorias, analysisData]
  );

  useEffect(() => {
    if (dChart.current) {
      dChart.current.destroy();
      dChart.current = null;
    }
    if (bChart.current) {
      bChart.current.destroy();
      bChart.current = null;
    }
    if (cChart.current) {
      cChart.current.destroy();
      cChart.current = null;
    }
    if (analysisData.totalCurrentHours <= 0 && analysisData.totalPrevHours <= 0) return;
    if (activeCategories.length === 0) return;

    const labels = activeCategories.map((c) => categorias[c]?.shortLabel || c);
    const currData = activeCategories.map((c) =>
      Number(((analysisData.currentByCat[c] || 0) / 60).toFixed(2))
    );
    const prevData = activeCategories.map((c) =>
      Number(((analysisData.prevByCat[c] || 0) / 60).toFixed(2))
    );
    const colors = activeCategories.map((c) => categorias[c]?.color || '#4f46e5');

    if (doughnutRef.current) {
      dChart.current = new Chart(doughnutRef.current, {
        type: 'doughnut',
        data: {
          labels,
          datasets: [{ data: currData, backgroundColor: colors, borderWidth: 2, borderColor: '#fff' }],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { position: 'bottom', labels: { boxWidth: 11, font: { size: 10, weight: 'bold' } } },
          },
        },
      });
    }

    if (barRef.current) {
      const ds = activeCategories.map((cat) => ({
        label: categorias[cat]?.shortLabel || cat,
        data: analysisData.breakdownBuckets.map((b) =>
          Number(((b.byCat[cat] || 0) / 60).toFixed(2))
        ),
        backgroundColor: categorias[cat]?.color || '#4f46e5',
        borderRadius: 4,
      }));
      bChart.current = new Chart(barRef.current, {
        type: 'bar',
        data: { labels: analysisData.breakdownBuckets.map((b) => b.label), datasets: ds },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: { x: { stacked: true }, y: { stacked: true } },
          plugins: {
            legend: { position: 'bottom', labels: { boxWidth: 10, font: { size: 10, weight: 'bold' } } },
          },
        },
      });
    }

    if (curveRef.current) {
      cChart.current = new Chart(curveRef.current, {
        type: 'line',
        data: {
          labels,
          datasets: [
            {
              label: 'Semana Actual',
              data: currData,
              borderColor: '#4f46e5',
              backgroundColor: 'rgba(79,70,229,0.16)',
              fill: true,
              tension: 0.35,
            },
            {
              label: 'Semana Anterior',
              data: prevData,
              borderColor: '#94a3b8',
              backgroundColor: 'rgba(148,163,184,0.1)',
              borderDash: [5, 5],
              fill: true,
              tension: 0.35,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: { y: { beginAtZero: true } },
          plugins: {
            legend: { position: 'bottom', labels: { boxWidth: 11, font: { size: 10, weight: 'bold' } } },
          },
        },
      });
    }

    return () => {
      if (dChart.current) dChart.current.destroy();
      if (bChart.current) bChart.current.destroy();
      if (cChart.current) cChart.current.destroy();
    };
  }, [analysisData, activeCategories, categorias]);

  if (analysisData.totalCurrentHours <= 0 && analysisData.totalPrevHours <= 0) {
    return (
      <div className="bg-slate-50 border border-dashed border-slate-300 rounded-2xl p-6 text-center text-xs font-semibold text-slate-600">
        Aún no hay horas registradas en este periodo. Carga la Plantilla S.O.P. o asigna bloques en tu Agenda para ver las gráficas.
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      <div className="chart-card">
        <h4 className="text-xs font-bold text-slate-700 mb-2">1. Distribución por Canon (%)</h4>
        <div className="chart-canvas-wrap">
          <canvas ref={doughnutRef} aria-label="Gráfica de distribución porcentual" />
        </div>
      </div>
      <div className="chart-card">
        <h4 className="text-xs font-bold text-slate-700 mb-2">2. Horas Apiladas por Día</h4>
        <div className="chart-canvas-wrap">
          <canvas ref={barRef} aria-label="Gráfica de horas apiladas" />
        </div>
      </div>
      <div className="chart-card">
        <h4 className="text-xs font-bold text-slate-700 mb-2">3. Comparativa vs. Semana Anterior</h4>
        <div className="chart-canvas-wrap">
          <canvas ref={curveRef} aria-label="Gráfica comparativa contra semana anterior" />
        </div>
      </div>
    </div>
  );
}
