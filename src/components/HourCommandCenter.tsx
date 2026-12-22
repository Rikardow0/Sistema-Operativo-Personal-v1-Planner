import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  BellRing,
  Calendar,
  CheckSquare,
  Clock,
  Copy,
  ExternalLink,
  FileText,
  Hand,
  Hash,
  MapPin,
  Sparkles,
  Tag,
  Target,
  Wand2,
  X,
} from 'lucide-react';
import { ALCANCES, BTN, CARD, DIAS, HORAS, INP, MESES, PRIORIDADES } from '../constants/catalogs';
import type {
  AlcanceFijo,
  Categoria,
  CeldaHora,
  CHRItem,
  DiaNombre,
  FechaDiaInfo,
  MinutesByDateHour,
  Prioridad,
  SchedulesByDate,
  TipoAsignacion,
} from '../types/sop';
import {
  computeCellAutoFillSuggestions,
  computeRelatedBlocksToAutoFill,
  type BatchAutoFillProposal,
} from '../utils/blockAutoFill';
import { BLOCK_NOTE_META } from '../utils/blockReminders';
import { generarHorasDeBloque, obtenerMinutoDeHora } from '../utils/dates';
import {
  SPECIALIST_TAGS,
  appendDriveTagToDescription,
  buildSpecialistEventTitle,
  extractDriveTags,
  formatDriveTag,
  parseCalendarEventSpecialistInfo,
} from '../utils/googleCalendar';
import {
  extractDraggedHabitFromTransfer,
  type DraggedHabitPayload,
} from '../utils/habitBag';
import {
  MAX_MINUTE_COLORS,
  findMinutesAtCapacity,
  formatMinuteList,
  normalizeMinuteRange,
  resolveCategoryColor,
  resolveMinuteTileVisual,
} from '../utils/minuteBlocks';

interface HourCommandCenterProps {
  selectedPeriodoLabel: string;
  selectedYear: string;
  selectedMonthIdx: number;
  selectedWeekNum: number;
  selectedDia: DiaNombre;
  selectedHora: number;
  fechaDiaActivo: FechaDiaInfo;
  enfoqueVigente: [string, string] | null;
  enfoqueDiaValor: string;
  onChangeEnfoqueDia: (val: string) => void;
  currentHourData: CeldaHora;
  categorias: Record<string, Categoria>;
  catalogoCHR: CHRItem[];
  minutesByDateHour: MinutesByDateHour;
  diasReplica: DiaNombre[];
  onChangeDiasReplica: (dias: DiaNombre[]) => void;
  onBack: () => void;
  onUpdateHour: (patch: Partial<CeldaHora>) => void;
  onPropagateFixed: () => void;
  onCloneHour: (horasTarget: number[], diasTarget: DiaNombre[]) => void;
  onAddMinuteSubBlock: (
    desde: number,
    hasta: number,
    titulo: string,
    desc: string,
    categoria: string
  ) => boolean | void;
  onRemoveMinuteSubBlock: (idx: number) => void;
  catalogoRecordatorios: string[];
  onApplyWeeklyReminder: (categoriaRecordatorio: string) => void;
  onApplyPending: (categoriaRecordatorio: string) => void;
  onApplyTask: (categoriaRecordatorio: string) => void;
  onClearBlockNote: (alsoClearWeek: boolean) => void;
  onChangeReminderCategory: (categoriaRecordatorio: string) => void;
  onOpenReminderCatalog?: () => void;
  onOpenCalendarForHour?: (slot: {
    isoDate: string;
    hora: number;
    summary: string;
    description: string;
  }) => void;
  schedulesByDate?: SchedulesByDate;
  fechasSemanaActiva?: Record<DiaNombre, FechaDiaInfo>;
  onApplyAutoFillBatch?: (proposal: BatchAutoFillProposal) => void;
  activeTouchHabit?: DraggedHabitPayload | null;
  onDropHabitOnCurrentHour?: (habit: DraggedHabitPayload) => void;
}

