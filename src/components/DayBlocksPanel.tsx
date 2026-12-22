import { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Eye,
  Hand,
  Layers,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Wand2,
  X,
} from 'lucide-react';
import { CANONES_PRECONFIGURADOS, DIAS, INP } from '../constants/catalogs';
import type {
  AgendaViewMode,
  BloqueDia,
  Categoria,
  CeldaHora,
  DiaNombre,
  FechaDiaInfo,
  SchedulesByDate,
} from '../types/sop';
import {
  computeCellAutoFillSuggestions,
  computeRelatedBlocksToAutoFill,
  type AutoFillTemplatePatch,
  type BatchAutoFillProposal,
} from '../utils/blockAutoFill';
import { BLOCK_NOTE_META } from '../utils/blockReminders';
import { generarHorasDeBloque } from '../utils/dates';
import {
  extractDraggedHabitFromTransfer,
  type DraggedHabitPayload,
} from '../utils/habitBag';

interface DayBlocksPanelProps {
  selectedDia: DiaNombre;
  realTodayIso: string;
  fechasSemanaActiva: Record<DiaNombre, FechaDiaInfo>;
  bloquesDia: BloqueDia[];
  selectedBlockId: string;
  currentSchedule: Record<DiaNombre, Record<number, CeldaHora>>;
  schedulesByDate: SchedulesByDate;
  categorias: Record<string, Categoria>;
  proactiveProposals: BatchAutoFillProposal[];
  onApplyBatchProposal: (proposal: BatchAutoFillProposal) => void;
  onDismissProposal: (id: string) => void;
  onSelectDia: (dia: DiaNombre) => void;
  onSelectBlock: (blockId: string) => void;
  onOpenHourCommand: (dia: DiaNombre, hora: number) => void;
  onQuickSaveHour: (isoDate: string, hora: number, patch: Partial<CeldaHora>) => void;
  onToggleCumplimientoHora: (dia: DiaNombre, hora: number) => void;
  activeTouchHabit: DraggedHabitPayload | null;
  isDraggingHabit: boolean;
  onDropHabitOnHour: (isoDate: string, hora: number, habit: DraggedHabitPayload) => void;
  onDropHabitOnBlock: (
    isoDate: string,
    blockId: string,
    blockHours: number[],
    habit: DraggedHabitPayload
  ) => void;
  onRemoveHabitFromHour: (isoDate: string, hora: number, habitName: string) => void;
  onSwitchClassicView: (mode: Exclude<AgendaViewMode, 'bloquesDia'>) => void;
}

function formatBlockRange(inicio: number, fin: number): string {
  return `${String(inicio).padStart(2, '0')}:00 – ${String(fin).padStart(2, '0')}:59`;
}

