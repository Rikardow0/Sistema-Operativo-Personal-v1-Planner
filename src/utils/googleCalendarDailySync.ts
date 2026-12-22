import { HORAS } from '../constants/catalogs';
import type {
  CeldaHora,
  DailyCalendarSyncConfig,
  DiaNombre,
  FechaDiaInfo,
  SchedulesByDate,
} from '../types/sop';
import { compactarDia, crearCeldaHoraDefault, formatIsoDate, parseIsoDate } from './dates';
import {
  SOP_DEDICATED_CALENDAR_NAME,
  GoogleCalendarApiError,
  addMinutesToLocalDateTime,
  applyPulledCalendarEventsToSchedules,
  buildLocalIsoDateTime,
  createCalendarEvent,
  createSecondaryCalendar,
  deleteCalendarEvent,
  findCalendarByName,
  getBrowserTimeZone,
  listCalendarEventsForRange,
  listUserCalendars,
  parseCalendarEventSpecialistInfo,
  updateCalendarEvent,
  type CalendarEventDraft,
  type GoogleCalendarEventItem,
  type GoogleCalendarListItem,
} from './googleCalendar';

const DAILY_SYNC_STORAGE_PREFIX = 'sop_v6_gcal_daily_sync_v1';
const DAILY_REMOVED_SLOTS_PREFIX = 'sop_v6_gcal_removed_slots_v1';

export interface DailyPushPlanItem {
  action: 'create' | 'update' | 'delete';
  isoDate: string;
  hora: number;
  slotKey: string;
  existingEventId?: string;
  draft?: CalendarEventDraft;
}

export interface DailyReconciliationPlan {
  pushItems: DailyPushPlanItem[];
  pullCandidates: GoogleCalendarEventItem[];
  linkOnlyUpdates: Array<{ isoDate: string; hora: number; eventId: string }>;
  skippedProtectedCount: number;
}

export interface DailySyncExecutionResult {
  nextSchedules: SchedulesByDate;
  schedulesChanged: boolean;
  createdCount: number;
  updatedCount: number;
  deletedCount: number;
  pulledImportedCount: number;
  pulledUpdatedCount: number;
  calendarId: string;
  calendarName: string;
  wasCalendarCreated: boolean;
  syncedAtIso: string;
  syncedDateIso: string;
}

export function getDefaultDailyCalendarSyncConfig(): DailyCalendarSyncConfig {
  return {
    enabled: true,
    autoPushOnEdit: true,
    autoPullDaily: true,
    bidirectional: true,
    calendarId: '',
    calendarSummary: '',
    dedicatedCalendarName: SOP_DEDICATED_CALENDAR_NAME,
    durationMinutes: 60,
    windowDaysPast: 1,
    windowDaysFuture: 14,
    deleteRemovedEvents: true,
    lastSyncedDateIso: null,
    lastSyncedAt: null,
    lastPushCount: 0,
    lastPullCount: 0,
    lastError: null,
    updatedAt: null,
  };
}

