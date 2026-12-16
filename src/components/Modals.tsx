import { useMemo } from 'react';
import { Check, Trophy, X } from 'lucide-react';
import { BTN, CLUSTER_FIELDS, DIAS, HORAS, INP, MESES } from '../constants/catalogs';
import type {
  ActiveRangeInfo,
  DailyClusterFieldKey,
  DailyClusters,
  DailyObjective,
  DiaNombre,
  DiaryEntry,
  EnfoquesMatrix,
  FechaDiaInfo,
  PendingRangeDraft,
  SchedulesByDate,
  TaskItem,
} from '../types/sop';
import { getDecenaQuincena, sumarDiasAFechaIso } from '../utils/dates';
import {
  colorPct,
  contarCamposCluster,
  escanearRadarVacios,
  resolveClusterForDayReport,
  type WeekComplianceMetrics,
} from '../utils/metrics';

export function CloseCycleModal({
  onCancel,
  onConfirm,
}: {
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="close-cycle-title"
      className="fixed inset-0 bg-slate-950/70 z-[110] flex items-center justify-center p-4"
    >
      <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-sm w-full p-6 space-y-4 animate-zoom-in border border-slate-200 dark:border-slate-800">
        <h3 id="close-cycle-title" className="text-base font-bold text-slate-900 dark:text-slate-100">
          ¿Cerrar el ciclo actual?
        </h3>
        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          Se descargarán el respaldo .json y el libro Excel de 9 hojas con todo tu ciclo. Después se
          limpiarán los datos locales y volverás a definir un nuevo año base.
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            className="flex-1 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-semibold text-xs py-2.5 rounded-xl cursor-pointer"
            onClick={onCancel}
          >
            Cancelar
          </button>
          <button
            type="button"
            className="flex-1 bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs py-2.5 rounded-xl cursor-pointer"
            onClick={onConfirm}
          >
            Exportar y reiniciar
          </button>
        </div>
      </div>
    </div>
  );
}

