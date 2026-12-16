import { DIAS } from '../constants/catalogs';
import type {
  DiaNombre,
  MainTab,
  NotificationScheduleKind,
  NotificationsConfig,
  ScheduledNotificationRule,
  SchedulesByDate,
  TaskItem,
} from '../types/sop';
import { formatIsoDate, parseIsoDate } from './dates';

function addCalendarDays(isoDate: string, offsetDays: number): string {
  const dt = parseIsoDate(isoDate);
  dt.setDate(dt.getDate() + offsetDays);
  return formatIsoDate(dt);
}

export type BrowserNotificationPermission = 'granted' | 'denied' | 'default' | 'unsupported';

export interface NotificationLiveContext {
  pendingTasksCount: number;
  nextBlockLabel: string;
  compliancePct?: number;
}

export interface SnoozedNotificationItem {
  id: string;
  occurrenceKey: string;
  titulo: string;
  mensaje: string;
  triggerAtMs: number;
  targetTab: MainTab;
  ruleId?: string | null;
  sonido: boolean;
  vibrar: boolean;
}

export interface DueNotificationEvent {
  occurrenceKey: string;
  source: 'agenda' | 'subbloque' | 'regla' | 'pospuesta';
  titulo: string;
  mensaje: string;
  triggerAtMs: number;
  targetTab: MainTab;
  isoDate?: string;
  hour?: number;
  ruleId?: string;
  sonido: boolean;
  vibrar: boolean;
}

export interface UpcomingNotificationPreview {
  id: string;
  source: 'agenda' | 'subbloque' | 'regla' | 'pospuesta';
  titulo: string;
  mensaje: string;
  triggerAtMs: number;
  timeLabel: string;
  countdownLabel: string;
  targetTab: MainTab;
  ruleId?: string;
}

export interface NotificationHistoryItem {
  id: string;
  occurrenceKey: string;
  source: 'agenda' | 'subbloque' | 'regla' | 'pospuesta' | 'prueba';
  titulo: string;
  mensaje: string;
  firedAtIso: string;
  deliveredVia: 'service-worker' | 'window' | 'blocked' | 'in-app-only';
  targetTab: MainTab;
}

export interface DispatchNotificationResult {
  deliveredVia: 'service-worker' | 'window' | 'blocked';
  error?: string;
}

const FIRED_LOG_KEY = 'sop_v6_notif_fired_log';
const SNOOZE_KEY = 'sop_v6_notif_snoozed';
const HISTORY_KEY = 'sop_v6_notif_history';
const GRACE_WINDOW_MS = 2 * 60 * 1000; // 2 minutos de tolerancia por si el celular/PC despierta tarde

export function parseTimeHHMM(raw: string | undefined | null): { hour: number; minute: number } | null {
  if (!raw || typeof raw !== 'string') return null;
  const match = raw.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (!Number.isInteger(hour) || !Number.isInteger(minute)) return null;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return { hour, minute };
}

