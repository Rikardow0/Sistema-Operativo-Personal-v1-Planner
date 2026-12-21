import type {
  AlcanceFijo,
  BloqueDia,
  CalendarMarker,
  Categoria,
  CHRItem,
  CustomRangeSpace,
  DailyObjective,
  DiaNombre,
  DiarioMatrix,
  DriveBridgeConfig,
  FinanzasData,
  NewsConfig,
  NotificationsConfig,
  PeriodoId,
  Prioridad,
} from '../types/sop';

export const DIAS: DiaNombre[] = [
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
  'Domingo',
];

export const HORAS: number[] = Array.from({ length: 24 }, (_, i) => i);

export const MESES: string[] = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

export const MESES_CORTOS: string[] = [
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic',
];

export const PERIODOS_PRESIDENCIALES: PeriodoId[] = ['P1', 'P2', 'P3', 'P4'];
export const PRIORIDADES: Prioridad[] = ['Alta', 'Media', 'Baja'];
export const ALCANCES: AlcanceFijo[] = ['semana', 'mes', 'trimestre', 'semestre', 'anio', 'periodo'];

export const COLORES_SUBRAYADO = [
  { id: 'amarillo', nombre: 'Amarillo Clave', bg: '#fef08a' },
  { id: 'verde', nombre: 'Verde Acción', bg: '#bbf7d0' },
  { id: 'azul', nombre: 'Azul Idea', bg: '#bfdbfe' },
  { id: 'rosa', nombre: 'Rosa Emoción', bg: '#fbcfe8' },
] as const;

export const DEFAULT_BLOQUES_DIA: BloqueDia[] = [
  {
    id: 'manana',
    nombre: 'Mañana',
    horaInicio: 4,
    horaFin: 11,
    cardBg: 'bg-amber-50/70',
    cardBorder: 'border-amber-200',
    titleColor: 'text-amber-700',
    iconColor: 'text-amber-500',
    canonDefault: '🌅 Costumbre Holística',
  },
  {
    id: 'tarde',
    nombre: 'Tarde',
    horaInicio: 12,
    horaFin: 16,
    cardBg: 'bg-orange-50/70',
    cardBorder: 'border-orange-200',
    titleColor: 'text-orange-700',
    iconColor: 'text-orange-500',
    canonDefault: '⚡ Productividad',
  },
  {
    id: 'noche',
    nombre: 'Noche',
    horaInicio: 17,
    horaFin: 21,
    cardBg: 'bg-indigo-50/70',
    cardBorder: 'border-indigo-200',
    titleColor: 'text-indigo-700',
    iconColor: 'text-indigo-500',
    canonDefault: '📖 Costumbre de Erudición',
  },
  {
    id: 'sueno',
    nombre: 'Sueño',
    horaInicio: 22,
    horaFin: 3,
    cardBg: 'bg-slate-50',
    cardBorder: 'border-slate-200',
    titleColor: 'text-slate-700',
    iconColor: 'text-slate-500',
    canonDefault: '💤 Sueño Real',
  },
];

