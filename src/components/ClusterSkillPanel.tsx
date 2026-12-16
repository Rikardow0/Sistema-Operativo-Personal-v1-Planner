import { useEffect, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { CARD, CLUSTER_FIELDS, INP, MESES } from '../constants/catalogs';
import type { DailyClusterEntry, DailyClusters } from '../types/sop';
import {
  contarCamposMensualesCluster,
  getClusterMonthKey,
  resolveClusterMonthlyValues,
} from '../utils/metrics';

interface ClusterSkillPanelProps {
  /** Mes inicial sugerido en formato YYYY-MM o YYYY-MM-DD */
  defaultMonthIso?: string;
  /** Mes real actual (YYYY-MM) para ofrecer acceso rápido "Mes actual" */
  currentMonthKey?: string;
  dailyClusters: DailyClusters;
  onSetCampoCluster: (monthKey: string, key: keyof DailyClusterEntry, valor: string) => void;
}

export function formatClusterMonthLabel(monthKey: string): string {
  const parts = monthKey.split('-');
  if (parts.length !== 2) return monthKey;
  const year = Number(parts[0]);
  const monthIdx = Number(parts[1]) - 1;
  if (!Number.isFinite(year) || monthIdx < 0 || monthIdx > 11) return monthKey;
  return `${MESES[monthIdx]} ${year}`;
}

export function shiftClusterMonthKey(monthKey: string, delta: number): string {
  const parts = monthKey.split('-');
  if (parts.length !== 2) return monthKey;
  const year = Number(parts[0]);
  const monthIdx = Number(parts[1]) - 1;
  if (!Number.isFinite(year) || !Number.isFinite(monthIdx)) return monthKey;
  const d = new Date(year, monthIdx + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function getLocalCurrentMonthKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function ClusterSkillPanel({
  defaultMonthIso,
  currentMonthKey,
  dailyClusters,
  onSetCampoCluster,
}: ClusterSkillPanelProps) {
  const fallbackMonthKey = currentMonthKey
    ? getClusterMonthKey(currentMonthKey)
    : getLocalCurrentMonthKey();
  const initialMonthKey = defaultMonthIso ? getClusterMonthKey(defaultMonthIso) : fallbackMonthKey;
  const [selectedMonthKey, setSelectedMonthKey] = useState<string>(initialMonthKey);

  useEffect(() => {
    if (defaultMonthIso) {
      setSelectedMonthKey(getClusterMonthKey(defaultMonthIso));
    }
  }, [defaultMonthIso]);

  const grupoAudioLectura = CLUSTER_FIELDS.filter((x) => x.group === 'audio_lectura');
  const grupoVisualTecnico = CLUSTER_FIELDS.filter((x) => x.group === 'visual_tecnico');

  const monthlyValues = resolveClusterMonthlyValues(dailyClusters, selectedMonthKey);
  const monthlyStats = contarCamposMensualesCluster(monthlyValues);
  const selectedMonthLabel = formatClusterMonthLabel(selectedMonthKey);
  const currentMonthLabel = formatClusterMonthLabel(fallbackMonthKey);
  const viewingDifferentMonth = selectedMonthKey !== fallbackMonthKey;

  return (
    <section className={`${CARD} space-y-4`} aria-label="Clúster Mensual">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-cyan-50 dark:bg-cyan-950/60 border border-cyan-200 dark:border-cyan-800/70 flex items-center justify-center shrink-0">
            <Calendar className="w-4 h-4 text-cyan-700 dark:text-cyan-400" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Clúster Mensual
              </h3>
              <span className="text-[11px] font-semibold text-cyan-800 dark:text-cyan-300 bg-cyan-50 dark:bg-cyan-950/60 border border-cyan-200 dark:border-cyan-800/70 px-2 py-0.5 rounded-md tabular-nums">
                {monthlyStats.llenos}/{monthlyStats.total}
              </span>
            </div>
            <p className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 mt-0.5">
              {selectedMonthLabel}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedMonthKey((prev) => shiftClusterMonthKey(prev, -1))}
            title="Mes anterior"
            aria-label="Mes anterior del clúster"
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <input
            type="month"
            aria-label="Seleccionar mes del clúster"
            value={selectedMonthKey}
            onChange={(e) => e.target.value && setSelectedMonthKey(e.target.value)}
            className="border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-semibold bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200"
          />
          <button
            type="button"
            onClick={() => setSelectedMonthKey((prev) => shiftClusterMonthKey(prev, 1))}
            title="Mes siguiente"
            aria-label="Mes siguiente del clúster"
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 cursor-pointer"
          >
            <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          {viewingDifferentMonth && (
            <button
              type="button"
              onClick={() => setSelectedMonthKey(fallbackMonthKey)}
              className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer whitespace-nowrap"
            >
              {currentMonthLabel}
            </button>
          )}
        </div>
      </div>

      <div className="space-y-4">
        <div className="space-y-2">
          <h4 className="text-xs font-bold text-cyan-700 dark:text-cyan-400">
            Inputs de Audio, Lectura y Cápsulas
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {grupoAudioLectura.map((fl) => (
              <label
                key={fl.key}
                className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 rounded-xl p-2.5 block"
              >
                <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                  {fl.label}
                </span>
                <input
                  type="text"
                  className={INP}
                  placeholder={fl.placeholder}
                  value={monthlyValues[fl.key] || ''}
                  onChange={(e) => onSetCampoCluster(selectedMonthKey, fl.key, e.target.value)}
                />
              </label>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <h4 className="text-xs font-bold text-purple-700 dark:text-purple-400">
            Inputs Visuales, Cursos y Marco Teórico
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {grupoVisualTecnico.map((fl) => (
              <label
                key={fl.key}
                className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 rounded-xl p-2.5 block"
              >
                <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                  {fl.label}
                </span>
                <input
                  type="text"
                  className={INP}
                  placeholder={fl.placeholder}
                  value={monthlyValues[fl.key] || ''}
                  onChange={(e) => onSetCampoCluster(selectedMonthKey, fl.key, e.target.value)}
                />
              </label>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