export function formatTimeHHMM(hour: number, minute: number): string {
  const h = Math.max(0, Math.min(23, Math.trunc(hour)));
  const m = Math.max(0, Math.min(59, Math.trunc(minute)));
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function getDiaNombreFromDate(date: Date): DiaNombre {
  return DIAS[(date.getDay() + 6) % 7];
}

export function isWithinQuietHours(
  now: Date,
  config: Pick<NotificationsConfig, 'quietHoursEnabled' | 'quietStart' | 'quietEnd'>
): boolean {
  if (!config.quietHoursEnabled) return false;
  const start = parseTimeHHMM(config.quietStart);
  const end = parseTimeHHMM(config.quietEnd);
  if (!start || !end) return false;

  const currentMins = now.getHours() * 60 + now.getMinutes();
  const startMins = start.hour * 60 + start.minute;
  const endMins = end.hour * 60 + end.minute;

  if (startMins === endMins) return false;
  if (startMins < endMins) {
    return currentMins >= startMins && currentMins < endMins;
  }
  // Rango que cruza medianoche (ej. 22:30 -> 06:30)
  return currentMins >= startMins || currentMins < endMins;
}

export function buildNotificationLiveContext(params: {
  now: Date;
  schedulesByDate: SchedulesByDate;
  tasks: TaskItem[];
  compliancePct?: number;
}): NotificationLiveContext {
  const { now, schedulesByDate, tasks, compliancePct } = params;
  const todayIso = formatIsoDate(now);
  const currentHour = now.getHours();
  const dayMap = schedulesByDate[todayIso] || {};

  let nextBlockLabel = 'Sin bloque próximo hoy';
  for (let h = currentHour; h <= 23; h++) {
    const cell = dayMap[h];
    if (cell && cell.categoria && cell.categoria !== 'Sin Asignar') {
      const desc = cell.actividad?.trim() || cell.categoria;
      nextBlockLabel = `${formatTimeHHMM(h, 0)} · ${desc}`;
      break;
    }
  }

  const pendingTasksCount = tasks.filter((t) => !t.asignada && t.gtaskStatus !== 'completed').length;

  return {
    pendingTasksCount,
    nextBlockLabel,
    compliancePct,
  };
}

export function expandNotificationTemplate(
  rawText: string,
  context: NotificationLiveContext,
  now: Date = new Date()
): string {
  const text = String(rawText || '').trim();
  if (!text) return '';
  const hoyLabel = `${getDiaNombreFromDate(now)} ${formatIsoDate(now)}`;
  const horaLabel = formatTimeHHMM(now.getHours(), now.getMinutes());
  const pctLabel =
    typeof context.compliancePct === 'number' && Number.isFinite(context.compliancePct)
      ? `${Math.round(context.compliancePct)}%`
      : '—';

  return text
    .replace(/\{pendientes\}/gi, String(context.pendingTasksCount))
    .replace(/\{siguiente_bloque\}/gi, context.nextBlockLabel)
    .replace(/\{hora_actual\}/gi, horaLabel)
    .replace(/\{hoy\}/gi, hoyLabel)
    .replace(/\{cumplimiento\}/gi, pctLabel);
}

function buildLocalDateAt(isoDate: string, hour: number, minute: number): Date {
  const base = parseIsoDate(isoDate);
  return new Date(base.getFullYear(), base.getMonth(), base.getDate(), hour, minute, 0, 0);
}

function generateRuleOccurrencesForDay(
  rule: ScheduledNotificationRule,
  isoDate: string,
  dayName: DiaNombre
): Array<{ triggerDate: Date; eventLabel: string; occurrenceKey: string }> {
  const out: Array<{ triggerDate: Date; eventLabel: string; occurrenceKey: string }> = [];
  if (!rule.activa) return out;

  const leadMs = Math.max(0, Math.min(180, Math.trunc(Number(rule.minutosAntes) || 0))) * 60 * 1000;

  if (rule.tipoProgramacion === 'diaria') {
    const parsed = parseTimeHHMM(rule.hora);
    if (!parsed) return out;
    const eventDate = buildLocalDateAt(isoDate, parsed.hour, parsed.minute);
    const triggerDate = new Date(eventDate.getTime() - leadMs);
    out.push({
      triggerDate,
      eventLabel: formatTimeHHMM(parsed.hour, parsed.minute),
      occurrenceKey: `rule:${rule.id}:${isoDate}:${formatTimeHHMM(parsed.hour, parsed.minute)}:${rule.minutosAntes}`,
    });
    return out;
  }

  if (rule.tipoProgramacion === 'semanal') {
    if (!rule.diasSemana || !rule.diasSemana.includes(dayName)) return out;
    const parsed = parseTimeHHMM(rule.hora);
    if (!parsed) return out;
    const eventDate = buildLocalDateAt(isoDate, parsed.hour, parsed.minute);
    const triggerDate = new Date(eventDate.getTime() - leadMs);
    out.push({
      triggerDate,
      eventLabel: formatTimeHHMM(parsed.hour, parsed.minute),
      occurrenceKey: `rule:${rule.id}:${isoDate}:${formatTimeHHMM(parsed.hour, parsed.minute)}:${rule.minutosAntes}`,
    });
    return out;
  }

  if (rule.tipoProgramacion === 'fechaExacta') {
    if (!rule.fechaIso || rule.fechaIso !== isoDate) return out;
    const parsed = parseTimeHHMM(rule.hora);
    if (!parsed) return out;
    const eventDate = buildLocalDateAt(isoDate, parsed.hour, parsed.minute);
    const triggerDate = new Date(eventDate.getTime() - leadMs);
    out.push({
      triggerDate,
      eventLabel: `${isoDate} ${formatTimeHHMM(parsed.hour, parsed.minute)}`,
      occurrenceKey: `rule:${rule.id}:${isoDate}:${formatTimeHHMM(parsed.hour, parsed.minute)}:${rule.minutosAntes}`,
    });
    return out;
  }

  if (rule.tipoProgramacion === 'intervalo') {
    const activeDays = rule.diasSemana && rule.diasSemana.length > 0 ? rule.diasSemana : DIAS;
    if (!activeDays.includes(dayName)) return out;
    const start = parseTimeHHMM(rule.desdeHora || '08:00');
    const end = parseTimeHHMM(rule.hastaHora || '20:00');
    const step = Math.max(5, Math.min(360, Math.trunc(Number(rule.intervaloMin) || 60)));
    if (!start || !end) return out;

    const startMin = start.hour * 60 + start.minute;
    const endMin = end.hour * 60 + end.minute;
    if (endMin < startMin) return out;

    for (let m = startMin; m <= endMin; m += step) {
      const h = Math.floor(m / 60);
      const min = m % 60;
      const triggerDate = buildLocalDateAt(isoDate, h, min);
      const hhmm = formatTimeHHMM(h, min);
      out.push({
        triggerDate,
        eventLabel: hhmm,
        occurrenceKey: `rule:${rule.id}:${isoDate}:${hhmm}:int${step}`,
      });
    }
    return out;
  }

  return out;
}

/**
 * Evalúa qué notificaciones deben dispararse justo en `now` (con ventana de tolerancia de 2 minutos
 * para no perder alertas si el dispositivo despierta unos segundos después) y filtra las ya disparadas.
 */
export function computeDueNotifications(params: {
  now: Date;
  config: NotificationsConfig;
  schedulesByDate: SchedulesByDate;
  tasks: TaskItem[];
  firedKeys: Record<string, number>;
  snoozedItems?: SnoozedNotificationItem[];
  compliancePct?: number;
}): DueNotificationEvent[] {
  const { now, config, schedulesByDate, tasks, firedKeys, snoozedItems = [], compliancePct } = params;
  const nowMs = now.getTime();
  const due: DueNotificationEvent[] = [];

  // Las pospuestas disparan incluso si quietHours no aplica, siempre que notifications estén habilitadas
  if (!config.enabled) return due;

  for (const sn of snoozedItems) {
    if (firedKeys[sn.occurrenceKey]) continue;
    if (sn.triggerAtMs <= nowMs && nowMs - sn.triggerAtMs <= GRACE_WINDOW_MS * 3) {
      due.push({
        occurrenceKey: sn.occurrenceKey,
        source: 'pospuesta',
        titulo: sn.titulo,
        mensaje: sn.mensaje,
        triggerAtMs: sn.triggerAtMs,
        targetTab: sn.targetTab,
        ruleId: sn.ruleId || undefined,
        sonido: sn.sonido && config.soundEnabled,
        vibrar: sn.vibrar && config.vibrateEnabled,
      });
    }
  }

  if (isWithinQuietHours(now, config)) {
    return due;
  }

  const context = buildNotificationLiveContext({ now, schedulesByDate, tasks, compliancePct });
  const todayIso = formatIsoDate(now);
  const tomorrowIso = addCalendarDays(todayIso, 1);
  const candidateDates = [todayIso, tomorrowIso];
  const seenKeys = new Set<string>(due.map((d) => d.occurrenceKey));

  // 1. Alertas automáticas de bloques de Agenda 24h
  if (config.agendaAlertsEnabled) {
    const leadMin = Math.max(0, Math.min(120, Math.trunc(Number(config.agendaMinutesBefore) || 0)));
    const leadMs = leadMin * 60 * 1000;

    for (const isoDate of candidateDates) {
      const daySchedule = schedulesByDate[isoDate];
      if (!daySchedule) continue;

      for (let h = 0; h <= 23; h++) {
        const cell = daySchedule[h];
        if (!cell) continue;
        if (config.agendaOnlyAssigned && (!cell.categoria || cell.categoria === 'Sin Asignar')) continue;
        if (config.agendaOnlyPending && cell.estado === 'Cumplido') continue;
        if (config.agendaOnlyHighPriority && cell.prioridad !== 'Alta') continue;

        const blockStart = buildLocalDateAt(isoDate, h, 0);
        const triggerMs = blockStart.getTime() - leadMs;
        if (triggerMs <= nowMs && nowMs - triggerMs <= GRACE_WINDOW_MS) {
          const occurrenceKey = `agenda:${isoDate}:${h}:lead${leadMin}`;
          if (firedKeys[occurrenceKey] || seenKeys.has(occurrenceKey)) continue;
          seenKeys.add(occurrenceKey);

          const hhmm = formatTimeHHMM(h, 0);
          const titulo =
            leadMin > 0
              ? `En ${leadMin} min (${hhmm}): ${cell.categoria}`
              : `Ahora (${hhmm}): ${cell.categoria}`;
          const actividad = cell.actividad?.trim();
          const mensaje = actividad
            ? `${actividad}${cell.prioridad === 'Alta' ? ' · Prioridad Alta' : ''}`
            : `Bloque programado en tu Agenda 24h (${hhmm}).`;

          due.push({
            occurrenceKey,
            source: 'agenda',
            titulo,
            mensaje,
            triggerAtMs: triggerMs,
            targetTab: 'agenda',
            isoDate,
            hour: h,
            sonido: config.soundEnabled,
            vibrar: config.vibrateEnabled,
          });
        }
      }
    }
  }

  // 2. Sub-bloques de minutos dentro de la hora actual
  if (config.minuteSubBlocksEnabled) {
    const currentHour = now.getHours();
    const cellNow = schedulesByDate[todayIso]?.[currentHour];
    if (cellNow && Array.isArray(cellNow.subBloquesMinutos) && cellNow.subBloquesMinutos.length > 0) {
      for (const sb of cellNow.subBloquesMinutos) {
        const startDate = buildLocalDateAt(todayIso, currentHour, sb.desde);
        const triggerMs = startDate.getTime();
        if (triggerMs <= nowMs && nowMs - triggerMs <= GRACE_WINDOW_MS) {
          const occurrenceKey = `sub:${todayIso}:${currentHour}:${sb.desde}:${sb.titulo}`;
          if (firedKeys[occurrenceKey] || seenKeys.has(occurrenceKey)) continue;
          seenKeys.add(occurrenceKey);

          const startLabel = formatTimeHHMM(currentHour, sb.desde);
          const endLabel = formatTimeHHMM(currentHour, sb.hasta);
          due.push({
            occurrenceKey,
            source: 'subbloque',
            titulo: `Sub-bloque ${startLabel}–${endLabel}: ${sb.titulo || sb.categoria}`,
            mensaje: `Inicia tramo de minutos en ${cellNow.categoria || 'tu agenda'}.`,
            triggerAtMs: triggerMs,
            targetTab: 'agenda',
            isoDate: todayIso,
            hour: currentHour,
            sonido: config.soundEnabled,
            vibrar: config.vibrateEnabled,
          });
        }
      }
    }
  }

  // 3. Reglas personalizadas programables
  for (const rule of config.rules) {
    if (!rule.activa) continue;
    for (const isoDate of candidateDates) {
      const dayName = getDiaNombreFromDate(parseIsoDate(isoDate));
      const occurrences = generateRuleOccurrencesForDay(rule, isoDate, dayName);
      for (const occ of occurrences) {
        const triggerMs = occ.triggerDate.getTime();
        if (triggerMs <= nowMs && nowMs - triggerMs <= GRACE_WINDOW_MS) {
          if (firedKeys[occ.occurrenceKey] || seenKeys.has(occ.occurrenceKey)) continue;
          seenKeys.add(occ.occurrenceKey);

          const titleExpanded = expandNotificationTemplate(rule.titulo, context, now) || 'Recordatorio S.O.P.';
          const leadSuffix =
            rule.minutosAntes > 0 && rule.tipoProgramacion !== 'intervalo'
              ? ` (en ${rule.minutosAntes} min · ${occ.eventLabel})`
              : '';
          const msgExpanded =
            expandNotificationTemplate(rule.mensaje, context, now) ||
            `Alerta programada para las ${occ.eventLabel}.`;

          due.push({
            occurrenceKey: occ.occurrenceKey,
            source: 'regla',
            titulo: `${titleExpanded}${leadSuffix}`,
            mensaje: msgExpanded,
            triggerAtMs: triggerMs,
            targetTab: rule.vincularVista || 'agenda',
            ruleId: rule.id,
            sonido: rule.sonido && config.soundEnabled,
            vibrar: rule.vibrar && config.vibrateEnabled,
          });
        }
      }
    }
  }

  return due;
}

export function formatCountdownSpanish(diffMs: number): string {
  const totalMin = Math.max(0, Math.round(diffMs / 60000));
  if (totalMin <= 1) return 'En menos de 1 min';
  if (totalMin < 60) return `En ${totalMin} min`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h < 24) return m > 0 ? `En ${h}h ${m}m` : `En ${h}h`;
  const days = Math.floor(h / 24);
  const remH = h % 24;
  return remH > 0 ? `En ${days}d ${remH}h` : `En ${days}d`;
}