export function normalizeDailyCalendarSyncConfig(raw: unknown): DailyCalendarSyncConfig {
  const def = getDefaultDailyCalendarSyncConfig();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return def;
  const r = raw as Record<string, unknown>;

  const rawDur = Number(r.durationMinutes);
  const durationMinutes =
    rawDur === 15 || rawDur === 30 || rawDur === 45 || rawDur === 60 ? rawDur : def.durationMinutes;

  const past = Number(r.windowDaysPast);
  const windowDaysPast = Number.isFinite(past) ? Math.max(0, Math.min(14, Math.trunc(past))) : def.windowDaysPast;

  const future = Number(r.windowDaysFuture);
  const windowDaysFuture = Number.isFinite(future)
    ? Math.max(1, Math.min(60, Math.trunc(future)))
    : def.windowDaysFuture;

  const cleanIso = (v: unknown): string | null =>
    typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.trim()) ? v.trim() : null;

  const rawDedicatedName =
    typeof r.dedicatedCalendarName === 'string' ? r.dedicatedCalendarName.trim().slice(0, 120) : '';

  return {
    enabled: r.enabled !== undefined ? Boolean(r.enabled) : def.enabled,
    autoPushOnEdit: r.autoPushOnEdit !== undefined ? Boolean(r.autoPushOnEdit) : def.autoPushOnEdit,
    autoPullDaily: r.autoPullDaily !== undefined ? Boolean(r.autoPullDaily) : def.autoPullDaily,
    bidirectional: r.bidirectional !== undefined ? Boolean(r.bidirectional) : def.bidirectional,
    calendarId: typeof r.calendarId === 'string' ? r.calendarId.trim().slice(0, 320) : '',
    calendarSummary: typeof r.calendarSummary === 'string' ? r.calendarSummary.trim().slice(0, 140) : '',
    dedicatedCalendarName: rawDedicatedName || def.dedicatedCalendarName,
    durationMinutes,
    windowDaysPast,
    windowDaysFuture,
    deleteRemovedEvents:
      r.deleteRemovedEvents !== undefined ? Boolean(r.deleteRemovedEvents) : def.deleteRemovedEvents,
    lastSyncedDateIso: cleanIso(r.lastSyncedDateIso),
    lastSyncedAt: typeof r.lastSyncedAt === 'string' && r.lastSyncedAt.trim() ? r.lastSyncedAt.trim() : null,
    lastPushCount: Math.max(0, Math.trunc(Number(r.lastPushCount) || 0)),
    lastPullCount: Math.max(0, Math.trunc(Number(r.lastPullCount) || 0)),
    lastError: typeof r.lastError === 'string' && r.lastError.trim() ? r.lastError.trim().slice(0, 260) : null,
    updatedAt: typeof r.updatedAt === 'string' && r.updatedAt.trim() ? r.updatedAt.trim() : null,
  };
}

function parseIsoMs(val: string | null | undefined): number {
  if (!val) return 0;
  const ms = Date.parse(val);
  return Number.isFinite(ms) ? ms : 0;
}

export function mergeDailyCalendarSyncConfigs(
  localRaw: DailyCalendarSyncConfig | null | undefined,
  snapshotRaw: DailyCalendarSyncConfig | null | undefined
): DailyCalendarSyncConfig {
  const localCfg = normalizeDailyCalendarSyncConfig(localRaw);
  const snapCfg = normalizeDailyCalendarSyncConfig(snapshotRaw);

  const localUpdatedMs = parseIsoMs(localCfg.updatedAt);
  const snapUpdatedMs = parseIsoMs(snapCfg.updatedAt);
  const base = localUpdatedMs >= snapUpdatedMs ? localCfg : snapCfg;

  const localSyncMs = parseIsoMs(localCfg.lastSyncedAt);
  const snapSyncMs = parseIsoMs(snapCfg.lastSyncedAt);
  const syncSource = localSyncMs >= snapSyncMs ? localCfg : snapCfg;

  return {
    ...base,
    lastSyncedDateIso: syncSource.lastSyncedDateIso,
    lastSyncedAt: syncSource.lastSyncedAt,
    lastPushCount: syncSource.lastPushCount,
    lastPullCount: syncSource.lastPullCount,
    updatedAt:
      localUpdatedMs >= snapUpdatedMs
        ? localCfg.updatedAt ?? snapCfg.updatedAt
        : snapCfg.updatedAt,
  };
}

function storageKeyFor(uid?: string | null): string {
  return `${DAILY_SYNC_STORAGE_PREFIX}:${uid || 'local'}`;
}

function removedSlotsKeyFor(uid?: string | null): string {
  return `${DAILY_REMOVED_SLOTS_PREFIX}:${uid || 'local'}`;
}

