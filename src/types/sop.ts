export type DiaNombre =
  | 'Lunes'
  | 'Martes'
  | 'Miércoles'
  | 'Jueves'
  | 'Viernes'
  | 'Sábado'
  | 'Domingo';

export type PeriodoId = 'P1' | 'P2' | 'P3' | 'P4';
export type Prioridad = 'Alta' | 'Media' | 'Baja';
export type AlcanceFijo = 'semana' | 'mes' | 'trimestre' | 'semestre' | 'anio' | 'periodo';
export type TipoAsignacion = 'Variable' | 'Fija';
export type EstadoCelda = 'Pendiente' | 'Cumplido';
export type ModoBase24h = 'asignadas' | '24h';
export type TipoBloqueNota = 'recordatorio' | 'pendiente' | 'tarea';

export type MainTab = 'agenda' | 'botmatrix' | 'diario' | 'herramientas';
export type AgendaViewMode = 'bloquesDia' | 'tabla' | 'tableroDoble' | 'modoManana';
export type NavSubView = 'semana' | 'hora' | 'minutos';
export type MobileDrill = 'days' | 'blocks' | 'hours' | 'hourCommand' | 'minutes';
export type BotMatrixTab =
  | 'coach'
  | 'enfoques'
  | 'diarioCfg'
  | 'ciclos10y15'
  | 'fechas'
  | 'bloques'
  | 'tareas'
  | 'analitica'
  | 'cumplimiento';
export type ToolsSubTab = 'pinceles' | 'noticias' | 'finanzas' | 'respaldo';

export interface CicloConfig {
  anioBase: number;
}

export interface UiState {
  mainTab: MainTab;
  navSubView: NavSubView;
  mobileDrill: MobileDrill;
  agendaViewMode: AgendaViewMode;
  quickMarkMode: boolean;
  modoBase24h: ModoBase24h;
  autoSyncHoy: boolean;
  selectedBlockId: string;
  selectedPeriodo: PeriodoId;
  selectedYear: string;
  selectedSemester: number;
  selectedTrimester: number;
  selectedMonthIdx: number;
  selectedWeekNum: number;
  selectedDia: DiaNombre;
  selectedHora: number;
  botMatrixTab: BotMatrixTab;
  toolsSubTab: ToolsSubTab;
  diasReplica?: DiaNombre[];
}

export interface Categoria {
  nombre: string;
  emoji: string;
  shortLabel: string;
  color: string;
  icon?: string;
  meta: number;
}

export interface BloqueDia {
  id: string;
  nombre: string;
  horaInicio: number;
  horaFin: number;
  cardBg: string;
  cardBorder: string;
  titleColor: string;
  iconColor: string;
  canonDefault: string;
}

export interface HistorialBloque {
  fecha: string;
  bloque: string;
  campo: 'horaInicio' | 'horaFin';
  de: number;
  a: number;
}

export interface SubBloqueMinuto {
  desde: number;
  hasta: number;
  titulo: string;
  categoria: string;
}

export interface CeldaHora {
  categoria: string;
  actividad: string;
  descripcion: string;
  prioridad: Prioridad;
  estado: EstadoCelda;
  tipoAsignacion: TipoAsignacion;
  alcanceFijo: AlcanceFijo;
  aceptaTareas: boolean;
  costumbresActivas: string[];
  seleccionesAcompanantes: string[];
  archivos: string[];
  subBloquesMinutos: SubBloqueMinuto[];
  /** Metadatos opcionales de sincronización bidireccional con Google Calendar. */
  gcalEventId?: string;
  gcalCalendarId?: string;
  gcalStatus?: 'pendiente' | 'procesado' | 'error' | 'normal';
  gcalDocUrl?: string;
  gcalLastSync?: string;
  /** Clasificación rápida del bloque como recordatorio semanal, pendiente o tarea. */
  tipoNota?: TipoBloqueNota | null;
  /** Categoría del recordatorio elegida desde el catálogo de Bot Matrix. */
  categoriaRecordatorio?: string;
  /** Indica si este bloque fue aplicado como recordatorio en toda la semana activa. */
  recordatorioSemanal?: boolean;
}

export interface CeldaMinuto {
  minute: number;
  categoria: string;
  actividad: string;
  descripcion?: string;
  estado: EstadoCelda;
}

/** Horarios indexados estrictamente por fecha ISO (YYYY-MM-DD) -> hora (0..23). Elimina duplicados entre meses. */
export type SchedulesByDate = Record<string, Record<number, CeldaHora>>;

/** Minutos indexados estrictamente por `${isoDate}-${hora}` -> minuto (0..59). */
export type MinutesByDateHour = Record<string, Record<number, CeldaMinuto>>;

export type EnfoquesMatrix = Record<string, Record<string, string>>;

export interface CHRItem {
  id: string;
  tipo: 'Costumbre' | 'Hábito' | 'Rutina';
  nombre: string;
  cantidad?: number;
  unidad?: 'rep' | 'seg';
  vecesDia?: number;
  cumplimiento?: Record<string, number>;
}

export interface DailyObjective {
  id: string;
  chrId: string | null;
  tipo: string;
  nombre: string;
  metaSemanal: number;
  activo: boolean;
}

