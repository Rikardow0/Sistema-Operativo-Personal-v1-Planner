import { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Brain,
  CalendarCheck,
  CalendarHeart,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Clock,
  ListChecks,
  PieChart,
  Target,
} from 'lucide-react';
import {
  BTN,
  CARD,
  DIAS,
  INP,
  MESES,
  MODOS_SEMANA,
  PRIORIDADES,
  TIPOS_SEMANA,
} from '../constants/catalogs';
import type {
  BloqueDia,
  BotMatrixTab,
  CalendarMarker,
  Categoria,
  CeldaHora,
  CHRItem,
  CustomRangeSpace,
  DailyClusterFieldKey,
  DailyClusters,
  DailyObjective,
  DailyObjectiveMarks,
  DiaNombre,
  DiarioMatrix,
  EnfoquesMatrix,
  FechaDiaInfo,
  HistorialBloque,
  ModoBase24h,
  PendingRangeDraft,
  Prioridad,
  RangeTaskItem,
  SchedulesByDate,
  TaskItem,
} from '../types/sop';
import type { CoachSnapshot, CoachSuggestedView } from '../utils/coachAgent';
import type { WeekComplianceMetrics, WeeklyAnalysisData } from '../utils/metrics';
import { AnalyticsChartsPanel, ComplianceLineChart } from './ChartsPanel';
import { ClusterSkillPanel } from './ClusterSkillPanel';
import { CoachAgentPanel } from './CoachAgentPanel';
import { DualBoardView } from './DualBoardView';
import { GoogleTasksPanel } from './GoogleTasksPanel';

interface BotMatrixViewProps {
  activeTab: BotMatrixTab;
  onChangeTab: (tab: BotMatrixTab) => void;
  selectedYear: string;
  selectedMonthIdx: number;
  selectedWeekNum: number;
  currentIsoWeekKey: string;
  fechaDiaActivo: FechaDiaInfo;
  hoyRealInfo?: { isoDate: string; etiquetaCorta: string };
  fechasSemanaActiva: Record<DiaNombre, FechaDiaInfo>;
  info10y15Activo: { decenaLabel: string; quincenaLabel: string };
  nivelesEnfoque: Array<[string, string, string]>;
  enfoquesMatrix: EnfoquesMatrix;
  onSetEnfoqueNivel: (nivel: string, key: string, val: string) => void;
  diarioMatrix: DiarioMatrix;
  configDiarioSemanaActiva: {
    diario: string;
    proyecto: string;
    tipoSemana: string;
    modoSemana: string;
    objetivo: string;
    porDia: Partial<Record<DiaNombre, { diario?: string; proyecto?: string }>>;
  };
  onSetDiarioSemana: (patch: Record<string, unknown>) => void;
  onSetDiarioDiaSemana: (dia: DiaNombre, patch: { diario?: string; proyecto?: string }) => void;
  onReplicarDiarioMes: () => void;
  onAddDiarioCatalogo: (name: string) => void;
  onRemoveDiarioCatalogo: (name: string) => void;
  onAddProyectoCatalogo: (name: string) => void;
  onRemoveProyectoCatalogo: (name: string) => void;
  catalogoRecordatorios: string[];
  onAddRecordatorioCatalogo: (name: string) => void;
  onRemoveRecordatorioCatalogo: (name: string) => void;
  clusterTargetIso: string;
  onChangeClusterTargetIso: (iso: string) => void;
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
  onSetCampoCluster: (isoDate: string, key: DailyClusterFieldKey, valor: string) => void;
  onNavigateToHour: (dateObj: Date, hora: number) => void;
  onSyncClusterWithDayFocus: (isoDate: string, text: string) => void;
  bloquesDia: BloqueDia[];
  historialBloques: HistorialBloque[];
  onGuardarBloqueHorario: (id: string, campo: 'horaInicio' | 'horaFin', valor: number) => void;
  categorias: Record<string, Categoria>;
  tasks: TaskItem[];
  onAddTask: (titulo: string, prioridad: Prioridad, categoria: string) => void;
  onDeleteTask: (id: string) => void;
  onAssignTaskWithBot: (t: TaskItem) => void;
  onReplaceTasks?: (nextTasks: TaskItem[], toastMsg: string) => void;
  googleAccessToken?: string | null;
  connectingGoogle?: boolean;
  googleConnectError?: string | null;
  onConnectGoogle?: () => void;
  onNotify?: (msg: string) => void;
  tasks10d: RangeTaskItem[];
  tasks15d: RangeTaskItem[];
  customRanges: RangeTaskItem[];
  rangosCustomSpaces: CustomRangeSpace[];
  categoriasRangoLibre: string[];
  categorias10d: string[];
  categorias15d: string[];
  onAddCatRangoLibre: (val: string) => void;
  onAddCat10d: (val: string) => void;
  onAddCat15d: (val: string) => void;
  onAddCustomSpace: (dias: number, nombre: string, color: string) => void;
  onRemoveCustomSpace: (id: string) => void;
  onAddCatToSpace: (spaceId: string, val: string) => void;
  onRequestSaveRange: (draft: Partial<PendingRangeDraft>) => void;
  onToggleRangeDone: (origen: '10d' | '15d' | 'custom', id: string) => void;
  onDeleteRange: (origen: '10d' | '15d' | 'custom', id: string) => void;
  onAssignRangeToday: (t: RangeTaskItem, label: string) => void;
  onPropagateRangeEveryN: (t: RangeTaskItem, cadaDias: number) => void;
  calendarMarkers: CalendarMarker[];
  onAddCalendarMarker: (mk: Omit<CalendarMarker, 'id'>) => void;
  onToggleCalendarMarker: (id: string) => void;
  onDeleteCalendarMarker: (id: string) => void;
  matrixAnalysis: WeeklyAnalysisData;
  metricasCumplimientoSem: WeekComplianceMetrics;
  modoBase24h: ModoBase24h;
  onToggleModoBase24h: () => void;
  currentSchedule: Record<DiaNombre, Record<number, CeldaHora>>;
  dailyObjectives: DailyObjective[];
  dailyObjectiveMarks: DailyObjectiveMarks;
  catalogoCHR: CHRItem[];
  onToggleCumplimientoHora: (dia: DiaNombre, hora: number) => void;
  onMarcarDiaCompleto: (dia: DiaNombre) => void;
  onToggleObjetivoFranklin: (obj: DailyObjective, iso: string) => void;
  onToggleActivoObjetivo: (id: string, activo: boolean) => void;
  onAgregarObjetivo: (titulo: string) => void;
  coachSnapshot: CoachSnapshot;
  onCoachNavigateView?: (view: CoachSuggestedView) => void;
  showToast: (msg: string) => void;
}