export function loadDailyCalendarSyncConfig(uid?: string | null): DailyCalendarSyncConfig {
  if (typeof window === 'undefined') return getDefaultDailyCalendarSyncConfig();
  try {
    const raw = window.localStorage.getItem(storageKeyFor(uid));
    if (!raw) return getDefaultDailyCalendarSyncConfig();
    return normalizeDailyCalendarSyncConfig(JSON.parse(raw));
  } catch {
    return getDefaultDailyCalendarSyncConfig();
  }
}

export function saveDailyCalendarSyncConfig(
  uid: string | null | undefined,
  cfg: DailyCalendarSyncConfig
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      storageKeyFor(uid),
      JSON.stringify(normalizeDailyCalendarSyncConfig(cfg))
    );
  } catch {
    // ignore storage errors
  }
}

export function loadRemovedGcalSlotKeys(uid?: string | null): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(removedSlotsKeyFor(uid));
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return new Set();
    return new Set(arr.filter((x): x is string => typeof x === 'string' && x.includes('|')).slice(-300));
  } catch {
    return new Set();
  }
}

export function saveRemovedGcalSlotKeys(uid: string | null | undefined, keys: Set<string>): void {
  if (typeof window === 'undefined') return;
  try {
    const list = Array.from(keys).slice(-300);
    window.localStorage.setItem(removedSlotsKeyFor(uid), JSON.stringify(list));
  } catch {
    // ignore
  }
}

/**
 * Construye la ventana de fechas ISO (`YYYY-MM-DD`) que se empatarán automáticamente:
 * - Ventana diaria rodante (`hoy - windowDaysPast` .. `hoy + windowDaysFuture`)
 * - Más los 7 días de la semana activa que el usuario esté editando actualmente
 */
export function buildDailySyncTargetDates(params: {
  todayIso: string;
  windowDaysPast: number;
  windowDaysFuture: number;
  fechasSemanaActiva?: Record<DiaNombre, FechaDiaInfo>;
}): { dates: string[]; minIso: string; maxIso: string } {
  const { todayIso, windowDaysPast, windowDaysFuture, fechasSemanaActiva } = params;
  const set = new Set<string>();
  const baseDate = parseIsoDate(todayIso);

  for (let offset = -windowDaysPast; offset <= windowDaysFuture; offset++) {
    const dt = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + offset);
    set.add(formatIsoDate(dt));
  }

  if (fechasSemanaActiva) {
    Object.values(fechasSemanaActiva).forEach((info) => {
      if (info?.isoDate) set.add(info.isoDate);
    });
  }

  const dates = Array.from(set).sort();
  return {
    dates,
    minIso: dates[0] || todayIso,
    maxIso: dates[dates.length - 1] || todayIso,
  };
}

/**
 * Detecta qué celdas `isoDate|hora` cambiaron o fueron limpiadas entre dos estados `schedulesByDate`
 * para disparar sincronización incremental inmediata hacia Google Calendar.
 */
export function diffChangedScheduleSlots(
  prev: SchedulesByDate,
  next: SchedulesByDate
): { dirtySlotKeys: string[]; clearedSlotKeys: string[] } {
  const dirtySlotKeys: string[] = [];
  const clearedSlotKeys: string[] = [];
  const allDates = new Set<string>([...Object.keys(prev), ...Object.keys(next)]);

  const isCellAssigned = (c?: CeldaHora | null): boolean => {
    if (!c) return false;
    return Boolean(
      (c.categoria && c.categoria !== 'Sin Asignar') || (c.actividad && c.actividad.trim() !== '')
    );
  };

  for (const iso of allDates) {
    const pDay = prev[iso];
    const nDay = next[iso];
    if (pDay === nDay) continue;
    for (const h of HORAS) {
      const pCell = pDay?.[h];
      const nCell = nDay?.[h];
      if (pCell === nCell) continue;
      const pAss = isCellAssigned(pCell);
      const nAss = isCellAssigned(nCell);
      const slotKey = `${iso}|${h}`;

      if (pAss && !nAss) {
        clearedSlotKeys.push(slotKey);
      } else if (nAss) {
        const changed =
          !pAss ||
          (pCell?.categoria || '') !== (nCell?.categoria || '') ||
          (pCell?.actividad || '').trim() !== (nCell?.actividad || '').trim() ||
          (pCell?.descripcion || '').trim() !== (nCell?.descripcion || '').trim();
        if (changed) {
          dirtySlotKeys.push(slotKey);
        }
      }
    }
  }

  return { dirtySlotKeys, clearedSlotKeys };
}

