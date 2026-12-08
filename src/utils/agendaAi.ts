import { CLUSTER_FIELDS, DIAS } from '../constants/catalogs';
import type {
  ActiveRangeInfo,
  Categoria,
  DailyClusterEntry,
  DiaNombre,
  EnfoquesMatrix,
  FechaDiaInfo,
  PeriodoId,
  SchedulesByDate,
  TaskItem,
} from '../types/sop';
import { crearCeldaHoraDefault, formatIsoDate, parseIsoDate } from './dates';

export type AgendaAiScope = 'day' | 'week';
export type AgendaHorizonUnit = 'days' | 'weeks' | 'months' | 'years' | 'period';

export interface AgendaHorizonConfig {
  unit: AgendaHorizonUnit;
  amount: number;
}

export interface ResolvedAgendaHorizon {
  unit: AgendaHorizonUnit;
  amount: number;
  startIso: string;
  endIso: string;
  totalDays: number;
  templateDays: Array<{ dia: DiaNombre; isoDate: string }>;
  label: string;
  shortLabel: string;
  isMultiWeekReplication: boolean;
}

export interface AgendaAiSlot {
  dia: DiaNombre;
  hora: number;
  categoria: string;
  actividad: string;
}

export interface AgendaAiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  preguntasRapidas?: string[];
  bloques?: AgendaAiSlot[];
  listoParaAplicar?: boolean;
}

export interface AgendaAiSopContext {
  proyecto?: string;
  diario?: string;
  tipoSemana?: string;
  modoSemana?: string;
  objetivoSemana?: string;
  enfoques?: string[];
  tareasPendientes?: string[];
  rangosActivos?: string[];
  clusterDia?: string[];
}

export interface AgendaAiRequestPayload {
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  scope: AgendaAiScope;
  horizonLabel?: string;
  horizonUnit?: AgendaHorizonUnit;
  horizonTotalDays?: number;
  onlyEmpty: boolean;
  forceProposal?: boolean;
  weekLabel: string;
  targetDays: Array<{ dia: DiaNombre; isoDate: string }>;
  categorias: Array<{ key: string; nombre: string; meta: number; actuales: number }>;
  existingOccupied: Array<{
    dia: DiaNombre;
    hora: number;
    categoria: string;
    actividad: string;
  }>;
  contextoSop: AgendaAiSopContext;
}

export interface AgendaAiResponse {
  ok: boolean;
  mensaje?: string;
  resumen?: string;
  preguntasRapidas?: string[];
  listoParaAplicar?: boolean;
  bloques?: AgendaAiSlot[];
  error?: string;
}

export function clampHorizonAmount(unit: AgendaHorizonUnit, rawAmount: number): number {
  const n = Math.trunc(Number(rawAmount) || 1);
  if (unit === 'days') return Math.max(1, Math.min(365, n));
  if (unit === 'weeks') return Math.max(1, Math.min(52, n));
  if (unit === 'months') return Math.max(1, Math.min(48, n));
  if (unit === 'years') return Math.max(1, Math.min(4, n));
  return 1;
}

function getDiaNombreFromDate(dt: Date): DiaNombre {
  return DIAS[(dt.getDay() + 6) % 7];
}

/**
 * Calcula el rango exacto de fechas ISO (startIso → endIso) y los días plantilla (1..7)
 * para cualquier horizonte elegido: N días, N semanas, N meses, N años o todo el Periodo Presidencial (4 años).
 */