export type DailyObjectiveMarks = Record<string, Record<string, boolean>>;

export interface TaskItem {
  id: string;
  titulo: string;
  prioridad: Prioridad;
  categoria: string;
  asignada: string | null;
  /** Metadatos opcionales de sincronización bidireccional con Google Tasks. */
  gtaskId?: string;
  gtaskListId?: string;
  gtaskStatus?: 'needsAction' | 'completed';
  gtaskDue?: string;
  gtaskNotes?: string;
  gtaskLastSync?: string;
}

export interface RangeTaskItem {
  id: string;
  titulo: string;
  clasificacion: string;
  canon: string;
  prioridad: Prioridad;
  diasRango: number;
  fechaInicio: string;
  fechaFin: string;
  repetirCiclo: boolean;
  color: string;
  spaceId: string | null;
  decenaKey?: string;
  quincenaKey?: string;
  hecha: boolean;
}

export interface ActiveRangeInfo extends RangeTaskItem {
  origen: string;
  diaActualConteo: number;
  diasTotales: number;
  diasRestantes: number;
  etiquetaConteo: string;
}

export interface CustomRangeSpace {
  id: string;
  dias: number;
  nombre: string;
  color: string;
  clasificaciones: string[];
}

export interface CalendarMarker {
  id: string;
  tipo: 'festivo' | 'cumpleanos' | 'diaMes' | 'diaSemanaNumero' | 'fechaExacta';
  titulo: string;
  color: string;
  activo: boolean;
  mes?: number;
  diaNumero?: number;
  diaNombre?: DiaNombre;
  isoDate?: string;
}

export interface NewsCustomMsg {
  id: string;
  texto: string;
  activo: boolean;
}

export interface NewsConfig {
  mostrarBarra: boolean;
  modoRandom: boolean;
  intervaloSeg: number;
  diasAvisoEventos: number;
  fuentes: {
    proximoEvento: boolean;
    festivos: boolean;
    cumpleanos: boolean;
    reglasNumeros: boolean;
    analisisDatos: boolean;
    cumplimientoSemanal: boolean;
    tareasPendientes: boolean;
    tareas10y15: boolean;
    notasDiario: boolean;
    enfoques: boolean;
    horasVaciasManana: boolean;
    clusterDia: boolean;
    mensajesCustom: boolean;
  };
  mensajesCustom: NewsCustomMsg[];
}

export interface DiarioSemanaConfig {
  diario?: string;
  proyecto?: string;
  tipoSemana?: string;
  modoSemana?: string;
  objetivo?: string;
  porDia?: Partial<Record<DiaNombre, { diario?: string; proyecto?: string }>>;
}

export interface DiarioMatrix {
  catalogoDiarios: string[];
  catalogoProyectos: string[];
  catalogoRecordatorios?: string[];
  porSemana: Record<string, DiarioSemanaConfig>;
}

export interface DiaryEntry {
  id: string;
  fecha: string;
  semanaKey: string;
  diarioTipo: string;
  proyecto: string;
  texto: string;
  canon: string;
  color: string;
  img: string | null;
  notificar: boolean;
}

export type DailyClusterFieldKey =
  | 'tema'
  | 'logro'
  | 'pildoras'
  | 'podcast'
  | 'audiolibro'
  | 'libro'
  | 'cursos'
  | 'documental'
  | 'teoria';

export type DailyClusterEntry = Partial<Record<DailyClusterFieldKey, string>> & {
  logroConseguido?: boolean;
};

export type DailyClusters = Record<string, DailyClusterEntry>;

export interface DriveBridgeConfig {
  webhookUrl: string;
  token: string;
  autoSync: boolean;
  lastSync: string | null;
  lastStatus: 'idle' | 'ok' | 'error';
  lastError?: string | null;
}

export interface FinanzasData {
  totalDeuda: number;
  totalGanancia: number;
  totalPagado: number;
  llegadoEnElMes: number;
}

export interface IngresoItem {
  id: string;
  anio: string;
  mes: number;
  fecha: string;
  concepto: string;
  monto: number;
}

export interface FechaDiaInfo {
  dateObj: Date;
  diaNombre: DiaNombre;
  diaNumero: number;
  mesCorto: string;
  mesNombre: string;
  mesIdx: number;
  anioReal: number;
  esMesActual: boolean;
  isoDate: string;
  isoWeekKey: string;
  etiquetaCompleta: string;
  etiquetaCorta: string;
  soloFecha: string;
}

export interface NewsItem {
  tipo: string;
  color: string;
  texto: string;
}

export type NotificationScheduleKind = 'diaria' | 'semanal' | 'fechaExacta' | 'intervalo';

export interface ScheduledNotificationRule {
  id: string;
  titulo: string;
  mensaje: string;
  tipoProgramacion: NotificationScheduleKind;
  hora: string;
  diasSemana: DiaNombre[];
  fechaIso?: string;
  intervaloMin?: number;
  desdeHora?: string;
  hastaHora?: string;
  minutosAntes: number;
  sonido: boolean;
  vibrar: boolean;
  activa: boolean;
  vincularVista: MainTab;
  creadaEn: string;
}