/**
 * Busca en la lista un calendario secundario dedicado (nunca selecciona el calendario `primary` personal).
 */
export function resolveDedicatedCalendarFromList(
  calendars: GoogleCalendarListItem[],
  preferredCalendarId: string,
  dedicatedName = SOP_DEDICATED_CALENDAR_NAME
): GoogleCalendarListItem | null {
  if (preferredCalendarId) {
    const exact = calendars.find((c) => c.id === preferredCalendarId && !c.primary);
    if (exact) return exact;
  }
  return findCalendarByName(calendars, dedicatedName || SOP_DEDICATED_CALENDAR_NAME);
}

/**
 * Garantiza que exista un calendario nuevo dedicado para que S.O.P. realice todas las modificaciones
 * diarias sin tocar el calendario personal `primary` del usuario.
 */
export async function ensureDedicatedDailyCalendar(params: {
  accessToken: string;
  calendars: GoogleCalendarListItem[];
  config: DailyCalendarSyncConfig;
}): Promise<{ calendar: GoogleCalendarListItem; wasCreated: boolean }> {
  const { accessToken, calendars, config } = params;
  const targetName = (config.dedicatedCalendarName || '').trim() || SOP_DEDICATED_CALENDAR_NAME;
  const existing = resolveDedicatedCalendarFromList(calendars, config.calendarId, targetName);
  if (existing) {
    return { calendar: existing, wasCreated: false };
  }
  const created = await createSecondaryCalendar(accessToken, targetName);
  return { calendar: created, wasCreated: true };
}

/**
 * Planifica de forma pura y determinista la reconciliación bidireccional entre S.O.P. y Google Calendar:
 * - Crea o actualiza en Google Calendar todo bloque colocado en S.O.P.
 * - Elimina en Google Calendar los bloques creados desde S.O.P. que el usuario haya borrado localmente.
 * - Selecciona eventos externos o actualizados remotamente (p. ej. `[PROCESADO]`) para traerlos a S.O.P.
 */
