import { useEffect, useRef, useState } from 'react';
import {
  Backpack,
  Bot,
  Calendar,
  CalendarRange,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Compass,
  Copy,
  Eye,
  Loader2,
  MoreHorizontal,
  Paintbrush,
  RefreshCw,
  Settings,
  Sparkles,
  Zap,
} from 'lucide-react';
import { MESES, PERIODOS_PRESIDENCIALES, SEL } from '../constants/catalogs';
import type { AgendaViewMode, PeriodoId } from '../types/sop';

interface AgendaToolbarProps {
  compact?: boolean;
  showWeekControls?: boolean;
  // Date / period state
  selectedPeriodo: PeriodoId;
  mapaPeriodos: Record<PeriodoId, { label: string }>;
  selectedYear: string;
  aniosDelPeriodoActivo: string[];
  selectedMonthIdx: number;
  selectedWeekNum: number;
  autoSyncHoy: boolean;
  onChangePeriodo: (p: PeriodoId) => void;
  onChangeYear: (y: string) => void;
  onChangeMonth: (m: number) => void;
  onChangeWeek: (w: number) => void;
  onStepWeek: (delta: -1 | 1) => void;
  onGoToday: () => void;
  onToggleAutoSyncHoy: () => void;
  // View mode
  agendaViewMode: AgendaViewMode;
  onChangeAgendaViewMode: (mode: AgendaViewMode) => void;
  // Brush mode
  planBrushActive: boolean;
  planBrushLabel: string;
  planBrushTone: 'default' | 'markX' | 'eraser' | 'cat';
  onTogglePlanBrush: () => void;
  // Habit Bag
  habitBagOpen?: boolean;
  onToggleHabitBag?: () => void;
  // Day Synthesis
  sintesisLlenos: number;
  sintesisTotal: number;
  logroDiaActivoOk: boolean;
  onOpenSynthesis: () => void;
  // Tools popover actions
  gcalConnected: boolean;
  gcalDailyAutoEnabled?: boolean;
  gcalDailySyncing?: boolean;
  onTriggerDailyGcalSync?: () => void;
  gcalWeeklyEnabled?: boolean;
  gcalWeeklyDue?: boolean;
  onOpenGoogleCalendar: () => void;
  onOpenSopTemplate: () => void;
  onCopyCurrentWeek: () => void;
  onOpenAgendaAi: () => void;
  onOpenCoachAgent: () => void;
  onOpenAiSettings: () => void;
  onOpenSundayWizard: () => void;
}