export function resolveAgendaHorizon(params: {
  horizon: AgendaHorizonConfig;
  startIso: string;
  selectedPeriodo?: PeriodoId;
  aniosDelPeriodoActivo?: string[];
}): ResolvedAgendaHorizon {
  const unit = params.horizon.unit;
  const amount = clampHorizonAmount(unit, params.horizon.amount);

  let startDate = parseIsoDate(params.startIso);
  let endDate = new Date(startDate);
  let label = '';
  let shortLabel = '';

  if (unit === 'period') {
    const years =
      params.aniosDelPeriodoActivo && params.aniosDelPeriodoActivo.length > 0
        ? params.aniosDelPeriodoActivo.map(Number).filter((y) => Number.isFinite(y))
        : [startDate.getFullYear(), startDate.getFullYear() + 3];
    const firstYear = Math.min(...years);
    const lastYear = Math.max(...years);
    startDate = new Date(firstYear, 0, 1);
    endDate = new Date(lastYear, 11, 31);
    const pId = params.selectedPeriodo || 'P1';
    label = `Todo el Periodo Presidencial ${pId} (${firstYear}–${lastYear})`;
    shortLabel = `Periodo ${pId} (${firstYear}–${lastYear})`;
  } else if (unit === 'days') {
    endDate = new Date(startDate);
    endDate.setDate(endDate.getDate() + (amount - 1));
    const startDia = getDiaNombreFromDate(startDate);
    label =
      amount === 1
        ? `Solo ${startDia} (${formatIsoDate(startDate)})`
        : `${amount} días hacia adelante (${formatIsoDate(startDate)} → ${formatIsoDate(endDate)})`;
    shortLabel = amount === 1 ? `Solo ${startDia}` : `${amount} días`;
  } else if (unit === 'weeks') {
    endDate = new Date(startDate);
    endDate.setDate(endDate.getDate() + (amount * 7 - 1));
    label =
      amount === 1
        ? `1 semana hacia adelante (7 días: ${formatIsoDate(startDate)} → ${formatIsoDate(endDate)})`
        : `${amount} semanas hacia adelante (${formatIsoDate(startDate)} → ${formatIsoDate(endDate)})`;
    shortLabel = amount === 1 ? '1 semana' : `${amount} semanas`;
  } else if (unit === 'months') {
    endDate = new Date(startDate.getFullYear(), startDate.getMonth() + amount, startDate.getDate());
    endDate.setDate(endDate.getDate() - 1);
    label =
      amount === 1
        ? `1 mes hacia adelante (${formatIsoDate(startDate)} → ${formatIsoDate(endDate)})`
        : `${amount} meses hacia adelante (${formatIsoDate(startDate)} → ${formatIsoDate(endDate)})`;
    shortLabel = amount === 1 ? '1 mes' : `${amount} meses`;
  } else {
    endDate = new Date(startDate.getFullYear() + amount, startDate.getMonth(), startDate.getDate());
    endDate.setDate(endDate.getDate() - 1);
    label =
      amount === 1
        ? `1 año hacia adelante (${formatIsoDate(startDate)} → ${formatIsoDate(endDate)})`
        : `${amount} años hacia adelante (${formatIsoDate(startDate)} → ${formatIsoDate(endDate)})`;
    shortLabel = amount === 1 ? '1 año' : `${amount} años`;
  }

  const startIso = formatIsoDate(startDate);
  const endIso = formatIsoDate(endDate);
  const msPerDay = 24 * 60 * 60 * 1000;
  const totalDays = Math.max(
    1,
    Math.min(1500, Math.round((endDate.getTime() - startDate.getTime()) / msPerDay) + 1)
  );

  // Construimos los días plantilla (1..7 días únicos de la semana presentes en el horizonte)
  const sampleCount = Math.min(7, totalDays);
  const templateByDay = new Map<DiaNombre, string>();
  for (let i = 0; i < sampleCount; i++) {
    const dt = new Date(startDate);
    dt.setDate(dt.getDate() + i);
    const dia = getDiaNombreFromDate(dt);
    if (!templateByDay.has(dia)) {
      templateByDay.set(dia, formatIsoDate(dt));
    }
  }
  const templateDays = DIAS.filter((d) => templateByDay.has(d)).map((dia) => ({
    dia,
    isoDate: templateByDay.get(dia)!,
  }));

  return {
    unit,
    amount,
    startIso,
    endIso,
    totalDays,
    templateDays,
    label,
    shortLabel,
    isMultiWeekReplication: totalDays > 7,
  };
}

