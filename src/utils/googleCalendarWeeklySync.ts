import { DIAS, HORAS, MESES, MESES_CORTOS } from '../constants/catalogs';
import type {
  DiaNombre,
  FechaDiaInfo,
  MinutesByDateHour,
  SchedulesByDate,
  TaskItem,
  WeeklyCalendarSyncConfig,
  WeeklyCalendarSyncScope,
  WeeklyCalendarSyncTarget,
} from '../types/sop';
import { compactarDia, formatIsoDate, getIsoWeekKey } from './dates';
import {
  addMinutesToLocalDateTime,
  buildLocalIsoDateTime,
  createCalendarEvent,
  findInformeCalendar,
  formatHourDetailsForCalendar,
  hasHourCalendarDetails,
  listCalendarEventsForRange,
  listUserCalendars,
  parseCalendarEventSpecialistInfo,
  planPushWeekToCalendar,
  updateCalendarEvent,
  type GoogleCalendarEventItem,
  type GoogleCalendarListItem,
  type PushWeekPlan,
} from './googleCalendar';

const WEEKLY_SYNC_STORAGE_PREFIX = 'sop_v6_gcal_weekly_sync_v1';

export type WeeklySyncDueReason =
  | 'disabled'
  | 'already_uploaded'
  | 'dismissed'
  | 'before_schedule'
  | 'no_events'
  | 'due';

export interface WeeklySyncDueState {
  isDue: boolean;
  reason: WeeklySyncDueReason;
  currentRunWeekKey: string;
  targetWeekKey: string;
  targetFechas: Record<DiaNombre, FechaDiaInfo>;
  targetRangeLabel: string;
  eligibleHoursCount: number;
  nextScheduledLabel: string;
}

export interface WeeklySyncPreparedBatch {
  calendar: GoogleCalendarListItem;
  calendars: GoogleCalendarListItem[];
  plan: PushWeekPlan;
  dueState: WeeklySyncDueState;
}

export interface WeeklySyncExecutionResult {
  nextSchedules: SchedulesByDate;
  createdCount: number;
  updatedCount: number;
  calendarName: string;
  calendarId: string;
  uploadedAtIso: string;
}

export function getDefaultWeeklyCalendarSyncConfig(): WeeklyCalendarSyncConfig {
  return {
    enabled: false,
    dayOfWeek: 'Domingo',
    hour: 20,
    weekTarget: 'current',
    scope: 'all_assigned',
    durationMinutes: 60,
    calendarId: '',
    calendarSummary: '',
    lastUploadedWeekKey: null,
    lastUploadedAt: null,
    lastUploadedCount: 0,
    lastUploadedCalendar: null,
    lastError: null,
    dismissedWeekKey: null,
    updatedAt: null,
    syncOnSavePrompt: true,
  };
}