export function DayBlocksPanel({
  selectedDia,
  realTodayIso,
  fechasSemanaActiva,
  bloquesDia,
  selectedBlockId,
  currentSchedule,
  schedulesByDate,
  categorias,
  proactiveProposals,
  onApplyBatchProposal,
  onDismissProposal,
  onSelectDia,
  onSelectBlock,
  onOpenHourCommand,
  onQuickSaveHour,
  onToggleCumplimientoHora,
  activeTouchHabit,
  isDraggingHabit,
  onDropHabitOnHour,
  onDropHabitOnBlock,
  onRemoveHabitFromHour,
  onSwitchClassicView,
}: DayBlocksPanelProps) {
  const [expandAllBlocks, setExpandAllBlocks] = useState(false);
  const [quickEditHour, setQuickEditHour] = useState<number | null>(null);
  const [quickActDraft, setQuickActDraft] = useState('');
  const [quickCatDraft, setQuickCatDraft] = useState('⚡ Productividad');
  const [dragOverTarget, setDragOverTarget] = useState<string | null>(null);
  const [showClassicDrawer, setShowClassicDrawer] = useState(false);

  const activeDayInfo = fechasSemanaActiva[selectedDia] || fechasSemanaActiva.Lunes;
  const activeIso = activeDayInfo.isoDate;
  const daySchedule = currentSchedule[selectedDia] || {};

  const catKeysAssignable = useMemo(
    () => Object.keys(categorias).filter((k) => k !== 'Sin Asignar'),
    [categorias]
  );

  const startQuickEdit = (hora: number) => {
    const cell = daySchedule[hora];
    setQuickEditHour(hora);
    setQuickActDraft(cell?.actividad || '');
    setQuickCatDraft(
      cell?.categoria && cell.categoria !== 'Sin Asignar'
        ? cell.categoria
        : catKeysAssignable[0] || '⚡ Productividad'
    );
  };

  const applyTemplateToQuickHour = (hora: number, patch: AutoFillTemplatePatch) => {
    onQuickSaveHour(activeIso, hora, {
      categoria: patch.categoria,
      actividad: patch.actividad,
      descripcion: patch.descripcion,
      prioridad: patch.prioridad,
      costumbresActivas: patch.costumbresActivas,
      tipoNota: patch.tipoNota ?? null,
      categoriaRecordatorio: patch.categoriaRecordatorio || '',
    });
    setQuickEditHour(null);
  };

  return (
    <div className="space-y-3.5 animate-fade-in" data-testid="day-blocks-panel">
      {/* 1. Tira compacta de días (pensada para pulgar en celular y limpia en escritorio) */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {DIAS.map((dia) => {
          const info = fechasSemanaActiva[dia];
          const isSelected = dia === selectedDia;
          const isToday = info.isoDate === realTodayIso;
          const sched = currentSchedule[dia] || {};
          let assigned = 0;
          let done = 0;
          for (let h = 0; h < 24; h++) {
            const c = sched[h];
            if (
              c &&
              ((c.categoria && c.categoria !== 'Sin Asignar') ||
                (c.actividad && c.actividad.trim() !== ''))
            ) {
              assigned++;
              if (c.estado === 'Cumplido') done++;
            }
          }

          return (
            <button
              key={dia}
              type="button"
              aria-pressed={isSelected}
              onClick={() => {
                onSelectDia(dia);
                setQuickEditHour(null);
              }}
              className={`shrink-0 min-w-[56px] sm:min-w-[74px] px-2.5 py-2 rounded-2xl border text-center transition-all cursor-pointer ${
                isSelected
                  ? 'bg-indigo-600 border-indigo-600 text-white shadow-sm'
                  : isToday
                    ? 'bg-indigo-50/80 dark:bg-indigo-950/50 border-indigo-300 dark:border-indigo-700 text-indigo-900 dark:text-indigo-100'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <div className="text-[10px] font-bold uppercase tracking-wide opacity-85 flex items-center justify-center gap-1">
                <span>{dia.slice(0, 3)}</span>
                {isToday && (
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      isSelected ? 'bg-cyan-300' : 'bg-indigo-600 dark:bg-indigo-400'
                    }`}
                  />
                )}
              </div>
              <div className="text-sm font-mono-num font-extrabold leading-tight mt-0.5">
                {info.diaNumero}
              </div>
              <div
                className={`text-[9px] font-mono-num mt-0.5 ${
                  isSelected ? 'text-indigo-100' : 'text-slate-400 dark:text-slate-500'
                }`}
              >
                {assigned > 0 ? `${done}/${assigned}h` : 'Libre'}
              </div>
            </button>
          );
        })}
      </div>

      {/* Cabecera del día activo + control de expansión de bloques */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
        <div>
          <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
            <span>{activeDayInfo.etiquetaCompleta}</span>
            {activeIso === realTodayIso && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-600 text-white">
                Hoy
              </span>
            )}
          </h2>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Panel enfocado en tus bloques del día · Toca un bloque para ver sus horas o suelta hábitos
          </p>
        </div>

        <button
          type="button"
          onClick={() => setExpandAllBlocks((v) => !v)}
          className="px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Layers className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
          <span>{expandAllBlocks ? 'Un bloque a la vez' : 'Abrir todos los bloques'}</span>
        </button>
      </div>

      {/* 2. Sugerencias proactivas de rellenado automático (días, horas y/o acciones compartidas) */}
      {proactiveProposals.length > 0 && (
        <div
          className="rounded-2xl border border-amber-200/90 dark:border-amber-800/70 bg-amber-50/75 dark:bg-amber-950/30 p-3 space-y-2"
          data-testid="proactive-autofill-bar"
        >
          <div className="flex items-center gap-1.5 text-xs font-bold text-amber-950 dark:text-amber-200">
            <Wand2 className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
            <span>Sugerencias de rellenado automático (bloques que comparten hora, día o acción)</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {proactiveProposals.map((prop) => (
              <div
                key={prop.id}
                className="bg-white dark:bg-slate-900 border border-amber-200/80 dark:border-amber-800/60 rounded-xl p-2.5 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                    {prop.title}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {prop.subtitle}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onApplyBatchProposal(prop)}
                    className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-bold cursor-pointer whitespace-nowrap"
                  >
                    Rellenar ({prop.targets.length})
                  </button>
                  <button
                    type="button"
                    aria-label="Descartar sugerencia"
                    onClick={() => onDismissProposal(prop.id)}
                    className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. Tarjetas de Bloques del Día (estilo móvil limpio y optimizado para celular y PC) */}
      <div className="space-y-3">
        {bloquesDia.map((bloque) => {
          const blockHours = generarHorasDeBloque(bloque.horaInicio, bloque.horaFin);
          const isOpen = expandAllBlocks || selectedBlockId === bloque.id;
          let assignedCount = 0;
          let doneCount = 0;
          for (const h of blockHours) {
            const c = daySchedule[h];
            if (
              c &&
              ((c.categoria && c.categoria !== 'Sin Asignar') ||
                (c.actividad && c.actividad.trim() !== ''))
            ) {
              assignedCount++;
              if (c.estado === 'Cumplido') doneCount++;
            }
          }
          const pct = assignedCount > 0 ? Math.round((doneCount / assignedCount) * 100) : 0;
          const blockDropKey = `block:${bloque.id}`;
          const isBlockDragOver = dragOverTarget === blockDropKey;

          return (
            <div
              key={bloque.id}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'copy';
                if (dragOverTarget !== blockDropKey) setDragOverTarget(blockDropKey);
              }}
              onDragLeave={() => {
                if (dragOverTarget === blockDropKey) setDragOverTarget(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                setDragOverTarget(null);
                const habit = extractDraggedHabitFromTransfer(e.dataTransfer);
                if (habit) {
                  onDropHabitOnBlock(activeIso, bloque.id, blockHours, habit);
                }
              }}
              className={`rounded-2xl border transition-all overflow-hidden ${bloque.cardBg} ${bloque.cardBorder} dark:bg-slate-900 dark:border-slate-800 ${
                isBlockDragOver || isDraggingHabit
                  ? 'ring-2 ring-emerald-400/80 dark:ring-emerald-500/70'
                  : ''
              }`}
            >
              {/* Cabecera del Bloque del Día */}
              <div className="p-3.5 sm:p-4 flex items-center justify-between gap-3">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => {
                    if (activeTouchHabit) {
                      onDropHabitOnBlock(activeIso, bloque.id, blockHours, activeTouchHabit);
                      return;
                    }
                    if (expandAllBlocks) {
                      setExpandAllBlocks(false);
                      onSelectBlock(bloque.id);
                    } else {
                      onSelectBlock(selectedBlockId === bloque.id ? '' : bloque.id);
                    }
                  }}
                  className="flex items-center gap-3 text-left flex-1 min-w-0 cursor-pointer"
                >
                  <div className="w-10 h-10 rounded-xl bg-white/90 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 flex items-center justify-center shrink-0 shadow-2xs">
                    <Sun className={`w-5 h-5 ${bloque.iconColor}`} aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className={`text-base font-bold ${bloque.titleColor} dark:text-slate-100`}>
                        {bloque.nombre}
                      </h3>
                      <span className="text-[11px] font-mono-num font-semibold text-slate-600 dark:text-slate-400">
                        {formatBlockRange(bloque.horaInicio, bloque.horaFin)}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-2">
                      <div className="w-24 sm:w-32 bg-white/80 dark:bg-slate-800 h-1.5 rounded-full overflow-hidden border border-slate-200/60 dark:border-slate-700">
                        <div
                          className="h-full bg-emerald-600 rounded-full transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="text-[11px] font-mono-num font-semibold text-slate-600 dark:text-slate-300">
                        {assignedCount > 0 ? `${doneCount}/${assignedCount}h (${pct}%)` : `${blockHours.length}h libres`}
                      </span>
                    </div>
                  </div>
                </button>

                <div className="flex items-center gap-1.5 shrink-0">
                  {activeTouchHabit && (
                    <button
                      type="button"
                      onClick={() =>
                        onDropHabitOnBlock(activeIso, bloque.id, blockHours, activeTouchHabit)
                      }
                      className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer shadow-xs"
                    >
                      <Hand className="w-3 h-3" aria-hidden="true" />
                      <span>Soltar aquí</span>
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label={isOpen ? `Contraer ${bloque.nombre}` : `Abrir ${bloque.nombre}`}
                    onClick={() => {
                      if (expandAllBlocks) {
                        setExpandAllBlocks(false);
                        onSelectBlock(bloque.id);
                      } else {
                        onSelectBlock(selectedBlockId === bloque.id ? '' : bloque.id);
                      }
                    }}
                    className="w-8 h-8 rounded-xl bg-white/80 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    {isOpen ? (
                      <ChevronDown className="w-4 h-4" />
                    ) : (
                      <ChevronRight className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {/* Lista de Horas dentro del Bloque */}
              {isOpen && (
                <div className="bg-white/95 dark:bg-slate-950/70 border-t border-slate-200/70 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800/80">
                  {blockHours.map((h) => {
                    const cell = daySchedule[h];
                    const isAssigned = Boolean(
                      (cell.categoria && cell.categoria !== 'Sin Asignar') ||
                        (cell.actividad && cell.actividad.trim() !== '')
                    );
                    const catObj =
                      categorias[cell.categoria] || CANONES_PRECONFIGURADOS['Sin Asignar'];
                    const hourDropKey = `hour:${h}`;
                    const isHourDragOver = dragOverTarget === hourDropKey;
                    const isEditingThis = quickEditHour === h;

                    const cellSuggestions = isEditingThis
                      ? computeCellAutoFillSuggestions({
                          schedulesByDate,
                          fechasSemanaActiva,
                          targetIsoDate: activeIso,
                          targetDia: selectedDia,
                          targetHora: h,
                          draftActividad: quickActDraft,
                          draftCategoria: quickCatDraft,
                          maxResults: 4,
                        })
                      : !isAssigned
                        ? computeCellAutoFillSuggestions({
                            schedulesByDate,
                            fechasSemanaActiva,
                            targetIsoDate: activeIso,
                            targetDia: selectedDia,
                            targetHora: h,
                            maxResults: 1,
                          })
                        : [];

                    const relatedBatchProposals =
                      isEditingThis && isAssigned
                        ? computeRelatedBlocksToAutoFill({
                            schedulesByDate,
                            fechasSemanaActiva,
                            sourceIsoDate: activeIso,
                            sourceDia: selectedDia,
                            sourceHora: h,
                            cell,
                          }).slice(0, 2)
                        : [];

                    return (
                      <div
                        key={h}
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          e.dataTransfer.dropEffect = 'copy';
                          if (dragOverTarget !== hourDropKey) setDragOverTarget(hourDropKey);
                        }}
                        onDragLeave={(e) => {
                          e.stopPropagation();
                          if (dragOverTarget === hourDropKey) setDragOverTarget(null);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setDragOverTarget(null);
                          const habit = extractDraggedHabitFromTransfer(e.dataTransfer);
                          if (habit) {
                            onDropHabitOnHour(activeIso, h, habit);
                          }
                        }}
                        className={`p-3 transition-colors ${
                          isHourDragOver
                            ? 'bg-emerald-50/90 dark:bg-emerald-950/50 ring-2 ring-inset ring-emerald-500'
                            : cell.estado === 'Cumplido'
                              ? 'bg-emerald-50/35 dark:bg-emerald-950/20'
                              : 'hover:bg-slate-50/80 dark:hover:bg-slate-900/60'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2.5">
                          {/* Hora + contenido */}
                          <button
                            type="button"
                            onClick={() => {
                              if (activeTouchHabit) {
                                onDropHabitOnHour(activeIso, h, activeTouchHabit);
                                return;
                              }
                              if (isEditingThis) {
                                setQuickEditHour(null);
                              } else {
                                startQuickEdit(h);
                              }
                            }}
                            className="flex items-start gap-3 flex-1 min-w-0 text-left cursor-pointer"
                          >
                            <div className="w-12 shrink-0 pt-0.5">
                              <span className="font-mono-num text-sm font-extrabold text-slate-800 dark:text-slate-100">
                                {String(h).padStart(2, '0')}:00
                              </span>
                            </div>

                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className="text-[11px] font-bold"
                                  style={{ color: isAssigned ? catObj.color : '#64748b' }}
                                >
                                  {catObj.emoji} {catObj.shortLabel}
                                </span>
                                {cell.tipoNota && (
                                  <span
                                    className={`px-1.5 py-0.25 rounded text-[10px] font-bold ${BLOCK_NOTE_META[cell.tipoNota].badgeClass}`}
                                  >
                                    {BLOCK_NOTE_META[cell.tipoNota].shortLabel}
                                  </span>
                                )}
                                {cell.gcalEventId && (
                                  <span className="px-1.5 py-0.25 rounded text-[10px] font-semibold bg-indigo-50 text-indigo-700 dark:bg-indigo-950/80 dark:text-indigo-300">
                                    GCal ✓
                                  </span>
                                )}
                              </div>

                              <div
                                data-spy-sensitive="true"
                                className={`text-xs sm:text-sm truncate ${
                                  isAssigned
                                    ? 'font-semibold text-slate-900 dark:text-slate-100'
                                    : 'italic text-slate-400 dark:text-slate-500'
                                }`}
                              >
                                {cell.actividad || 'Bloque libre · toca para asignar'}
                              </div>

                              {/* Píldoras de Hábitos soltados en esta hora */}
                              {(cell.costumbresActivas || []).length > 0 && (
                                <div className="flex flex-wrap gap-1 pt-0.5">
                                  {cell.costumbresActivas.map((habName) => (
                                    <span
                                      key={habName}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100/80 dark:bg-emerald-950/80 text-emerald-900 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800/80"
                                    >
                                      <span>🌱 {habName}</span>
                                      <span
                                        role="button"
                                        tabIndex={0}
                                        aria-label={`Quitar hábito ${habName}`}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          onRemoveHabitFromHour(activeIso, h, habName);
                                        }}
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter' || e.key === ' ') {
                                            e.stopPropagation();
                                            onRemoveHabitFromHour(activeIso, h, habName);
                                          }
                                        }}
                                        className="text-rose-600 dark:text-rose-400 hover:text-rose-800 font-bold pl-0.5"
                                      >
                                        ×
                                      </span>
                                    </span>
                                  ))}
                                </div>
                              )}

                              {/* Sugerencia rápida 1-toque en horas libres si comparte hora/día con otros bloques */}
                              {!isAssigned && !isEditingThis && cellSuggestions.length > 0 && (
                                <div className="pt-0.5">
                                  <span
                                    role="button"
                                    tabIndex={0}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      applyTemplateToQuickHour(h, cellSuggestions[0].patch);
                                    }}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        applyTemplateToQuickHour(h, cellSuggestions[0].patch);
                                      }
                                    }}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-semibold bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 border border-amber-200 dark:border-amber-800/80 hover:bg-amber-100 cursor-pointer"
                                  >
                                    <Sparkles className="w-3 h-3 text-amber-600" aria-hidden="true" />
                                    <span>
                                      Sugerido ({cellSuggestions[0].reason}):{' '}
                                      <strong>
                                        {cellSuggestions[0].patch.actividad ||
                                          cellSuggestions[0].patch.categoria}
                                      </strong>
                                    </span>
                                  </span>
                                </div>
                              )}
                            </div>
                          </button>

                          {/* Acciones derechas: Soltar hábito / Comando completo / Marcar X */}
                          <div className="flex items-center gap-1.5 shrink-0">
                            {activeTouchHabit && (
                              <button
                                type="button"
                                onClick={() => onDropHabitOnHour(activeIso, h, activeTouchHabit)}
                                className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold cursor-pointer"
                              >
                                + Soltar
                              </button>
                            )}
                            <button
                              type="button"
                              title="Abrir Centro de Comando de esta hora"
                              aria-label={`Detalle completo de las ${String(h).padStart(2, '0')}:00`}
                              onClick={() => onOpenHourCommand(selectedDia, h)}
                              className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer"
                            >
                              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Marcar hora ${h}:00 como ${
                                cell.estado === 'Cumplido' ? 'pendiente' : 'cumplida'
                              }`}
                              aria-pressed={cell.estado === 'Cumplido'}
                              onClick={() => onToggleCumplimientoHora(selectedDia, h)}
                              className={`w-8 h-8 rounded-lg font-bold text-xs flex items-center justify-center transition-colors cursor-pointer ${
                                cell.estado === 'Cumplido'
                                  ? 'bg-emerald-600 text-white shadow-2xs'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:bg-emerald-100 dark:hover:bg-emerald-900/50'
                              }`}
                            >
                              {cell.estado === 'Cumplido' ? <Check className="w-4 h-4" /> : 'X'}
                            </button>
                          </div>
                        </div>

                        {/* Editor rápido en línea con sugerencias automáticas */}
                        {isEditingThis && (
                          <div className="mt-2.5 pt-2.5 border-t border-slate-200/70 dark:border-slate-800 space-y-2 animate-fade-in">
                            <div className="flex flex-wrap gap-1.5">
                              <select
                                aria-label="Categoría rápida"
                                value={quickCatDraft}
                                onChange={(e) => setQuickCatDraft(e.target.value)}
                                className={`${INP} !w-auto !py-1.5 text-xs`}
                              >
                                {Object.keys(categorias).map((k) => (
                                  <option key={k} value={k}>
                                    {k}
                                  </option>
                                ))}
                              </select>
                              <input
                                type="text"
                                aria-label="Actividad rápida"
                                placeholder="Escribe la acción o elige una sugerencia automática…"
                                value={quickActDraft}
                                onChange={(e) => setQuickActDraft(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    onQuickSaveHour(activeIso, h, {
                                      categoria: quickCatDraft,
                                      actividad: quickActDraft.trim(),
                                    });
                                    setQuickEditHour(null);
                                  }
                                }}
                                className={`${INP} flex-1 min-w-[170px] !py-1.5 text-xs`}
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  onQuickSaveHour(activeIso, h, {
                                    categoria: quickCatDraft,
                                    actividad: quickActDraft.trim(),
                                  });
                                  setQuickEditHour(null);
                                }}
                                className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
                              >
                                Guardar
                              </button>
                              <button
                                type="button"
                                onClick={() => setQuickEditHour(null)}
                                className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-semibold cursor-pointer"
                              >
                                Cerrar
                              </button>
                            </div>

                            {cellSuggestions.length > 0 && (
                              <div className="space-y-1">
                                <span className="text-[10px] font-bold uppercase tracking-wide text-amber-700 dark:text-amber-300 flex items-center gap-1">
                                  <Wand2 className="w-3 h-3" aria-hidden="true" />
                                  <span>Autocompletar desde bloques compartidos:</span>
                                </span>
                                <div className="flex flex-wrap gap-1.5">
                                  {cellSuggestions.map((sug) => (
                                    <button
                                      key={sug.id}
                                      type="button"
                                      onClick={() => applyTemplateToQuickHour(h, sug.patch)}
                                      className="px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/60 hover:bg-amber-100 dark:hover:bg-amber-900/70 border border-amber-200 dark:border-amber-800 text-amber-950 dark:text-amber-100 text-[11px] font-semibold text-left cursor-pointer"
                                    >
                                      <span>{sug.patch.actividad || sug.patch.categoria}</span>
                                      <span className="opacity-75 font-normal"> · {sug.reason}</span>
                                    </button>
                                  ))}
                                </div>
                              </div>
                            )}

                            {relatedBatchProposals.length > 0 && (
                              <div className="flex flex-wrap gap-1.5 pt-0.5">
                                {relatedBatchProposals.map((prop) => (
                                  <button
                                    key={prop.id}
                                    type="button"
                                    onClick={() => {
                                      onApplyBatchProposal(prop);
                                      setQuickEditHour(null);
                                    }}
                                    className="px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 text-indigo-800 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-800 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Clock className="w-3 h-3" aria-hidden="true" />
                                    <span>{prop.title}</span>
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* 4. Cajón discreto para abrir las vistas anteriores conservadas cuando el usuario quiera */}
      <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800">
        <button
          type="button"
          aria-expanded={showClassicDrawer}
          onClick={() => setShowClassicDrawer((v) => !v)}
          className="text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-300 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
          <span>
            {showClassicDrawer
              ? 'Ocultar acceso a vistas anteriores'
              : 'Ver en formato anterior (Tabla 24h / Lista 7 días / Tablero Doble / Matutina)'}
          </span>
        </button>

        {showClassicDrawer && (
          <div className="mt-2 flex flex-wrap gap-2 animate-fade-in">
            <button
              type="button"
              onClick={() => onSwitchClassicView('tabla')}
              className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 cursor-pointer"
            >
              Tabla 24h / Lista clásica 7 días
            </button>
            <button
              type="button"
              onClick={() => onSwitchClassicView('tableroDoble')}
              className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 cursor-pointer"
            >
              Tablero Doble (24h + Franklin)
            </button>
            <button
              type="button"
              onClick={() => onSwitchClassicView('modoManana')}
              className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 cursor-pointer"
            >
              Lectura Matutina
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