export const CANONES_PRECONFIGURADOS: Record<string, Categoria> = {
  '🌅 Costumbre Holística': {
    nombre: '🌅 Costumbre Holística',
    emoji: '🌅',
    shortLabel: 'Holística',
    color: '#D97706',
    meta: 12,
  },
  '⚡ Productividad': {
    nombre: '⚡ Productividad',
    emoji: '⚡',
    shortLabel: 'Productividad',
    color: '#F59E0B',
    meta: 30,
  },
  '💼 Prácticas': {
    nombre: '💼 Prácticas',
    emoji: '💼',
    shortLabel: 'Prácticas',
    color: '#4F46E5',
    meta: 20,
  },
  '📖 Costumbre de Erudición': {
    nombre: '📖 Costumbre de Erudición',
    emoji: '📖',
    shortLabel: 'Erudición',
    color: '#7C3AED',
    meta: 18,
  },
  '🔥 Formación': {
    nombre: '🔥 Formación',
    emoji: '🔥',
    shortLabel: 'Formación',
    color: '#C026D3',
    meta: 10,
  },
  '🎓 Clases': {
    nombre: '🎓 Clases',
    emoji: '🎓',
    shortLabel: 'Clases',
    color: '#B45309',
    meta: 10,
  },
  '🏃 Rutina Física': {
    nombre: '🏃 Rutina Física',
    emoji: '🏃',
    shortLabel: 'Física',
    color: '#DC2626',
    meta: 7,
  },
  '🏋️ Fortalecimiento': {
    nombre: '🏋️ Fortalecimiento',
    emoji: '🏋️',
    shortLabel: 'Fuerza',
    color: '#B91C1C',
    meta: 5,
  },
  '🧘 Flex': {
    nombre: '🧘 Flex',
    emoji: '🧘',
    shortLabel: 'Flex',
    color: '#65A30D',
    meta: 4,
  },
  '🛡️ Amortiguadores': {
    nombre: '🛡️ Amortiguadores',
    emoji: '🛡️',
    shortLabel: 'Amortiguador',
    color: '#059669',
    meta: 7,
  },
  '🔄 Rutina de Recuperación': {
    nombre: '🔄 Rutina de Recuperación',
    emoji: '🔄',
    shortLabel: 'Recuperación',
    color: '#0D9488',
    meta: 10,
  },
  '🌙 Costumbre de Vacío': {
    nombre: '🌙 Costumbre de Vacío',
    emoji: '🌙',
    shortLabel: 'Vacío',
    color: '#DB2777',
    meta: 7,
  },
  '🎨 Esparcimiento': {
    nombre: '🎨 Esparcimiento',
    emoji: '🎨',
    shortLabel: 'Esparcimiento',
    color: '#0F766E',
    meta: 8,
  },
  '💤 Sueño Real': {
    nombre: '💤 Sueño Real',
    emoji: '💤',
    shortLabel: 'Sueño',
    color: '#4338CA',
    meta: 53.5,
  },
  'Sin Asignar': {
    nombre: 'Sin Asignar',
    emoji: '⏱️',
    shortLabel: 'Sin Asignar',
    color: '#64748B',
    meta: 0,
  },
};

export const COSTUMBRES_HABITOS_RUTINAS_DEFAULT: CHRItem[] = [
  { id: 'chr_1', tipo: 'Costumbre', nombre: '🌅 Costumbre Holística Matutina' },
  { id: 'chr_2', tipo: 'Costumbre', nombre: '📖 Costumbre de Erudición' },
  { id: 'chr_3', tipo: 'Costumbre', nombre: '🌙 Costumbre de Vacío Nocturna' },
  { id: 'chr_4', tipo: 'Hábito', nombre: '💧 Hidratación + Respiración consciente' },
  { id: 'chr_5', tipo: 'Hábito', nombre: '🎙️ Notas rápidas para pendientes' },
  { id: 'chr_6', tipo: 'Rutina', nombre: '🚲 Actividad cardiovascular al aire libre', cantidad: 30, unidad: 'seg', vecesDia: 1, cumplimiento: {} },
  { id: 'chr_7', tipo: 'Rutina', nombre: '🛡️ Amortiguador 15m purgado mental', cantidad: 15, unidad: 'seg', vecesDia: 1, cumplimiento: {} },
];

export const OBJETIVOS_DIARIOS_DEFAULT: DailyObjective[] = COSTUMBRES_HABITOS_RUTINAS_DEFAULT.map((c) => ({
  id: `obj_${c.id}`,
  chrId: c.id,
  tipo: c.tipo,
  nombre: c.nombre,
  metaSemanal: c.tipo === 'Rutina' ? 6 : 7,
  activo: true,
}));

export const TIPOS_SEMANA = [
  '⚡ Trabajo Duro (Sábado Activo)',
  '🌿 Semana de Descanso (Sábado Libre)',
];

export const MODOS_SEMANA = [
  'Esparcimiento',
  'Presupuestos',
  'Trading',
  'Programación',
  'Filantropía',
];

