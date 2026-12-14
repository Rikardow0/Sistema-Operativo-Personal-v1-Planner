import { useEffect, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, Clock } from 'lucide-react';
import { CARD, CLUSTER_FIELDS, DIAS, INP, MESES } from '../constants/catalogs';
import type {
  DailyClusterEntry,
  DailyClusters,
  DiaNombre,
  FechaDiaInfo,
  SchedulesByDate,
} from '../types/sop';
import { obtenerHorasVaciasDeFecha, parseIsoDate } from '../utils/dates';
import {
  contarCamposDiariosCluster,
  contarCamposMensualesCluster,
  getClusterMonthKey,
  resolveClusterForDate,
  resolveClusterMonthlyValues,
} from '../utils/metrics';

interface ClusterSkillPanelProps {
  targetIso: string;
  onChangeTargetIso: (iso: string) => void;
  fechaDiaActivo: FechaDiaInfo;
  hoyRealInfo?: { isoDate: string; etiquetaCorta: string };
  fechasSemanaActiva: Record<DiaNombre, FechaDiaInfo>;
  datosManana: {
    info: { isoDate: string; etiquetaCorta: string };
    clusterStats: {
      llenos: number;
      total: number;
      faltantes: string[];
      completo: boolean;
      dailyLlenos: number;
      dailyTotal: number;
      monthlyLlenos: number;
      monthlyTotal: number;
    };
  };
  dailyClusters: DailyClusters;
  schedulesByDate: SchedulesByDate;
  anioBase: number;
  onSetCampoCluster: (isoOrMonth: string, key: keyof DailyClusterEntry, valor: string) => void;
  onNavigateToHour: (dateObj: Date, hora: number) => void;
  onSyncWithDayFocus?: (isoDate: string, text: string) => void;
}

function formatMonthLabel(monthKey: string): string {
  const parts = monthKey.split('-');
  if (parts.length !== 2) return monthKey;
  const year = Number(parts[0]);
  const monthIdx = Number(parts[1]) - 1;
  if (!Number.isFinite(year) || monthIdx < 0 || monthIdx > 11) return monthKey;
  return `${MESES[monthIdx]} ${year}`;
}