/**
 * Calcula una vista previa ordenada de las próximas notificaciones programadas (hasta 7 días adelante).
 */
export function computeUpcomingNotifications(params: {
  now: Date;
  config: NotificationsConfig;
  schedulesByDate: SchedulesByDate;
  tasks: TaskItem[];
  snoozedItems?: SnoozedNotificationItem[];
  compliancePct?: number;
  limit?: number;
}): UpcomingNotificationPreview[] {
  const { now, config, schedulesByDate, tasks, snoozedItems = [], compliancePct, limit = 8 } = params;
  const nowMs = now.getTime();
  const todayIso = formatIsoDate(now);
  const tomorrowIso = addCalendarDays(todayIso, 1);
  const context = buildNotificationLiveContext({ now, schedulesByDate, tasks, compliancePct });
  const collected: UpcomingNotificationPreview[] = [];

  const formatDayPrefix = (triggerDate: Date): string => {
    const iso = formatIsoDate(triggerDate);
    const hhmm = formatTimeHHMM(triggerDate.getHours(), triggerDate.getMinutes());
    if (iso === todayIso) return `Hoy ${hhmm}`;
    if (iso === tomorrowIso) return `Mañana ${hhmm}`;
    return `${getDiaNombreFromDate(triggerDate).slice(0, 3)} ${iso.slice(5)} · ${hhmm}`;
  };

  for (const sn of snoozedItems) {
    if (sn.triggerAtMs > nowMs) {
      const dt = new Date(sn.triggerAtMs);
      collected.push({
        id: sn.occurrenceKey,
        source: 'pospuesta',
        titulo: sn.titulo,
        mensaje: sn.mensaje,
        triggerAtMs: sn.triggerAtMs,
        timeLabel: formatDayPrefix(dt),
        countdownLabel: formatCountdownSpanish(sn.triggerAtMs - nowMs),
        targetTab: sn.targetTab,
        ruleId: sn.ruleId || undefined,
      });
    }
  }

  // Revisamos hoy + próximos 6 días
  const horizonDates: string[] = [];
  for (let offset = 0; offset < 7; offset++) {
    horizonDates.push(addCalendarDays(todayIso, offset));
  }

  if (config.agendaAlertsEnabled) {
    const leadMin = Math.max(0, Math.min(120, Math.trunc(Number(config.agendaMinutesBefore) || 0)));
    const leadMs = leadMin * 60 * 1000;
    for (const isoDate of horizonDates.slice(0, 2)) {
      const daySchedule = schedulesByDate[isoDate];
      if (!daySchedule) continue;
      for (let h = 0; h <= 23; h++) {
        const cell = daySchedule[h];
        if (!cell) continue;
        if (config.agendaOnlyAssigned && (!cell.categoria || cell.categoria === 'Sin Asignar')) continue;
        if (config.agendaOnlyPending && cell.estado === 'Cumplido') continue;
        if (config.agendaOnlyHighPriority && cell.prioridad !== 'Alta') continue;

        const blockStart = buildLocalDateAt(isoDate, h, 0);
        const triggerMs = blockStart.getTime() - leadMs;
        if (triggerMs <= nowMs) continue;
        const triggerDate = new Date(triggerMs);
        if (isWithinQuietHours(triggerDate, config)) continue;

        collected.push({
          id: `up_agenda:${isoDate}:${h}`,
          source: 'agenda',
          titulo: `${cell.categoria} (${formatTimeHHMM(h, 0)})`,
          mensaje: cell.actividad?.trim() || 'Bloque de tu Agenda 24h',
          triggerAtMs: triggerMs,
          timeLabel: formatDayPrefix(triggerDate),
          countdownLabel: formatCountdownSpanish(triggerMs - nowMs),
          targetTab: 'agenda',
        });
      }
    }
  }

  for (const rule of config.rules) {
    if (!rule.activa) continue;
    const datesToCheck =
      rule.tipoProgramacion === 'fechaExacta' && rule.fechaIso
        ? [rule.fechaIso]
        : horizonDates;

    let addedForRule = 0;
    for (const isoDate of datesToCheck) {
      const dayName = getDiaNombreFromDate(parseIsoDate(isoDate));
      const occurrences = generateRuleOccurrencesForDay(rule, isoDate, dayName);
      for (const occ of occurrences) {
        const triggerMs = occ.triggerDate.getTime();
        if (triggerMs <= nowMs) continue;
        if (isWithinQuietHours(occ.triggerDate, config)) continue;

        collected.push({
          id: `up_${occ.occurrenceKey}`,
          source: 'regla',
          titulo: expandNotificationTemplate(rule.titulo, context, occ.triggerDate) || 'Recordatorio',
          mensaje:
            expandNotificationTemplate(rule.mensaje, context, occ.triggerDate) ||
            `Programada para ${occ.eventLabel}`,
          triggerAtMs: triggerMs,
          timeLabel: formatDayPrefix(occ.triggerDate),
          countdownLabel: formatCountdownSpanish(triggerMs - nowMs),
          targetTab: rule.vincularVista || 'agenda',
          ruleId: rule.id,
        });
        addedForRule++;
        if (addedForRule >= 2) break;
      }
      if (addedForRule >= 2) break;
    }
  }

  return collected.sort((a, b) => a.triggerAtMs - b.triggerAtMs).slice(0, limit);
}

