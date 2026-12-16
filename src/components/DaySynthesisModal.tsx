import { Check, Clock, Compass, Link2, Trophy, X } from 'lucide-react';
import { CLUSTER_FIELDS, DIAS, INP } from '../constants/catalogs';
import type {
  DailyClusterFieldKey,
  DailyClusters,
  DiaNombre,
  FechaDiaInfo,
  SchedulesByDate,
} from '../types/sop';
import { obtenerHorasVaciasDeFecha, parseIsoDate } from '../utils/dates';
import { contarCamposDiariosCluster, resolveClusterForDate } from '../utils/metrics';

interface DaySynthesisModalProps {
  targetIso: string;
  onChangeTargetIso: (iso: string) => void;
  hoyRealInfo: { isoDate: string; etiquetaCorta: string };
  mananaRealInfo: { isoDate: string; etiquetaCorta: string };
  fechasSemanaActiva: Record<DiaNombre, FechaDiaInfo>;
  dailyClusters: DailyClusters;
  schedulesByDate: SchedulesByDate;
  anioBase: number;
  onSetCampoCluster: (isoDate: string, key: DailyClusterFieldKey, valor: string) => void;
  onToggleLogroConseguido: (isoDate: string) => void;
  onNavigateToHour: (dateObj: Date, hora: number) => void;
  onSyncWithDayFocus?: (isoDate: string, text: string) => void;
  onClose: () => void;
}