export function BotMatrixView(props: BotMatrixViewProps) {
  const { activeTab, onChangeTab } = props;
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const [nuevoDiario, setNuevoDiario] = useState('');
  const [nuevoProyecto, setNuevoProyecto] = useState('');
  const [nuevaCatRecordatorio, setNuevaCatRecordatorio] = useState('');
  const [tTitulo, setTTitulo] = useState('');
  const [tPrio, setTPrio] = useState<Prioridad>('Media');
  const [tCat, setTCat] = useState('⚡ Productividad');

  // Estados locales de Rangos de Tiempo
  const [rLibreDias, setRLibreDias] = useState(7);
  const [rLibreTitulo, setRLibreTitulo] = useState('');
  const [rLibreClasif, setRLibreClasif] = useState('Rango Personalizado');
  const [rLibreCanon, setRLibreCanon] = useState('⚡ Productividad');
  const [rLibreColor, setRLibreColor] = useState('#0891b2');
  const [nuevaClasifLibre, setNuevaClasifLibre] = useState('');
  const [nuevoEspacioDias, setNuevoEspacioDias] = useState(21);
  const [nuevoEspacioNombre, setNuevoEspacioNombre] = useState('');
  const [nuevoEspacioColor, setNuevoEspacioColor] = useState('#0d9488');

  const [t10Titulo, setT10Titulo] = useState('');
  const [t10Clasif, setT10Clasif] = useState('Sprint 10d');
  const [t10Canon, setT10Canon] = useState('⚡ Productividad');
  const [t10Prio, setT10Prio] = useState<Prioridad>('Alta');
  const [nuevaClasif10, setNuevaClasif10] = useState('');

  const [t15Titulo, setT15Titulo] = useState('');
  const [t15Clasif, setT15Clasif] = useState('Meta Quincenal');
  const [t15Canon, setT15Canon] = useState('⚡ Productividad');
  const [t15Prio, setT15Prio] = useState<Prioridad>('Alta');
  const [nuevaClasif15, setNuevaClasif15] = useState('');

  const [spDrafts, setSpDrafts] = useState<
    Record<string, { titulo?: string; clasif?: string; canon?: string; prio?: Prioridad; nuevaClasif?: string }>
  >({});

  // Estados de Festivos y Reglas
  const [mkTipo, setMkTipo] = useState<CalendarMarker['tipo']>('diaMes');
  const [mkTitulo, setMkTitulo] = useState('');
  const [mkDiaNum, setMkDiaNum] = useState(25);
  const [mkDiaNombre, setMkDiaNombre] = useState<DiaNombre>('Viernes');
  const [mkMes, setMkMes] = useState(0);
  const [mkIsoDate, setMkIsoDate] = useState(props.fechaDiaActivo.isoDate);
  const [mkColor, setMkColor] = useState('#059669');

  useEffect(() => {
    setMkIsoDate(props.fechaDiaActivo.isoDate);
  }, [props.fechaDiaActivo.isoDate]);

  const tabs: Array<{ id: BotMatrixTab; label: string; Icon: typeof Target }> = [
    { id: 'coach', label: 'Agente Coach', Icon: Bot },
    { id: 'enfoques', label: 'Enfoques', Icon: Target },
    { id: 'diarioCfg', label: 'Clúster y Diario', Icon: Brain },
    { id: 'ciclos10y15', label: 'Rangos de tiempo', Icon: CalendarCheck },
    { id: 'fechas', label: 'Festivos y Reglas', Icon: CalendarHeart },
    { id: 'bloques', label: 'Bloques', Icon: Clock },
    { id: 'tareas', label: 'Tareas', Icon: ListChecks },
    { id: 'analitica', label: 'Analítica', Icon: PieChart },
    { id: 'cumplimiento', label: 'Cumplimiento', Icon: CheckSquare },
  ];

  const scrollTabs = (dir: number) => {
    scrollRef.current?.scrollBy({ left: dir * 220, behavior: 'smooth' });
  };

  const catKeysNonEmpty = Object.keys(props.categorias).filter((k) => k !== 'Sin Asignar');

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800/80 p-1.5 rounded-xl border border-slate-200 dark:border-slate-700">
        <button
          type="button"
          onClick={() => scrollTabs(-1)}
          aria-label="Desplazar pestañas a la izquierda"
          className="w-8 h-8 rounded-lg bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0 cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" aria-hidden="true" />
        </button>
        <div
          ref={scrollRef}
          role="tablist"
          aria-label="Secciones de Bot Matrix"
          className="flex items-center gap-1.5 overflow-x-auto flex-nowrap no-scrollbar scroll-smooth flex-1"
        >
          {tabs.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={activeTab === id}
              onClick={() => onChangeTab(id)}
              className={`shrink-0 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors flex items-center gap-1 whitespace-nowrap cursor-pointer ${
                activeTab === id
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200/80 dark:border-slate-700'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => scrollTabs(1)}
          aria-label="Desplazar pestañas a la derecha"
          className="w-8 h-8 rounded-lg bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0 cursor-pointer"
        >
          <ChevronRight className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {activeTab === 'coach' && (
        <CoachAgentPanel
          snapshot={props.coachSnapshot}
          variant="embedded"
          onNavigateView={props.onCoachNavigateView}
        />
      )}

      {activeTab === 'enfoques' && (
        <div className="grid gap-3 lg:grid-cols-2">
          {props.nivelesEnfoque.map(([nivel, nombre, key]) => (
            <div key={nivel} className={CARD}>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                {nombre} · <span className="font-mono-num text-slate-500 dark:text-slate-400">{String(key).replace('-T', '-Q')}</span>
                <textarea
                  className={`${INP} mt-1.5`}
                  rows={2}
                  placeholder="Enfoque estratégico para este nivel..."
                  value={props.enfoquesMatrix[nivel]?.[key] || ''}
                  onChange={(e) => props.onSetEnfoqueNivel(nivel, key, e.target.value)}
                />
              </label>
            </div>
          ))}
        </div>
      )}

      {activeTab === 'diarioCfg' && (
        <div className="space-y-4">
          <ClusterSkillPanel
            defaultMonthIso={props.clusterTargetIso || props.fechaDiaActivo.isoDate}
            currentMonthKey={props.hoyRealInfo?.isoDate?.slice(0, 7)}
            dailyClusters={props.dailyClusters}
            onSetCampoCluster={props.onSetCampoCluster}
          />

          <div className={`${CARD} space-y-3`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-cyan-700 dark:text-cyan-400">
                  Semana {props.selectedWeekNum} · {MESES[props.selectedMonthIdx]} {props.selectedYear}
                </p>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Diario y Proyecto asociado de la semana
                </h3>
              </div>
              <button type="button" className={BTN} onClick={props.onReplicarDiarioMes}>
                Replicar resto del mes
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Diario de la semana
                <select
                  className={`${INP} mt-1`}
                  value={props.configDiarioSemanaActiva.diario}
                  onChange={(e) => props.onSetDiarioSemana({ diario: e.target.value })}
                >
                  {props.diarioMatrix.catalogoDiarios.map((dName) => (
                    <option key={dName} value={dName}>
                      {dName}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Proyecto asociado
                <select
                  className={`${INP} mt-1`}
                  value={props.configDiarioSemanaActiva.proyecto}
                  onChange={(e) => props.onSetDiarioSemana({ proyecto: e.target.value })}
                >
                  {props.diarioMatrix.catalogoProyectos.map((pName) => (
                    <option key={pName} value={pName}>
                      {pName}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Consigna / Meta semanal
                <input
                  className={`${INP} mt-1`}
                  placeholder="Ej. Documentar avances y bloqueos..."
                  value={props.configDiarioSemanaActiva.objetivo}
                  onChange={(e) => props.onSetDiarioSemana({ objetivo: e.target.value })}
                />
              </label>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Tipo de semana operativa
                <select
                  className={`${INP} mt-1`}
                  value={props.configDiarioSemanaActiva.tipoSemana}
                  onChange={(e) => props.onSetDiarioSemana({ tipoSemana: e.target.value })}
                >
                  {TIPOS_SEMANA.map((ts) => (
                    <option key={ts} value={ts}>
                      {ts}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Modo dominante
                <select
                  className={`${INP} mt-1`}
                  value={props.configDiarioSemanaActiva.modoSemana}
                  onChange={(e) => props.onSetDiarioSemana({ modoSemana: e.target.value })}
                >
                  {MODOS_SEMANA.map((ms) => (
                    <option key={ms} value={ms}>
                      {ms}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          <div className={`${CARD} space-y-3`}>
            <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200">Ajuste por día (opcional)</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {DIAS.map((dName) => {
                const fDia = props.fechasSemanaActiva[dName];
                const ov = props.configDiarioSemanaActiva.porDia[dName] || {};
                return (
                  <div
                    key={dName}
                    className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 space-y-1.5"
                  >
                    <div className="text-xs font-bold text-slate-800 dark:text-slate-100 flex justify-between">
                      <span>{fDia.etiquetaCorta}</span>
                      {(ov.diario || ov.proyecto) && (
                        <button
                          type="button"
                          onClick={() => props.onSetDiarioDiaSemana(dName, { diario: '', proyecto: '' })}
                          className="text-[11px] text-rose-600 dark:text-rose-400 font-semibold cursor-pointer"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                    <select
                      aria-label={`Diario para ${dName}`}
                      className={INP}
                      value={ov.diario || ''}
                      onChange={(e) => props.onSetDiarioDiaSemana(dName, { diario: e.target.value })}
                    >
                      <option value="">Semanal ({props.configDiarioSemanaActiva.diario})</option>
                      {props.diarioMatrix.catalogoDiarios.map((dn) => (
                        <option key={dn} value={dn}>
                          {dn}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label={`Proyecto para ${dName}`}
                      className={INP}
                      value={ov.proyecto || ''}
                      onChange={(e) => props.onSetDiarioDiaSemana(dName, { proyecto: e.target.value })}
                    >
                      <option value="">Semanal ({props.configDiarioSemanaActiva.proyecto})</option>
                      {props.diarioMatrix.catalogoProyectos.map((pn) => (
                        <option key={pn} value={pn}>
                          {pn}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className={`${CARD} space-y-2.5`}>
              <h4 className="text-xs font-bold text-slate-700 dark:text-slate-200">Catálogo de Diarios</h4>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!nuevoDiario.trim()) return;
                  props.onAddDiarioCatalogo(nuevoDiario.trim());
                  setNuevoDiario('');
                }}
                className="flex gap-2"
              >
                <input
                  aria-label="Nuevo tipo de diario"
                  className={INP}
                  placeholder="Nuevo tipo de Diario..."
                  value={nuevoDiario}
                  onChange={(e) => setNuevoDiario(e.target.value)}
                />
                <button type="submit" className={BTN}>
                  Añadir
                </button>
              </form>
              <div className="flex flex-wrap gap-1.5">
                {props.diarioMatrix.catalogoDiarios.map((dName) => (
                  <span
                    key={dName}
                    className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold px-2.5 py-1 rounded-lg flex items-center gap-1.5"
                  >
                    {dName}
                    <button
                      type="button"
                      aria-label={`Eliminar diario ${dName}`}
                      className="text-rose-600 dark:text-rose-400 font-bold cursor-pointer"
                      onClick={() => props.onRemoveDiarioCatalogo(dName)}
                    >
                      ✕
                    </button>
                  </span>
                ))}
              </div>
            </div>

            <div className={`${CARD} space-y-2.5`}>
              <h4 className="text-xs font-bold text-slate-700 dark:text-slate-200">Catálogo de Proyectos</h4>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!nuevoProyecto.trim()) return;
                  props.onAddProyectoCatalogo(nuevoProyecto.trim());
                  setNuevoProyecto('');
                }}
                className="flex gap-2"
              >
                <input
                  aria-label="Nuevo proyecto"
                  className={INP}
                  placeholder="Nuevo Proyecto..."
                  value={nuevoProyecto}
                  onChange={(e) => setNuevoProyecto(e.target.value)}
                />
                <button type="submit" className={BTN}>
                  Añadir
                </button>
              </form>
              <div className="flex flex-wrap gap-1.5">
                {props.diarioMatrix.catalogoProyectos.map((pName) => (
                  <span
                    key={pName}
                    className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold px-2.5 py-1 rounded-lg flex items-center gap-1.5"
                  >
                    {pName}
                    <button
                      type="button"
                      aria-label={`Eliminar proyecto ${pName}`}
                      className="text-rose-600 dark:text-rose-400 font-bold cursor-pointer"
                      onClick={() => props.onRemoveProyectoCatalogo(pName)}
                    >
                      ✕
                    </button>
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className={`${CARD} space-y-2.5`} data-testid="reminder-categories-catalog">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-bold text-slate-700 dark:text-slate-200">
                Catálogo de Categorías de Recordatorio
              </h4>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Disponible en el menú desplegable de Recordatorio semanal, Pendiente y Tarea
              </span>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!nuevaCatRecordatorio.trim()) return;
                props.onAddRecordatorioCatalogo(nuevaCatRecordatorio.trim());
                setNuevaCatRecordatorio('');
              }}
              className="flex gap-2"
            >
              <input
                aria-label="Nueva categoría de recordatorio"
                className={INP}
                placeholder="Nueva categoría de recordatorio (ej. Cobros, Familia, Cliente)..."
                value={nuevaCatRecordatorio}
                onChange={(e) => setNuevaCatRecordatorio(e.target.value)}
              />
              <button type="submit" className={BTN}>
                Añadir
              </button>
            </form>
            <div className="flex flex-wrap gap-1.5">
              {props.catalogoRecordatorios.length === 0 ? (
                <span className="text-xs text-slate-500 dark:text-slate-400 italic">
                  Sin categorías personalizadas. Añade una arriba para clasificar tus recordatorios.
                </span>
              ) : (
                props.catalogoRecordatorios.map((catName) => (
                  <span
                    key={catName}
                    className="bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 text-amber-950 dark:text-amber-100 text-xs font-semibold px-2.5 py-1 rounded-lg flex items-center gap-1.5"
                  >
                    {catName}
                    <button
                      type="button"
                      aria-label={`Eliminar categoría de recordatorio ${catName}`}
                      className="text-rose-600 dark:text-rose-400 font-bold cursor-pointer"
                      onClick={() => props.onRemoveRecordatorioCatalogo(catName)}
                    >
                      ✕
                    </button>
                  </span>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'bloques' && (
        <div className={`${CARD} space-y-3`}>
          <div className="grid grid-cols-3 gap-2 text-xs font-bold text-slate-500 dark:text-slate-400">
            <span>Bloque</span>
            <span>Inicio (0–23)</span>
            <span>Fin (0–23)</span>
          </div>
          {props.bloquesDia.map((b) => (
            <div key={b.id} className="grid grid-cols-3 gap-2 items-center text-xs font-semibold text-slate-800 dark:text-slate-200">
              <span>{b.nombre}</span>
              <input
                type="number"
                aria-label={`Hora de inicio de ${b.nombre}`}
                min={0}
                max={23}
                className={INP}
                value={b.horaInicio}
                onChange={(e) => props.onGuardarBloqueHorario(b.id, 'horaInicio', Number(e.target.value))}
              />
              <input
                type="number"
                aria-label={`Hora de fin de ${b.nombre}`}
                min={0}
                max={23}
                className={INP}
                value={b.horaFin}
                onChange={(e) => props.onGuardarBloqueHorario(b.id, 'horaFin', Number(e.target.value))}
              />
            </div>
          ))}
          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-num">
            Cambios registrados en historial: {props.historialBloques.length}
          </div>
        </div>
      )}

      {activeTab === 'tareas' && (
        <div className="space-y-4">
          {props.onConnectGoogle && props.onReplaceTasks && props.onNotify && (
            <GoogleTasksPanel
              sopTasks={props.tasks}
              defaultCategory={catKeysNonEmpty[0] || '⚡ Productividad'}
              accessToken={props.googleAccessToken ?? null}
              connectingGoogle={Boolean(props.connectingGoogle)}
              connectError={props.googleConnectError ?? null}
              onConnectGoogle={props.onConnectGoogle}
              onReplaceSopTasks={props.onReplaceTasks}
              onNotify={props.onNotify}
            />
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!tTitulo.trim()) return;
              props.onAddTask(tTitulo.trim(), tPrio, tCat);
              setTTitulo('');
            }}
            className={`${CARD} grid gap-2 lg:grid-cols-4`}
          >
            <input
              aria-label="Nueva tarea"
              className={`${INP} lg:col-span-2`}
              placeholder="Nueva tarea pendiente..."
              value={tTitulo}
              onChange={(e) => setTTitulo(e.target.value)}
            />
            <select
              aria-label="Prioridad de la tarea"
              className={INP}
              value={tPrio}
              onChange={(e) => setTPrio(e.target.value as Prioridad)}
            >
              {PRIORIDADES.map((p) => (
                <option key={p} value={p}>
                  Prioridad {p}
                </option>
              ))}
            </select>
            <select
              aria-label="Canon de la tarea"
              className={INP}
              value={tCat}
              onChange={(e) => setTCat(e.target.value)}
            >
              {catKeysNonEmpty.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
            <button type="submit" className={`${BTN} lg:col-span-4`}>
              Crear tarea
            </button>
          </form>

          {props.tasks.length === 0 ? (
            <div className="bg-slate-50 dark:bg-slate-900/60 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              No tienes tareas en la cola. Crea una arriba para asignarla automáticamente en un hueco libre.
            </div>
          ) : (
            props.tasks.map((t) => (
              <div key={t.id} className={`${CARD} flex flex-wrap items-center justify-between gap-2`}>
                <div data-spy-sensitive="true">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`text-sm font-bold ${
                        t.gtaskStatus === 'completed'
                          ? 'line-through text-slate-400 dark:text-slate-500'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {t.titulo}
                    </span>
                    {t.gtaskId && (
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                          t.gtaskStatus === 'completed'
                            ? 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                            : 'bg-sky-50 dark:bg-sky-950/70 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800'
                        }`}
                      >
                        {t.gtaskStatus === 'completed' ? 'GTasks ✓' : 'Google Tasks'}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {t.prioridad} · {t.categoria}
                    {t.gtaskDue ? ` · Vence: ${t.gtaskDue}` : ''}
                    {t.asignada ? ` · Asignada: ${t.asignada}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {!t.asignada && t.gtaskStatus !== 'completed' && (
                    <button type="button" className={BTN} onClick={() => props.onAssignTaskWithBot(t)}>
                      Asignar con Bot
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label={`Eliminar tarea ${t.titulo}`}
                    className="text-rose-600 dark:text-rose-400 font-bold text-xs px-2 py-1 cursor-pointer"
                    onClick={() => props.onDeleteTask(t.id)}
                  >
                    ✕
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === 'ciclos10y15' && (
        <div className="space-y-4">
          <div className={`${CARD} space-y-3`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-cyan-700 dark:text-cyan-400">Rangos de Tiempo Personalizados</p>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Crea tareas por N días o añade nuevas cajas fijas
                </h3>
              </div>
              <div className="flex flex-wrap gap-1">
                {[3, 5, 7, 10, 15, 21, 30, 45, 60, 90].map((dPreset) => (
                  <button
                    key={dPreset}
                    type="button"
                    onClick={() => setRLibreDias(dPreset)}
                    className={`px-2 py-1 rounded-lg text-xs font-mono-num font-semibold border cursor-pointer ${
                      rLibreDias === dPreset
                        ? 'bg-cyan-600 text-white border-cyan-600'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                    }`}
                  >
                    {dPreset}d
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <input
                aria-label="Nueva clasificación de rango libre"
                className={`${INP} flex-1 min-w-[180px]`}
                placeholder="Nueva clasificación (ej. Reto 21d, Entregable)..."
                value={nuevaClasifLibre}
                onChange={(e) => setNuevaClasifLibre(e.target.value)}
              />
              <button
                type="button"
                className={BTN}
                onClick={() => {
                  const v = nuevaClasifLibre.trim();
                  if (!v) return;
                  props.onAddCatRangoLibre(v);
                  setRLibreClasif(v);
                  setNuevaClasifLibre('');
                }}
              >
                + Clasificación
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-6 gap-2 bg-slate-50 dark:bg-slate-800/70 p-3 rounded-xl border border-slate-200 dark:border-slate-700 items-center">
              <input
                aria-label="Título del rango personalizado"
                className={`${INP} md:col-span-2`}
                placeholder="Tarea o meta para el rango de días..."
                value={rLibreTitulo}
                onChange={(e) => setRLibreTitulo(e.target.value)}
              />
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1">
                <span>Días:</span>
                <input
                  type="number"
                  min={1}
                  max={3650}
                  className="w-full font-mono-num font-bold text-xs text-slate-900 dark:text-slate-100 bg-transparent focus:outline-none"
                  value={rLibreDias}
                  onChange={(e) => setRLibreDias(Number(e.target.value))}
                />
              </label>
              <select
                aria-label="Clasificación rango libre"
                className={INP}
                value={rLibreClasif}
                onChange={(e) => setRLibreClasif(e.target.value)}
              >
                {props.categoriasRangoLibre.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <select
                aria-label="Canon rango libre"
                className={INP}
                value={rLibreCanon}
                onChange={(e) => setRLibreCanon(e.target.value)}
              >
                {catKeysNonEmpty.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
              <div className="flex gap-1.5">
                <input
                  type="color"
                  aria-label="Color del rango"
                  className="w-9 h-8 rounded border border-slate-200 cursor-pointer shrink-0"
                  value={rLibreColor}
                  onChange={(e) => setRLibreColor(e.target.value)}
                />
                <button
                  type="button"
                  className={`${BTN} flex-1`}
                  onClick={() => {
                    props.onRequestSaveRange({
                      destino: 'custom',
                      titulo: rLibreTitulo,
                      clasificacion: rLibreClasif,
                      canon: rLibreCanon,
                      prioridad: 'Alta',
                      diasRango: Number(rLibreDias) || 7,
                      color: rLibreColor,
                    });
                    if (rLibreTitulo.trim()) setRLibreTitulo('');
                  }}
                >
                  Guardar ({rLibreDias}d)
                </button>
              </div>
            </div>

            <div className="bg-cyan-50/50 dark:bg-cyan-950/30 border border-cyan-200/70 dark:border-cyan-900/60 rounded-xl p-2.5 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-cyan-900 dark:text-cyan-200">
                Crear nueva caja fija de N días (como las de 10d y 15d):
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  type="number"
                  aria-label="Días de la nueva caja"
                  min={1}
                  max={3650}
                  className={`${INP} !w-20`}
                  value={nuevoEspacioDias}
                  onChange={(e) => setNuevoEspacioDias(Number(e.target.value))}
                />
                <input
                  aria-label="Nombre de la nueva caja"
                  className={`${INP} !w-44`}
                  placeholder="Ej. Rango 21 Días..."
                  value={nuevoEspacioNombre}
                  onChange={(e) => setNuevoEspacioNombre(e.target.value)}
                />
                <input
                  type="color"
                  aria-label="Color de la nueva caja"
                  className="w-8 h-8 rounded border border-slate-200 dark:border-slate-700 cursor-pointer"
                  value={nuevoEspacioColor}
                  onChange={(e) => setNuevoEspacioColor(e.target.value)}
                />
                <button
                  type="button"
                  className="bg-cyan-600 hover:bg-cyan-700 text-white font-semibold text-xs px-3 py-1.5 rounded-lg cursor-pointer"
                  onClick={() => {
                    const dNum = Math.max(1, Number(nuevoEspacioDias) || 7);
                    const nom = nuevoEspacioNombre.trim() || `Clasificador de ${dNum} Días`;
                    props.onAddCustomSpace(dNum, nom, nuevoEspacioColor);
                    setNuevoEspacioNombre('');
                  }}
                >
                  + Caja {nuevoEspacioDias || 7}d
                </button>
              </div>
            </div>

            {props.customRanges.filter((x) => !x.spaceId).length > 0 && (
              <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                {props.customRanges
                  .filter((x) => !x.spaceId)
                  .map((t) => (
                    <div
                      key={t.id}
                      className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700 rounded-xl p-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <label data-spy-sensitive="true" className="flex items-center gap-2 font-semibold flex-1">
                        <input
                          type="checkbox"
                          checked={!!t.hecha}
                          onChange={() => props.onToggleRangeDone('custom', t.id)}
                        />
                        <span
                          className="px-2 py-0.5 rounded text-[11px] font-mono-num font-bold text-white"
                          style={{ backgroundColor: t.color || '#0891b2' }}
                        >
                          {t.diasRango}d
                        </span>
                        <span className={t.hecha ? 'line-through text-slate-400' : 'text-slate-800 dark:text-slate-100'}>
                          [{t.clasificacion}] {t.titulo}{' '}
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            ({t.canon}
                            {t.fechaInicio ? ` · ${t.fechaInicio} → ${t.fechaFin}` : ''})
                          </span>
                        </span>
                      </label>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => props.onRequestSaveRange({ ...t, idExistente: t.id, destino: 'custom' })}
                          className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold text-[11px] px-2 py-1 rounded cursor-pointer"
                        >
                          Fecha
                        </button>
                        <button
                          type="button"
                          onClick={() => props.onAssignRangeToday(t, `${t.diasRango}d`)}
                          className="bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-semibold text-[11px] px-2 py-1 rounded cursor-pointer"
                        >
                          Hoy
                        </button>
                        <button
                          type="button"
                          onClick={() => props.onPropagateRangeEveryN(t, Number(t.diasRango) || 7)}
                          className="bg-cyan-600 text-white font-semibold text-[11px] px-2 py-1 rounded cursor-pointer"
                        >
                          Cada {t.diasRango}d
                        </button>
                        <button
                          type="button"
                          aria-label={`Eliminar rango ${t.titulo}`}
                          onClick={() => props.onDeleteRange('custom', t.id)}
                          className="text-rose-600 dark:text-rose-400 font-bold px-1.5 cursor-pointer"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Caja 10 Días */}
            <div className={`${CARD} space-y-3`}>
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-violet-700 dark:text-violet-400">Ciclo Cada 10 Días</p>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Clasificador Decenal ({props.info10y15Activo.decenaLabel})
                  </h3>
                </div>
                <span className="text-xs font-mono-num text-slate-500 dark:text-slate-400">{props.tasks10d.length} reg.</span>
              </div>
              <div className="flex gap-1.5">
                <input
                  aria-label="Nueva clasificación 10 días"
                  className={INP}
                  placeholder="Nueva clasificación 10d..."
                  value={nuevaClasif10}
                  onChange={(e) => setNuevaClasif10(e.target.value)}
                />
                <button
                  type="button"
                  className={BTN}
                  onClick={() => {
                    const v = nuevaClasif10.trim();
                    if (!v) return;
                    props.onAddCat10d(v);
                    setT10Clasif(v);
                    setNuevaClasif10('');
                  }}
                >
                  + Clasif
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2 bg-slate-50 dark:bg-slate-800/70 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
                <input
                  aria-label="Tarea para ciclo de 10 días"
                  className={`${INP} col-span-2`}
                  placeholder="Tarea para cada 10 días..."
                  value={t10Titulo}
                  onChange={(e) => setT10Titulo(e.target.value)}
                />
                <select className={INP} value={t10Clasif} onChange={(e) => setT10Clasif(e.target.value)}>
                  {props.categorias10d.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <select className={INP} value={t10Canon} onChange={(e) => setT10Canon(e.target.value)}>
                  {catKeysNonEmpty.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
                <select
                  className={INP}
                  value={t10Prio}
                  onChange={(e) => setT10Prio(e.target.value as Prioridad)}
                >
                  {PRIORIDADES.map((p) => (
                    <option key={p} value={p}>
                      Prioridad {p}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className={BTN}
                  onClick={() => {
                    props.onRequestSaveRange({
                      destino: '10d',
                      titulo: t10Titulo,
                      clasificacion: t10Clasif,
                      canon: t10Canon,
                      prioridad: t10Prio,
                      diasRango: 10,
                      color: '#7c3aed',
                    });
                    if (t10Titulo.trim()) setT10Titulo('');
                  }}
                >
                  Guardar 10 Días
                </button>
              </div>
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {props.tasks10d.map((t) => (
                  <div
                    key={t.id}
                    className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700 rounded-lg p-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <label data-spy-sensitive="true" className="flex items-center gap-2 font-semibold flex-1">
                      <input
                        type="checkbox"
                        checked={!!t.hecha}
                        onChange={() => props.onToggleRangeDone('10d', t.id)}
                      />
                      <span className={t.hecha ? 'line-through text-slate-400' : 'text-slate-800 dark:text-slate-100'}>
                        [{t.clasificacion}] {t.titulo}{' '}
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          ({t.fechaInicio ? `${t.fechaInicio} → ${t.fechaFin}` : t.canon})
                        </span>
                      </span>
                    </label>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => props.onAssignRangeToday(t, '10d')}
                        className="bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-semibold text-[11px] px-2 py-1 rounded cursor-pointer"
                      >
                        Hoy
                      </button>
                      <button
                        type="button"
                        onClick={() => props.onPropagateRangeEveryN(t, 10)}
                        className="bg-violet-600 text-white font-semibold text-[11px] px-2 py-1 rounded cursor-pointer"
                      >
                        10d
                      </button>
                      <button
                        type="button"
                        aria-label={`Eliminar ${t.titulo}`}
                        onClick={() => props.onDeleteRange('10d', t.id)}
                        className="text-rose-600 dark:text-rose-400 font-bold px-1 cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Caja 15 Días */}
            <div className={`${CARD} space-y-3`}>
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-pink-700 dark:text-pink-400">Ciclo Cada 15 Días</p>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Clasificador Quincenal ({props.info10y15Activo.quincenaLabel})
                  </h3>
                </div>
                <span className="text-xs font-mono-num text-slate-500 dark:text-slate-400">{props.tasks15d.length} reg.</span>
              </div>
              <div className="flex gap-1.5">
                <input
                  aria-label="Nueva clasificación 15 días"
                  className={INP}
                  placeholder="Nueva clasificación 15d..."
                  value={nuevaClasif15}
                  onChange={(e) => setNuevaClasif15(e.target.value)}
                />
                <button
                  type="button"
                  className={BTN}
                  onClick={() => {
                    const v = nuevaClasif15.trim();
                    if (!v) return;
                    props.onAddCat15d(v);
                    setT15Clasif(v);
                    setNuevaClasif15('');
                  }}
                >
                  + Clasif
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2 bg-slate-50 dark:bg-slate-800/70 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
                <input
                  aria-label="Tarea para ciclo de 15 días"
                  className={`${INP} col-span-2`}
                  placeholder="Tarea para cada 15 días..."
                  value={t15Titulo}
                  onChange={(e) => setT15Titulo(e.target.value)}
                />
                <select className={INP} value={t15Clasif} onChange={(e) => setT15Clasif(e.target.value)}>
                  {props.categorias15d.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <select className={INP} value={t15Canon} onChange={(e) => setT15Canon(e.target.value)}>
                  {catKeysNonEmpty.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
                <select
                  className={INP}
                  value={t15Prio}
                  onChange={(e) => setT15Prio(e.target.value as Prioridad)}
                >
                  {PRIORIDADES.map((p) => (
                    <option key={p} value={p}>
                      Prioridad {p}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className={BTN}
                  onClick={() => {
                    props.onRequestSaveRange({
                      destino: '15d',
                      titulo: t15Titulo,
                      clasificacion: t15Clasif,
                      canon: t15Canon,
                      prioridad: t15Prio,
                      diasRango: 15,
                      color: '#db2777',
                    });
                    if (t15Titulo.trim()) setT15Titulo('');
                  }}
                >
                  Guardar 15 Días
                </button>
              </div>
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {props.tasks15d.map((t) => (
                  <div
                    key={t.id}
                    className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700 rounded-lg p-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <label data-spy-sensitive="true" className="flex items-center gap-2 font-semibold flex-1">
                      <input
                        type="checkbox"
                        checked={!!t.hecha}
                        onChange={() => props.onToggleRangeDone('15d', t.id)}
                      />
                      <span className={t.hecha ? 'line-through text-slate-400' : 'text-slate-800 dark:text-slate-100'}>
                        [{t.clasificacion}] {t.titulo}{' '}
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          ({t.fechaInicio ? `${t.fechaInicio} → ${t.fechaFin}` : t.canon})
                        </span>
                      </span>
                    </label>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => props.onAssignRangeToday(t, '15d')}
                        className="bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-semibold text-[11px] px-2 py-1 rounded cursor-pointer"
                      >
                        Hoy
                      </button>
                      <button
                        type="button"
                        onClick={() => props.onPropagateRangeEveryN(t, 15)}
                        className="bg-pink-600 text-white font-semibold text-[11px] px-2 py-1 rounded cursor-pointer"
                      >
                        15d
                      </button>
                      <button
                        type="button"
                        aria-label={`Eliminar ${t.titulo}`}
                        onClick={() => props.onDeleteRange('15d', t.id)}
                        className="text-rose-600 dark:text-rose-400 font-bold px-1 cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Cajas personalizadas de N días */}
            {props.rangosCustomSpaces.map((sp) => {
              const itemsSp = props.customRanges.filter((x) => x.spaceId === sp.id);
              const draft = spDrafts[sp.id] || {};
              const titVal = draft.titulo || '';
              const clasifVal = draft.clasif || sp.clasificaciones[0] || `Sprint ${sp.dias}d`;
              const canonVal = draft.canon || '⚡ Productividad';
              const prioVal = draft.prio || 'Alta';
              const nuevaCl = draft.nuevaClasif || '';
              const setDraft = (patch: Partial<typeof draft>) =>
                setSpDrafts((prev) => ({ ...prev, [sp.id]: { ...(prev[sp.id] || {}), ...patch } }));

              return (
                <div key={sp.id} className={`${CARD} space-y-3`}>
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs font-semibold" style={{ color: sp.color }}>
                        Espacio Cada {sp.dias} Días
                      </p>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{sp.nombre}</h3>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono-num text-slate-500 dark:text-slate-400">{itemsSp.length} reg.</span>
                      <button
                        type="button"
                        aria-label={`Eliminar caja ${sp.nombre}`}
                        onClick={() => props.onRemoveCustomSpace(sp.id)}
                        className="text-rose-600 dark:text-rose-400 font-bold text-xs px-1 cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      className={INP}
                      placeholder={`Nueva clasificación ${sp.dias}d...`}
                      value={nuevaCl}
                      onChange={(e) => setDraft({ nuevaClasif: e.target.value })}
                    />
                    <button
                      type="button"
                      className={BTN}
                      onClick={() => {
                        if (!nuevaCl.trim()) return;
                        props.onAddCatToSpace(sp.id, nuevaCl.trim());
                        setDraft({ nuevaClasif: '', clasif: nuevaCl.trim() });
                      }}
                    >
                      + Clasif
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2 bg-slate-50 dark:bg-slate-800/70 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
                    <input
                      className={`${INP} col-span-2`}
                      placeholder={`Tarea cada ${sp.dias} días...`}
                      value={titVal}
                      onChange={(e) => setDraft({ titulo: e.target.value })}
                    />
                    <select className={INP} value={clasifVal} onChange={(e) => setDraft({ clasif: e.target.value })}>
                      {sp.clasificaciones.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <select className={INP} value={canonVal} onChange={(e) => setDraft({ canon: e.target.value })}>
                      {catKeysNonEmpty.map((k) => (
                        <option key={k} value={k}>
                          {k}
                        </option>
                      ))}
                    </select>
                    <select
                      className={INP}
                      value={prioVal}
                      onChange={(e) => setDraft({ prio: e.target.value as Prioridad })}
                    >
                      {PRIORIDADES.map((p) => (
                        <option key={p} value={p}>
                          Prioridad {p}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className={BTN}
                      onClick={() => {
                        props.onRequestSaveRange({
                          destino: 'custom',
                          spaceId: sp.id,
                          titulo: titVal,
                          clasificacion: clasifVal,
                          canon: canonVal,
                          prioridad: prioVal,
                          diasRango: sp.dias,
                          color: sp.color,
                        });
                        if (titVal.trim()) setDraft({ titulo: '' });
                      }}
                    >
                      Guardar {sp.dias}d
                    </button>
                  </div>
                  <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                    {itemsSp.map((t) => (
                      <div
                        key={t.id}
                        className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700 rounded-lg p-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <label data-spy-sensitive="true" className="flex items-center gap-2 font-semibold flex-1">
                          <input
                            type="checkbox"
                            checked={!!t.hecha}
                            onChange={() => props.onToggleRangeDone('custom', t.id)}
                          />
                          <span className={t.hecha ? 'line-through text-slate-400' : 'text-slate-800 dark:text-slate-100'}>
                            [{t.clasificacion}] {t.titulo}
                          </span>
                        </label>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => props.onAssignRangeToday(t, `${sp.dias}d`)}
                            className="bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-semibold text-[11px] px-2 py-1 rounded cursor-pointer"
                          >
                            Hoy
                          </button>
                          <button
                            type="button"
                            aria-label={`Eliminar ${t.titulo}`}
                            onClick={() => props.onDeleteRange('custom', t.id)}
                            className="text-rose-600 dark:text-rose-400 font-bold px-1 cursor-pointer"
                          >
                            ✕
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {activeTab === 'fechas' && (
        <div className="space-y-4">
          <div className={`${CARD} space-y-3`}>
            <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200">
              Días Festivos, Cumpleaños y Reglas de Calendario
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
              <select
                aria-label="Tipo de regla de calendario"
                className={INP}
                value={mkTipo}
                onChange={(e) => setMkTipo(e.target.value as CalendarMarker['tipo'])}
              >
                <option value="diaMes">Número de cada mes (ej. día 25)</option>
                <option value="diaSemanaNumero">Día semana + Número (ej. Viernes 13)</option>
                <option value="festivo">Día Festivo Anual</option>
                <option value="cumpleanos">Cumpleaños Anual</option>
                <option value="fechaExacta">Fecha Exacta</option>
              </select>
              <input
                aria-label="Título de la regla"
                className={`${INP} md:col-span-2`}
                placeholder="Título (ej. Día de pago, Cumpleaños)..."
                value={mkTitulo}
                onChange={(e) => setMkTitulo(e.target.value)}
              />
              <input
                type="color"
                aria-label="Color de la regla"
                className="w-full h-9 rounded-lg border border-slate-200 cursor-pointer"
                value={mkColor}
                onChange={(e) => setMkColor(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-2 items-center">
              {mkTipo === 'diaSemanaNumero' && (
                <select
                  aria-label="Día de la semana"
                  className={INP}
                  value={mkDiaNombre}
                  onChange={(e) => setMkDiaNombre(e.target.value as DiaNombre)}
                >
                  {DIAS.map((d) => (
                    <option key={d} value={d}>
                      Todos los {d}
                    </option>
                  ))}
                </select>
              )}
              {(mkTipo === 'festivo' || mkTipo === 'cumpleanos') && (
                <select
                  aria-label="Mes"
                  className={INP}
                  value={mkMes}
                  onChange={(e) => setMkMes(Number(e.target.value))}
                >
                  {MESES.map((m, i) => (
                    <option key={m} value={i}>
                      {m}
                    </option>
                  ))}
                </select>
              )}
              {mkTipo !== 'fechaExacta' ? (
                <input
                  type="number"
                  aria-label="Día del mes"
                  min={1}
                  max={31}
                  className={INP}
                  value={mkDiaNum}
                  onChange={(e) => setMkDiaNum(Number(e.target.value))}
                />
              ) : (
                <input
                  type="date"
                  aria-label="Fecha exacta"
                  className={INP}
                  value={mkIsoDate}
                  onChange={(e) => setMkIsoDate(e.target.value)}
                />
              )}
              <button
                type="button"
                className={`${BTN} md:col-span-2`}
                onClick={() => {
                  if (!mkTitulo.trim()) {
                    props.showToast('Escribe un título para la regla o fecha');
                    return;
                  }
                  props.onAddCalendarMarker({
                    tipo: mkTipo,
                    titulo: mkTitulo.trim(),
                    diaNumero: Number(mkDiaNum) || 1,
                    diaNombre: mkDiaNombre,
                    mes: Number(mkMes) || 0,
                    isoDate: mkIsoDate || props.fechaDiaActivo.isoDate,
                    color: mkColor,
                    activo: true,
                  });
                  setMkTitulo('');
                }}
              >
                + Agregar Regla / Fecha
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {props.calendarMarkers.map((m) => (
              <div key={m.id} className={`${CARD} flex items-center justify-between gap-2`}>
                <div className="flex items-center gap-2.5">
                  <input
                    type="checkbox"
                    aria-label={`Activar ${m.titulo}`}
                    checked={m.activo !== false}
                    onChange={() => props.onToggleCalendarMarker(m.id)}
                  />
                  <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: m.color }} />
                  <div data-spy-sensitive="true">
                    <div className="text-xs font-bold text-slate-800 dark:text-slate-100">{m.titulo}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {m.tipo === 'diaMes' && `Cada mes el día ${m.diaNumero}`}
                      {m.tipo === 'diaSemanaNumero' && `Cada ${m.diaNombre} ${m.diaNumero}`}
                      {m.tipo === 'festivo' && `Festivo anual: ${m.diaNumero} de ${MESES[m.mes || 0]}`}
                      {m.tipo === 'cumpleanos' && `Cumpleaños: ${m.diaNumero} de ${MESES[m.mes || 0]}`}
                      {m.tipo === 'fechaExacta' && `Fecha exacta: ${m.isoDate}`}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label={`Eliminar regla ${m.titulo}`}
                  onClick={() => props.onDeleteCalendarMarker(m.id)}
                  className="text-rose-600 dark:text-rose-400 text-xs font-bold px-1.5 cursor-pointer"
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'analitica' && (
        <div className="space-y-4">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {props.matrixAnalysis.periodLabel} vs. {props.matrixAnalysis.prevPeriodLabel}
          </h2>
          <AnalyticsChartsPanel analysisData={props.matrixAnalysis} categorias={props.categorias} />
          <ComplianceLineChart metrics={props.metricasCumplimientoSem} />
        </div>
      )}

      {activeTab === 'cumplimiento' && (
        <DualBoardView
          metrics={props.metricasCumplimientoSem}
          modoBase24h={props.modoBase24h}
          onToggleModoBase24h={props.onToggleModoBase24h}
          currentSchedule={props.currentSchedule}
          fechasSemanaActiva={props.fechasSemanaActiva}
          categorias={props.categorias}
          dailyObjectives={props.dailyObjectives}
          dailyObjectiveMarks={props.dailyObjectiveMarks}
          catalogoCHR={props.catalogoCHR}
          onToggleCumplimientoHora={props.onToggleCumplimientoHora}
          onMarcarDiaCompleto={props.onMarcarDiaCompleto}
          onToggleObjetivoFranklin={props.onToggleObjetivoFranklin}
          onToggleActivoObjetivo={props.onToggleActivoObjetivo}
          onAgregarObjetivo={props.onAgregarObjetivo}
        />
      )}
    </div>
  );
}