export function HourCommandCenter({
  selectedPeriodoLabel,
  selectedYear,
  selectedMonthIdx,
  selectedWeekNum,
  selectedDia,
  selectedHora,
  fechaDiaActivo,
  enfoqueVigente,
  enfoqueDiaValor,
  onChangeEnfoqueDia,
  currentHourData,
  categorias,
  catalogoCHR,
  minutesByDateHour,
  diasReplica,
  onChangeDiasReplica,
  onBack,
  onUpdateHour,
  onPropagateFixed,
  onCloneHour,
  onAddMinuteSubBlock,
  onRemoveMinuteSubBlock,
  catalogoRecordatorios,
  onApplyWeeklyReminder,
  onApplyPending,
  onApplyTask,
  onClearBlockNote,
  onChangeReminderCategory,
  onOpenReminderCatalog,
  onOpenCalendarForHour,
  schedulesByDate,
  fechasSemanaActiva,
  onApplyAutoFillBatch,
  activeTouchHabit,
  onDropHabitOnCurrentHour,
}: HourCommandCenterProps) {
  const [subMinDesde, setSubMinDesde] = useState(0);
  const [subMinHasta, setSubMinHasta] = useState(14);
  const [subMinTitulo, setSubMinTitulo] = useState('');
  const [subMinDesc, setSubMinDesc] = useState('');
  const [subMinCat, setSubMinCat] = useState('⚡ Productividad');
  const [nuevaSeleccionTexto, setNuevaSeleccionTexto] = useState('');
  const [driveDocDraft, setDriveDocDraft] = useState('');
  const [habitZoneDragOver, setHabitZoneDragOver] = useState(false);

  const [clonModo, setClonModo] = useState<'rango' | 'multiple'>('rango');
  const [clonDesde, setClonDesde] = useState(7);
  const [clonHasta, setClonHasta] = useState(11);
  const [clonHorasSel, setClonHorasSel] = useState<number[]>([]);
  const [clonDiasSel, setClonDiasSel] = useState<DiaNombre[]>([]);

  const autoFillSuggestions = useMemo(() => {
    if (!schedulesByDate || !fechasSemanaActiva) return [];
    return computeCellAutoFillSuggestions({
      schedulesByDate,
      fechasSemanaActiva,
      targetIsoDate: fechaDiaActivo.isoDate,
      targetDia: selectedDia,
      targetHora: selectedHora,
      draftActividad: currentHourData.actividad,
      draftCategoria: currentHourData.categoria,
      maxResults: 5,
    });
  }, [
    schedulesByDate,
    fechasSemanaActiva,
    fechaDiaActivo.isoDate,
    selectedDia,
    selectedHora,
    currentHourData.actividad,
    currentHourData.categoria,
  ]);

  const relatedAutoFillProposals = useMemo(() => {
    if (!schedulesByDate || !fechasSemanaActiva) return [];
    return computeRelatedBlocksToAutoFill({
      schedulesByDate,
      fechasSemanaActiva,
      sourceIsoDate: fechaDiaActivo.isoDate,
      sourceDia: selectedDia,
      sourceHora: selectedHora,
      cell: currentHourData,
    });
  }, [
    schedulesByDate,
    fechasSemanaActiva,
    fechaDiaActivo.isoDate,
    selectedDia,
    selectedHora,
    currentHourData,
  ]);

  const parsedSpecialist = parseCalendarEventSpecialistInfo(
    currentHourData.actividad,
    currentHourData.descripcion
  );
  const effectiveDocUrl = currentHourData.gcalDocUrl || parsedSpecialist.docUrl;
  const effectiveGcalStatus = currentHourData.gcalStatus || parsedSpecialist.status;
  const driveTags = extractDriveTags(currentHourData.descripcion);

  const hh = String(selectedHora).padStart(2, '0');
  const minKeyActual = `${fechaDiaActivo.isoDate}-${selectedHora}`;
  const safeSubMinCat = categorias[subMinCat]
    ? subMinCat
    : Object.keys(categorias)[0] || 'Sin Asignar';
  const activeMinuteRange = normalizeMinuteRange(subMinDesde, subMinHasta);
  const saturatedMinutesInRange = findMinutesAtCapacity(
    currentHourData.subBloquesMinutos,
    activeMinuteRange.desde,
    activeMinuteRange.hasta,
    MAX_MINUTE_COLORS
  );

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="Volver a la agenda"
          className="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 text-slate-700 dark:text-slate-200" aria-hidden="true" />
        </button>
        <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
          Centro de Comando · <span className="font-mono-num">{hh}:00</span>
        </h2>
      </div>

      <div className="bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-900/70 rounded-2xl p-3.5 text-xs text-indigo-950 dark:text-indigo-100 space-y-1.5">
        <div className="font-semibold flex items-center gap-1.5">
          <MapPin className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" aria-hidden="true" />
          <span>
            {selectedPeriodoLabel} › Año {selectedYear} › {MESES[selectedMonthIdx]} › Sem{' '}
            {selectedWeekNum} › {fechaDiaActivo.etiquetaCompleta} › {hh}:00–{hh}:59
          </span>
        </div>
        <div className="text-indigo-700 dark:text-indigo-300">
          {currentHourData.tipoAsignacion === 'Fija'
            ? `Bloque Fijo · alcance: ${currentHourData.alcanceFijo}`
            : 'Bloque Variable · solo esta fecha'} · {currentHourData.categoria}
        </div>
        <div className="text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
          <Target className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" aria-hidden="true" />
          <span data-spy-sensitive="true">
            Enfoque{enfoqueVigente ? ` (${enfoqueVigente[0]})` : ''}:{' '}
            {enfoqueVigente ? enfoqueVigente[1] : 'sin definir'}
          </span>
        </div>
        <textarea
          aria-label="Enfoque del día"
          className={`${INP} mt-1`}
          rows={2}
          placeholder="Enfoque del día"
          value={enfoqueDiaValor}
          onChange={(e) => onChangeEnfoqueDia(e.target.value)}
        />
      </div>

      <button
        type="button"
        aria-pressed={currentHourData.estado === 'Cumplido'}
        onClick={() =>
          onUpdateHour({
            estado: currentHourData.estado === 'Cumplido' ? 'Pendiente' : 'Cumplido',
          })
        }
        className={`w-full py-2.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
          currentHourData.estado === 'Cumplido'
            ? 'bg-emerald-600 border-emerald-700 text-white'
            : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
        }`}
      >
        {currentHourData.estado === 'Cumplido'
          ? 'Hora cumplida (X) · clic para reiniciar'
          : 'Marcar esta hora como cumplida (X)'}
      </button>

      <div className={`${CARD} space-y-3`}>
        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
          Canon / Categoría
          <select
            className={`${INP} mt-1`}
            value={currentHourData.categoria}
            onChange={(e) => onUpdateHour({ categoria: e.target.value })}
          >
            {Object.keys(categorias).map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </label>
        <input
          aria-label="Actividad"
          className={INP}
          placeholder="Actividad principal de esta hora"
          value={currentHourData.actividad}
          onChange={(e) => onUpdateHour({ actividad: e.target.value })}
        />
        <textarea
          aria-label="Descripción"
          className={INP}
          rows={2}
          placeholder="Descripción o detalles operativos"
          value={currentHourData.descripcion}
          onChange={(e) => onUpdateHour({ descripcion: e.target.value })}
        />

        {(autoFillSuggestions.length > 0 || relatedAutoFillProposals.length > 0) && (
          <div className="rounded-xl border border-amber-200/80 dark:border-amber-800/70 bg-amber-50/60 dark:bg-amber-950/30 p-3 space-y-2.5">
            {autoFillSuggestions.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold text-amber-950 dark:text-amber-200 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                  <span>Sugerencias de rellenado automático (bloques que comparten hora, día o acción)</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {autoFillSuggestions.map((sug) => (
                    <button
                      key={sug.id}
                      type="button"
                      onClick={() =>
                        onUpdateHour({
                          categoria: sug.patch.categoria,
                          actividad: sug.patch.actividad,
                          descripcion: sug.patch.descripcion || currentHourData.descripcion,
                          prioridad: sug.patch.prioridad,
                          costumbresActivas: Array.from(
                            new Set([
                              ...(currentHourData.costumbresActivas || []),
                              ...sug.patch.costumbresActivas,
                            ])
                          ),
                          ...(sug.patch.tipoNota ? { tipoNota: sug.patch.tipoNota } : {}),
                          ...(sug.patch.categoriaRecordatorio
                            ? { categoriaRecordatorio: sug.patch.categoriaRecordatorio }
                            : {}),
                        })
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 hover:bg-amber-100/80 dark:hover:bg-amber-900/50 border border-amber-200 dark:border-amber-800 text-xs text-left cursor-pointer transition-colors"
                    >
                      <span className="font-bold text-slate-900 dark:text-slate-100">
                        {sug.patch.actividad || sug.patch.categoria}
                      </span>
                      <span className="text-[11px] text-amber-800 dark:text-amber-300">
                        {' '}
                        · {sug.reason}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {relatedAutoFillProposals.length > 0 && onApplyAutoFillBatch && (
              <div className="space-y-1.5 pt-1 border-t border-amber-200/60 dark:border-amber-800/50">
                <div className="text-[11px] font-bold text-indigo-900 dark:text-indigo-200 flex items-center gap-1.5">
                  <Wand2 className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                  <span>Propagar / rellenar bloques relacionados en un toque</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {relatedAutoFillProposals.map((prop) => (
                    <button
                      key={prop.id}
                      type="button"
                      onClick={() => onApplyAutoFillBatch(prop)}
                      title={prop.subtitle}
                      className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer shadow-2xs"
                    >
                      <Clock className="w-3 h-3" aria-hidden="true" />
                      <span>{prop.title}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Clasificación del bloque: Recordatorio semanal, Pendiente o Tarea + Tipo de recordatorio */}
        {(() => {
          const activeTipo = currentHourData.tipoNota || null;
          const activeCat = (currentHourData.categoriaRecordatorio || '').trim();
          const selectOptions =
            activeCat && !catalogoRecordatorios.includes(activeCat)
              ? [activeCat, ...catalogoRecordatorios]
              : catalogoRecordatorios;
          const isWeeklyRem = activeTipo === 'recordatorio' && Boolean(currentHourData.recordatorioSemanal);
          const isPending = activeTipo === 'pendiente';
          const isTask = activeTipo === 'tarea';

          return (
            <div
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 p-3 space-y-2.5"
              data-testid="block-reminder-panel"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
                  <BellRing className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                  <span>Clasificar bloque en la semana</span>
                </div>
                {activeTipo && (
                  <button
                    type="button"
                    onClick={() => onClearBlockNote(isWeeklyRem)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors cursor-pointer"
                  >
                    <X className="w-3 h-3" aria-hidden="true" />
                    <span>Quitar marca</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  aria-pressed={isWeeklyRem}
                  onClick={() => onApplyWeeklyReminder(activeCat)}
                  className={`px-2.5 py-2 rounded-xl text-xs font-bold border transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                    isWeeklyRem
                      ? BLOCK_NOTE_META.recordatorio.activeButtonClass
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-amber-50 dark:hover:bg-amber-950/40 hover:border-amber-300 dark:hover:border-amber-700'
                  }`}
                >
                  <BellRing className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Recordatorio semanal</span>
                </button>

                <button
                  type="button"
                  aria-pressed={isPending}
                  onClick={() => onApplyPending(activeCat)}
                  className={`px-2.5 py-2 rounded-xl text-xs font-bold border transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                    isPending
                      ? BLOCK_NOTE_META.pendiente.activeButtonClass
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-sky-50 dark:hover:bg-sky-950/40 hover:border-sky-300 dark:hover:border-sky-700'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Pendiente</span>
                </button>

                <button
                  type="button"
                  aria-pressed={isTask}
                  onClick={() => onApplyTask(activeCat)}
                  className={`px-2.5 py-2 rounded-xl text-xs font-bold border transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                    isTask
                      ? BLOCK_NOTE_META.tarea.activeButtonClass
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-violet-50 dark:hover:bg-violet-950/40 hover:border-violet-300 dark:hover:border-violet-700'
                  }`}
                >
                  <CheckSquare className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Tarea</span>
                </button>
              </div>

              <div className="space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="hour-reminder-category-select"
                    className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                  >
                    <Tag className="w-3 h-3 text-indigo-500" aria-hidden="true" />
                    <span>Tipo / Categoría de recordatorio</span>
                  </label>
                  {onOpenReminderCatalog && (
                    <button
                      type="button"
                      onClick={onOpenReminderCatalog}
                      className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                    >
                      Anexar categorías en Bot Matrix →
                    </button>
                  )}
                </div>
                <select
                  id="hour-reminder-category-select"
                  aria-label="Clasificar tipo de recordatorio"
                  className={INP}
                  value={activeCat}
                  onChange={(e) => onChangeReminderCategory(e.target.value)}
                >
                  <option value="">Sin clasificar (General)</option>
                  {selectOptions.map((catName) => (
                    <option key={catName} value={catName}>
                      {catName}
                    </option>
                  ))}
                </select>
              </div>

              {activeTipo && (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${BLOCK_NOTE_META[activeTipo].badgeClass}`}
                  >
                    {BLOCK_NOTE_META[activeTipo].label}
                  </span>
                  {activeCat && (
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200">
                      {activeCat}
                    </span>
                  )}
                  <span className="text-slate-500 dark:text-slate-400">
                    {isWeeklyRem
                      ? `Aplicado en toda la semana activa a las ${hh}:00`
                      : isTask
                        ? 'Vinculado en la lista de Tareas de Bot Matrix'
                        : 'Marcado como pendiente en este bloque'}
                  </span>
                </div>
              )}
            </div>
          );
        })()}

        {/* Google Calendar · Gabinete de Especialistas */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
              <Calendar className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <span>Google Calendar · Etiqueta del Script</span>
            </div>
            <div className="flex items-center gap-1.5">
              {effectiveGcalStatus === 'procesado' && (
                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                  [Procesado]
                </span>
              )}
              {effectiveGcalStatus === 'error' && (
                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-100 text-rose-800 dark:bg-rose-950/80 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                  [ERROR]
                </span>
              )}
              {effectiveDocUrl && (
                <a
                  href={effectiveDocUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-600 hover:bg-emerald-500 text-white inline-flex items-center gap-1"
                >
                  <FileText className="w-3 h-3" aria-hidden="true" />
                  <span>Abrir Doc</span>
                  <ExternalLink className="w-2.5 h-2.5" aria-hidden="true" />
                </a>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-1">
            {SPECIALIST_TAGS.map((spec) => {
              const active = parsedSpecialist.tagSpec?.key === spec.key;
              return (
                <button
                  key={spec.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    onUpdateHour({
                      actividad: buildSpecialistEventTitle(
                        active ? null : spec.key,
                        currentHourData.actividad
                      ),
                    })
                  }
                  className={`px-2 py-1 rounded-lg text-[10px] font-mono-num font-bold border transition-colors cursor-pointer ${
                    active
                      ? 'text-white border-transparent'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                  style={active ? { backgroundColor: spec.accentColor } : undefined}
                >
                  {spec.bracketTag}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div className="flex items-center gap-1 flex-1 min-w-[180px]">
              <Hash className="w-3.5 h-3.5 text-indigo-500 shrink-0" aria-hidden="true" />
              <input
                type="text"
                aria-label="Referencia #Documento de Drive"
                className={`${INP} !py-1 text-xs`}
                placeholder="Referenciar Doc de Drive (#NombreArchivo)"
                value={driveDocDraft}
                onChange={(e) => setDriveDocDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    if (!driveDocDraft.trim()) return;
                    onUpdateHour({
                      descripcion: appendDriveTagToDescription(
                        currentHourData.descripcion || '',
                        driveDocDraft
                      ),
                    });
                    setDriveDocDraft('');
                  }
                }}
              />
              <button
                type="button"
                onClick={() => {
                  if (!driveDocDraft.trim()) return;
                  onUpdateHour({
                    descripcion: appendDriveTagToDescription(
                      currentHourData.descripcion || '',
                      driveDocDraft
                    ),
                  });
                  setDriveDocDraft('');
                }}
                className="px-2.5 py-1 rounded-lg bg-slate-800 dark:bg-slate-700 hover:bg-slate-700 dark:hover:bg-slate-600 text-white text-[11px] font-semibold whitespace-nowrap cursor-pointer"
              >
                + {driveDocDraft.trim() ? formatDriveTag(driveDocDraft) : '#Doc'}
              </button>
            </div>
            {onOpenCalendarForHour && (
              <button
                type="button"
                onClick={() =>
                  onOpenCalendarForHour({
                    isoDate: fechaDiaActivo.isoDate,
                    hora: selectedHora,
                    summary: currentHourData.actividad || '',
                    description: currentHourData.descripcion || '',
                  })
                }
                className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
              >
                <Calendar className="w-3 h-3" aria-hidden="true" />
                <span>Enviar a Google Calendar</span>
              </button>
            )}
          </div>

          {driveTags.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {driveTags.map((tag) => (
                <span
                  key={tag}
                  data-spy-sensitive="true"
                  className="px-1.5 py-0.5 rounded text-[10px] font-mono-num font-semibold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/70"
                >
                  {tag}
                </span>
              ))}
            </div>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <select
            aria-label="Prioridad"
            className={INP}
            value={currentHourData.prioridad}
            onChange={(e) => onUpdateHour({ prioridad: e.target.value as Prioridad })}
          >
            {PRIORIDADES.map((p) => (
              <option key={p} value={p}>
                Prioridad {p}
              </option>
            ))}
          </select>
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-2 px-1">
            <input
              type="checkbox"
              checked={!!currentHourData.aceptaTareas}
              onChange={(e) => onUpdateHour({ aceptaTareas: e.target.checked })}
            />
            Acepta tareas del Bot
          </label>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <select
            aria-label="Tipo de asignación"
            className={INP}
            value={currentHourData.tipoAsignacion}
            onChange={(e) => onUpdateHour({ tipoAsignacion: e.target.value as TipoAsignacion })}
          >
            <option value="Variable">Variable</option>
            <option value="Fija">Fija</option>
          </select>
          <select
            aria-label="Alcance fijo"
            className={INP}
            value={currentHourData.alcanceFijo}
            disabled={currentHourData.tipoAsignacion !== 'Fija'}
            onChange={(e) => onUpdateHour({ alcanceFijo: e.target.value as AlcanceFijo })}
          >
            {ALCANCES.map((a) => (
              <option key={a} value={a}>
                Alcance: {a}
              </option>
            ))}
          </select>
        </div>

        {currentHourData.tipoAsignacion === 'Fija' && (
          <div className="space-y-2 pt-1">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Repetir en estos días (vacío = según alcance):
            </div>
            <div className="flex gap-1">
              {DIAS.map((d, i) => {
                const on = diasReplica.includes(d);
                return (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={on}
                    aria-label={`Replicar en ${d}`}
                    onClick={() =>
                      onChangeDiasReplica(
                        on ? diasReplica.filter((x) => x !== d) : [...diasReplica, d]
                      )
                    }
                    className={`flex-1 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                      on
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {['L', 'M', 'X', 'J', 'V', 'S', 'D'][i]}
                  </button>
                );
              })}
            </div>
            <button type="button" className={BTN} onClick={onPropagateFixed}>
              Replicar desde {fechaDiaActivo.soloFecha} hasta fin de {currentHourData.alcanceFijo}
            </button>
          </div>
        )}
      </div>

      <div className={`${CARD} space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
            <Copy className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
            Clonar configuración de las {hh}:00 a otras horas
          </span>
          <div className="flex gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-lg text-xs font-semibold">
            <button
              type="button"
              onClick={() => setClonModo('rango')}
              className={`px-2.5 py-1 rounded cursor-pointer ${
                clonModo === 'rango'
                  ? 'bg-white dark:bg-slate-900 shadow-sm text-indigo-700 dark:text-indigo-300'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Por rango
            </button>
            <button
              type="button"
              onClick={() => setClonModo('multiple')}
              className={`px-2.5 py-1 rounded cursor-pointer ${
                clonModo === 'multiple'
                  ? 'bg-white dark:bg-slate-900 shadow-sm text-indigo-700 dark:text-indigo-300'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Específicas
            </button>
          </div>
        </div>

        {clonModo === 'rango' ? (
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Desde hora
              <select
                className={`${INP} mt-1`}
                value={clonDesde}
                onChange={(e) => setClonDesde(Number(e.target.value))}
              >
                {HORAS.map((h) => (
                  <option key={h} value={h}>
                    {String(h).padStart(2, '0')}:00
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Hasta hora
              <select
                className={`${INP} mt-1`}
                value={clonHasta}
                onChange={(e) => setClonHasta(Number(e.target.value))}
              >
                {HORAS.map((h) => (
                  <option key={h} value={h}>
                    {String(h).padStart(2, '0')}:00
                  </option>
                ))}
              </select>
            </label>
          </div>
        ) : (
          <div className="grid grid-cols-8 gap-1">
            {HORAS.map((h) => {
              const sel = clonHorasSel.includes(h);
              return (
                <button
                  key={h}
                  type="button"
                  aria-pressed={sel}
                  onClick={() =>
                    setClonHorasSel(sel ? clonHorasSel.filter((x) => x !== h) : [...clonHorasSel, h])
                  }
                  className={`py-1 rounded text-[11px] font-mono-num font-semibold border cursor-pointer ${
                    sel
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {String(h).padStart(2, '0')}h
                </button>
              );
            })}
          </div>
        )}

        <div>
          <div className="text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
            Días destino (vacío = solo {selectedDia}):
          </div>
          <div className="flex gap-1">
            {DIAS.map((d, i) => {
              const on = clonDiasSel.includes(d);
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  aria-label={`Clonar en ${d}`}
                  onClick={() =>
                    setClonDiasSel(on ? clonDiasSel.filter((x) => x !== d) : [...clonDiasSel, d])
                  }
                  className={`flex-1 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    on
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {['L', 'M', 'X', 'J', 'V', 'S', 'D'][i]}
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          className={`${BTN} w-full`}
          onClick={() => {
            const horasTarget =
              clonModo === 'rango' ? generarHorasDeBloque(clonDesde, clonHasta) : clonHorasSel;
            const diasTarget = clonDiasSel.length > 0 ? clonDiasSel : [selectedDia];
            onCloneHour(horasTarget, diasTarget);
          }}
        >
          Copiar asignación de {hh}:00 a las horas seleccionadas
        </button>
      </div>

      <div className={`${CARD} space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-700 dark:text-slate-200">Agrupaciones de 60 Minutos</span>
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Máx. {MAX_MINUTE_COLORS} colores/min
            </span>
          </div>
          <span className="font-mono-num text-indigo-600 dark:text-indigo-400 font-semibold">
            :{String(activeMinuteRange.desde).padStart(2, '0')} – :
            {String(activeMinuteRange.hasta).padStart(2, '0')}
          </span>
        </div>

        <div className="grid grid-cols-10 sm:grid-cols-12 gap-1">
          {Array.from({ length: 60 }, (_, i) => {
            const m = obtenerMinutoDeHora(minutesByDateHour, minKeyActual, i);
            const visual = resolveMinuteTileVisual({
              minute: i,
              subBloques: currentHourData.subBloquesMinutos,
              fallbackCell: m,
              categorias,
              maxColors: MAX_MINUTE_COLORS,
            });
            const inRange = i >= activeMinuteRange.desde && i <= activeMinuteRange.hasta;
            return (
              <button
                key={i}
                type="button"
                title={visual.tooltip}
                aria-label={visual.tooltip}
                data-minute={i}
                data-minute-colors={visual.colors.length}
                onClick={() => {
                  setSubMinDesde(i);
                  setSubMinHasta(Math.min(59, i + 14));
                }}
                className={`h-6 rounded text-[10px] font-mono-num font-bold transition-transform cursor-pointer ${
                  inRange ? 'ring-2 ring-indigo-600 dark:ring-indigo-400 scale-105 z-10' : ''
                } ${
                  visual.colors.length === 0
                    ? 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    : 'text-white [text-shadow:0_1px_2px_rgba(15,23,42,0.9),0_0_4px_rgba(15,23,42,0.55)]'
                }`}
                style={
                  visual.colors.length > 0
                    ? {
                        background: visual.background,
                      }
                    : undefined
                }
              >
                {i}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <input
            type="number"
            aria-label="Minuto inicio"
            min={0}
            max={59}
            className={INP}
            value={subMinDesde}
            onChange={(e) => {
              const v = Math.trunc(Number(e.target.value));
              setSubMinDesde(Number.isFinite(v) ? Math.max(0, Math.min(59, v)) : 0);
            }}
          />
          <input
            type="number"
            aria-label="Minuto fin"
            min={0}
            max={59}
            className={INP}
            value={subMinHasta}
            onChange={(e) => {
              const v = Math.trunc(Number(e.target.value));
              setSubMinHasta(Number.isFinite(v) ? Math.max(0, Math.min(59, v)) : 0);
            }}
          />
          <input
            aria-label="Título del sub-bloque"
            className={`${INP} col-span-2`}
            placeholder="Título del sub-bloque de minutos..."
            value={subMinTitulo}
            onChange={(e) => setSubMinTitulo(e.target.value)}
          />
        </div>
        <div className="flex gap-2">
          <select
            aria-label="Canon del sub-bloque"
            className={INP}
            value={safeSubMinCat}
            onChange={(e) => setSubMinCat(e.target.value)}
          >
            {Object.keys(categorias).map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
          <button
            type="button"
            className={BTN}
            onClick={() => {
              const added = onAddMinuteSubBlock(
                activeMinuteRange.desde,
                activeMinuteRange.hasta,
                subMinTitulo,
                subMinDesc,
                safeSubMinCat
              );
              if (added !== false) {
                setSubMinTitulo('');
                setSubMinDesc('');
              }
            }}
          >
            Añadir sub-bloque
          </button>
        </div>

        {saturatedMinutesInRange.length > 0 && (
          <div className="text-[11px] font-medium text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 rounded-lg px-3 py-1.5">
            Capacidad máxima ({MAX_MINUTE_COLORS}/{MAX_MINUTE_COLORS} colores) alcanzada en{' '}
            <span className="font-mono-num font-bold">
              {formatMinuteList(saturatedMinutesInRange)}
            </span>
            . Ajusta el rango o elimina un sub-bloque existente para agregar otro color.
          </div>
        )}

        {(currentHourData.subBloquesMinutos || []).map((sb, i) => {
          const sbRange = normalizeMinuteRange(sb.desde, sb.hasta);
          const sbColor = resolveCategoryColor(sb.categoria, categorias);
          return (
            <div
              key={`${sbRange.desde}-${sbRange.hasta}-${i}`}
              className="flex justify-between items-center gap-2 text-xs font-semibold bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded-lg px-3 py-1.5"
            >
              <span data-spy-sensitive="true" className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0 border border-slate-900/10"
                  style={{ backgroundColor: sbColor }}
                  title={sb.categoria}
                />
                <span className="font-mono-num truncate">
                  :{String(sbRange.desde).padStart(2, '0')} – :
                  {String(sbRange.hasta).padStart(2, '0')} · {sb.titulo || sb.categoria}
                </span>
              </span>
              <button
                type="button"
                aria-label={`Eliminar sub-bloque ${sb.titulo || sb.categoria}`}
                className="text-rose-600 dark:text-rose-400 font-bold cursor-pointer shrink-0"
                onClick={() => onRemoveMinuteSubBlock(i)}
              >
                ✕
              </button>
            </div>
          );
        })}
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
          if (!habitZoneDragOver) setHabitZoneDragOver(true);
        }}
        onDragLeave={() => setHabitZoneDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setHabitZoneDragOver(false);
          const habit = extractDraggedHabitFromTransfer(e.dataTransfer);
          if (habit) {
            if (onDropHabitOnCurrentHour) {
              onDropHabitOnCurrentHour(habit);
            } else if (!(currentHourData.costumbresActivas || []).includes(habit.nombre)) {
              onUpdateHour({
                costumbresActivas: [...(currentHourData.costumbresActivas || []), habit.nombre],
              });
            }
          }
        }}
        className={`${CARD} space-y-3 transition-all ${
          habitZoneDragOver ? 'ring-2 ring-emerald-500 bg-emerald-50/40 dark:bg-emerald-950/30' : ''
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200">
            Hábitos, Costumbres y Micro-objetivos de esta hora (suelta aquí desde la Bolsa)
          </h3>
          {activeTouchHabit && (
            <button
              type="button"
              onClick={() => {
                if (onDropHabitOnCurrentHour) {
                  onDropHabitOnCurrentHour(activeTouchHabit);
                } else if (!(currentHourData.costumbresActivas || []).includes(activeTouchHabit.nombre)) {
                  onUpdateHour({
                    costumbresActivas: [
                      ...(currentHourData.costumbresActivas || []),
                      activeTouchHabit.nombre,
                    ],
                  });
                }
              }}
              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Hand className="w-3 h-3" aria-hidden="true" />
              <span>Soltar "{activeTouchHabit.nombre}" aquí</span>
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {catalogoCHR.map((item) => {
            const active = (currentHourData.costumbresActivas || []).includes(item.nombre);
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() =>
                  onUpdateHour({
                    costumbresActivas: active
                      ? currentHourData.costumbresActivas.filter((x) => x !== item.nombre)
                      : [...currentHourData.costumbresActivas, item.nombre],
                  })
                }
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                {active ? '✓ ' : '+ '}
                {item.nombre}
              </button>
            );
          })}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!nuevaSeleccionTexto.trim()) return;
            onUpdateHour({
              seleccionesAcompanantes: [
                ...(currentHourData.seleccionesAcompanantes || []),
                nuevaSeleccionTexto.trim(),
              ],
            });
            setNuevaSeleccionTexto('');
          }}
          className="flex gap-2"
        >
          <input
            aria-label="Añadir micro-objetivo"
            className={INP}
            placeholder="Añadir ítem acompañante o micro-objetivo..."
            value={nuevaSeleccionTexto}
            onChange={(e) => setNuevaSeleccionTexto(e.target.value)}
          />
          <button type="submit" className={BTN}>
            Añadir
          </button>
        </form>

        {(currentHourData.seleccionesAcompanantes || []).length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {currentHourData.seleccionesAcompanantes.map((selTxt, idx) => (
              <span
                key={`${selTxt}-${idx}`}
                data-spy-sensitive="true"
                className="bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/70 text-emerald-900 dark:text-emerald-200 text-xs font-semibold px-2.5 py-1 rounded-lg flex items-center gap-1.5"
              >
                {selTxt}
                <button
                  type="button"
                  aria-label={`Quitar ${selTxt}`}
                  className="text-rose-600 dark:text-rose-400 font-bold cursor-pointer"
                  onClick={() =>
                    onUpdateHour({
                      seleccionesAcompanantes: currentHourData.seleccionesAcompanantes.filter(
                        (_, j) => j !== idx
                      ),
                    })
                  }
                >
                  ✕
                </button>
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