export function buildAgendaSopContext(params: {
  selectedDia: DiaNombre;
  selectedYear: string;
  selectedMonthIdx: number;
  currentIsoWeekKey: string;
  fechasSemanaActiva: Record<DiaNombre, FechaDiaInfo>;
  configSemana: {
    diario: string;
    proyecto: string;
    tipoSemana: string;
    modoSemana: string;
    objetivo: string;
  };
  enfoquesMatrix?: EnfoquesMatrix;
  tasks?: TaskItem[];
  rangosSemanaActiva?: Record<DiaNombre, ActiveRangeInfo[]>;
  clusterDiaActivo?: DailyClusterEntry | null;
}): AgendaAiSopContext {
  const isoDia = params.fechasSemanaActiva[params.selectedDia]?.isoDate || '';
  const enfoques: string[] = [];

  if (params.enfoquesMatrix) {
    const pushIf = (label: string, val?: string) => {
      const clean = (val || '').trim();
      if (clean) enfoques.push(`${label}: ${clean}`);
    };
    pushIf('Año', params.enfoquesMatrix.anio?.[params.selectedYear]);
    pushIf('Mes', params.enfoquesMatrix.mes?.[`${params.selectedYear}-${params.selectedMonthIdx}`]);
    pushIf('Semana', params.enfoquesMatrix.semana?.[params.currentIsoWeekKey]);
    pushIf(`Día (${params.selectedDia})`, params.enfoquesMatrix.dia?.[isoDia]);
  }

  const tareasPendientes = (params.tasks ?? [])
    .filter((t) => !t.asignada && t.titulo.trim())
    .slice(0, 12)
    .map((t) => `${t.titulo.trim()} [${t.prioridad}${t.categoria ? ` · ${t.categoria}` : ''}]`);

  const rangosMap = new Map<string, string>();
  if (params.rangosSemanaActiva) {
    for (const d of DIAS) {
      for (const r of params.rangosSemanaActiva[d] ?? []) {
        if (r.hecha) continue;
        if (!rangosMap.has(r.id)) {
          rangosMap.set(r.id, `${r.titulo} (${r.etiquetaConteo}, ${r.canon})`);
        }
      }
    }
  }

  const clusterDia: string[] = [];
  if (params.clusterDiaActivo) {
    for (const field of CLUSTER_FIELDS) {
      const raw = (params.clusterDiaActivo[field.key] || '').trim();
      if (raw) {
        clusterDia.push(`${field.label}: ${raw}`);
      }
    }
  }

  return {
    proyecto: params.configSemana.proyecto,
    diario: params.configSemana.diario,
    tipoSemana: params.configSemana.tipoSemana,
    modoSemana: params.configSemana.modoSemana,
    objetivoSemana: params.configSemana.objetivo,
    enfoques,
    tareasPendientes,
    rangosActivos: Array.from(rangosMap.values()).slice(0, 8),
    clusterDia,
  };
}

export function buildAgendaAiPayload(params: {
  prompt?: string;
  messages?: Array<{ role: 'user' | 'assistant'; content: string }>;
  scope: AgendaAiScope;
  horizon?: ResolvedAgendaHorizon;
  onlyEmpty: boolean;
  forceProposal?: boolean;
  selectedDia: DiaNombre;
  weekLabel: string;
  fechasSemanaActiva: Record<DiaNombre, FechaDiaInfo>;
  categorias: Record<string, Categoria>;
  currentHoursByCat?: Record<string, number>;
  schedulesByDate: SchedulesByDate;
  contextoSop?: AgendaAiSopContext;
}): AgendaAiRequestPayload {
  const targetDays = params.horizon
    ? params.horizon.templateDays
    : (params.scope === 'day' ? [params.selectedDia] : [...DIAS]).map((dia) => ({
        dia,
        isoDate: params.fechasSemanaActiva[dia].isoDate,
      }));

  const categorias = Object.entries(params.categorias)
    .filter(([key]) => key !== 'Sin Asignar')
    .map(([key, cfg]) => ({
      key,
      nombre: cfg.nombre,
      meta: Number(cfg.meta) || 0,
      actuales: Number(params.currentHoursByCat?.[key]) || 0,
    }));

  const existingOccupied: AgendaAiRequestPayload['existingOccupied'] = [];
  for (const { dia, isoDate } of targetDays) {
    const daySched = params.schedulesByDate[isoDate];
    if (!daySched) continue;
    for (let h = 0; h < 24; h++) {
      const cell = daySched[h];
      if (!cell) continue;
      if (cell.categoria && cell.categoria !== 'Sin Asignar') {
        existingOccupied.push({
          dia,
          hora: h,
          categoria: cell.categoria,
          actividad: cell.actividad || '',
        });
      }
    }
  }

  const messages =
    params.messages && params.messages.length > 0
      ? params.messages
          .map((m) => ({ role: m.role, content: m.content.trim() }))
          .filter((m) => m.content.length > 0)
      : params.prompt && params.prompt.trim()
        ? [{ role: 'user' as const, content: params.prompt.trim() }]
        : [];

  return {
    messages,
    scope: params.horizon ? (params.horizon.totalDays === 1 ? 'day' : 'week') : params.scope,
    horizonLabel: params.horizon?.label,
    horizonUnit: params.horizon?.unit,
    horizonTotalDays: params.horizon?.totalDays,
    onlyEmpty: params.onlyEmpty,
    forceProposal: Boolean(params.forceProposal),
    weekLabel: params.weekLabel,
    targetDays,
    categorias,
    existingOccupied,
    contextoSop: params.contextoSop ?? {},
  };
}

