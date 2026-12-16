import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CalendarDays,
  Check,
  Clock,
  Copy,
  Download,
  ListChecks,
  Paintbrush,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { BTN, DIAS, INP, MESES, PRIORIDADES, SEL } from '../constants/catalogs';
import type {
  BloqueDia,
  Categoria,
  DiaNombre,
  HistorialBloque,
  MinutesByDateHour,
  Prioridad,
  SchedulesByDate,
} from '../types/sop';
import { getFechasDeSemana } from '../utils/dates';
import {
  cloneWeeklyTemplate,
  countAssignedHoursInFechas,
  countAssignedHoursInWeeklyTemplate,
  extractWeeklyTemplateFromSchedule,
  getDefaultSopWeeklyTemplate,
  getNextWeekTarget,
  type SopTemplateHourRule,
  type SopWeeklyTemplate,
  type WeekTargetSpec,
} from '../utils/sopTemplate';

type TemplateModalTab = 'plantilla7x24' | 'bloques' | 'canones';

const DIA_CORTO: Record<DiaNombre, string> = {
  Lunes: 'Lun',
  Martes: 'Mar',
  Miércoles: 'Mié',
  Jueves: 'Jue',
  Viernes: 'Vie',
  Sábado: 'Sáb',
  Domingo: 'Dom',
};

interface SopTemplateModalProps {
  selectedYear: number;
  selectedMonthIdx: number;
  selectedWeekNum: number;
  initialMode?: 'editor' | 'copyCurrentWeek';
  weeklyTemplate: SopWeeklyTemplate;
  schedulesByDate: SchedulesByDate;
  minutesByDateHour: MinutesByDateHour;
  categorias: Record<string, Categoria>;
  bloquesDia: BloqueDia[];
  historialBloques: HistorialBloque[];
  pendingTasksCount: number;
  onSaveWeeklyTemplate: (nextTemplate: SopWeeklyTemplate, message?: string) => void;
  onApplyWeeklyTemplateToTarget: (
    templateToApply: SopWeeklyTemplate,
    target: WeekTargetSpec,
    opts: { onlyEmpty: boolean; sourceLabel?: string; navigateToTarget?: boolean }
  ) => void;
  onCopyOrMoveWeek: (
    source: WeekTargetSpec,
    target: WeekTargetSpec,
    opts: {
      mode: 'copy' | 'move';
      onlyEmpty: boolean;
      sourceLabel?: string;
      navigateToTarget?: boolean;
    }
  ) => void;
  onDistributeTasks: () => void;
  onGuardarBloqueHorario: (id: string, field: 'horaInicio' | 'horaFin', value: number) => void;
  onUpdateCategoria: (key: string, patch: Partial<Categoria>) => void;
  onDeleteCategoria: (key: string) => void;
  onCreateCategoria: (nombre: string, emoji: string, color: string, meta: number) => void;
  onClose: () => void;
}