export function normalizeWeeklyCalendarSyncConfig(raw: unknown): WeeklyCalendarSyncConfig {
  const def = getDefaultWeeklyCalendarSyncConfig();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return def;
  const r = raw as Record<string, unknown>;

  const validDays = new Set<string>(DIAS);
  const dayOfWeek: DiaNombre =
    typeof r.dayOfWeek === 'string' && validDays.has(r.dayOfWeek)
      ? (r.dayOfWeek as DiaNombre)
      : def.dayOfWeek;

  const rawHour = Number(r.hour);
  const hour = Number.isFinite(rawHour) ? Math.max(0, Math.min(23, Math.trunc(rawHour))) : def.hour;

  const weekTarget: WeeklyCalendarSyncTarget =
    r.weekTarget === 'next' || r.weekTarget === 'current' ? r.weekTarget : def.weekTarget;

  const scope: WeeklyCalendarSyncScope =
    r.scope === 'specialist_only' || r.scope === 'all_assigned' ? r.scope : def.scope;

  const rawDuration = Number(r.durationMinutes);
  const durationMinutes =
    rawDuration === 15 || rawDuration === 30 || rawDuration === 60 ? rawDuration : def.durationMinutes;

  const cleanWeekKey = (val: unknown): string | null =>
    typeof val === 'string' && /^\d{4}-W\d{2}$/.test(val.trim()) ? val.trim() : null;

  return {
    enabled: Boolean(r.enabled),
    dayOfWeek,
    hour,
    weekTarget,
    scope,
    durationMinutes,
    calendarId: typeof r.calendarId === 'string' ? r.calendarId.trim().slice(0, 320) : '',
    calendarSummary: typeof r.calendarSummary === 'string' ? r.calendarSummary.trim().slice(0, 140) : '',
    lastUploadedWeekKey: cleanWeekKey(r.lastUploadedWeekKey),
    lastUploadedAt: typeof r.lastUploadedAt === 'string' && r.lastUploadedAt.trim() ? r.lastUploadedAt.trim() : null,
    lastUploadedCount: Math.max(0, Math.trunc(Number(r.lastUploadedCount) || 0)),
    lastUploadedCalendar:
      typeof r.lastUploadedCalendar === 'string' && r.lastUploadedCalendar.trim()
        ? r.lastUploadedCalendar.trim().slice(0, 140)
        : null,
    lastError:
      typeof r.lastError === 'string' && r.lastError.trim() ? r.lastError.trim().slice(0, 260) : null,
    dismissedWeekKey: cleanWeekKey(r.dismissedWeekKey),
    updatedAt:
      typeof r.updatedAt === 'string' && r.updatedAt.trim() ? r.updatedAt.trim() : null,
    syncOnSavePrompt:
      r.syncOnSavePrompt === undefined ? def.syncOnSavePrompt : Boolean(r.syncOnSavePrompt),
  };
}

function parseIsoMs(val: string | null | undefined): number {
  if (!val) return 0;
  const ms = Date.parse(val);
  return Number.isFinite(ms) ? ms : 0;
}

/**
 * Reconcilia la configuración local de subida semanal con la guardada en un snapshot
 * para que acciones inmediatas locales (como "Posponer" o editar programación sin guardar snapshot aún)
 * no sean sobreescritas al recargar la página.
 */
export function mergeWeeklyCalendarSyncConfigs(
  localRaw: WeeklyCalendarSyncConfig | null | undefined,
  snapshotRaw: WeeklyCalendarSyncConfig | null | undefined
): WeeklyCalendarSyncConfig {
  const localCfg = normalizeWeeklyCalendarSyncConfig(localRaw);
  const snapCfg = normalizeWeeklyCalendarSyncConfig(snapshotRaw);

  const localUpdatedMs = parseIsoMs(localCfg.updatedAt);
  const snapUpdatedMs = parseIsoMs(snapCfg.updatedAt);
  const useLocalBase = localUpdatedMs > snapUpdatedMs;
  const base = useLocalBase ? localCfg : snapCfg;

  const localUploadMs = parseIsoMs(localCfg.lastUploadedAt);
  const snapUploadMs = parseIsoMs(snapCfg.lastUploadedAt);
  const uploadSource =
    localUploadMs > snapUploadMs || (localCfg.lastUploadedWeekKey && !snapCfg.lastUploadedWeekKey)
      ? localCfg
      : snapCfg;

  const dismissedWeekKey = useLocalBase
    ? localCfg.dismissedWeekKey
    : localUpdatedMs === snapUpdatedMs && localCfg.dismissedWeekKey && !snapCfg.dismissedWeekKey
      ? localCfg.dismissedWeekKey
      : snapCfg.dismissedWeekKey;

  return {
    ...base,
    lastUploadedWeekKey: uploadSource.lastUploadedWeekKey,
    lastUploadedAt: uploadSource.lastUploadedAt,
    lastUploadedCount: uploadSource.lastUploadedCount,
    lastUploadedCalendar: uploadSource.lastUploadedCalendar,
    dismissedWeekKey,
    updatedAt: localUpdatedMs >= snapUpdatedMs ? localCfg.updatedAt ?? snapCfg.updatedAt : snapCfg.updatedAt,
  };
}