function shiftMonthKey(monthKey: string, delta: number): string {
  const parts = monthKey.split('-');
  if (parts.length !== 2) return monthKey;
  const year = Number(parts[0]);
  const monthIdx = Number(parts[1]) - 1;
  if (!Number.isFinite(year) || !Number.isFinite(monthIdx)) return monthKey;
  const d = new Date(year, monthIdx + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function ClusterSkillPanel({
  targetIso,
  onChangeTargetIso,
  fechaDiaActivo,
  hoyRealInfo,
  fechasSemanaActiva,
  datosManana,
  dailyClusters,
  schedulesByDate,
  anioBase,
  onSetCampoCluster,
  onNavigateToHour,
}: ClusterSkillPanelProps) {
  const hoyIso = hoyRealInfo?.isoDate || fechaDiaActivo.isoDate;
  const hoyEtiquetaCorta = hoyRealInfo?.etiquetaCorta || fechaDiaActivo.etiquetaCorta;
  const activeIso = targetIso || hoyIso;
  const activeMonthKey = getClusterMonthKey(activeIso);
  const [selectedMonthKey, setSelectedMonthKey] = useState<string>(activeMonthKey);

  useEffect(() => {
    setSelectedMonthKey(activeMonthKey);
  }, [activeMonthKey]);

  const clusterActual = resolveClusterForDate(dailyClusters, activeIso);
  const dailyStats = contarCamposDiariosCluster(clusterActual);
  const esManana = activeIso === datosManana.info.isoDate;
  const esHoyActivo = activeIso === hoyIso;
  const mostrarDiaSeleccionado =
    fechaDiaActivo.isoDate !== hoyIso && fechaDiaActivo.isoDate !== datosManana.info.isoDate;
  const esDiaSeleccionado = activeIso === fechaDiaActivo.isoDate;

  const dateObjTarget = parseIsoDate(activeIso);
  const { info: infoTarget, horasVacias: hvTarget } = obtenerHorasVaciasDeFecha(
    dateObjTarget,
    schedulesByDate,
    anioBase
  );

  const grupoSintesis = CLUSTER_FIELDS.filter((x) => x.group === 'sintesis');
  const grupoAudioLectura = CLUSTER_FIELDS.filter((x) => x.group === 'audio_lectura');
  const grupoVisualTecnico = CLUSTER_FIELDS.filter((x) => x.group === 'visual_tecnico');

  const monthlyValues = resolveClusterMonthlyValues(
    dailyClusters,
    selectedMonthKey,
    selectedMonthKey === activeMonthKey ? activeIso : undefined
  );
  const monthlyStats = contarCamposMensualesCluster(monthlyValues);
  const activeMonthLabel = formatMonthLabel(activeMonthKey);
  const viewingDifferentMonth = selectedMonthKey !== activeMonthKey;

  return (
    <section className={`${CARD} space-y-4`} aria-label="Clúster de habilidad">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
        <div>
          <p className="text-xs font-semibold text-purple-700 dark:text-purple-400">
            Clúster de Habilidad ·{' '}
            <span className="tabular-nums">
              Día {dailyStats.llenos}/{dailyStats.total} · Mes {monthlyStats.llenos}/{monthlyStats.total}
            </span>
          </p>
          <h3 className="text-sm font-bold text-indigo-600 dark:text-indigo-400 mt-0.5">
            {infoTarget.etiquetaCompleta}
          </h3>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => onChangeTargetIso(hoyIso)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
              esHoyActivo
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
            }`}
          >
            Hoy ({hoyEtiquetaCorta})
          </button>
          <button
            type="button"
            onClick={() => onChangeTargetIso(datosManana.info.isoDate)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
              esManana
                ? 'bg-purple-600 text-white border-purple-600'
                : 'bg-purple-50 dark:bg-purple-950/50 text-purple-800 dark:text-purple-300 border-purple-200 dark:border-purple-800/70 hover:bg-purple-100 dark:hover:bg-purple-900/50'
            }`}
          >
            Mañana ({datosManana.info.etiquetaCorta}) · {datosManana.clusterStats.dailyLlenos}/
            {datosManana.clusterStats.dailyTotal}
          </button>
          {mostrarDiaSeleccionado && (
            <button
              type="button"
              onClick={() => onChangeTargetIso(fechaDiaActivo.isoDate)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                esDiaSeleccionado
                  ? 'bg-cyan-600 text-white border-cyan-600'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              Día ({fechaDiaActivo.etiquetaCorta})
            </button>
          )}
          <input
            type="date"
            aria-label="Fecha del clúster de habilidad"
            value={activeIso}
            onChange={(e) => e.target.value && onChangeTargetIso(e.target.value)}
            className="border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 text-xs font-semibold bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200"
          />
        </div>
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {DIAS.map((dName) => {
          const fDia = fechasSemanaActiva[dName];
          const stDia = contarCamposDiariosCluster(resolveClusterForDate(dailyClusters, fDia.isoDate));
          const active = fDia.isoDate === activeIso;
          const esHoyStrip = fDia.isoDate === hoyIso;
          return (
            <button
              key={dName}
              type="button"
              onClick={() => onChangeTargetIso(fDia.isoDate)}
              className={`shrink-0 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors flex items-center gap-1.5 cursor-pointer ${
                active
                  ? 'bg-slate-900 dark:bg-indigo-600 text-white border-slate-900 dark:border-indigo-500'
                  : esHoyStrip
                    ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-300 dark:border-indigo-700 hover:bg-indigo-100 dark:hover:bg-indigo-900/60'
                    : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              <span>
                {fDia.diaNombre.slice(0, 3)} {fDia.diaNumero}
                {esHoyStrip ? ' · Hoy' : ''}
              </span>
              <span className="font-mono-num text-[10px] opacity-80">
                {stDia.llenos}/{stDia.total}
              </span>
            </button>
          );
        })}
      </div>

      <div
        className={`rounded-xl p-3 border text-xs flex flex-wrap items-center justify-between gap-2 ${
          hvTarget.length > 0
            ? 'bg-rose-50/70 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900/70 text-rose-900 dark:text-rose-200'
            : 'bg-emerald-50/70 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900/70 text-emerald-900 dark:text-emerald-200'
        }`}
      >
        <div className="font-semibold flex items-center gap-2">
          <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>
            {hvTarget.length === 0
              ? `No tienes horas vacías en ${infoTarget.etiquetaCorta}.`
              : `Tienes ${hvTarget.length} hora(s) vacía(s) en ${infoTarget.etiquetaCorta}: ${hvTarget
                  .map((h) => `${String(h).padStart(2, '0')}:00`)
                  .join(', ')}`}
          </span>
        </div>
        {hvTarget.length > 0 && (
          <button
            type="button"
            onClick={() => onNavigateToHour(dateObjTarget, hvTarget[0])}
            className="bg-rose-600 hover:bg-rose-700 text-white font-semibold text-[11px] px-3 py-1.5 rounded-lg shrink-0 cursor-pointer"
          >
            Rellenar {String(hvTarget[0]).padStart(2, '0')}:00
          </button>
        )}
      </div>

      {/* Punto 1: Diario */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-bold text-indigo-700 dark:text-indigo-400">
            1. Síntesis y Dirección del Día
          </h4>
          <span className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800/70 px-2 py-0.5 rounded-md tabular-nums">
            {dailyStats.llenos}/{dailyStats.total}
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {grupoSintesis.map((fl) => (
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
                value={clusterActual[fl.key] || ''}
                onChange={(e) => onSetCampoCluster(activeIso, fl.key, e.target.value)}
              />
            </label>
          ))}
        </div>
      </div>

      {/* Clúster Mensual (7 espacios) */}
      <div className="rounded-xl border border-cyan-200/80 dark:border-cyan-900/60 bg-cyan-50/25 dark:bg-slate-950/50 p-3.5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-cyan-200/70 dark:border-slate-800 pb-2.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
            <Calendar className="w-3.5 h-3.5 text-cyan-700 dark:text-cyan-400 shrink-0" aria-hidden="true" />
            <span>Clúster Mensual</span>
            <span className="text-[11px] font-semibold text-cyan-800 dark:text-cyan-300 bg-white dark:bg-slate-900 border border-cyan-200 dark:border-cyan-800/70 px-1.5 py-0.5 rounded-md tabular-nums">
              {monthlyStats.llenos}/{monthlyStats.total}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedMonthKey((prev) => shiftMonthKey(prev, -1))}
              title="Mes anterior"
              aria-label="Mes anterior del clúster"
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <input
              type="month"
              aria-label="Mes del clúster"
              value={selectedMonthKey}
              onChange={(e) => e.target.value && setSelectedMonthKey(e.target.value)}
              className="border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-semibold bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200"
            />
            <button
              type="button"
              onClick={() => setSelectedMonthKey((prev) => shiftMonthKey(prev, 1))}
              title="Mes siguiente"
              aria-label="Mes siguiente del clúster"
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            {viewingDifferentMonth && (
              <button
                type="button"
                onClick={() => setSelectedMonthKey(activeMonthKey)}
                className="px-2 py-1 rounded-lg text-[11px] font-semibold bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer whitespace-nowrap"
              >
                {activeMonthLabel}
              </button>
            )}
          </div>
        </div>

        <div className="space-y-2">
          <h4 className="text-xs font-bold text-cyan-700 dark:text-cyan-400">
            2. Inputs de Audio, Lectura y Cápsulas
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {grupoAudioLectura.map((fl) => (
              <label
                key={fl.key}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-2.5 block"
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
            3. Inputs Visuales, Cursos y Marco Teórico
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {grupoVisualTecnico.map((fl) => (
              <label
                key={fl.key}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-2.5 block"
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