export interface NotificationsConfig {
  enabled: boolean;
  soundEnabled: boolean;
  vibrateEnabled: boolean;
  quietHoursEnabled: boolean;
  quietStart: string;
  quietEnd: string;
  agendaAlertsEnabled: boolean;
  agendaMinutesBefore: number;
  agendaOnlyAssigned: boolean;
  agendaOnlyPending: boolean;
  agendaOnlyHighPriority: boolean;
  minuteSubBlocksEnabled: boolean;
  rules: ScheduledNotificationRule[];
}

export type WeeklyCalendarSyncScope = 'all_assigned' | 'specialist_only';
export type WeeklyCalendarSyncTarget = 'current' | 'next';

export interface WeeklyCalendarSyncConfig {
  enabled: boolean;
  dayOfWeek: DiaNombre;
  hour: number;
  weekTarget: WeeklyCalendarSyncTarget;
  scope: WeeklyCalendarSyncScope;
  durationMinutes: number;
  calendarId: string;
  calendarSummary: string;
  lastUploadedWeekKey: string | null;
  lastUploadedAt: string | null;
  lastUploadedCount: number;
  lastUploadedCalendar: string | null;
  lastError: string | null;
  dismissedWeekKey: string | null;
  updatedAt?: string | null;
  /** Cuando es true (por defecto), al pulsar Guardar se ofrece enviar las horas y detalles de la semana a Google Calendar. */
  syncOnSavePrompt?: boolean;
}

export interface DailyCalendarSyncConfig {
  enabled: boolean;
  autoPushOnEdit: boolean;
  autoPullDaily: boolean;
  bidirectional: boolean;
  calendarId: string;
  calendarSummary: string;
  dedicatedCalendarName: string;
  durationMinutes: number;
  windowDaysPast: number;
  windowDaysFuture: number;
  deleteRemovedEvents: boolean;
  lastSyncedDateIso: string | null;
  lastSyncedAt: string | null;
  lastPushCount: number;
  lastPullCount: number;
  lastError: string | null;
  updatedAt?: string | null;
}

export type ScheduledAutosaveSlotId = '08:00' | '18:00' | '23:59';

export interface SnapshotSyncMeta {
  deviceId: string;
  deviceLabel: string;
  savedAt: string;
  contentKey: string;
  trigger: 'scheduled' | 'manual' | 'exit' | 'conflict_resolution' | 'internal_fast';
  slotLabel?: string | null;
}

export interface SyncVersionSummary {
  scheduledHoursCount: number;
  tasksCount: number;
  diaryEntriesCount: number;
  clustersCount: number;
  finanzasTotal: number;
  sampleHighlights: string[];
}

export interface SyncConflictVersion {
  deviceId: string;
  deviceLabel: string;
  savedAt: string;
  contentKey: string;
  slotLabel?: string | null;
  summary: SyncVersionSummary;
  snapshot: SopSnapshot;
}

export interface SyncConflictRecord {
  id: string;
  detectedAt: string;
  slotLabel: string;
  existingVersion: SyncConflictVersion;
  incomingVersion: SyncConflictVersion;
  diffHighlights: string[];
}

export interface SopSnapshot {
  version: string;
  exportado: string;
  cicloConfig: CicloConfig | null;
  categorias: Record<string, Categoria>;
  bloquesDia: BloqueDia[];
  historialBloques: HistorialBloque[];
  enfoquesMatrix: EnfoquesMatrix;
  catalogoCHR: CHRItem[];
  dailyObjectives: DailyObjective[];
  dailyObjectiveMarks: DailyObjectiveMarks;
  schedulesByDate: SchedulesByDate;
  minutesByDateHour: MinutesByDateHour;
  tasks: TaskItem[];
  tasks10d: RangeTaskItem[];
  tasks15d: RangeTaskItem[];
  customRanges: RangeTaskItem[];
  rangosCustomSpaces: CustomRangeSpace[];
  categoriasRangoLibre: string[];
  categorias10d: string[];
  categorias15d: string[];
  calendarMarkers: CalendarMarker[];
  newsConfig: NewsConfig;
  diarioMatrix: DiarioMatrix;
  diaryEntries: DiaryEntry[];
  dailyClusters: DailyClusters;
  driveBridgeCfg: DriveBridgeConfig;
  finanzas: FinanzasData;
  ingresos: IngresoItem[];
  notificationsConfig?: NotificationsConfig;
  weeklyCalendarSync?: WeeklyCalendarSyncConfig;
  dailyCalendarSync?: DailyCalendarSyncConfig;
  syncMeta?: SnapshotSyncMeta;
  syncConflict?: SyncConflictRecord | null;
}

export interface PendingRangeDraft {
  idExistente: string | null;
  destino: '10d' | '15d' | 'custom';
  spaceId: string | null;
  titulo: string;
  clasificacion: string;
  canon: string;
  prioridad: Prioridad;
  diasRango: number;
  fechaInicio: string;
  repetirCiclo: boolean;
  aplicarEnHoraTabla: boolean;
  horaTabla: number;
  color: string;
}