function getStorageKey(uid: string | null | undefined): string {
  return `${WEEKLY_SYNC_STORAGE_PREFIX}:${uid || 'local'}`;
}

export function loadWeeklyCalendarSyncConfig(uid: string | null | undefined): WeeklyCalendarSyncConfig {
  if (typeof window === 'undefined') return getDefaultWeeklyCalendarSyncConfig();
  try {
    const raw = window.localStorage.getItem(getStorageKey(uid));
    if (!raw) return getDefaultWeeklyCalendarSyncConfig();
    return normalizeWeeklyCalendarSyncConfig(JSON.parse(raw));
  } catch {
    return getDefaultWeeklyCalendarSyncConfig();
  }
}

export function saveWeeklyCalendarSyncConfig(
  uid: string | null | undefined,
  cfg: WeeklyCalendarSyncConfig
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      getStorageKey(uid),
      JSON.stringify(normalizeWeeklyCalendarSyncConfig(cfg))
    );
  } catch {
    // Ignorar errores de almacenamiento bloqueado
  }
}

/** Construye los 7 días (Lunes–Domingo) en hora local para la semana actual o la semana siguiente. */
export function getTargetWeekFechasForWeeklySync(
  now: Date,
  weekTarget: WeeklyCalendarSyncTarget
): Record<DiaNombre, FechaDiaInfo> {
  const localMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dowIdx = (localMidnight.getDay() + 6) % 7; // 0 = Lunes, 6 = Domingo
  const monday = new Date(
    localMidnight.getFullYear(),
    localMidnight.getMonth(),
    localMidnight.getDate() - dowIdx + (weekTarget === 'next' ? 7 : 0)
  );

  const map = {} as Record<DiaNombre, FechaDiaInfo>;
  DIAS.forEach((dia, idx) => {
    const dt = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + idx);
    const mIdx = dt.getMonth();
    const y = dt.getFullYear();
    const dNum = dt.getDate();
    map[dia] = {
      dateObj: dt,
      diaNombre: dia,
      diaNumero: dNum,
      mesCorto: MESES_CORTOS[mIdx],
      mesNombre: MESES[mIdx],
      mesIdx: mIdx,
      anioReal: y,
      esMesActual: mIdx === localMidnight.getMonth() && y === localMidnight.getFullYear(),
      isoDate: formatIsoDate(dt),
      isoWeekKey: getIsoWeekKey(dt),
      etiquetaCompleta: `${dia} ${dNum} · ${MESES_CORTOS[mIdx]} ${y}`,
      etiquetaCorta: `${dia} ${dNum} · ${MESES_CORTOS[mIdx]}`,
      soloFecha: `${dNum} ${MESES_CORTOS[mIdx]} ${y}`,
    };
  });
  return map;
}

/** Cuenta cuántas horas de una semana cumplen el criterio de subida configurado (incluye horas con minutos o detalles). */
export function countEligibleHoursForWeeklySync(params: {
  fechasSemana: Record<DiaNombre, FechaDiaInfo>;
  schedulesByDate: SchedulesByDate;
  minutesByDateHour?: MinutesByDateHour;
  tasks?: TaskItem[];
  scope: WeeklyCalendarSyncScope;
}): number {
  const { fechasSemana, schedulesByDate, minutesByDateHour, tasks, scope } = params;
  const onlySpecialist = scope === 'specialist_only';
  let count = 0;

  for (const dia of DIAS) {
    const iso = fechasSemana[dia].isoDate;
    const dayObj = schedulesByDate[iso];

    for (const hora of HORAS) {
      const cell = dayObj?.[hora];
      const minuteCells = minutesByDateHour?.[`${iso}-${hora}`];
      if (!hasHourCalendarDetails(cell, minuteCells)) continue;

      const rich = formatHourDetailsForCalendar({
        cell,
        dia,
        isoDate: iso,
        hora,
        minuteCells,
        assignedTasks: tasks?.filter((t) =>
          Boolean(t.asignada && t.asignada.includes(`${fechasSemana[dia].etiquetaCompleta} · ${String(hora).padStart(2, '0')}:00`))
        ),
        onlySpecialistTags: onlySpecialist,
      });
      if (!rich.summary) continue;

      const parsed = parseCalendarEventSpecialistInfo(rich.summary, rich.description);
      if (onlySpecialist && !parsed.tagSpec) continue;
      count++;
    }
  }

  return count;
}