export function planDailyCalendarReconciliation(params: {
  targetDates: string[];
  schedulesByDate: SchedulesByDate;
  existingEvents: GoogleCalendarEventItem[];
  calendarId: string;
  durationMinutes: number;
  bidirectional: boolean;
  deleteRemovedEvents: boolean;
  dirtySlotKeys?: Set<string>;
  removedSlotKeys?: Set<string>;
}): DailyReconciliationPlan {
  const {
    targetDates,
    schedulesByDate,
    existingEvents,
    calendarId,
    durationMinutes,
    bidirectional,
    deleteRemovedEvents,
    dirtySlotKeys = new Set<string>(),
    removedSlotKeys = new Set<string>(),
  } = params;

  const targetDateSet = new Set(targetDates);
  const byId = new Map<string, GoogleCalendarEventItem>();
  const bySlotKey = new Map<string, GoogleCalendarEventItem>();

  for (const ev of existingEvents) {
    if (ev.status === 'cancelled') continue;
    byId.set(ev.id, ev);
    const sk = ev.extendedProperties?.private?.sopSlotKey;
    if (sk) bySlotKey.set(sk, ev);
  }

  const pushItems: DailyPushPlanItem[] = [];
  const linkOnlyUpdates: Array<{ isoDate: string; hora: number; eventId: string }> = [];
  const handledRemoteEventIds = new Set<string>();
  let skippedProtectedCount = 0;
  const tz = getBrowserTimeZone();

  for (const isoDate of targetDates) {
    const dayObj = schedulesByDate[isoDate];
    for (const hora of HORAS) {
      const slotKey = `${isoDate}|${hora}`;
      const cell = dayObj?.[hora];
      const rawAct = (cell?.actividad || '').trim();
      const hasCat = Boolean(cell?.categoria && cell.categoria !== 'Sin Asignar');
      const summary = rawAct || (hasCat ? cell!.categoria.trim() : '');
      const matched =
        (cell?.gcalEventId ? byId.get(cell.gcalEventId) : undefined) || bySlotKey.get(slotKey);

      if (!summary) {
        if (matched && removedSlotKeys.has(slotKey)) {
          handledRemoteEventIds.add(matched.id);
          if (deleteRemovedEvents) {
            pushItems.push({
              action: 'delete',
              isoDate,
              hora,
              slotKey,
              existingEventId: matched.id,
            });
          }
        }
        continue;
      }

      const description = cell?.descripcion || '';

      if (matched) {
        handledRemoteEventIds.add(matched.id);
        const localParsed = parseCalendarEventSpecialistInfo(summary, description);
        const remoteParsed = parseCalendarEventSpecialistInfo(matched.summary, matched.description);

        // Proteger eventos marcados [PROCESADO]/[HECHO] en Google Calendar y dejar que Pull los sincronice a S.O.P.
        if (remoteParsed.status === 'procesado' && localParsed.status !== 'procesado') {
          skippedProtectedCount++;
          handledRemoteEventIds.delete(matched.id);
          continue;
        }

        // Si el evento fue editado directamente en Google Calendar más recientemente que nuestro último sync
        // y el usuario NO acaba de editar esta celda localmente, priorizar Pull -> S.O.P.
        if (
          bidirectional &&
          !dirtySlotKeys.has(slotKey) &&
          matched.updated &&
          cell?.gcalLastSync &&
          parseIsoMs(matched.updated) > parseIsoMs(cell.gcalLastSync) + 2000
        ) {
          const remoteDiffers =
            (matched.summary || '').trim() !== summary ||
            (matched.description || '').trim() !== description.trim();
          if (remoteDiffers) {
            handledRemoteEventIds.delete(matched.id);
            continue;
          }
        }

        const sameTitle = (matched.summary || '').trim() === summary;
        const sameDesc = (matched.description || '').trim() === description.trim();

        if (sameTitle && sameDesc) {
          if (cell?.gcalEventId !== matched.id || cell?.gcalCalendarId !== calendarId) {
            linkOnlyUpdates.push({ isoDate, hora, eventId: matched.id });
          }
          continue;
        }

        pushItems.push({
          action: 'update',
          isoDate,
          hora,
          slotKey,
          existingEventId: matched.id,
          draft: {
            summary,
            description,
            startDateTime: buildLocalIsoDateTime(isoDate, hora, 0),
            endDateTime: addMinutesToLocalDateTime(isoDate, hora, 0, durationMinutes),
            timeZone: tz,
            sopSlotKey: slotKey,
          },
        });
      } else {
        // Si la celda ya tenía gcalEventId en ESTE mismo calendario pero ya no existe en Google Calendar
        // y el usuario no acaba de editarla localmente, fue eliminada desde Google Calendar: no recrearla.
        if (
          bidirectional &&
          cell?.gcalEventId &&
          cell?.gcalCalendarId === calendarId &&
          !dirtySlotKeys.has(slotKey)
        ) {
          continue;
        }

        pushItems.push({
          action: 'create',
          isoDate,
          hora,
          slotKey,
          draft: {
            summary,
            description,
            startDateTime: buildLocalIsoDateTime(isoDate, hora, 0),
            endDateTime: addMinutesToLocalDateTime(isoDate, hora, 0, durationMinutes),
            timeZone: tz,
            sopSlotKey: slotKey,
          },
        });
      }
    }
  }

  const pullCandidates: GoogleCalendarEventItem[] = [];
  if (bidirectional) {
    for (const ev of existingEvents) {
      if (ev.status === 'cancelled' || !ev.start?.dateTime) continue;
      if (handledRemoteEventIds.has(ev.id)) continue;
      const sk = ev.extendedProperties?.private?.sopSlotKey;
      if (sk && removedSlotKeys.has(sk)) continue;

      const dt = new Date(ev.start.dateTime);
      if (Number.isNaN(dt.getTime())) continue;
      const evIso = formatIsoDate(dt);
      if (!targetDateSet.has(evIso)) continue;
      pullCandidates.push(ev);
    }
  }

  return {
    pushItems,
    pullCandidates,
    linkOnlyUpdates,
    skippedProtectedCount,
  };
}