export function sanitizeAgendaAiSlots(
  rawSlots: unknown,
  opts: {
    allowedDays: DiaNombre[];
    allowedCategories: string[];
    occupiedKeys: Set<string>;
    onlyEmpty: boolean;
  }
): AgendaAiSlot[] {
  if (!Array.isArray(rawSlots)) return [];
  const allowedDaySet = new Set<string>(opts.allowedDays);
  const allowedCatSet = new Set<string>(opts.allowedCategories);
  const dedup = new Map<string, AgendaAiSlot>();

  for (const item of rawSlots) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const dia = typeof obj.dia === 'string' ? (obj.dia.trim() as DiaNombre) : null;
    const hora = Number(obj.hora);
    const categoria = typeof obj.categoria === 'string' ? obj.categoria.trim() : '';
    const actividad =
      typeof obj.actividad === 'string' ? obj.actividad.trim().replace(/\s+/g, ' ').slice(0, 120) : '';

    if (!dia || !allowedDaySet.has(dia)) continue;
    if (!Number.isInteger(hora) || hora < 0 || hora > 23) continue;
    if (!allowedCatSet.has(categoria)) continue;
    if (!actividad) continue;

    const slotKey = `${dia}|${hora}`;
    if (opts.onlyEmpty && opts.occupiedKeys.has(slotKey)) continue;

    dedup.set(slotKey, { dia, hora, categoria, actividad });
  }

  const dayOrder = new Map<DiaNombre, number>(DIAS.map((d, i) => [d, i]));
  return Array.from(dedup.values()).sort((a, b) => {
    const dd = (dayOrder.get(a.dia) ?? 0) - (dayOrder.get(b.dia) ?? 0);
    return dd !== 0 ? dd : a.hora - b.hora;
  });
}

export function applyAgendaAiSlotsToSchedules(
  schedulesByDate: SchedulesByDate,
  fechasSemanaActiva: Record<DiaNombre, FechaDiaInfo>,
  slots: AgendaAiSlot[]
): SchedulesByDate {
  if (slots.length === 0) return schedulesByDate;
  const next: SchedulesByDate = { ...schedulesByDate };

  for (const slot of slots) {
    const info = fechasSemanaActiva[slot.dia];
    if (!info) continue;
    const iso = info.isoDate;
    const existingDay = next[iso] ? { ...next[iso] } : {};
    const prevCell = existingDay[slot.hora] ?? crearCeldaHoraDefault();
    existingDay[slot.hora] = {
      ...prevCell,
      categoria: slot.categoria,
      actividad: slot.actividad,
      estado: 'Pendiente',
    };
    next[iso] = existingDay;
  }

  return next;
}

/**
 * Aplica los bloques aprobados a TODAS las fechas ISO dentro del horizonte elegido
 * (N días, N semanas, N meses, N años o un Periodo Presidencial completo de 4 años),
 * respetando `onlyEmpty` en cada fecha individual para nunca sobreescribir horas ocupadas.
 */