export function formatWeeklySyncScheduleLabel(dayOfWeek: DiaNombre, hour: number): string {
  const safeHour = Math.max(0, Math.min(23, Math.trunc(hour)));
  return `${dayOfWeek} · ${String(safeHour).padStart(2, '0')}:00`;
}

/**
 * Evalúa de forma pura y determinista si la subida automática semanal está vencida/lista para ejecutarse.
 * Nunca muta datos remotos: solo calcula el estado de ventana semanal para preparar la revisión del usuario.
 */
export function computeWeeklySyncDueState(params: {
  config: WeeklyCalendarSyncConfig;
  now: Date;
  schedulesByDate: SchedulesByDate;
  minutesByDateHour?: MinutesByDateHour;
  tasks?: TaskItem[];
}): WeeklySyncDueState {
  const { config, now, schedulesByDate, minutesByDateHour, tasks } = params;
  const currentRunWeekKey = getIsoWeekKey(now);
  const targetFechas = getTargetWeekFechasForWeeklySync(now, config.weekTarget);
  const targetWeekKey = targetFechas.Lunes.isoWeekKey;
  const targetRangeLabel = `${targetFechas.Lunes.diaNumero} ${targetFechas.Lunes.mesCorto} – ${targetFechas.Domingo.diaNumero} ${targetFechas.Domingo.mesCorto} ${targetFechas.Domingo.anioReal}`;
  const eligibleHoursCount = countEligibleHoursForWeeklySync({
    fechasSemana: targetFechas,
    schedulesByDate,
    minutesByDateHour,
    tasks,
    scope: config.scope,
  });
  const nextScheduledLabel = formatWeeklySyncScheduleLabel(config.dayOfWeek, config.hour);

  const base = {
    currentRunWeekKey,
    targetWeekKey,
    targetFechas,
    targetRangeLabel,
    eligibleHoursCount,
    nextScheduledLabel,
  };

  if (!config.enabled) {
    return { ...base, isDue: false, reason: 'disabled' };
  }

  if (config.lastUploadedWeekKey === currentRunWeekKey) {
    return { ...base, isDue: false, reason: 'already_uploaded' };
  }

  if (config.dismissedWeekKey === currentRunWeekKey) {
    return { ...base, isDue: false, reason: 'dismissed' };
  }

  const nowDowIdx = (now.getDay() + 6) % 7; // 0 = Lunes .. 6 = Domingo
  const scheduledDowIdx = Math.max(0, DIAS.indexOf(config.dayOfWeek));
  const nowHour = now.getHours();
  const reachedSchedule =
    nowDowIdx > scheduledDowIdx || (nowDowIdx === scheduledDowIdx && nowHour >= config.hour);

  if (!reachedSchedule) {
    return { ...base, isDue: false, reason: 'before_schedule' };
  }

  if (eligibleHoursCount === 0) {
    return { ...base, isDue: false, reason: 'no_events' };
  }

  return { ...base, isDue: true, reason: 'due' };
}

/** Selecciona el calendario destino para la subida semanal respetando la preferencia del usuario. */
export function resolveTargetCalendarForWeeklySync(
  calendars: GoogleCalendarListItem[],
  config: WeeklyCalendarSyncConfig
): GoogleCalendarListItem | null {
  if (!calendars.length) return null;
  if (config.calendarId) {
    const exact = calendars.find((c) => c.id === config.calendarId);
    if (exact) return exact;
  }
  if (config.scope === 'specialist_only') {
    const informe = findInformeCalendar(calendars);
    if (informe) return informe;
  }
  const primary = calendars.find((c) => c.primary);
  return primary || findInformeCalendar(calendars) || calendars[0];
}