export function RangeStartModal({
  draft,
  onChange,
  onCancel,
  onConfirm,
}: {
  draft: PendingRangeDraft;
  onChange: (updater: (prev: PendingRangeDraft) => PendingRangeDraft) => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="range-modal-title"
      className="fixed inset-0 bg-slate-950/75 z-[110] flex items-center justify-center p-4"
    >
      <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4 animate-zoom-in border border-slate-200 dark:border-slate-800">
        <div className="flex items-start justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
          <div>
            <p className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">Programación de Rango de Tiempo</p>
            <h3 id="range-modal-title" className="text-base font-bold text-slate-900 dark:text-slate-100">
              ¿Desde qué fecha inicia el conteo?
            </h3>
          </div>
          <button
            type="button"
            aria-label="Cerrar diálogo de rango"
            onClick={onCancel}
            className="p-1 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl p-3 text-xs space-y-1">
          <div className="font-bold text-slate-900 dark:text-slate-100">{draft.titulo}</div>
          <div className="text-slate-600 dark:text-slate-400">
            {draft.clasificacion} · {draft.canon} · Prioridad {draft.prioridad}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Fecha de Inicio (Día 1)
            <input
              type="date"
              className={`${INP} mt-1`}
              value={draft.fechaInicio}
              onChange={(e) => {
                if (e.target.value) onChange((prev) => ({ ...prev, fechaInicio: e.target.value }));
              }}
            />
          </label>
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Días programados
            <input
              type="number"
              min={1}
              max={3650}
              className={`${INP} mt-1 font-mono-num`}
              value={draft.diasRango}
              onChange={(e) =>
                onChange((prev) => ({ ...prev, diasRango: Math.max(1, Number(e.target.value) || 1) }))
              }
            />
          </label>
        </div>

        <div className="bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-900/70 rounded-xl p-3 text-xs text-indigo-950 dark:text-indigo-200 space-y-1 font-mono-num">
          <div>Conteo: {draft.diasRango} día(s)</div>
          <div>Inicio (Día 1): {draft.fechaInicio}</div>
          <div>Fin (Día {draft.diasRango}): {sumarDiasAFechaIso(draft.fechaInicio, draft.diasRango)}</div>
        </div>

        <div className="space-y-2 text-xs font-medium text-slate-700 dark:text-slate-300">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={draft.repetirCiclo}
              onChange={(e) => onChange((prev) => ({ ...prev, repetirCiclo: e.target.checked }))}
            />
            Reiniciar el conteo en bucle al terminar los {draft.diasRango} días
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={draft.aplicarEnHoraTabla}
              onChange={(e) =>
                onChange((prev) => ({ ...prev, aplicarEnHoraTabla: e.target.checked }))
              }
            />
            Pintar también en una fila horaria de la tabla durante los {draft.diasRango} días
          </label>
          {draft.aplicarEnHoraTabla && (
            <select
              aria-label="Hora de la tabla para el rango"
              className={INP}
              value={draft.horaTabla}
              onChange={(e) => onChange((prev) => ({ ...prev, horaTabla: Number(e.target.value) }))}
            >
              {HORAS.map((h) => (
                <option key={h} value={h}>
                  Hora en tabla: {String(h).padStart(2, '0')}:00
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex gap-2 pt-2">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold text-xs py-2.5 rounded-xl cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs py-2.5 rounded-xl cursor-pointer"
          >
            Confirmar ({draft.diasRango} días)
          </button>
        </div>
      </div>
    </div>
  );
}

export function SundayWizardModal({
  step,
  onChangeStep,
  metrics,
  pendingTasksCount,
  dailyObjectives,
  onToggleObjectiveActive,
  onGoNextWeek,
  onGoBotMatrixTab,
  onApplyTemplate,
  onClonePrevWeek,
  onDistributeTasks,
  onClose,
}: {
  step: number;
  onChangeStep: (s: number) => void;
  metrics: WeekComplianceMetrics;
  pendingTasksCount: number;
  dailyObjectives: DailyObjective[];
  onToggleObjectiveActive: (id: string, activo: boolean) => void;
  onGoNextWeek: () => void;
  onGoBotMatrixTab: (tab: 'enfoques' | 'diarioCfg') => void;
  onApplyTemplate: () => void;
  onClonePrevWeek: () => void;
  onDistributeTasks: () => void;
  onClose: () => void;
}) {
  const pasos = ['Balance', 'Coordenadas', 'Esqueleto 24h', 'Objetivos y tareas'];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="sunday-wizard-title"
      className="fixed inset-0 bg-slate-950/75 z-[110] flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-5 shadow-2xl space-y-4 animate-zoom-in border border-slate-200 dark:border-slate-800">
        <div className="flex items-center justify-between">
          <h3 id="sunday-wizard-title" className="text-base font-bold text-slate-900 dark:text-slate-100">
            Planificación Dominical · Paso {step}/4
          </h3>
          <button
            type="button"
            aria-label="Cerrar asistente dominical"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex gap-1.5">
          {pasos.map((p, i) => (
            <button
              key={p}
              type="button"
              onClick={() => onChangeStep(i + 1)}
              className={`flex-1 text-xs font-semibold py-1.5 rounded-lg cursor-pointer ${
                step === i + 1
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {i + 1}. {p}
            </button>
          ))}
        </div>

        {step === 1 && (
          <div className="space-y-3 text-sm text-slate-700 dark:text-slate-300">
            <div className="grid grid-cols-3 gap-2 text-center">
              {[
                ['24h', metrics.pct24hSemana],
                ['Objetivos', metrics.pctObjetivosSemana],
                ['Índice', metrics.pctGlobalSemana],
              ].map(([tt, p]) => (
                <div key={String(tt)} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 p-3">
                  <div className="text-xs text-slate-500 dark:text-slate-400">{tt}</div>
                  <div className="text-xl font-bold font-mono-num" style={{ color: colorPct(Number(p)) }}>
                    {p}%
                  </div>
                </div>
              ))}
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Tareas sin asignar: <strong className="font-mono-num">{pendingTasksCount}</strong> · Horas
              cumplidas (X): <strong className="font-mono-num">{metrics.totalHorasMarcadasSem}</strong>
            </p>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-2.5">
            <button type="button" onClick={onGoNextWeek} className={`${BTN} w-full py-2.5`}>
              Ir a la semana siguiente
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onGoBotMatrixTab('enfoques')}
                className="bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer"
              >
                Enfoque semanal
              </button>
              <button
                type="button"
                onClick={() => onGoBotMatrixTab('diarioCfg')}
                className="bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer"
              >
                Diario y proyecto
              </button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-2.5">
            <button type="button" onClick={onApplyTemplate} className={`${BTN} w-full py-2.5`}>
              Cargar Plantilla Base S.O.P.
            </button>
            <button
              type="button"
              onClick={onClonePrevWeek}
              className="w-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer"
            >
              Copiar horario completo de la semana anterior
            </button>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-3">
            <div className="max-h-48 overflow-y-auto space-y-1.5">
              {dailyObjectives.map((o) => (
                <label key={o.id} className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={o.activo !== false}
                    onChange={() => onToggleObjectiveActive(o.id, !(o.activo !== false))}
                  />
                  <span className="truncate">{o.nombre}</span>
                </label>
              ))}
            </div>
            <button type="button" onClick={onDistributeTasks} className={`${BTN} w-full py-2.5`}>
              Repartir {pendingTasksCount} tareas pendientes en huecos libres
            </button>
          </div>
        )}

        <div className="flex justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            disabled={step === 1}
            onClick={() => onChangeStep(Math.max(1, step - 1))}
            className="px-4 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-semibold disabled:opacity-40 cursor-pointer"
          >
            Anterior
          </button>
          {step < 4 ? (
            <button type="button" onClick={() => onChangeStep(step + 1)} className={BTN}>
              Siguiente
            </button>
          ) : (
            <button type="button" onClick={onClose} className={BTN}>
              Finalizar
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** Panel de Radar que se calcula de forma PEREZOSA únicamente cuando está montado/abierto. */
export function RadarPanel({
  baseDate,
  schedulesByDate,
  dailyClusters,
  anioBase,
  onClose,
  onJumpToHour,
  onJumpToCluster,
  onJumpToDay,
}: {
  baseDate: Date;
  schedulesByDate: SchedulesByDate;
  dailyClusters: DailyClusters;
  anioBase: number;
  onClose: () => void;
  onJumpToHour: (d: Date, h: number) => void;
  onJumpToCluster: (d: Date, iso: string) => void;
  onJumpToDay: (d: Date, iso: string) => void;
}) {
  const radarEscaneo = useMemo(
    () => escanearRadarVacios(baseDate, schedulesByDate, dailyClusters, anioBase, 1460),
    [baseDate, schedulesByDate, dailyClusters, anioBase]
  );

  return (
    <div
      role="dialog"
      aria-label="Radar de vacíos en calendario"
      className="fixed bottom-36 lg:bottom-24 right-5 z-[96] max-w-md w-[calc(100vw-2.5rem)] bg-slate-950 text-white border border-slate-700 rounded-2xl p-4 shadow-2xl space-y-3 animate-fade-in"
    >
      <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
        <div>
          <p className="text-xs font-semibold text-cyan-400">Radar de Vacíos (Horizonte 4 Años)</p>
          <h4 className="text-sm font-bold">Lo más cercano sin asignar</h4>
        </div>
        <button
          type="button"
          aria-label="Cerrar radar"
          onClick={onClose}
          className="text-slate-400 hover:text-white p-1 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {radarEscaneo.proximoHorarioVacio ? (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 space-y-1.5">
          <div className="flex justify-between items-center text-xs font-semibold text-rose-400">
            <span>Próximo hueco de agenda</span>
            <span>{radarEscaneo.proximoHorarioVacio.etiquetaDistancia}</span>
          </div>
          <div className="text-xs font-bold text-white">
            {radarEscaneo.proximoHorarioVacio.info.etiquetaCompleta} ·{' '}
            <span className="font-mono-num">{radarEscaneo.proximoHorarioVacio.horasVacias.length}h libres</span>
          </div>
          <button
            type="button"
            onClick={() => {
              onJumpToHour(
                radarEscaneo.proximoHorarioVacio!.info.dateObj,
                radarEscaneo.proximoHorarioVacio!.primeraHora ?? 6
              );
              onClose();
            }}
            className="w-full bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs py-1.5 rounded-lg mt-1 cursor-pointer"
          >
            Saltar a {radarEscaneo.proximoHorarioVacio.info.etiquetaCorta} (
            {String(radarEscaneo.proximoHorarioVacio.primeraHora ?? 6).padStart(2, '0')}:00)
          </button>
        </div>
      ) : (
        <div className="bg-emerald-950/60 border border-emerald-700/50 rounded-xl p-3 text-xs text-emerald-200">
          Todo el horizonte de 4 años tiene horas asignadas.
        </div>
      )}

      {radarEscaneo.proximoClusterVacio && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 space-y-1.5">
          <div className="flex justify-between items-center text-xs font-semibold text-purple-300">
            <span>Próximo Clúster incompleto</span>
            <span>{radarEscaneo.proximoClusterVacio.etiquetaDistancia}</span>
          </div>
          <div className="text-xs font-bold text-white">
            {radarEscaneo.proximoClusterVacio.info.etiquetaCompleta} (Día{' '}
            {radarEscaneo.proximoClusterVacio.cStats.dailyLlenos}/
            {radarEscaneo.proximoClusterVacio.cStats.dailyTotal} · Mes{' '}
            {radarEscaneo.proximoClusterVacio.cStats.monthlyLlenos}/
            {radarEscaneo.proximoClusterVacio.cStats.monthlyTotal})
          </div>
          <button
            type="button"
            onClick={() => {
              onJumpToCluster(
                radarEscaneo.proximoClusterVacio!.info.dateObj,
                radarEscaneo.proximoClusterVacio!.info.isoDate
              );
              onClose();
            }}
            className="w-full bg-purple-600 hover:bg-purple-500 text-white font-semibold text-xs py-1.5 rounded-lg mt-1 cursor-pointer"
          >
            Rellenar Clúster de {radarEscaneo.proximoClusterVacio.info.etiquetaCorta}
          </button>
        </div>
      )}

      <div className="space-y-1 max-h-36 overflow-y-auto pr-1">
        <div className="text-xs font-semibold text-slate-400">Próximas fechas detectadas:</div>
        {radarEscaneo.listaHuecos.map((item) => (
          <div
            key={item.info.isoDate}
            className="bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 flex items-center justify-between text-xs"
          >
            <div>
              <span className="font-semibold text-cyan-300">{item.info.etiquetaCorta}</span>
              <span className="text-slate-400 ml-1.5 font-mono-num">
                ({item.horasVacias.length}h · {item.cStats.dailyLlenos}/{item.cStats.dailyTotal} ·{' '}
                {item.cStats.monthlyLlenos}/{item.cStats.monthlyTotal})
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                onJumpToDay(item.info.dateObj, item.info.isoDate);
                onClose();
              }}
              className="bg-slate-800 hover:bg-cyan-600 text-white font-semibold text-xs px-2.5 py-1 rounded cursor-pointer"
            >
              Ir
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export function DayMiniReportModal({
  dia,
  fechasSemanaActiva,
  rangosSemanaActiva,
  getDiarioProyectoDeDia,
  configObjetivoSemana,
  dailyClusters,
  tasks,
  diaryEntries,
  metricasCumplimientoSem,
  selectedPeriodo,
  selectedYear,
  selectedMonthIdx,
  selectedWeekNum,
  currentIsoWeekKey,
  enfoquesMatrix,
  onSelectDia,
  onSetCampoCluster,
  onToggleLogroConseguido,
  onGoRanges,
  onGoTasks,
  onAssignTaskToDay,
  onClose,
}: {
  dia: DiaNombre;
  fechasSemanaActiva: Record<DiaNombre, FechaDiaInfo>;
  rangosSemanaActiva: Record<DiaNombre, ActiveRangeInfo[]>;
  getDiarioProyectoDeDia: (d: DiaNombre) => { diario: string; proyecto: string };
  configObjetivoSemana: string;
  dailyClusters: DailyClusters;
  tasks: TaskItem[];
  diaryEntries: DiaryEntry[];
  metricasCumplimientoSem: WeekComplianceMetrics;
  selectedPeriodo: string;
  selectedYear: string;
  selectedMonthIdx: number;
  selectedWeekNum: number;
  currentIsoWeekKey: string;
  enfoquesMatrix: EnfoquesMatrix;
  onSelectDia: (d: DiaNombre) => void;
  onSetCampoCluster: (iso: string, key: DailyClusterFieldKey, val: string) => void;
  onToggleLogroConseguido: (iso: string) => void;
  onGoRanges: () => void;
  onGoTasks: () => void;
  onAssignTaskToDay: (t: TaskItem, d: DiaNombre) => void;
  onClose: () => void;
}) {
  const fInfo = fechasSemanaActiva[dia];
  const rgsHoy = rangosSemanaActiva[dia] || [];
  const dpHoy = getDiarioProyectoDeDia(dia);
  const cHoy = resolveClusterForDayReport(dailyClusters, fInfo.isoDate);
  const logroConseguido = Boolean(cHoy.logroConseguido);
  const stCluster = contarCamposCluster(cHoy);
  const tareasSinAsignar = tasks.filter((t) => !t.asignada);
  const notasDelDia = diaryEntries.filter((n) => n.fecha === fInfo.isoDate);
  const mcDia = metricasCumplimientoSem.porDia[dia];
  const info1015 = getDecenaQuincena(fInfo);

  const listaEnfoques = [
    ['Periodo', selectedPeriodo, (enfoquesMatrix.periodo || {})[selectedPeriodo]],
    ['Año', selectedYear, (enfoquesMatrix.anio || {})[selectedYear]],
    [
      'Semestre',
      `S${Math.floor(selectedMonthIdx / 6) + 1}`,
      (enfoquesMatrix.semestre || {})[`${selectedYear}-S${Math.floor(selectedMonthIdx / 6) + 1}`],
    ],
    [
      'Trimestre',
      `Q${Math.floor(selectedMonthIdx / 3) + 1}`,
      (enfoquesMatrix.trimestre || {})[`${selectedYear}-T${Math.floor(selectedMonthIdx / 3) + 1}`],
    ],
    ['Mes', MESES[selectedMonthIdx], (enfoquesMatrix.mes || {})[`${selectedYear}-${selectedMonthIdx}`]],
    ['Quincena 15d', info1015.quincenaLabel, (enfoquesMatrix.quincena15 || {})[info1015.quincenaKey]],
    ['Decena 10d', info1015.decenaLabel, (enfoquesMatrix.decena10 || {})[info1015.decenaKey]],
    ['Semana', `Sem ${selectedWeekNum}`, (enfoquesMatrix.semana || {})[currentIsoWeekKey]],
    ['Día', fInfo.etiquetaCorta, (enfoquesMatrix.dia || {})[fInfo.isoDate]],
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="mini-report-title"
      className="fixed inset-0 bg-slate-950/75 z-[105] flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
    >
      <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 shadow-2xl space-y-4 animate-zoom-in border border-slate-200 dark:border-slate-800">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3 sticky top-0 bg-white dark:bg-slate-900 z-10">
          <div>
            <p className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">Mini Informe Operativo del Día</p>
            <h3 id="mini-report-title" className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {fInfo.etiquetaCompleta} ({fInfo.isoDate})
            </h3>
          </div>
          <button
            type="button"
            aria-label="Cerrar mini informe"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {mcDia && (
          <div className="grid grid-cols-3 gap-2 text-center">
            {[
              ['Horario 24h', mcDia.pct24h, `${mcDia.horasCumplidas}/${mcDia.horasAsignadas}h`],
              ['Objetivos X', mcDia.pctObjetivos, `${mcDia.objCumplidos}/${mcDia.objActivos}`],
              ['Índice del día', mcDia.pctCombinado, '50% / 50%'],
            ].map(([tt, p, s]) => (
              <div key={String(tt)} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-2.5">
                <div className="text-xs text-slate-500 dark:text-slate-400">{tt}</div>
                <div className="text-lg font-bold font-mono-num" style={{ color: colorPct(Number(p)) }}>
                  {p}%
                </div>
                <div className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400">{s}</div>
              </div>
            ))}
          </div>
        )}

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
          {DIAS.map((dName) => (
            <button
              key={dName}
              type="button"
              onClick={() => onSelectDia(dName)}
              className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                dName === dia
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              {fechasSemanaActiva[dName].etiquetaCorta}
            </button>
          ))}
        </div>

        <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl p-3.5 space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold text-slate-800 dark:text-slate-100">Rangos de Tiempo Activos ({rgsHoy.length})</h4>
            <button type="button" onClick={onGoRanges} className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer">
              Configurar rangos
            </button>
          </div>
          {rgsHoy.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">Sin rangos activos en esta fecha.</p>
          ) : (
            rgsHoy.map((rg) => (
              <div key={rg.id} data-spy-sensitive="true" className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded-lg p-2.5 text-xs">
                <span
                  className="px-2 py-0.5 rounded text-white font-semibold mr-2"
                  style={{ backgroundColor: rg.color }}
                >
                  {rg.etiquetaConteo}
                </span>
                <strong>[{rg.clasificacion}] {rg.titulo}</strong>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {rg.canon} · {rg.fechaInicio} → {rg.fechaFin} (
                  {rg.diasRestantes === 0 ? 'Último día' : `Quedan ${rg.diasRestantes}d`})
                </div>
              </div>
            ))
          )}
        </div>

        <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl p-3.5 space-y-2">
          <h4 className="text-xs font-bold text-slate-800 dark:text-slate-100">Enfoques Activos</h4>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
            {listaEnfoques.map(([nom, sub, val]) => (
              <div key={String(nom)} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg p-2">
                <div className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                  {nom} ({sub})
                </div>
                <div data-spy-sensitive="true" className={`mt-0.5 ${val ? 'text-slate-800 dark:text-slate-100 font-medium' : 'text-slate-400 dark:text-slate-500 italic'}`}>
                  {val || 'Sin definir'}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl p-3.5 space-y-2">
          <div className="flex flex-wrap justify-between gap-2 text-xs">
            <h4 className="font-bold text-slate-800 dark:text-slate-100">Diario y Proyecto</h4>
            <span data-spy-sensitive="true" className="text-slate-600 dark:text-slate-300 font-medium">
              {dpHoy.diario} · {dpHoy.proyecto}
            </span>
          </div>
          {configObjetivoSemana && <p data-spy-sensitive="true" className="text-xs text-slate-700 dark:text-slate-300">Consigna: {configObjetivoSemana}</p>}
          {notasDelDia.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">Sin notas registradas en esta fecha.</p>
          ) : (
            notasDelDia.map((n) => (
              <div key={n.id} data-spy-sensitive="true" className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg p-2 text-xs text-slate-800 dark:text-slate-100">
                <strong className="text-indigo-700 dark:text-indigo-300 mr-1">[{n.canon}]</strong>
                {n.texto}
              </div>
            ))
          )}
        </div>

        <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-bold text-slate-800 dark:text-slate-100">
              Síntesis ({stCluster.dailyLlenos}/{stCluster.dailyTotal}) y Clúster ({stCluster.monthlyLlenos}/
              {stCluster.monthlyTotal})
            </h4>
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Solo {fInfo.etiquetaCorta}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {CLUSTER_FIELDS.map((fl) => {
              const isLogro = fl.key === 'logro';
              return (
                <div
                  key={fl.key}
                  className={`border rounded-lg p-2 transition-colors ${
                    isLogro && logroConseguido
                      ? 'bg-emerald-50/70 dark:bg-emerald-950/35 border-emerald-300 dark:border-emerald-800/80'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <label
                      htmlFor={`mini-report-field-${fl.key}`}
                      className="text-[11px] font-semibold text-purple-700 dark:text-purple-300 truncate"
                    >
                      {fl.label}
                    </label>
                    {isLogro && (
                      <button
                        type="button"
                        aria-pressed={logroConseguido}
                        aria-label={
                          logroConseguido
                            ? 'Desmarcar logro del día conseguido'
                            : 'Marcar logro del día como conseguido'
                        }
                        onClick={() => onToggleLogroConseguido(fInfo.isoDate)}
                        className={`px-1.5 py-0.5 rounded text-[10px] font-semibold inline-flex items-center gap-1 border transition-colors cursor-pointer shrink-0 ${
                          logroConseguido
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-emerald-400 hover:text-emerald-700 dark:hover:text-emerald-300'
                        }`}
                      >
                        {logroConseguido ? (
                          <Check className="w-3 h-3" aria-hidden="true" />
                        ) : (
                          <Trophy className="w-3 h-3 text-amber-500" aria-hidden="true" />
                        )}
                        <span>{logroConseguido ? 'Conseguido' : 'Logrado'}</span>
                      </button>
                    )}
                  </div>
                  <input
                    id={`mini-report-field-${fl.key}`}
                    type="text"
                    className="w-full text-xs text-slate-800 dark:text-slate-100 bg-transparent border-b border-transparent focus:border-purple-400 focus:outline-none mt-1"
                    placeholder="Sin definir..."
                    value={cHoy[fl.key] || ''}
                    onChange={(e) => onSetCampoCluster(fInfo.isoDate, fl.key, e.target.value)}
                  />
                </div>
              );
            })}
          </div>
        </div>

        <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl p-3.5 space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold text-slate-800 dark:text-slate-100">
              Tareas Pendientes sin Asignar ({tareasSinAsignar.length})
            </h4>
            <button type="button" onClick={onGoTasks} className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer">
              Ir a Tareas
            </button>
          </div>
          {tareasSinAsignar.length === 0 ? (
            <p className="text-xs text-emerald-700 dark:text-emerald-400">No tienes tareas pendientes en la cola.</p>
          ) : (
            tareasSinAsignar.map((t) => (
              <div
                key={t.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded-lg p-2 flex items-center justify-between gap-2 text-xs"
              >
                <span data-spy-sensitive="true">
                  <strong>{t.titulo}</strong> ({t.prioridad} · {t.categoria})
                </span>
                <button
                  type="button"
                  onClick={() => onAssignTaskToDay(t, dia)}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white font-semibold px-2.5 py-1 rounded cursor-pointer"
                >
                  Asignar a {dia}
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