function areCellsEquivalent(a: CeldaHora | undefined, b: CeldaHora | undefined): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.categoria === b.categoria &&
    a.actividad === b.actividad &&
    a.descripcion === b.descripcion &&
    a.estado === b.estado &&
    a.gcalEventId === b.gcalEventId &&
    a.gcalCalendarId === b.gcalCalendarId &&
    a.gcalStatus === b.gcalStatus &&
    a.gcalDocUrl === b.gcalDocUrl
  );
}

/**
 * Ejecuta la sincronización diaria bidireccional completa entre S.O.P. y Google Calendar.
 */
export async function executeDailyCalendarSync(params: {
  accessToken: string;
  config: DailyCalendarSyncConfig;
  todayIso: string;
  fechasSemanaActiva?: Record<DiaNombre, FechaDiaInfo>;
  schedulesByDate: SchedulesByDate;
  availableCategories: string[];
  dirtySlotKeys?: Set<string>;
  removedSlotKeys?: Set<string>;
}): Promise<DailySyncExecutionResult> {
  const {
    accessToken,
    config,
    todayIso,
    fechasSemanaActiva,
    schedulesByDate,
    availableCategories,
    dirtySlotKeys = new Set<string>(),
    removedSlotKeys = new Set<string>(),
  } = params;

  const calendars = await listUserCalendars(accessToken);
  const { calendar, wasCreated: wasCalendarCreated } = await ensureDedicatedDailyCalendar({
    accessToken,
    calendars,
    config,
  });

  const { dates, minIso, maxIso } = buildDailySyncTargetDates({
    todayIso,
    windowDaysPast: config.windowDaysPast,
    windowDaysFuture: config.windowDaysFuture,
    fechasSemanaActiva,
  });

  const existingEvents = await listCalendarEventsForRange(
    accessToken,
    calendar.id,
    buildLocalIsoDateTime(minIso, 0, 0),
    addMinutesToLocalDateTime(maxIso, 23, 59, 1)
  );

  const plan = planDailyCalendarReconciliation({
    targetDates: dates,
    schedulesByDate,
    existingEvents,
    calendarId: calendar.id,
    durationMinutes: config.durationMinutes,
    bidirectional: config.bidirectional,
    deleteRemovedEvents: config.deleteRemovedEvents,
    dirtySlotKeys,
    removedSlotKeys,
  });

  const nowIso = new Date().toISOString();
  let workingSchedules: SchedulesByDate = { ...schedulesByDate };
  let schedulesChanged = false;
  let createdCount = 0;
  let updatedCount = 0;
  let deletedCount = 0;

  // 1. Enlazar celdas ya idénticas que aún no tenían gcalEventId local
  for (const link of plan.linkOnlyUpdates) {
    const curDay = { ...(workingSchedules[link.isoDate] || {}) };
    const existing = curDay[link.hora];
    if (!existing) continue;
    curDay[link.hora] = {
      ...existing,
      gcalEventId: link.eventId,
      gcalCalendarId: calendar.id,
      gcalLastSync: nowIso,
    };
    const comp = compactarDia(curDay);
    if (comp) workingSchedules[link.isoDate] = comp;
    schedulesChanged = true;
  }

  // 2. Ejecutar creaciones, actualizaciones y eliminaciones hacia Google Calendar
  for (const item of plan.pushItems) {
    if (item.action === 'delete' && item.existingEventId) {
      try {
        await deleteCalendarEvent(accessToken, calendar.id, item.existingEventId);
        deletedCount++;
      } catch {
        // Si ya había sido borrado remotamente (404/410), continuar limpiamente
      }
      continue;
    }

    if (!item.draft) continue;

    let saved: GoogleCalendarEventItem;
    let wasUpdated = false;
    if (item.action === 'update' && item.existingEventId) {
      try {
        saved = await updateCalendarEvent(accessToken, calendar.id, item.existingEventId, {
          summary: item.draft.summary,
          description: item.draft.description,
          startDateTime: item.draft.startDateTime,
          endDateTime: item.draft.endDateTime,
          timeZone: item.draft.timeZone || getBrowserTimeZone(),
          sopSlotKey: item.slotKey,
        });
        wasUpdated = true;
      } catch (updateErr) {
        if (
          updateErr instanceof GoogleCalendarApiError &&
          (updateErr.status === 404 || updateErr.status === 410)
        ) {
          saved = await createCalendarEvent(accessToken, calendar.id, item.draft);
        } else {
          throw updateErr;
        }
      }
    } else {
      saved = await createCalendarEvent(accessToken, calendar.id, item.draft);
    }

    if (wasUpdated) updatedCount++;
    else createdCount++;

    const parsed = parseCalendarEventSpecialistInfo(saved.summary, saved.description);
    const curDay = { ...(workingSchedules[item.isoDate] || {}) };
    const prevCell = curDay[item.hora] || crearCeldaHoraDefault();
    curDay[item.hora] = {
      ...crearCeldaHoraDefault(),
      ...prevCell,
      gcalEventId: saved.id,
      gcalCalendarId: calendar.id,
      gcalStatus: parsed.status,
      gcalDocUrl: parsed.docUrl || prevCell.gcalDocUrl,
      gcalLastSync: saved.updated || nowIso,
    };
    const comp = compactarDia(curDay);
    if (comp) workingSchedules[item.isoDate] = comp;
    schedulesChanged = true;
  }

  // 3. Empate inverso (Pull Google Calendar -> S.O.P.) solo si hay candidatos que realmente modifiquen S.O.P.
  let pulledImportedCount = 0;
  let pulledUpdatedCount = 0;

  if (config.bidirectional && plan.pullCandidates.length > 0) {
    const pullRes = applyPulledCalendarEventsToSchedules({
      schedulesByDate: workingSchedules,
      events: plan.pullCandidates,
      calendarId: calendar.id,
      availableCategories,
    });

    // Verificar cuáles celdas realmente cambiaron en contenido útil (excluyendo solo gcalLastSync)
    let anyRealPullDiff = false;
    for (const iso of Object.keys(pullRes.nextSchedules)) {
      const nextDay = pullRes.nextSchedules[iso];
      const prevDay = workingSchedules[iso];
      if (nextDay === prevDay) continue;
      for (const h of HORAS) {
        if (!areCellsEquivalent(prevDay?.[h], nextDay?.[h])) {
          anyRealPullDiff = true;
          break;
        }
      }
      if (anyRealPullDiff) break;
    }

    if (anyRealPullDiff) {
      workingSchedules = pullRes.nextSchedules;
      pulledImportedCount = pullRes.importedCount;
      pulledUpdatedCount = pullRes.updatedCount;
      schedulesChanged = true;
    }
  }

  return {
    nextSchedules: schedulesChanged ? workingSchedules : schedulesByDate,
    schedulesChanged,
    createdCount,
    updatedCount,
    deletedCount,
    pulledImportedCount,
    pulledUpdatedCount,
    calendarId: calendar.id,
    calendarName: calendar.summary || SOP_DEDICATED_CALENDAR_NAME,
    wasCalendarCreated,
    syncedAtIso: nowIso,
    syncedDateIso: todayIso,
  };
}