export const CATALOGO_RECORDATORIOS_DEFAULT: string[] = [
  'Seguimiento',
  'Urgente',
  'Llamada / Mensaje',
  'Pago / Trámite',
  'Entrega / Revisión',
  'Personal',
];

export const DIARIO_MATRIX_DEFAULT: DiarioMatrix = {
  catalogoDiarios: [
    'Diario Estratégico',
    'Diario de Proyectos',
    'Diario de Aprendizaje',
    'Diario Financiero',
    'Bitácora de Campo',
  ],
  catalogoProyectos: [
    'S.O.P. V6',
    'Automatización & Código',
    'Finanzas & Patrimonio',
    'Salud & Rendimiento',
    'General',
  ],
  catalogoRecordatorios: [...CATALOGO_RECORDATORIOS_DEFAULT],
  porSemana: {},
};

export const MARCADORES_DEFAULT: CalendarMarker[] = [
  { id: 'mk_f1', tipo: 'festivo', mes: 0, diaNumero: 1, titulo: '🎉 Año Nuevo', color: '#dc2626', activo: true },
  { id: 'mk_f2', tipo: 'festivo', mes: 4, diaNumero: 1, titulo: '🛠️ Día del Trabajo', color: '#dc2626', activo: true },
  { id: 'mk_f3', tipo: 'festivo', mes: 6, diaNumero: 20, titulo: '🏛️ Día Festivo Nacional', color: '#dc2626', activo: true },
  { id: 'mk_f6', tipo: 'festivo', mes: 11, diaNumero: 25, titulo: '🎄 Navidad', color: '#dc2626', activo: true },
  { id: 'mk_p25', tipo: 'diaMes', diaNumero: 25, titulo: '💰 Día de pago mensual', color: '#059669', activo: true },
  { id: 'mk_v13', tipo: 'diaSemanaNumero', diaNombre: 'Viernes', diaNumero: 13, titulo: '🔮 Viernes 13', color: '#7c3aed', activo: true },
];

export const CLUSTER_FIELDS = [
  { key: 'tema', label: '🎯 Tema del Día', short: 'Tema', group: 'sintesis', placeholder: 'Ej. Calibración emocional y cierre de arquitectura...' },
  { key: 'logro', label: '🏆 Logro del Día', short: 'Logro', group: 'sintesis', placeholder: 'Ej. Desplegar módulo base sin fricción...' },
  { key: 'pildoras', label: '💊 Píldoras de Información (10-15m)', short: 'Píldoras', group: 'audio_lectura', placeholder: 'Ej. Cápsula táctica sobre comunicación efectiva...' },
  { key: 'podcast', label: '🎙️ Podcast', short: 'Podcast', group: 'audio_lectura', placeholder: 'Ej. Episodio o serie del mes sobre estoicismo o negociación...' },
  { key: 'audiolibro', label: '🎧 Audiolibro', short: 'Audiolibro', group: 'audio_lectura', placeholder: 'Ej. Hábitos Atómicos / Inteligencia Emocional...' },
  { key: 'libro', label: '📖 Libro', short: 'Libro', group: 'audio_lectura', placeholder: 'Ej. El Programador Pragmático / Meditaciones...' },
  { key: 'cursos', label: '🎓 Cursos', short: 'Cursos', group: 'visual_tecnico', placeholder: 'Ej. Curso técnico de automatización o certificación...' },
  { key: 'documental', label: '🎬 Documental', short: 'Documental', group: 'visual_tecnico', placeholder: 'Ej. Documental de historia, economía o ciencia...' },
  { key: 'teoria', label: '🧬 Teoría', short: 'Teoría', group: 'visual_tecnico', placeholder: 'Ej. Principio de Pareto / Dicotomía del control...' },
] as const;

export const RANGOS_SPACES_DEFAULT: CustomRangeSpace[] = [
  {
    id: 'space_7d',
    dias: 7,
    nombre: 'Clasificador de 7 Días',
    color: '#0891b2',
    clasificaciones: ['Sprint 7d', 'Meta Semanal', 'Hábito 7d'],
  },
  {
    id: 'space_30d',
    dias: 30,
    nombre: 'Clasificador de 30 Días',
    color: '#059669',
    clasificaciones: ['Reto 30d', 'Entregable Mensual', 'Auditoría 30d'],
  },
];