export function getBrowserNotificationPermission(): BrowserNotificationPermission {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestBrowserNotificationPermission(): Promise<BrowserNotificationPermission> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  try {
    const result = await Notification.requestPermission();
    return result;
  } catch {
    return Notification.permission || 'denied';
  }
}

/** Reproduce una campana suave de 2 notas usando Web Audio API (sin archivos externos). */
export function playNotificationChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes = [
      { freq: 659.25, start: 0, dur: 0.18 }, // E5
      { freq: 880.0, start: 0.14, dur: 0.28 }, // A5
    ];

    for (const n of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(n.freq, now + n.start);
      gain.gain.setValueAtTime(0.001, now + n.start);
      gain.gain.exponentialRampToValueAtTime(0.14, now + n.start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + n.start + n.dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + n.start);
      osc.stop(now + n.start + n.dur + 0.02);
    }

    setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 800);
  } catch {
    // El navegador puede bloquear audio automático sin gesto previo
  }
}

/**
 * Envía una notificación nativa del sistema operativo en PC (Windows/macOS/Linux) y celular (Android/iOS PWA).
 * Prioriza `ServiceWorkerRegistration.showNotification` (obligatorio en Android Chrome e iOS PWA)
 * y cae a `new Notification(...)` en escritorio cuando el Service Worker aún no está activo.
 */