export function applyAgendaAiSlotsToHorizon(params: {
  schedulesByDate: SchedulesByDate;
  horizon: ResolvedAgendaHorizon;
  slots: AgendaAiSlot[];
  onlyEmpty: boolean;
}): { nextSchedules: SchedulesByDate; appliedCells: number; touchedDays: number } {
  const { schedulesByDate, horizon, slots, onlyEmpty } = params;
  if (slots.length === 0) {
    return { nextSchedules: schedulesByDate, appliedCells: 0, touchedDays: 0 };
  }

  const slotsByDia = new Map<DiaNombre, AgendaAiSlot[]>();
  for (const slot of slots) {
    const list = slotsByDia.get(slot.dia) ?? [];
    list.push(slot);
    slotsByDia.set(slot.dia, list);
  }

  const next: SchedulesByDate = { ...schedulesByDate };
  const cursor = parseIsoDate(horizon.startIso);
  const endDate = parseIsoDate(horizon.endIso);
  let appliedCells = 0;
  let touchedDays = 0;
  let safety = 0;

  while (cursor <= endDate && safety < 1500) {
    const dia = getDiaNombreFromDate(cursor);
    const daySlots = slotsByDia.get(dia);
    if (daySlots && daySlots.length > 0) {
      const iso = formatIsoDate(cursor);
      let existingDay: Record<number, ReturnType<typeof crearCeldaHoraDefault>> | null = null;
      let dayModified = false;

      for (const slot of daySlots) {
        const currentCell = next[iso]?.[slot.hora];
        if (onlyEmpty && currentCell && currentCell.categoria && currentCell.categoria !== 'Sin Asignar') {
          continue;
        }
        if (!existingDay) {
          existingDay = next[iso] ? { ...next[iso] } : {};
        }
        const prevCell = existingDay[slot.hora] ?? crearCeldaHoraDefault();
        existingDay[slot.hora] = {
          ...prevCell,
          categoria: slot.categoria,
          actividad: slot.actividad,
          estado: 'Pendiente',
        };
        appliedCells++;
        dayModified = true;
      }

      if (dayModified && existingDay) {
        next[iso] = existingDay;
        touchedDays++;
      }
    }

    cursor.setDate(cursor.getDate() + 1);
    safety++;
  }

  return { nextSchedules: next, appliedCells, touchedDays };
}

export async function requestAgendaAiSuggestions(
  payload: AgendaAiRequestPayload,
  signal?: AbortSignal
): Promise<AgendaAiResponse> {
  try {
    const res = await fetch('/api/agenda-ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    });

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return {
        ok: false,
        error:
          'El asistente de IA requiere el servidor activo de S.O.P. V6 (no está disponible en sitios estáticos como GitHub Pages). Ábrelo desde tu enlace principal de la app.',
      };
    }

    const json = (await res.json()) as AgendaAiResponse;
    if (!res.ok || !json.ok) {
      return {
        ok: false,
        error: json.error || `Error del asistente de IA (HTTP ${res.status}).`,
      };
    }

    const occupiedKeys = new Set(payload.existingOccupied.map((o) => `${o.dia}|${o.hora}`));
    const cleanSlots = sanitizeAgendaAiSlots(json.bloques, {
      allowedDays: payload.targetDays.map((d) => d.dia),
      allowedCategories: payload.categorias.map((c) => c.key),
      occupiedKeys,
      onlyEmpty: payload.onlyEmpty,
    });

    const mensaje = json.mensaje || json.resumen || 'Propuesta generada con IA.';
    const preguntasRapidas = Array.isArray(json.preguntasRapidas)
      ? json.preguntasRapidas.filter((q): q is string => typeof q === 'string' && q.trim().length > 0).slice(0, 3)
      : [];

    return {
      ok: true,
      mensaje,
      resumen: mensaje,
      preguntasRapidas,
      listoParaAplicar: Boolean(json.listoParaAplicar) && cleanSlots.length > 0,
      bloques: cleanSlots,
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { ok: false, error: 'Solicitud cancelada.' };
    }
    return {
      ok: false,
      error: 'No se pudo conectar con el servidor de IA. Verifica tu conexión e inténtalo de nuevo.',
    };
  }
}