export const CATEGORIAS_RANGO_LIBRE_DEFAULT = [
  'Rango Personalizado',
  'Sprint Temporal',
  'Hábito por Días',
  'Entregable',
];

export const CATEGORIAS_10D_DEFAULT = [
  'Sprint 10d',
  'Revisión Decenal',
  'Hábito 10d',
  'Entregable',
];

export const CATEGORIAS_15D_DEFAULT = [
  'Quincena Finanzas',
  'Meta Quincenal',
  'Auditoría 15d',
  'Proyecto',
];

export const NEWS_CONFIG_DEFAULT: NewsConfig = {
  mostrarBarra: true,
  modoRandom: true,
  intervaloSeg: 28,
  diasAvisoEventos: 15,
  fuentes: {
    proximoEvento: true,
    festivos: true,
    cumpleanos: true,
    reglasNumeros: true,
    analisisDatos: true,
    cumplimientoSemanal: true,
    tareasPendientes: true,
    tareas10y15: true,
    notasDiario: true,
    enfoques: true,
    horasVaciasManana: true,
    clusterDia: true,
    mensajesCustom: true,
  },
  mensajesCustom: [
    { id: 'msg_1', texto: '🚀 Mantén el foco en tu bloque actual del S.O.P.', activo: true },
  ],
};

export const DRIVE_BRIDGE_DEFAULT: DriveBridgeConfig = {
  webhookUrl: '',
  token: '',
  autoSync: false,
  lastSync: null,
  lastStatus: 'idle',
  lastError: null,
};

export const FINANZAS_DEFAULT: FinanzasData = {
  totalDeuda: 0,
  totalGanancia: 0,
  totalPagado: 0,
  llegadoEnElMes: 0,
};

export const NOTIFICATIONS_CONFIG_DEFAULT: NotificationsConfig = {
  enabled: true,
  soundEnabled: true,
  vibrateEnabled: true,
  quietHoursEnabled: true,
  quietStart: '22:30',
  quietEnd: '06:30',
  agendaAlertsEnabled: true,
  agendaMinutesBefore: 10,
  agendaOnlyAssigned: true,
  agendaOnlyPending: true,
  agendaOnlyHighPriority: false,
  minuteSubBlocksEnabled: true,
  rules: [
    {
      id: 'notif_default_morning',
      titulo: 'Arranque de jornada S.O.P.',
      mensaje: 'Siguiente bloque: {siguiente_bloque}. Tienes {pendientes} tareas pendientes.',
      tipoProgramacion: 'diaria',
      hora: '07:30',
      diasSemana: ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'],
      minutosAntes: 0,
      sonido: true,
      vibrar: true,
      activa: true,
      vincularVista: 'agenda',
      creadaEn: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'notif_default_midday',
      titulo: 'Revisión de tareas pendientes',
      mensaje: 'Te quedan {pendientes} tareas sin asignar. Avance semanal actual: {cumplimiento}.',
      tipoProgramacion: 'semanal',
      hora: '13:00',
      diasSemana: ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'],
      minutosAntes: 0,
      sonido: true,
      vibrar: true,
      activa: false,
      vincularVista: 'botmatrix',
      creadaEn: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'notif_default_night',
      titulo: 'Cierre del día y Diario',
      mensaje: 'Registra tu avance del día ({hoy}) antes del descanso.',
      tipoProgramacion: 'diaria',
      hora: '21:00',
      diasSemana: ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'],
      minutosAntes: 0,
      sonido: true,
      vibrar: true,
      activa: false,
      vincularVista: 'diario',
      creadaEn: '2026-01-01T00:00:00.000Z',
    },
  ],
};

export const INP =
  'w-full border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-medium bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500';
export const BTN =
  'bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs px-3.5 py-2 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer';
export const CARD =
  'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4';
export const SEL =
  'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded-lg px-2.5 py-1.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500/30';