export async function dispatchSystemNotification(params: {
  titulo: string;
  mensaje: string;
  tag: string;
  targetTab?: MainTab;
  isoDate?: string;
  hour?: number;
  ruleId?: string;
  sonido?: boolean;
  vibrar?: boolean;
}): Promise<DispatchNotificationResult> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return {
      deliveredVia: 'blocked',
      error: 'Este navegador no soporta notificaciones nativas del dispositivo.',
    };
  }

  if (Notification.permission !== 'granted') {
    return {
      deliveredVia: 'blocked',
      error: 'Autoriza las notificaciones en este dispositivo para recibir avisos del sistema.',
    };
  }

  const baseHref = window.location.href;
  const iconUrl = new URL('pwa-192x192.png', baseHref).href;

  const notifData = {
    url: baseHref,
    targetTab: params.targetTab || 'agenda',
    isoDate: params.isoDate || null,
    hour: typeof params.hour === 'number' ? params.hour : null,
    ruleId: params.ruleId || null,
  };

  const triggerDeviceFeedback = () => {
    if (params.sonido) {
      playNotificationChime();
    }
    if (
      params.vibrar &&
      typeof navigator !== 'undefined' &&
      typeof navigator.vibrate === 'function'
    ) {
      try {
        navigator.vibrate([180, 80, 180]);
      } catch {
        // ignore vibration errors
      }
    }
  };

  // 1. Vía Service Worker (OBLIGATORIA en Android Chrome e iOS PWA, y recomendada en PC)
  if ('serviceWorker' in navigator) {
    try {
      let reg: ServiceWorkerRegistration | null | undefined =
        await navigator.serviceWorker.getRegistration();
      if (!reg) {
        reg = await Promise.race([
          navigator.serviceWorker.ready,
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
        ]);
      }
      if (reg && typeof reg.showNotification === 'function') {
        const swOptions: NotificationOptions & {
          vibrate?: number[];
          renotify?: boolean;
          actions?: Array<{ action: string; title: string }>;
        } = {
          body: params.mensaje,
          icon: iconUrl,
          badge: iconUrl,
          tag: params.tag,
          renotify: true,
          silent: !params.sonido,
          vibrate: params.vibrar ? [180, 80, 180] : undefined,
          data: notifData,
          actions: [
            { action: 'open', title: 'Abrir S.O.P.' },
            { action: 'snooze', title: 'Posponer 10 min' },
          ],
        };
        try {
          await reg.showNotification(params.titulo, swOptions);
        } catch {
          // Algunos navegadores (como Safari/Firefox) rechazan el campo `actions`; reintentamos sin `actions`
          const { actions: _omit, ...fallbackOpts } = swOptions;
          await reg.showNotification(params.titulo, fallbackOpts);
        }
        triggerDeviceFeedback();
        return { deliveredVia: 'service-worker' };
      }
    } catch {
      // Continuamos al fallback nativo de escritorio
    }
  }

  // 2. Fallback nativo del sistema operativo para escritorio cuando no hay Service Worker activo
  try {
    const n = new Notification(params.titulo, {
      body: params.mensaje,
      icon: iconUrl,
      tag: params.tag,
      silent: !params.sonido,
      data: notifData,
    });
    n.onclick = () => {
      try {
        window.focus();
      } catch {
        // ignore
      }
      n.close();
    };
    triggerDeviceFeedback();
    return { deliveredVia: 'window' };
  } catch (err) {
    return {
      deliveredVia: 'blocked',
      error: err instanceof Error ? err.message : 'No se pudo enviar la notificación al dispositivo.',
    };
  }
}