/**
 * Fase 1 (solo lectura): consulta los eventos actuales de la semana objetivo en Google Calendar
 * y calcula el plan exacto de altas/actualizaciones para que el usuario lo confirme antes de escribir.
 */
export async function prepareWeeklyCalendarSyncBatch(params: {
  accessToken: string;
  config: WeeklyCalendarSyncConfig;
  schedulesByDate: SchedulesByDate;
  minutesByDateHour?: MinutesByDateHour;
  tasks?: TaskItem[];
  now?: Date;
}): Promise<WeeklySyncPreparedBatch> {
  const { accessToken, config, schedulesByDate, minutesByDateHour, tasks, now = new Date() } = params;
  const dueState = computeWeeklySyncDueState({
    config,
    now,
    schedulesByDate,
    minutesByDateHour,
    tasks,
  });
  const calendars = await listUserCalendars(accessToken);
  const calendar = resolveTargetCalendarForWeeklySync(calendars, config);
  if (!calendar) {
    throw new Error('No se encontró ningún calendario con permisos de escritura en tu cuenta de Google.');
  }

  const timeMin = buildLocalIsoDateTime(dueState.targetFechas.Lunes.isoDate, 0, 0);
  const timeMax = addMinutesToLocalDateTime(dueState.targetFechas.Domingo.isoDate, 23, 59, 1);
  const existingEvents = await listCalendarEventsForRange(
    accessToken,
    calendar.id,
    timeMin,
    timeMax
  );

  const plan = planPushWeekToCalendar({
    fechasSemana: dueState.targetFechas,
    schedulesByDate,
    minutesByDateHour,
    tasks,
    existingEvents,
    onlySpecialistTags: config.scope === 'specialist_only',
    durationMinutes: config.durationMinutes,
    includeRichDetails: true,
  });

  return {
    calendar,
    calendars,
    plan,
    dueState,
  };
}

/**
 * Fase 2 (solo tras confirmación explícita del usuario): ejecuta la subida semanal en Google Calendar
 * y vincula los IDs de evento en `schedulesByDate` para evitar duplicados en futuras subidas.
 */
export async function executeWeeklyCalendarSyncBatch(params: {
  accessToken: string;
  calendar: GoogleCalendarListItem;
  plan: PushWeekPlan;
  schedulesByDate: SchedulesByDate;
}): Promise<WeeklySyncExecutionResult> {
  const { accessToken, calendar, plan, schedulesByDate } = params;
  const nextSchedules: SchedulesByDate = { ...schedulesByDate };
  let createdCount = 0;
  let updatedCount = 0;
  const uploadedAtIso = new Date().toISOString();

  for (const item of plan.items) {
    let resultEv: GoogleCalendarEventItem;
    if (item.action === 'update' && item.existingEventId) {
      resultEv = await updateCalendarEvent(accessToken, calendar.id, item.existingEventId, {
        summary: item.draft.summary,
        description: item.draft.description,
        startDateTime: item.draft.startDateTime,
        endDateTime: item.draft.endDateTime,
        timeZone: item.draft.timeZone,
        sopSlotKey: item.draft.sopSlotKey,
      });
      updatedCount++;
    } else {
      resultEv = await createCalendarEvent(accessToken, calendar.id, item.draft);
      createdCount++;
    }

    const dayObj = { ...(nextSchedules[item.isoDate] || {}) };
    const curCell = dayObj[item.hora];
    if (curCell) {
      const parsed = parseCalendarEventSpecialistInfo(resultEv.summary, resultEv.description);
      dayObj[item.hora] = {
        ...curCell,
        gcalEventId: resultEv.id,
        gcalCalendarId: calendar.id,
        gcalStatus: parsed.status,
        gcalDocUrl: parsed.docUrl || curCell.gcalDocUrl,
        gcalLastSync: uploadedAtIso,
      };
      const comp = compactarDia(dayObj);
      if (comp) nextSchedules[item.isoDate] = comp;
    }
  }

  return {
    nextSchedules,
    createdCount,
    updatedCount,
    calendarName: calendar.summary,
    calendarId: calendar.id,
    uploadedAtIso,
  };
}