export function AgendaToolbar({
  compact = false,
  showWeekControls = true,
  selectedPeriodo,
  mapaPeriodos,
  selectedYear,
  aniosDelPeriodoActivo,
  selectedMonthIdx,
  selectedWeekNum,
  autoSyncHoy,
  onChangePeriodo,
  onChangeYear,
  onChangeMonth,
  onChangeWeek,
  onStepWeek,
  onGoToday,
  onToggleAutoSyncHoy,
  agendaViewMode,
  onChangeAgendaViewMode,
  planBrushActive,
  planBrushLabel,
  planBrushTone,
  onTogglePlanBrush,
  habitBagOpen = false,
  onToggleHabitBag,
  sintesisLlenos,
  sintesisTotal,
  logroDiaActivoOk,
  onOpenSynthesis,
  gcalConnected,
  gcalDailyAutoEnabled = true,
  gcalDailySyncing = false,
  onTriggerDailyGcalSync,
  gcalWeeklyEnabled = false,
  gcalWeeklyDue = false,
  onOpenGoogleCalendar,
  onOpenSopTemplate,
  onCopyCurrentWeek,
  onOpenAgendaAi,
  onOpenCoachAgent,
  onOpenAiSettings,
  onOpenSundayWizard,
}: AgendaToolbarProps) {
  const [openMenu, setOpenMenu] = useState<'date' | 'tools' | 'classicViews' | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openMenu) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenu]);

  const monthName = MESES[selectedMonthIdx] || 'Mes';
  const currentSemester = Math.floor(selectedMonthIdx / 6) + 1;
  const currentTrimester = Math.floor(selectedMonthIdx / 3) + 1;
  const periodoLabel = mapaPeriodos[selectedPeriodo]?.label || selectedPeriodo;
  const compactSel = `${SEL} w-full !py-1.5 !px-2.5 text-xs`;

  const classicViewOptions: Array<{
    id: Exclude<AgendaViewMode, 'bloquesDia'>;
    label: string;
    shortLabel: string;
    desc: string;
  }> = [
    {
      id: 'tabla',
      label: 'Tabla 24h / Lista 7 días',
      shortLabel: 'Tabla 24h',
      desc: 'Vista clásica semanal completa',
    },
    {
      id: 'tableroDoble',
      label: 'Tablero Doble',
      shortLabel: 'Doble',
      desc: 'Cumplimiento 24h + Objetivos Franklin',
    },
    {
      id: 'modoManana',
      label: 'Lectura Matutina',
      shortLabel: 'Matutina',
      desc: 'Brújula, bloques y objetivos de hoy',
    },
  ];
  const activeClassicOpt = classicViewOptions.find((o) => o.id === agendaViewMode) || null;

  return (
    <div
      ref={rootRef}
      className="w-full flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200/80 dark:border-slate-800"
    >
      {/* Zona 1: Navegación de fecha limpia */}
      <div className="relative flex items-center gap-1.5">
        <button
          type="button"
          onClick={onGoToday}
          className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80 transition-colors whitespace-nowrap cursor-pointer"
        >
          Hoy
        </button>

        {compact && (
          <button
            type="button"
            aria-expanded={openMenu === 'date'}
            aria-haspopup="dialog"
            aria-label="Cambiar periodo, semestre, trimestre, mes o semana"
            onClick={() => setOpenMenu((cur) => (cur === 'date' ? null : 'date'))}
            className="px-2 py-1.5 rounded-lg text-[11px] font-semibold text-slate-700 dark:text-slate-200 bg-slate-50/80 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-700/80 inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
          >
            <span className="font-mono-num text-slate-500 dark:text-slate-400">
              {periodoLabel}·S{currentSemester}·Q{currentTrimester}
            </span>
            <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
              ·
            </span>
            <span className="font-mono-num text-indigo-600 dark:text-indigo-400">
              Sem {selectedWeekNum}
            </span>
            <ChevronDown
              className={`w-3 h-3 text-slate-400 transition-transform ${
                openMenu === 'date' ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </button>
        )}

        {!compact && (
          <div className="inline-flex items-center rounded-lg border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-900/70">
            <button
              type="button"
              onClick={() => onStepWeek(-1)}
              aria-label="Semana anterior"
              title="Semana anterior"
              className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-l-lg transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-expanded={openMenu === 'date'}
              aria-haspopup="dialog"
              aria-label="Cambiar periodo, semestre, trimestre, mes o semana"
              onClick={() => setOpenMenu((cur) => (cur === 'date' ? null : 'date'))}
              className="px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
            >
              <span className="font-mono-num text-[11px] text-slate-500 dark:text-slate-400">
                {periodoLabel} · S{currentSemester} · Q{currentTrimester}
              </span>
              <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                ·
              </span>
              <span>
                {monthName} {selectedYear}
              </span>
              <span className="text-slate-400 dark:text-slate-500" aria-hidden="true">
                ·
              </span>
              <span className="tabular-nums text-indigo-600 dark:text-indigo-400">
                Sem {selectedWeekNum}
              </span>
              <ChevronDown
                className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
                  openMenu === 'date' ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>
            <button
              type="button"
              onClick={() => onStepWeek(1)}
              aria-label="Semana siguiente"
              title="Semana siguiente"
              className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-r-lg transition-colors cursor-pointer"
            >
              <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Popover de periodo / fecha */}
        {openMenu === 'date' && (
          <div
            role="dialog"
            aria-label="Selector de periodo y semana"
            className="absolute left-0 top-full mt-2 z-40 w-[300px] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl p-3.5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                Navegar calendario
              </span>
              <span className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400">
                {periodoLabel} · S{currentSemester} · Q{currentTrimester} · Sem {selectedWeekNum}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Periodo
                </span>
                <select
                  aria-label="Periodo presidencial"
                  className={compactSel}
                  value={selectedPeriodo}
                  onChange={(e) => onChangePeriodo(e.target.value as PeriodoId)}
                >
                  {PERIODOS_PRESIDENCIALES.map((p) => (
                    <option key={p} value={p}>
                      {mapaPeriodos[p].label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Año
                </span>
                <select
                  aria-label="Año"
                  className={compactSel}
                  value={selectedYear}
                  onChange={(e) => onChangeYear(e.target.value)}
                >
                  {aniosDelPeriodoActivo.map((y) => (
                    <option key={y} value={y}>
                      Año {y}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Semestre
                </span>
                <select
                  aria-label="Semestre"
                  className={compactSel}
                  value={Math.floor(selectedMonthIdx / 6) + 1}
                  onChange={(e) => onChangeMonth((Number(e.target.value) - 1) * 6)}
                >
                  <option value={1}>Semestre 1</option>
                  <option value={2}>Semestre 2</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Trimestre
                </span>
                <select
                  aria-label="Trimestre"
                  className={compactSel}
                  value={Math.floor(selectedMonthIdx / 3) + 1}
                  onChange={(e) => onChangeMonth((Number(e.target.value) - 1) * 3)}
                >
                  {[1, 2, 3, 4].map((t) => (
                    <option key={t} value={t}>
                      Q{t}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Mes
                </span>
                <select
                  aria-label="Mes"
                  className={compactSel}
                  value={selectedMonthIdx}
                  onChange={(e) => onChangeMonth(Number(e.target.value))}
                >
                  {MESES.map((m, i) => (
                    <option key={m} value={i}>
                      {m}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Semana
                </span>
                <select
                  aria-label="Semana"
                  className={compactSel}
                  value={selectedWeekNum}
                  onChange={(e) => onChangeWeek(Number(e.target.value))}
                >
                  {[1, 2, 3, 4, 5].map((w) => (
                    <option key={w} value={w}>
                      Sem {w}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoSyncHoy}
                  onChange={onToggleAutoSyncHoy}
                />
                <span>Auto-ubicar en semana actual</span>
              </label>
              <button
                type="button"
                onClick={() => {
                  onGoToday();
                  setOpenMenu(null);
                }}
                className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
              >
                Ir a hoy
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Zona 2: Nueva vista principal Bloques del Día + Menú plegado de vistas anteriores conservadas */}
      {showWeekControls && (
        <div
          role="group"
          aria-label="Vista de agenda"
          className="relative inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/70"
        >
          <button
            type="button"
            aria-pressed={agendaViewMode === 'bloquesDia'}
            onClick={() => {
              setOpenMenu(null);
              onChangeAgendaViewMode('bloquesDia');
            }}
            className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              agendaViewMode === 'bloquesDia'
                ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-2xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            {compact ? 'Bloques' : 'Bloques del Día'}
          </button>

          <button
            type="button"
            aria-expanded={openMenu === 'classicViews'}
            aria-haspopup="menu"
            title="Acceder a las vistas clásicas conservadas (Tabla 24h, Tablero Doble, Lectura Matutina)"
            onClick={() =>
              setOpenMenu((cur) => (cur === 'classicViews' ? null : 'classicViews'))
            }
            className={`px-2 py-1 rounded-md text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer ${
              activeClassicOpt
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Eye className="w-3 h-3 shrink-0 opacity-80" aria-hidden="true" />
            <span>
              {activeClassicOpt
                ? compact
                  ? activeClassicOpt.shortLabel
                  : activeClassicOpt.label
                : compact
                  ? 'Otras'
                  : 'Vistas clásicas'}
            </span>
            <ChevronDown
              className={`w-3 h-3 transition-transform ${
                openMenu === 'classicViews' ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </button>

          {openMenu === 'classicViews' && (
            <div
              role="menu"
              aria-label="Vistas anteriores conservadas"
              className="absolute left-0 top-full mt-2 z-40 w-60 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl p-1.5 space-y-0.5"
            >
              <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                Vistas anteriores conservadas
              </div>
              {classicViewOptions.map((opt) => {
                const isAct = agendaViewMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpenMenu(null);
                      onChangeAgendaViewMode(opt.id);
                    }}
                    className={`w-full text-left px-2.5 py-2 rounded-lg transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                      isAct
                        ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                        : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold">{opt.label}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {opt.desc}
                      </div>
                    </div>
                    {isAct && <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Zona 3: Acciones principales compactas + Menú Herramientas */}
      <div className="relative flex items-center gap-1.5">
        {showWeekControls && (
          <>
            {onToggleHabitBag && (
              <button
                type="button"
                aria-pressed={habitBagOpen}
                onClick={onToggleHabitBag}
                title="Abrir o cerrar la Bolsa de Hábitos arrastrables"
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer ${
                  habitBagOpen
                    ? 'bg-indigo-600 text-white border-indigo-700 shadow-xs'
                    : 'text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 border-indigo-200/80 dark:border-indigo-800/70'
                }`}
              >
                <Backpack className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{compact ? 'Hábitos' : 'Bolsa de Hábitos'}</span>
              </button>
            )}

            {agendaViewMode === 'tabla' && (
              <button
                type="button"
                aria-pressed={planBrushActive}
                onClick={onTogglePlanBrush}
                title="Activar modo pincel para pintar bloques en la tabla"
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer ${
                  planBrushActive
                    ? planBrushTone === 'markX'
                      ? 'bg-emerald-600 text-white border-emerald-700 shadow-xs'
                      : planBrushTone === 'eraser'
                        ? 'bg-rose-600 text-white border-rose-700 shadow-xs'
                        : 'bg-indigo-600 text-white border-indigo-700 shadow-xs'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 border-slate-200/80 dark:border-slate-700/80'
                }`}
              >
                <Paintbrush className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{planBrushActive ? planBrushLabel : 'Planificar'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                if (gcalConnected && onTriggerDailyGcalSync) {
                  onTriggerDailyGcalSync();
                } else {
                  onOpenGoogleCalendar();
                }
              }}
              title={
                gcalConnected
                  ? gcalDailyAutoEnabled
                    ? 'Empate diario automático activo con Google Calendar · Clic para empatar ahora'
                    : 'Google Calendar conectado · Clic para configurar empate automático'
                  : 'Conectar Google Calendar para activar el empate automático todos los días'
              }
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer ${
                gcalConnected && gcalDailyAutoEnabled
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800/80 hover:bg-emerald-100'
                  : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 border-slate-200/80 dark:border-slate-700/80'
              }`}
            >
              {gcalDailySyncing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600 shrink-0" aria-hidden="true" />
              ) : gcalConnected ? (
                <RefreshCw className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
              ) : (
                <Calendar className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
              )}
              <span>
                {gcalDailySyncing
                  ? 'GCal…'
                  : gcalConnected
                    ? compact
                      ? 'GCal ✓'
                      : 'GCal Auto ✓'
                    : 'GCal'}
              </span>
            </button>

            {!compact && (
              <button
                type="button"
                onClick={onOpenSynthesis}
                title="Abrir Síntesis y Dirección del Día"
                className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 border border-indigo-200/80 dark:border-indigo-800/70 transition-colors whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Compass className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="tabular-nums">
                  Síntesis {sintesisLlenos}/{sintesisTotal}
                </span>
                {logroDiaActivoOk && (
                  <Check
                    className="w-3 h-3 shrink-0 text-emerald-600 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                )}
              </button>
            )}
          </>
        )}

        <button
          type="button"
          aria-expanded={openMenu === 'tools'}
          aria-haspopup="menu"
          aria-label="Más herramientas de agenda"
          onClick={() => setOpenMenu((cur) => (cur === 'tools' ? null : 'tools'))}
          className={`relative px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer ${
            openMenu === 'tools'
              ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
              : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 border-slate-200/80 dark:border-slate-700/80'
          }`}
        >
          <MoreHorizontal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          {!compact && <span>Herramientas</span>}
          {gcalWeeklyDue && (
            <span
              className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"
              title="Subida semanal a Google Calendar pendiente"
            />
          )}
        </button>

        {/* Menú desplegable de herramientas */}
        {openMenu === 'tools' && (
          <div
            role="menu"
            aria-label="Herramientas de agenda"
            className="absolute right-0 top-full mt-2 z-40 w-64 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl p-1.5 space-y-0.5"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpenMenu(null);
                onCopyCurrentWeek();
              }}
              className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-indigo-50 dark:hover:bg-indigo-950/50 transition-colors flex items-center gap-2.5 cursor-pointer"
            >
              <Copy className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Copiar / trasladar semana
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  Llevar esta semana a la siguiente
                </div>
              </div>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpenMenu(null);
                onOpenAgendaAi();
              }}
              className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-indigo-50 dark:hover:bg-indigo-950/50 transition-colors flex items-center gap-2.5 cursor-pointer"
            >
              <Sparkles className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Rellenar con IA
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  Propuesta automática de horarios
                </div>
              </div>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpenMenu(null);
                onOpenCoachAgent();
              }}
              className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-emerald-50 dark:hover:bg-emerald-950/50 transition-colors flex items-center gap-2.5 cursor-pointer"
            >
              <Bot className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Agente Coach
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  Métricas, diario, alertas y seguimiento
                </div>
              </div>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpenMenu(null);
                onOpenSundayWizard();
              }}
              className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center gap-2.5 cursor-pointer"
            >
              <CalendarRange className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Planificar Semana
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  Asistente semanal paso a paso
                </div>
              </div>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpenMenu(null);
                onOpenSopTemplate();
              }}
              className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center gap-2.5 cursor-pointer"
            >
              <Zap className="w-4 h-4 text-indigo-500 dark:text-indigo-400 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Plantilla S.O.P.
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  Horario base 7×24 y copiar semana
                </div>
              </div>
            </button>

            <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpenMenu(null);
                onOpenGoogleCalendar();
              }}
              className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center gap-2.5 cursor-pointer"
            >
              <Calendar className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center justify-between gap-2">
                  <span>Google Calendar</span>
                  {gcalWeeklyDue ? (
                    <span className="text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                      Subida lista
                    </span>
                  ) : gcalConnected ? (
                    <span className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                      Conectado
                    </span>
                  ) : gcalWeeklyEnabled ? (
                    <span className="text-[10px] font-medium text-indigo-600 dark:text-indigo-400">
                      Semanal
                    </span>
                  ) : null}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {gcalWeeklyEnabled
                    ? 'Sincronización y subida semanal activa'
                    : 'Sincronización y subida semanal'}
                </div>
              </div>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpenMenu(null);
                onOpenAiSettings();
              }}
              className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center gap-2.5 cursor-pointer"
            >
              <Settings className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Configuración IA
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  Conexión, modelo y permisos
                </div>
              </div>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