/**
 * Genera un archivo .ics (iCalendar) con alarma VALARM para importar una regla programada
 * al calendario nativo del celular (iOS/Android) o PC, logrando alertas incluso con la app cerrada.
 */
export function buildIcsForNotificationRule(
  rule: ScheduledNotificationRule,
  now: Date = new Date()
): string {
  const parsed = parseTimeHHMM(rule.tipoProgramacion === 'intervalo' ? rule.desdeHora || '08:00' : rule.hora) || {
    hour: 9,
    minute: 0,
  };
  const iso = rule.tipoProgramacion === 'fechaExacta' && rule.fechaIso ? rule.fechaIso : formatIsoDate(now);
  const startDt = buildLocalDateAt(iso, parsed.hour, parsed.minute);
  const endDt = new Date(startDt.getTime() + 15 * 60 * 1000);

  const fmtLocalIcs = (d: Date) =>
    `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}T${String(
      d.getHours()
    ).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}00`;

  const dayToByDay: Record<DiaNombre, string> = {
    Lunes: 'MO',
    Martes: 'TU',
    Miércoles: 'WE',
    Jueves: 'TH',
    Viernes: 'FR',
    Sábado: 'SA',
    Domingo: 'SU',
  };

  let rrule = '';
  if (rule.tipoProgramacion === 'diaria') {
    rrule = 'RRULE:FREQ=DAILY';
  } else if (rule.tipoProgramacion === 'semanal') {
    const byDays = (rule.diasSemana.length > 0 ? rule.diasSemana : DIAS)
      .map((d) => dayToByDay[d])
      .join(',');
    rrule = `RRULE:FREQ=WEEKLY;BYDAY=${byDays}`;
  } else if (rule.tipoProgramacion === 'intervalo') {
    const byDays = (rule.diasSemana.length > 0 ? rule.diasSemana : DIAS)
      .map((d) => dayToByDay[d])
      .join(',');
    rrule = `RRULE:FREQ=WEEKLY;BYDAY=${byDays}`;
  }

  const esc = (s: string) =>
    String(s || '')
      .replace(/\\/g, '\\\\')
      .replace(/;/g, '\\;')
      .replace(/,/g, '\\,')
      .replace(/\r?\n/g, '\\n');

  const triggerMin = Math.max(0, Math.trunc(Number(rule.minutosAntes) || 0));
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Sistema Operativo Planificador//Notificaciones//ES',
    'BEGIN:VEVENT',
    `UID:sop-notif-${rule.id}@sop.local`,
    `DTSTAMP:${fmtLocalIcs(now)}`,
    `DTSTART:${fmtLocalIcs(startDt)}`,
    `DTEND:${fmtLocalIcs(endDt)}`,
    `SUMMARY:${esc(rule.titulo)}`,
    `DESCRIPTION:${esc(rule.mensaje || 'Recordatorio programado desde S.O.P. V6')}`,
  ];
  if (rrule) lines.push(rrule);
  lines.push(
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${esc(rule.titulo)}`,
    `TRIGGER:-PT${triggerMin}M`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR'
  );
  return lines.join('\r\n');
}

export function describeNotificationRule(rule: ScheduledNotificationRule): string {
  const lead =
    rule.minutosAntes > 0 && rule.tipoProgramacion !== 'intervalo'
      ? ` · avisa ${rule.minutosAntes} min antes`
      : '';
  switch (rule.tipoProgramacion) {
    case 'diaria':
      return `Todos los días a las ${rule.hora}${lead}`;
    case 'semanal': {
      const shortDays = (rule.diasSemana || []).map((d) => d.slice(0, 3)).join(', ') || 'Sin días';
      return `${shortDays} a las ${rule.hora}${lead}`;
    }
    case 'fechaExacta':
      return `${rule.fechaIso || 'Sin fecha'} a las ${rule.hora}${lead}`;
    case 'intervalo': {
      const shortDays =
        !rule.diasSemana || rule.diasSemana.length === 7
          ? 'Todos los días'
          : rule.diasSemana.map((d) => d.slice(0, 3)).join(', ');
      return `Cada ${rule.intervaloMin || 60} min (${rule.desdeHora || '08:00'}–${rule.hastaHora || '20:00'}) · ${shortDays}`;
    }
  }
}

// ============================================================================
// PERSISTENCIA LOCAL DE LOG DE DISPARO, POSPUESTAS E HISTORIAL (POR DISPOSITIVO)
// ============================================================================

export function loadFiredNotificationLog(nowMs: number = Date.now()): Record<string, number> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(FIRED_LOG_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    const cutoff = nowMs - 48 * 60 * 60 * 1000;
    const clean: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      const ts = Number(v);
      if (Number.isFinite(ts) && ts >= cutoff) {
        clean[k] = ts;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function saveFiredNotificationLog(log: Record<string, number>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(FIRED_LOG_KEY, JSON.stringify(log));
  } catch {
    // ignore storage errors
  }
}

export function loadSnoozedNotifications(nowMs: number = Date.now()): SnoozedNotificationItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SNOOZE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const cutoff = nowMs - 15 * 60 * 1000;
    return parsed.filter(
      (item): item is SnoozedNotificationItem =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        typeof item.occurrenceKey === 'string' &&
        typeof item.triggerAtMs === 'number' &&
        item.triggerAtMs >= cutoff
    );
  } catch {
    return [];
  }
}

export function saveSnoozedNotifications(items: SnoozedNotificationItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SNOOZE_KEY, JSON.stringify(items.slice(-20)));
  } catch {
    // ignore
  }
}

export function loadNotificationHistory(): NotificationHistoryItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as NotificationHistoryItem[]).slice(0, 40) : [];
  } catch {
    return [];
  }
}

export function appendNotificationHistory(item: NotificationHistoryItem): NotificationHistoryItem[] {
  const current = loadNotificationHistory();
  const next = [item, ...current].slice(0, 40);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }
  return next;
}

export function clearNotificationHistory(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(HISTORY_KEY);
  } catch {
    // ignore
  }
}

export function createNotificationRule(
  partial: Partial<ScheduledNotificationRule> & {
    titulo: string;
    tipoProgramacion: NotificationScheduleKind;
  }
): ScheduledNotificationRule {
  return {
    id: partial.id || `notif_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    titulo: partial.titulo.trim().slice(0, 110),
    mensaje: String(partial.mensaje || '').trim().slice(0, 280),
    tipoProgramacion: partial.tipoProgramacion,
    hora: parseTimeHHMM(partial.hora) ? partial.hora! : '09:00',
    diasSemana:
      Array.isArray(partial.diasSemana) && partial.diasSemana.length > 0
        ? partial.diasSemana
        : ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'],
    fechaIso: partial.fechaIso || formatIsoDate(new Date()),
    intervaloMin: Math.max(5, Math.min(360, Math.trunc(Number(partial.intervaloMin) || 60))),
    desdeHora: parseTimeHHMM(partial.desdeHora) ? partial.desdeHora! : '08:00',
    hastaHora: parseTimeHHMM(partial.hastaHora) ? partial.hastaHora! : '20:00',
    minutosAntes: Math.max(0, Math.min(180, Math.trunc(Number(partial.minutosAntes) || 0))),
    sonido: partial.sonido !== false,
    vibrar: partial.vibrar !== false,
    activa: partial.activa !== false,
    vincularVista: partial.vincularVista || 'agenda',
    creadaEn: partial.creadaEn || new Date().toISOString(),
  };
}