export function DaySynthesisModal({
  targetIso,
  onChangeTargetIso,
  hoyRealInfo,
  mananaRealInfo,
  fechasSemanaActiva,
  dailyClusters,
  schedulesByDate,
  anioBase,
  onSetCampoCluster,
  onToggleLogroConseguido,
  onNavigateToHour,
  onSyncWithDayFocus,
  onClose,
}: DaySynthesisModalProps) {
  const activeIso = targetIso || hoyRealInfo.isoDate;
  const clusterActual = resolveClusterForDate(dailyClusters, activeIso);
  const logroConseguido = Boolean(clusterActual.logroConseguido);
  const dailyStats = contarCamposDiariosCluster(clusterActual);
  const mananaStats = contarCamposDiariosCluster(
    resolveClusterForDate(dailyClusters, mananaRealInfo.isoDate)
  );

  const esHoyActivo = activeIso === hoyRealInfo.isoDate;
  const esMananaActivo = activeIso === mananaRealInfo.isoDate;

  const dateObjTarget = parseIsoDate(activeIso);
  const { info: infoTarget, horasVacias: hvTarget } = obtenerHorasVaciasDeFecha(
    dateObjTarget,
    schedulesByDate,
    anioBase
  );

  const grupoSintesis = CLUSTER_FIELDS.filter((x) => x.group === 'sintesis');
  const temaActual = (clusterActual.tema || '').trim();

  return (
    <div
      className="fixed inset-0 z-[106] flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-3 sm:p-5 overflow-y-auto"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="day-synthesis-title"
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-4 sm:p-5 space-y-4 animate-zoom-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Encabezado */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/70 border border-indigo-200 dark:border-indigo-800/80 flex items-center justify-center shrink-0">
              <Compass className="w-4 h-4 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2
                  id="day-synthesis-title"
                  className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100"
                >
                  Síntesis y Dirección del Día
                </h2>
                <span className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800/70 px-2 py-0.5 rounded-md tabular-nums">
                  {dailyStats.llenos}/{dailyStats.total}
                </span>
              </div>
              <p className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 mt-0.5 truncate">
                {infoTarget.etiquetaCompleta}
                {esHoyActivo ? ' · Hoy' : esMananaActivo ? ' · Mañana' : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            aria-label="Cerrar síntesis del día"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Selector rápido de día */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onChangeTargetIso(hoyRealInfo.isoDate)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                esHoyActivo
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
              }`}
            >
              Hoy ({hoyRealInfo.etiquetaCorta})
            </button>
            <button
              type="button"
              onClick={() => onChangeTargetIso(mananaRealInfo.isoDate)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                esMananaActivo
                  ? 'bg-purple-600 text-white border-purple-600'
                  : 'bg-purple-50 dark:bg-purple-950/50 text-purple-800 dark:text-purple-300 border-purple-200 dark:border-purple-800/70 hover:bg-purple-100 dark:hover:bg-purple-900/50'
              }`}
            >
              Mañana ({mananaRealInfo.etiquetaCorta}) · {mananaStats.llenos}/{mananaStats.total}
            </button>
            <input
              type="date"
              aria-label="Seleccionar fecha para síntesis del día"
              value={activeIso}
              onChange={(e) => e.target.value && onChangeTargetIso(e.target.value)}
              className="border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 text-xs font-semibold bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {DIAS.map((dName) => {
              const fDia = fechasSemanaActiva[dName];
              const clusterDia = resolveClusterForDate(dailyClusters, fDia.isoDate);
              const stDia = contarCamposDiariosCluster(clusterDia);
              const logroOkDia = Boolean(clusterDia.logroConseguido);
              const active = fDia.isoDate === activeIso;
              const esHoyStrip = fDia.isoDate === hoyRealInfo.isoDate;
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
                  {logroOkDia && (
                    <Check
                      className={`w-3 h-3 shrink-0 ${active ? 'text-emerald-300' : 'text-emerald-600 dark:text-emerald-400'}`}
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Estado de horas vacías del día */}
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
              onClick={() => {
                onNavigateToHour(dateObjTarget, hvTarget[0]);
                onClose();
              }}
              className="bg-rose-600 hover:bg-rose-700 text-white font-semibold text-[11px] px-3 py-1.5 rounded-lg shrink-0 cursor-pointer"
            >
              Rellenar {String(hvTarget[0]).padStart(2, '0')}:00
            </button>
          )}
        </div>

        {/* Campos editables de Síntesis y Dirección del Día */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {grupoSintesis.map((fl) => {
            const isLogro = fl.key === 'logro';
            return (
              <div
                key={fl.key}
                className={`border rounded-xl p-3 transition-colors ${
                  isLogro && logroConseguido
                    ? 'bg-emerald-50/70 dark:bg-emerald-950/35 border-emerald-300 dark:border-emerald-800/80'
                    : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700/80'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor={`synthesis-field-${fl.key}`}
                    className="text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    {fl.label}
                  </label>
                  {isLogro && (
                    <button
                      type="button"
                      aria-pressed={logroConseguido}
                      title={
                        logroConseguido
                          ? `Logro conseguido en ${infoTarget.etiquetaCorta} (clic para desmarcar)`
                          : `Marcar logro de ${infoTarget.etiquetaCorta} como conseguido`
                      }
                      aria-label={
                        logroConseguido
                          ? `Desmarcar logro del día (${infoTarget.etiquetaCorta}) conseguido`
                          : `Marcar logro del día (${infoTarget.etiquetaCorta}) como conseguido`
                      }
                      onClick={() => onToggleLogroConseguido(activeIso)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 border transition-colors cursor-pointer shrink-0 ${
                        logroConseguido
                          ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600'
                          : 'bg-white dark:bg-slate-900 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-emerald-300 dark:hover:border-emerald-700'
                      }`}
                    >
                      {logroConseguido ? (
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <Trophy className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
                      )}
                      <span>{logroConseguido ? 'Conseguido' : 'Marcar conseguido'}</span>
                    </button>
                  )}
                </div>
                <input
                  id={`synthesis-field-${fl.key}`}
                  type="text"
                  className={INP}
                  placeholder={fl.placeholder}
                  value={clusterActual[fl.key] || ''}
                  onChange={(e) => onSetCampoCluster(activeIso, fl.key, e.target.value)}
                />
              </div>
            );
          })}
        </div>

        {/* Pie con acciones rápidas */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          {onSyncWithDayFocus && temaActual ? (
            <button
              type="button"
              onClick={() => onSyncWithDayFocus(activeIso, temaActual)}
              className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
              Usar Tema como Enfoque del Día
            </button>
          ) : (
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Guarda manualmente o al cerrar la página.
            </span>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
          >
            Listo
          </button>
        </div>
      </div>
    </div>
  );
}