export function SopTemplateModal({
  selectedYear,
  selectedMonthIdx,
  selectedWeekNum,
  initialMode = 'editor',
  weeklyTemplate,
  schedulesByDate,
  minutesByDateHour,
  categorias,
  bloquesDia,
  historialBloques,
  pendingTasksCount,
  onSaveWeeklyTemplate,
  onApplyWeeklyTemplateToTarget,
  onCopyOrMoveWeek,
  onDistributeTasks,
  onGuardarBloqueHorario,
  onUpdateCategoria,
  onDeleteCategoria,
  onCreateCategoria,
  onClose,
}: SopTemplateModalProps) {
  const [activeTab, setActiveTab] = useState<TemplateModalTab>('plantilla7x24');
  const [selectedDia, setSelectedDia] = useState<DiaNombre>('Lunes');
  const [draftWeekly, setDraftWeekly] = useState<SopWeeklyTemplate>(() =>
    cloneWeeklyTemplate(weeklyTemplate)
  );
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // Selector "Copiar una semana del mes"
  const [copySourceMonthIdx, setCopySourceMonthIdx] = useState<number>(selectedMonthIdx);
  const [copySourceWeekNum, setCopySourceWeekNum] = useState<number>(selectedWeekNum);

  // Paso de confirmación: pregunta qué semana modificar antes de aplicar cambios
  const nextWeekDefault = useMemo(
    () => getNextWeekTarget(selectedYear, selectedMonthIdx, selectedWeekNum),
    [selectedYear, selectedMonthIdx, selectedWeekNum]
  );
  const currentWeekSpec: WeekTargetSpec = useMemo(
    () => ({ year: selectedYear, monthIdx: selectedMonthIdx, weekNum: selectedWeekNum }),
    [selectedYear, selectedMonthIdx, selectedWeekNum]
  );
  const [pendingApply, setPendingApply] = useState<
    | {
        kind: 'template';
        template: SopWeeklyTemplate;
        sourceLabel: string;
        saveAsDefaultTemplate: boolean;
      }
    | {
        kind: 'weekTransfer';
        source: WeekTargetSpec;
        sourceHours: number;
        sourceLabel: string;
      }
    | null
  >(() => {
    if (initialMode === 'copyCurrentWeek') {
      const currFechas = getFechasDeSemana(selectedYear, selectedMonthIdx, selectedWeekNum);
      return {
        kind: 'weekTransfer',
        source: { year: selectedYear, monthIdx: selectedMonthIdx, weekNum: selectedWeekNum },
        sourceHours: countAssignedHoursInFechas(currFechas, schedulesByDate, minutesByDateHour),
        sourceLabel: `Semana ${selectedWeekNum} · ${MESES[selectedMonthIdx]} ${selectedYear}`,
      };
    }
    return null;
  });
  const [transferMode, setTransferMode] = useState<'copy' | 'move'>('copy');
  const [navigateToTarget, setNavigateToTarget] = useState<boolean>(true);
  const [targetYear, setTargetYear] = useState<number>(nextWeekDefault.year);
  const [targetMonthIdx, setTargetMonthIdx] = useState<number>(nextWeekDefault.monthIdx);
  const [targetWeekNum, setTargetWeekNum] = useState<number>(nextWeekDefault.weekNum);
  const [onlyEmptyApply, setOnlyEmptyApply] = useState(false);

  // Nuevo canon inline
  const [cNombre, setCNombre] = useState('');
  const [cEmoji, setCEmoji] = useState('⭐');
  const [cColor, setCColor] = useState('#4f46e5');
  const [cMeta, setCMeta] = useState(5);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (pendingApply) setPendingApply(null);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, pendingApply]);

  const catKeys = Object.keys(categorias);

  const dayRules = draftWeekly[selectedDia] || [];
  const totalTemplateHours = useMemo(
    () => countAssignedHoursInWeeklyTemplate(draftWeekly),
    [draftWeekly]
  );

  const dayHourCounts = useMemo(() => {
    const counts = {} as Record<DiaNombre, number>;
    for (const d of DIAS) {
      counts[d] = (draftWeekly[d] || []).filter((r) => r.categoria !== 'Sin Asignar').length;
    }
    return counts;
  }, [draftWeekly]);

  // Previsualización de las 5 semanas del mes seleccionado para copiar
  const monthWeeksSummary = useMemo(() => {
    return [1, 2, 3, 4, 5].map((w) => {
      const fechas = getFechasDeSemana(selectedYear, copySourceMonthIdx, w);
      const assigned = countAssignedHoursInFechas(fechas, schedulesByDate, minutesByDateHour);
      return {
        weekNum: w,
        fechas,
        assigned,
        rangeLabel: `${fechas.Lunes.diaNumero} ${fechas.Lunes.mesCorto} – ${fechas.Domingo.diaNumero} ${fechas.Domingo.mesCorto}`,
      };
    });
  }, [selectedYear, copySourceMonthIdx, schedulesByDate, minutesByDateHour]);

  const currentWeekHours = useMemo(() => {
    const fechas = getFechasDeSemana(selectedYear, selectedMonthIdx, selectedWeekNum);
    return countAssignedHoursInFechas(fechas, schedulesByDate, minutesByDateHour);
  }, [selectedYear, selectedMonthIdx, selectedWeekNum, schedulesByDate, minutesByDateHour]);

  const selectedSourceWeekInfo = monthWeeksSummary[copySourceWeekNum - 1] || monthWeeksSummary[0];

  const targetFechasPreview = useMemo(
    () => getFechasDeSemana(targetYear, targetMonthIdx, targetWeekNum),
    [targetYear, targetMonthIdx, targetWeekNum]
  );
  const targetOccupiedHours = useMemo(
    () => countAssignedHoursInFechas(targetFechasPreview, schedulesByDate, minutesByDateHour),
    [targetFechasPreview, schedulesByDate, minutesByDateHour]
  );
  const pendingSourceFechas = useMemo(
    () =>
      pendingApply?.kind === 'weekTransfer'
        ? getFechasDeSemana(
            pendingApply.source.year,
            pendingApply.source.monthIdx,
            pendingApply.source.weekNum
          )
        : null,
    [pendingApply]
  );
  const isSameWeekTransfer = Boolean(
    pendingSourceFechas &&
      pendingSourceFechas.Lunes.isoDate === targetFechasPreview.Lunes.isoDate
  );

  const updateHourRule = (hora: number, patch: Partial<SopTemplateHourRule>) => {
    setDraftWeekly((prev) => ({
      ...prev,
      [selectedDia]: prev[selectedDia].map((r) => (r.hora === hora ? { ...r, ...patch } : r)),
    }));
  };

  const copySelectedDayTo = (targetDays: DiaNombre[], label: string) => {
    setDraftWeekly((prev) => {
      const next = cloneWeeklyTemplate(prev);
      const sourceDay = prev[selectedDia];
      for (const d of targetDays) {
        next[d] = sourceDay.map((r) => ({ ...r }));
      }
      return next;
    });
    setStatusNotice(`Horario de ${selectedDia} copiado a ${label}.`);
  };

  const clearSelectedDay = () => {
    setDraftWeekly((prev) => ({
      ...prev,
      [selectedDia]: prev[selectedDia].map((r) => ({
        ...r,
        categoria: 'Sin Asignar',
        actividad: '',
        prioridad: 'Media',
      })),
    }));
    setStatusNotice(`Se vaciaron las 24 horas de ${selectedDia} en el editor.`);
  };

  const loadWeekIntoEditor = (year: number, monthIdx: number, weekNum: number, label: string) => {
    const fechas = getFechasDeSemana(year, monthIdx, weekNum);
    const extracted = extractWeeklyTemplateFromSchedule(fechas, schedulesByDate);
    setDraftWeekly(extracted);
    const hrs = countAssignedHoursInWeeklyTemplate(extracted);
    setStatusNotice(`${label} cargada en el editor (${hrs}h en los 7 días).`);
  };

  const openApplyPrompt = (opts: {
    template: SopWeeklyTemplate;
    sourceLabel: string;
    saveAsDefaultTemplate: boolean;
  }) => {
    setTargetYear(nextWeekDefault.year);
    setTargetMonthIdx(nextWeekDefault.monthIdx);
    setTargetWeekNum(nextWeekDefault.weekNum);
    setPendingApply({ kind: 'template', ...opts });
  };

  const openWeekTransferPrompt = (source: WeekTargetSpec, sourceHours: number, sourceLabel: string) => {
    const suggestedNext = getNextWeekTarget(source.year, source.monthIdx, source.weekNum);
    setTargetYear(suggestedNext.year);
    setTargetMonthIdx(suggestedNext.monthIdx);
    setTargetWeekNum(suggestedNext.weekNum);
    setTransferMode('copy');
    setPendingApply({ kind: 'weekTransfer', source, sourceHours, sourceLabel });
  };

  const yearOptions = useMemo(() => {
    const set = new Set<number>([
      selectedYear,
      selectedYear + 1,
      nextWeekDefault.year,
      targetYear,
    ]);
    return Array.from(set).sort((a, b) => a - b);
  }, [selectedYear, nextWeekDefault.year, targetYear]);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-[2px] flex items-center justify-center p-2.5 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sop-template-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Encabezado */}
        <div className="bg-slate-900 dark:bg-slate-950 text-white px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 shrink-0 border-b border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 flex items-center justify-center shrink-0">
              <Zap className="w-4 h-4 text-white" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="sop-template-modal-title" className="text-sm font-bold text-white truncate">
                Plantilla Semanal (7 días × 24h)
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                Configura cada día, copia cualquier semana del mes y elige a qué semana aplicarla
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Cerrar configuración de plantilla"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Navegación interna de 3 pestañas */}
        <div className="bg-slate-50 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div
            role="tablist"
            aria-label="Secciones de configuración de plantilla"
            className="flex items-center gap-1 bg-slate-200/70 dark:bg-slate-800 p-1 rounded-xl"
          >
            {(
              [
                ['plantilla7x24', 'Plantilla 7×24', Clock],
                ['bloques', 'Bloques del Día', SlidersHorizontal],
                ['canones', 'Cánones y Metas', Paintbrush],
              ] as Array<[TemplateModalTab, string, typeof Clock]>
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={activeTab === id}
                onClick={() => {
                  setPendingApply(null);
                  setActiveTab(id);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  activeTab === id
                    ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 text-[11px] font-mono-num text-slate-500 dark:text-slate-400">
            <span>
              Total plantilla:{' '}
              <strong className="text-slate-800 dark:text-slate-100">{totalTemplateHours}h / 168h</strong>
            </span>
          </div>
        </div>

        {/* Paso de confirmación explícita: ¿A qué semana aplicar? */}
        {pendingApply ? (
          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 bg-white dark:bg-slate-900">
            <div className="max-w-2xl mx-auto space-y-5">
              <div className="rounded-2xl border border-indigo-200 dark:border-indigo-800/70 bg-indigo-50/70 dark:bg-indigo-950/35 p-4 flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 mt-0.5">
                  <CalendarDays className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="space-y-1 min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {pendingApply.kind === 'weekTransfer'
                      ? 'Copiar o trasladar semana completa'
                      : '¿A qué semana deseas aplicar esta configuración?'}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Origen: <strong className="text-slate-900 dark:text-white">{pendingApply.sourceLabel}</strong> (
                    {pendingApply.kind === 'weekTransfer'
                      ? pendingApply.sourceHours
                      : countAssignedHoursInWeeklyTemplate(pendingApply.template)}{' '}
                    horas asignadas en los 7 días).
                  </p>
                </div>
              </div>

              {pendingApply.kind === 'weekTransfer' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    aria-pressed={transferMode === 'copy'}
                    onClick={() => setTransferMode('copy')}
                    className={`text-left rounded-xl border p-3 transition-all cursor-pointer ${
                      transferMode === 'copy'
                        ? 'border-indigo-500 bg-indigo-50/80 dark:bg-indigo-950/50 ring-1 ring-indigo-500/40'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                  >
                    <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      Copiar a destino (mantener esta semana)
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Duplica todas las horas y minutos sin borrar la semana actual.
                    </div>
                  </button>
                  <button
                    type="button"
                    aria-pressed={transferMode === 'move'}
                    onClick={() => setTransferMode('move')}
                    className={`text-left rounded-xl border p-3 transition-all cursor-pointer ${
                      transferMode === 'move'
                        ? 'border-amber-500 bg-amber-50/80 dark:bg-amber-950/40 ring-1 ring-amber-500/40'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                  >
                    <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      Trasladar (mover y vaciar origen)
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Lleva el horario a la semana destino y limpia la semana origen.
                    </div>
                  </button>
                </div>
              )}

              {/* Accesos rápidos de semana destino */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setTargetYear(nextWeekDefault.year);
                    setTargetMonthIdx(nextWeekDefault.monthIdx);
                    setTargetWeekNum(nextWeekDefault.weekNum);
                  }}
                  className={`text-left rounded-xl border p-3 transition-all cursor-pointer ${
                    targetYear === nextWeekDefault.year &&
                    targetMonthIdx === nextWeekDefault.monthIdx &&
                    targetWeekNum === nextWeekDefault.weekNum
                      ? 'border-indigo-500 bg-indigo-50/80 dark:bg-indigo-950/50 ring-1 ring-indigo-500/40'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 hover:border-slate-300 dark:hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-indigo-700 dark:text-indigo-300">
                      Siguiente semana (Recomendado)
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-indigo-500" aria-hidden="true" />
                  </div>
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 mt-1">
                    Semana {nextWeekDefault.weekNum} · {MESES[nextWeekDefault.monthIdx]} {nextWeekDefault.year}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setTargetYear(selectedYear);
                    setTargetMonthIdx(selectedMonthIdx);
                    setTargetWeekNum(selectedWeekNum);
                  }}
                  className={`text-left rounded-xl border p-3 transition-all cursor-pointer ${
                    targetYear === selectedYear &&
                    targetMonthIdx === selectedMonthIdx &&
                    targetWeekNum === selectedWeekNum
                      ? 'border-indigo-500 bg-indigo-50/80 dark:bg-indigo-950/50 ring-1 ring-indigo-500/40'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 hover:border-slate-300 dark:hover:border-slate-600'
                  }`}
                >
                  <div className="text-xs font-bold text-slate-600 dark:text-slate-300">
                    Semana actual
                  </div>
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 mt-1">
                    Semana {selectedWeekNum} · {MESES[selectedMonthIdx]} {selectedYear}
                  </div>
                </button>
              </div>

              {/* Selector libre de cualquier semana del mes */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 p-4 space-y-3">
                <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  O elige cualquier semana específica del mes:
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label
                      htmlFor="target-apply-year"
                      className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1"
                    >
                      Año
                    </label>
                    <select
                      id="target-apply-year"
                      className={`${SEL} w-full`}
                      value={targetYear}
                      onChange={(e) => setTargetYear(Number(e.target.value))}
                    >
                      {yearOptions.map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="target-apply-month"
                      className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1"
                    >
                      Mes destino
                    </label>
                    <select
                      id="target-apply-month"
                      className={`${SEL} w-full`}
                      value={targetMonthIdx}
                      onChange={(e) => setTargetMonthIdx(Number(e.target.value))}
                    >
                      {MESES.map((m, idx) => (
                        <option key={m} value={idx}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="target-apply-week"
                      className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1"
                    >
                      Semana destino
                    </label>
                    <select
                      id="target-apply-week"
                      className={`${SEL} w-full`}
                      value={targetWeekNum}
                      onChange={(e) => setTargetWeekNum(Number(e.target.value))}
                    >
                      {[1, 2, 3, 4, 5].map((w) => (
                        <option key={w} value={w}>
                          Semana {w}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/80 dark:border-slate-700 text-xs">
                  <span className="text-slate-600 dark:text-slate-300 font-mono-num">
                    Rango:{' '}
                    <strong className="text-slate-900 dark:text-white">
                      {targetFechasPreview.Lunes.etiquetaCorta} – {targetFechasPreview.Domingo.etiquetaCorta}
                    </strong>
                  </span>
                  <span
                    className={`font-mono-num font-semibold ${
                      targetOccupiedHours > 0
                        ? 'text-amber-700 dark:text-amber-300'
                        : 'text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    {targetOccupiedHours > 0
                      ? `${targetOccupiedHours}h ya ocupadas en destino`
                      : 'Semana destino vacía (0h)'}
                  </span>
                </div>
              </div>

              {isSameWeekTransfer && (
                <div className="rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50/80 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-200">
                  La semana destino coincide con las mismas fechas que la semana origen. Elige una semana diferente (por ejemplo, la siguiente semana).
                </div>
              )}

              {pendingApply.kind === 'weekTransfer' && pendingApply.sourceHours === 0 && (
                <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/40 px-3.5 py-2.5 text-xs font-semibold text-amber-800 dark:text-amber-200">
                  La semana origen no tiene horas asignadas todavía. Puedes volver al editor para elegir otra semana o aplicar tu Plantilla 7×24.
                </div>
              )}

              <div className="space-y-2">
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={onlyEmptyApply}
                    onChange={(e) => setOnlyEmptyApply(e.target.checked)}
                    className="rounded border-slate-300 dark:border-slate-600 accent-indigo-600 cursor-pointer"
                  />
                  <span>Respetar horas ya ocupadas en la semana destino (solo rellenar espacios libres)</span>
                </label>
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={navigateToTarget}
                    onChange={(e) => setNavigateToTarget(e.target.checked)}
                    className="rounded border-slate-300 dark:border-slate-600 accent-indigo-600 cursor-pointer"
                  />
                  <span>Ir automáticamente a la semana destino al confirmar</span>
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPendingApply(null)}
                  className="bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 font-semibold text-xs px-4 py-2 rounded-lg cursor-pointer"
                >
                  Volver al editor
                </button>
                <button
                  type="button"
                  disabled={
                    isSameWeekTransfer ||
                    (pendingApply.kind === 'weekTransfer' && pendingApply.sourceHours === 0)
                  }
                  onClick={() => {
                    const target = { year: targetYear, monthIdx: targetMonthIdx, weekNum: targetWeekNum };
                    if (pendingApply.kind === 'weekTransfer') {
                      onCopyOrMoveWeek(pendingApply.source, target, {
                        mode: transferMode,
                        onlyEmpty: onlyEmptyApply,
                        sourceLabel: pendingApply.sourceLabel,
                        navigateToTarget,
                      });
                    } else {
                      if (pendingApply.saveAsDefaultTemplate) {
                        onSaveWeeklyTemplate(pendingApply.template);
                      }
                      onApplyWeeklyTemplateToTarget(pendingApply.template, target, {
                        onlyEmpty: onlyEmptyApply,
                        sourceLabel: pendingApply.sourceLabel,
                        navigateToTarget,
                      });
                    }
                    onClose();
                  }}
                  className="bg-indigo-600 hover:bg-indigo-500 disabled:opacity-45 disabled:cursor-not-allowed text-white font-semibold text-xs px-4 py-2 rounded-lg inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {pendingApply.kind === 'weekTransfer'
                      ? `${transferMode === 'move' ? 'Trasladar' : 'Copiar'} a Sem ${targetWeekNum} · ${MESES[targetMonthIdx]}`
                      : `Confirmar y aplicar a Sem ${targetWeekNum} · ${MESES[targetMonthIdx]}`}
                  </span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* Contenido Principal */}
            <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-4 bg-white dark:bg-slate-900">
              {statusNotice && (
                <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 px-3.5 py-2 text-xs font-medium text-emerald-800 dark:text-emerald-200 flex items-center justify-between gap-2">
                  <span>{statusNotice}</span>
                  <button
                    type="button"
                    onClick={() => setStatusNotice(null)}
                    className="text-emerald-600 dark:text-emerald-300 hover:underline text-[11px] font-semibold cursor-pointer"
                  >
                    Ocultar
                  </button>
                </div>
              )}

              {activeTab === 'plantilla7x24' && (
                <>
                  {/* Panel para copiar cualquier semana del mes o capturar la semana actual */}
                  <div className="bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/80 rounded-xl p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100">
                        <Copy className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                        <span>Copiar una semana del mes (7 días × 24h)</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={currentWeekHours === 0}
                          onClick={() =>
                            openWeekTransferPrompt(
                              currentWeekSpec,
                              currentWeekHours,
                              `Semana ${selectedWeekNum} · ${MESES[selectedMonthIdx]} ${selectedYear}`
                            )
                          }
                          className="bg-indigo-600 hover:bg-indigo-500 disabled:opacity-45 disabled:cursor-not-allowed text-white font-semibold text-xs px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer shadow-xs"
                        >
                          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Copiar / trasladar esta semana ({currentWeekHours}h)</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            loadWeekIntoEditor(
                              selectedYear,
                              selectedMonthIdx,
                              selectedWeekNum,
                              `Semana actual (Sem ${selectedWeekNum} · ${MESES[selectedMonthIdx]})`
                            )
                          }
                          className="bg-white dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/70 font-semibold text-xs px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Capturar en editor</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onDistributeTasks();
                            onClose();
                          }}
                          className="bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 font-semibold text-xs px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                        >
                          <ListChecks className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                          <span>Repartir tareas ({pendingTasksCount})</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDraftWeekly(getDefaultSopWeeklyTemplate());
                            setStatusNotice('Plantilla base 7×24 restaurada en el editor.');
                          }}
                          className="bg-white dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-slate-600 dark:text-slate-300 hover:text-rose-700 dark:hover:text-rose-300 border border-slate-200 dark:border-slate-700 font-semibold text-xs px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                          title="Restaurar horarios predeterminados de fábrica"
                        >
                          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Restaurar base</span>
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200/80 dark:border-slate-700/70">
                      <select
                        aria-label="Mes de origen para copiar semana"
                        className={SEL}
                        value={copySourceMonthIdx}
                        onChange={(e) => setCopySourceMonthIdx(Number(e.target.value))}
                      >
                        {MESES.map((m, idx) => (
                          <option key={m} value={idx}>
                            {m} {selectedYear}
                          </option>
                        ))}
                      </select>

                      <select
                        aria-label="Semana del mes para copiar"
                        className={SEL}
                        value={copySourceWeekNum}
                        onChange={(e) => setCopySourceWeekNum(Number(e.target.value))}
                      >
                        {monthWeeksSummary.map((item) => (
                          <option key={item.weekNum} value={item.weekNum}>
                            Sem {item.weekNum} ({item.rangeLabel}) · {item.assigned}h
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        onClick={() =>
                          loadWeekIntoEditor(
                            selectedYear,
                            copySourceMonthIdx,
                            copySourceWeekNum,
                            `Sem ${copySourceWeekNum} · ${MESES[copySourceMonthIdx]}`
                          )
                        }
                        className="bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-300 dark:border-slate-600 font-semibold text-xs px-3 py-1.5 rounded-lg whitespace-nowrap cursor-pointer"
                      >
                        Cargar en editor
                      </button>

                      <button
                        type="button"
                        disabled={selectedSourceWeekInfo.assigned === 0}
                        onClick={() =>
                          openWeekTransferPrompt(
                            {
                              year: selectedYear,
                              monthIdx: copySourceMonthIdx,
                              weekNum: copySourceWeekNum,
                            },
                            selectedSourceWeekInfo.assigned,
                            `Sem ${copySourceWeekNum} · ${MESES[copySourceMonthIdx]} ${selectedYear}`
                          )
                        }
                        className="bg-indigo-600 hover:bg-indigo-500 disabled:opacity-45 disabled:cursor-not-allowed text-white font-semibold text-xs px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Copiar / trasladar a otra semana…</span>
                      </button>
                    </div>
                  </div>

                  {/* Selector de los 7 días de la semana + utilidades de copiado entre días */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div
                      role="tablist"
                      aria-label="Días de la plantilla semanal"
                      className="flex flex-wrap items-center gap-1 bg-slate-100 dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/80 p-1 rounded-xl"
                    >
                      {DIAS.map((dia) => {
                        const active = selectedDia === dia;
                        return (
                          <button
                            key={dia}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            onClick={() => setSelectedDia(dia)}
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                              active
                                ? 'bg-indigo-600 text-white shadow-xs'
                                : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700/70'
                            }`}
                          >
                            <span>{DIA_CORTO[dia]}</span>
                            <span
                              className={`text-[10px] font-mono-num px-1.5 py-0.5 rounded-md ${
                                active
                                  ? 'bg-indigo-500/80 text-white'
                                  : 'bg-slate-200/80 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {dayHourCounts[dia]}h
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          copySelectedDayTo(
                            ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'],
                            'Lunes–Viernes'
                          )
                        }
                        className="text-[11px] font-semibold px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
                      >
                        Copiar {DIA_CORTO[selectedDia]} a L–V
                      </button>
                      <button
                        type="button"
                        onClick={() => copySelectedDayTo([...DIAS], 'los 7 días')}
                        className="text-[11px] font-semibold px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
                      >
                        Copiar a toda la semana
                      </button>
                      <button
                        type="button"
                        onClick={clearSelectedDay}
                        title={`Vaciar las 24h de ${selectedDia}`}
                        className="text-[11px] font-semibold px-2 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/50 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" aria-hidden="true" />
                        <span>Limpiar {DIA_CORTO[selectedDia]}</span>
                      </button>
                    </div>
                  </div>

                  {/* Tabla editable de las 24 horas del día seleccionado */}
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[600px] text-left text-xs">
                        <thead>
                          <tr className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold border-b border-slate-200 dark:border-slate-700">
                            <th className="py-2 px-2.5 w-16 text-center">Hora</th>
                            <th className="py-2 px-2.5 w-56">Canon / Categoría ({selectedDia})</th>
                            <th className="py-2 px-2.5">Actividad</th>
                            <th className="py-2 px-2.5 w-28">Prioridad</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {dayRules.map((rule) => {
                            const catCfg = categorias[rule.categoria];
                            const isAssigned = rule.categoria !== 'Sin Asignar';
                            return (
                              <tr
                                key={`${selectedDia}-${rule.hora}`}
                                className={
                                  isAssigned
                                    ? 'bg-white dark:bg-slate-900 hover:bg-slate-50/70 dark:hover:bg-slate-800/60'
                                    : 'bg-slate-50/60 dark:bg-slate-950/40'
                                }
                              >
                                <td className="py-1.5 px-2.5 text-center font-mono-num font-bold text-slate-600 dark:text-slate-400">
                                  {String(rule.hora).padStart(2, '0')}:00
                                </td>
                                <td className="py-1.5 px-2">
                                  <div className="flex items-center gap-1.5">
                                    <span
                                      className="w-2.5 h-2.5 rounded-full shrink-0"
                                      style={{ backgroundColor: catCfg?.color || '#94a3b8' }}
                                      aria-hidden="true"
                                    />
                                    <select
                                      aria-label={`Categoría para ${selectedDia} a las ${String(rule.hora).padStart(2, '0')}:00`}
                                      className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs bg-white dark:bg-slate-800 font-medium text-slate-800 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
                                      value={categorias[rule.categoria] ? rule.categoria : 'Sin Asignar'}
                                      onChange={(e) => {
                                        const nextCat = e.target.value;
                                        updateHourRule(rule.hora, {
                                          categoria: nextCat,
                                          actividad:
                                            nextCat === 'Sin Asignar'
                                              ? ''
                                              : rule.actividad || categorias[nextCat]?.shortLabel || '',
                                        });
                                      }}
                                    >
                                      {catKeys.map((ck) => (
                                        <option key={ck} value={ck}>
                                          {categorias[ck].emoji} {categorias[ck].shortLabel}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                </td>
                                <td className="py-1.5 px-2">
                                  <input
                                    type="text"
                                    maxLength={120}
                                    disabled={!isAssigned}
                                    aria-label={`Actividad para ${selectedDia} a las ${String(rule.hora).padStart(2, '0')}:00`}
                                    placeholder={isAssigned ? 'Nombre de actividad…' : 'Bloque libre'}
                                    value={rule.actividad}
                                    onChange={(e) =>
                                      updateHourRule(rule.hora, { actividad: e.target.value })
                                    }
                                    className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1 text-xs bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-indigo-500 disabled:bg-slate-100 dark:disabled:bg-slate-900 disabled:text-slate-400 dark:disabled:text-slate-600"
                                  />
                                </td>
                                <td className="py-1.5 px-2">
                                  <select
                                    disabled={!isAssigned}
                                    aria-label={`Prioridad para ${selectedDia} a las ${String(rule.hora).padStart(2, '0')}:00`}
                                    value={rule.prioridad}
                                    onChange={(e) =>
                                      updateHourRule(rule.hora, {
                                        prioridad: e.target.value as Prioridad,
                                      })
                                    }
                                    className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 disabled:bg-slate-100 dark:disabled:bg-slate-900 disabled:text-slate-400 dark:disabled:text-slate-600"
                                  >
                                    {PRIORIDADES.map((p) => (
                                      <option key={p} value={p}>
                                        {p}
                                      </option>
                                    ))}
                                  </select>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              )}

              {activeTab === 'bloques' && (
                <div className="space-y-3">
                  <p className="text-xs text-slate-600 dark:text-slate-400">Franjas horarias del día.</p>
                  <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl p-4 space-y-2.5">
                    <div className="grid grid-cols-3 gap-2 text-xs font-bold text-slate-500 dark:text-slate-400">
                      <span>Bloque del día</span>
                      <span>Hora inicio (0–23)</span>
                      <span>Hora fin (0–23)</span>
                    </div>
                    {bloquesDia.map((b) => (
                      <div key={b.id} className="grid grid-cols-3 gap-2 items-center text-xs font-semibold">
                        <span className="text-slate-800 dark:text-slate-100">{b.nombre}</span>
                        <input
                          type="number"
                          aria-label={`Hora de inicio de ${b.nombre}`}
                          min={0}
                          max={23}
                          className={`${INP} font-mono-num`}
                          value={b.horaInicio}
                          onChange={(e) =>
                            onGuardarBloqueHorario(b.id, 'horaInicio', Number(e.target.value))
                          }
                        />
                        <input
                          type="number"
                          aria-label={`Hora de fin de ${b.nombre}`}
                          min={0}
                          max={23}
                          className={`${INP} font-mono-num`}
                          value={b.horaFin}
                          onChange={(e) =>
                            onGuardarBloqueHorario(b.id, 'horaFin', Number(e.target.value))
                          }
                        />
                      </div>
                    ))}
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num pt-1">
                      Cambios registrados en historial: {historialBloques.length}
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'canones' && (
                <div className="space-y-4">
                  <p className="text-xs text-slate-600 dark:text-slate-400">Colores, metas semanales y cánones.</p>

                  <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl p-4 space-y-2">
                    {catKeys.map((k) => {
                      const c = categorias[k];
                      return (
                        <div key={k} className="flex items-center gap-2 text-xs font-semibold">
                          <input
                            type="color"
                            aria-label={`Color de ${c.nombre}`}
                            value={c.color}
                            onChange={(e) => onUpdateCategoria(k, { color: e.target.value })}
                            className="w-7 h-7 rounded cursor-pointer border border-slate-200 dark:border-slate-700 shrink-0"
                          />
                          <span className="flex-1 truncate text-slate-800 dark:text-slate-100">{c.nombre}</span>
                          <input
                            type="number"
                            aria-label={`Meta semanal en horas de ${c.nombre}`}
                            className={`${INP} !w-20 font-mono-num`}
                            value={c.meta}
                            onChange={(e) =>
                              onUpdateCategoria(k, { meta: Number(e.target.value) || 0 })
                            }
                          />
                          <span className="text-slate-500 dark:text-slate-400">h/sem</span>
                          {k !== 'Sin Asignar' ? (
                            <button
                              type="button"
                              aria-label={`Eliminar canon ${c.nombre}`}
                              className="text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 font-bold w-6 h-6 rounded flex items-center justify-center cursor-pointer"
                              onClick={() => onDeleteCategoria(k)}
                            >
                              ✕
                            </button>
                          ) : (
                            <span className="w-6 inline-block" aria-hidden="true" />
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!cNombre.trim()) return;
                      onCreateCategoria(cNombre.trim(), cEmoji, cColor, cMeta);
                      setCNombre('');
                    }}
                    className="bg-white dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl p-4 grid grid-cols-2 sm:grid-cols-4 gap-2"
                  >
                    <input
                      aria-label="Nombre del nuevo canon"
                      className={`${INP} sm:col-span-2`}
                      placeholder="Nuevo canon / pincel…"
                      value={cNombre}
                      onChange={(e) => setCNombre(e.target.value)}
                    />
                    <input
                      aria-label="Emoji del nuevo canon"
                      className={INP}
                      placeholder="Emoji"
                      value={cEmoji}
                      onChange={(e) => setCEmoji(e.target.value)}
                    />
                    <div className="flex gap-2">
                      <input
                        type="color"
                        aria-label="Color del nuevo canon"
                        className="w-9 h-8 rounded border border-slate-200 dark:border-slate-700 cursor-pointer shrink-0"
                        value={cColor}
                        onChange={(e) => setCColor(e.target.value)}
                      />
                      <input
                        type="number"
                        aria-label="Meta semanal del nuevo canon"
                        className={`${INP} font-mono-num`}
                        value={cMeta}
                        onChange={(e) => setCMeta(Number(e.target.value))}
                      />
                    </div>
                    <button type="submit" className={`${BTN} col-span-2 sm:col-span-4`}>
                      Crear canon
                    </button>
                  </form>
                </div>
              )}
            </div>

            {/* Pie: guardar sin modificar la semana actual vs elegir semana destino */}
            <div className="bg-slate-50 dark:bg-slate-900/95 border-t border-slate-200 dark:border-slate-800 px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Guardar no modifica tu semana actual hasta que elijas una semana destino.
              </span>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onSaveWeeklyTemplate(
                      draftWeekly,
                      `Plantilla semanal (7×24) guardada para usar en la siguiente semana`
                    );
                    setStatusNotice(
                      'Plantilla semanal (7 días × 24h) guardada. Tu semana actual no fue modificada.'
                    );
                  }}
                  className="bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-300 dark:border-slate-700 font-semibold text-xs px-3.5 py-2 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                  <span>Guardar para siguiente semana</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    openApplyPrompt({
                      template: draftWeekly,
                      sourceLabel: 'Plantilla Semanal 7×24',
                      saveAsDefaultTemplate: true,
                    })
                  }
                  className="bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs px-4 py-2 rounded-lg inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <CalendarDays className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Aplicar a una semana…</span>
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
