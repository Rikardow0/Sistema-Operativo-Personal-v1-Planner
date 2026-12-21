import type {
  ScheduledAutosaveSlotId,
  SnapshotSyncMeta,
  SopSnapshot,
  SyncConflictRecord,
  SyncConflictVersion,
  SyncVersionSummary,
} from '../types/sop';
import { formatIsoDate } from './dates';

export interface ScheduledAutosaveSlot {
  id: ScheduledAutosaveSlotId;
  hour: number;
  minute: number;
  label: string;
}

/** Horarios fijos diarios de auto-guardado automático (hora local del dispositivo). */
export const SCHEDULED_AUTOSAVE_SLOTS: readonly ScheduledAutosaveSlot[] = [
  { id: '08:00', hour: 8, minute: 0, label: '8:00 a.m.' },
  { id: '18:00', hour: 18, minute: 0, label: '6:00 p.m.' },
  { id: '23:59', hour: 23, minute: 59, label: '11:59 p.m.' },
] as const;

/** Ventana de tolerancia (en minutos) por si la pestaña se reactiva segundos o pocos minutos después de la hora exacta. */
const SLOT_GRACE_WINDOW_MINUTES = 5;

const DEVICE_ID_STORAGE_KEY = 'sop_v6_device_id_v1';
const DEVICE_LABEL_STORAGE_KEY = 'sop_v6_device_label_v1';
const LAST_SLOT_RUN_PREFIX = 'sop_v6_autosave_slot_run_v1';
const AUTOSAVE_BROADCAST_CHANNEL = 'sop_v6_scheduled_autosave_channel_v1';
const AUTOSAVE_STORAGE_SIGNAL_KEY = 'sop_v6_autosave_signal_v1';

export type AutosaveBroadcastMessage =
  | {
      type: 'TRIGGER_SCHEDULED_SAVE';
      slotKey: string;
      slotLabel: string;
      senderTabId: string;
      sentAt: string;
    }
  | {
      type: 'CONFLICT_DETECTED';
      conflictId: string;
      senderTabId: string;
      sentAt: string;
    }
  | {
      type: 'CONFLICT_RESOLVED';
      conflictId: string;
      chosenContentKey: string;
      senderTabId: string;
      sentAt: string;
    };

export interface DueAutosaveSlotResult {
  slot: ScheduledAutosaveSlot;
  slotKey: string;
  dateIso: string;
}

export function buildSlotRunKey(dateIso: string, slotId: ScheduledAutosaveSlotId): string {
  return `${dateIso}|${slotId}`;
}

/**
 * Evalúa si la hora local actual cae dentro de alguna ventana de auto-guardado programado
 * (8:00 a.m., 6:00 p.m. o 11:59 p.m.) que todavía no se haya ejecutado en esta pestaña.
 */
export function evaluateScheduledAutosaveSlot(params: {
  now: Date;
  executedSlotKeys: Set<string> | string[];
  graceMinutes?: number;
}): DueAutosaveSlotResult | null {
  const { now, executedSlotKeys } = params;
  const grace = Math.max(1, Math.min(30, params.graceMinutes ?? SLOT_GRACE_WINDOW_MINUTES));
  const executed = executedSlotKeys instanceof Set ? executedSlotKeys : new Set(executedSlotKeys);

  const dateIso = formatIsoDate(now);
  const nowTotalMins = now.getHours() * 60 + now.getMinutes();

  for (const slot of SCHEDULED_AUTOSAVE_SLOTS) {
    const slotTotalMins = slot.hour * 60 + slot.minute;
    const diff = nowTotalMins - slotTotalMins;
    if (diff >= 0 && diff < grace) {
      const slotKey = buildSlotRunKey(dateIso, slot.id);
      if (!executed.has(slotKey)) {
        return { slot, slotKey, dateIso };
      }
    }
  }

  return null;
}

/** Devuelve el próximo horario programado de auto-guardado (8:00 a.m., 6:00 p.m. o 11:59 p.m.) desde `now`. */
export function getNextScheduledAutosaveSlot(now: Date): {
  slot: ScheduledAutosaveSlot;
  targetDate: Date;
  isTomorrow: boolean;
  label: string;
} {
  const nowMs = now.getTime();
  for (const slot of SCHEDULED_AUTOSAVE_SLOTS) {
    const candidate = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      slot.hour,
      slot.minute,
      0,
      0
    );
    if (candidate.getTime() > nowMs) {
      return {
        slot,
        targetDate: candidate,
        isTomorrow: false,
        label: `Hoy ${slot.label}`,
      };
    }
  }

  const first = SCHEDULED_AUTOSAVE_SLOTS[0];
  const tomorrow = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1,
    first.hour,
    first.minute,
    0,
    0
  );
  return {
    slot: first,
    targetDate: tomorrow,
    isTomorrow: true,
    label: `Mañana ${first.label}`,
  };
}

/** Genera o recupera un identificador estable de dispositivo en este navegador. */
export function getOrCreateDeviceId(): string {
  if (typeof window === 'undefined') return 'device_server';
  try {
    const existing = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && existing.trim().length >= 6) return existing.trim();
    const generated = `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, generated);
    return generated;
  } catch {
    return `dev_mem_${Math.random().toString(36).slice(2, 8)}`;
  }
}

function inferDefaultDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Dispositivo web';
  const ua = navigator.userAgent || '';
  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  const os = /Android/i.test(ua)
    ? 'Android'
    : /iPhone|iPad|iPod/i.test(ua)
      ? 'iOS'
      : /Windows/i.test(ua)
        ? 'Windows'
        : /Mac OS X|Macintosh/i.test(ua)
          ? 'Mac'
          : /Linux/i.test(ua)
            ? 'Linux'
            : 'Web';
  const browser = /Edg\//i.test(ua)
    ? 'Edge'
    : /Firefox\//i.test(ua)
      ? 'Firefox'
      : /Chrome\//i.test(ua)
        ? 'Chrome'
        : /Safari\//i.test(ua)
          ? 'Safari'
          : 'Navegador';
  return `${isMobile ? 'Móvil' : 'PC'} ${os} · ${browser}`;
}

export function getDeviceLabel(): string {
  if (typeof window === 'undefined') return 'Dispositivo web';
  try {
    const saved = window.localStorage.getItem(DEVICE_LABEL_STORAGE_KEY);
    if (saved && saved.trim()) return saved.trim().slice(0, 60);
  } catch {
    // ignore
  }
  return inferDefaultDeviceLabel();
}

export function saveDeviceLabel(raw: string): string {
  const clean = raw.trim().slice(0, 60) || inferDefaultDeviceLabel();
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(DEVICE_LABEL_STORAGE_KEY, clean);
    } catch {
      // ignore
    }
  }
  return clean;
}

export function loadLastScheduledAutosaveInfo(uid: string | null | undefined): {
  slotKey: string;
  savedAt: string;
  slotLabel: string;
} | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${LAST_SLOT_RUN_PREFIX}:${uid || 'local'}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (typeof parsed.slotKey === 'string' && typeof parsed.savedAt === 'string') {
      return {
        slotKey: parsed.slotKey,
        savedAt: parsed.savedAt,
        slotLabel: typeof parsed.slotLabel === 'string' ? parsed.slotLabel : parsed.slotKey,
      };
    }
  } catch {
    // ignore
  }
  return null;
}

export function saveLastScheduledAutosaveInfo(
  uid: string | null | undefined,
  info: { slotKey: string; savedAt: string; slotLabel: string }
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${LAST_SLOT_RUN_PREFIX}:${uid || 'local'}`, JSON.stringify(info));
  } catch {
    // ignore
  }
}

/**
 * Determina de forma pura si dos versiones de datos se sobreponen (conflicto real de edición concurrente):
 * - Si no hay versión previa diferente -> sin conflicto.
 * - Si la versión existente coincide con `baseContentKey` (avance lineal desde el último estado cargado) -> sin conflicto.
 * - Si el contenido local es idéntico al existente -> sin conflicto.
 * - Si tanto la versión existente como la entrante divergieron de `baseContentKey` (o sin base común y distintas) -> CONFLICTO!
 */
export function detectSnapshotOverlapConflict(params: {
  baseContentKey: string | null | undefined;
  existingContentKey: string | null | undefined;
  incomingContentKey: string | null | undefined;
}): boolean {
  const base = (params.baseContentKey || '').trim();
  const existing = (params.existingContentKey || '').trim();
  const incoming = (params.incomingContentKey || '').trim();

  if (!existing || !incoming) return false;
  if (existing === incoming) return false;
  if (base && existing === base) return false;
  if (base && incoming === base) return false;
  return true;
}

/** Calcula un resumen compacto y legible de un snapshot para ayudar al usuario a elegir en caso de conflicto. */
export function summarizeSnapshotForConflict(snapshot: Partial<SopSnapshot>): SyncVersionSummary {
  const schedules = snapshot.schedulesByDate || {};
  let scheduledHoursCount = 0;
  const highlights: string[] = [];

  const dates = Object.keys(schedules).sort().reverse();
  for (const iso of dates) {
    const dayObj = schedules[iso];
    if (!dayObj || typeof dayObj !== 'object') continue;
    for (const [hStr, cell] of Object.entries(dayObj)) {
      if (!cell || typeof cell !== 'object') continue;
      const hasCat = Boolean(cell.categoria && cell.categoria !== 'Sin Asignar');
      const hasAct = Boolean(cell.actividad && cell.actividad.trim());
      if (hasCat || hasAct || cell.tipoNota) {
        scheduledHoursCount++;
        if (highlights.length < 3 && hasAct) {
          highlights.push(`${iso} ${String(Number(hStr)).padStart(2, '0')}:00 · ${cell.actividad.trim().slice(0, 40)}`);
        }
      }
    }
  }

  const tasksCount = Array.isArray(snapshot.tasks) ? snapshot.tasks.length : 0;
  const diaryEntriesCount = Array.isArray(snapshot.diaryEntries) ? snapshot.diaryEntries.length : 0;
  const clustersCount = snapshot.dailyClusters ? Object.keys(snapshot.dailyClusters).length : 0;
  const finanzasTotal =
    Number(snapshot.finanzas?.totalGanancia || 0) - Number(snapshot.finanzas?.totalDeuda || 0);

  return {
    scheduledHoursCount,
    tasksCount,
    diaryEntriesCount,
    clustersCount,
    finanzasTotal,
    sampleHighlights: highlights,
  };
}

/** Identifica las diferencias concretas entre dos snapshots para mostrarlas claramente en el modal de decisión. */
export function summarizeSnapshotDiff(
  a: Partial<SopSnapshot>,
  b: Partial<SopSnapshot>
): string[] {
  const diffs: string[] = [];

  // 1. Agenda por fechas
  const schedA = a.schedulesByDate || {};
  const schedB = b.schedulesByDate || {};
  const allDates = new Set([...Object.keys(schedA), ...Object.keys(schedB)]);
  let diffBlocks = 0;
  const sampleDays: string[] = [];
  for (const iso of Array.from(allDates).sort()) {
    const dA = schedA[iso] || {};
    const dB = schedB[iso] || {};
    const allHours = new Set([...Object.keys(dA), ...Object.keys(dB)]);
    let dayChanged = false;
    for (const h of allHours) {
      const cA = dA[Number(h)];
      const cB = dB[Number(h)];
      if (
        (cA?.categoria || 'Sin Asignar') !== (cB?.categoria || 'Sin Asignar') ||
        (cA?.actividad || '').trim() !== (cB?.actividad || '').trim() ||
        (cA?.estado || 'Pendiente') !== (cB?.estado || 'Pendiente') ||
        (cA?.tipoNota || null) !== (cB?.tipoNota || null)
      ) {
        diffBlocks++;
        dayChanged = true;
      }
    }
    if (dayChanged && sampleDays.length < 3) {
      sampleDays.push(iso);
    }
  }
  if (diffBlocks > 0) {
    diffs.push(
      `Agenda: ${diffBlocks} bloque(s) distintos${sampleDays.length ? ` (${sampleDays.join(', ')})` : ''}`
    );
  }

  // 2. Tareas
  const tasksA = JSON.stringify(a.tasks || []);
  const tasksB = JSON.stringify(b.tasks || []);
  if (tasksA !== tasksB) {
    diffs.push(
      `Tareas: ${(a.tasks || []).length} vs ${(b.tasks || []).length} en lista`
    );
  }

  // 3. Diario
  const diaryA = (a.diaryEntries || []).map((e) => `${e.id}:${e.texto}`).join('|');
  const diaryB = (b.diaryEntries || []).map((e) => `${e.id}:${e.texto}`).join('|');
  if (diaryA !== diaryB) {
    diffs.push(
      `Diario: ${(a.diaryEntries || []).length} vs ${(b.diaryEntries || []).length} entradas`
    );
  }

  // 4. Clústeres / Síntesis
  if (JSON.stringify(a.dailyClusters || {}) !== JSON.stringify(b.dailyClusters || {})) {
    diffs.push('Síntesis / Clústeres con cambios distintos');
  }

  // 5. Enfoques / Finanzas / Objetivos
  if (JSON.stringify(a.enfoquesMatrix || {}) !== JSON.stringify(b.enfoquesMatrix || {})) {
    diffs.push('Enfoques estratégicos distintos');
  }
  if (
    JSON.stringify(a.finanzas || {}) !== JSON.stringify(b.finanzas || {}) ||
    JSON.stringify(a.ingresos || []) !== JSON.stringify(b.ingresos || [])
  ) {
    diffs.push('Finanzas e ingresos distintos');
  }
  if (JSON.stringify(a.dailyObjectiveMarks || {}) !== JSON.stringify(b.dailyObjectiveMarks || {})) {
    diffs.push('Marcas de objetivos diarios distintas');
  }

  if (diffs.length === 0) {
    diffs.push('Configuración o metadatos de agenda distintos');
  }
  return diffs;
}

/** Elimina copias anidadas de `syncConflict` para evitar crecimiento recursivo infinito del snapshot. */
export function stripNestedConflictFromSnapshot(snapshot: SopSnapshot): SopSnapshot {
  const copy: SopSnapshot = { ...snapshot };
  delete copy.syncConflict;
  return copy;
}

/** Construye un registro de conflicto completo y auto-contenido listo para guardarse en local y en la nube. */
export function buildSyncConflictRecord(params: {
  slotLabel: string;
  existingSnapshot: SopSnapshot;
  existingContentKey: string;
  existingMeta?: Partial<SnapshotSyncMeta> | null;
  incomingSnapshot: SopSnapshot;
  incomingContentKey: string;
  incomingMeta?: Partial<SnapshotSyncMeta> | null;
  detectedAtIso?: string;
}): SyncConflictRecord {
  const detectedAt = params.detectedAtIso || new Date().toISOString();
  const cleanExisting = stripNestedConflictFromSnapshot(params.existingSnapshot);
  const cleanIncoming = stripNestedConflictFromSnapshot(params.incomingSnapshot);

  const existingVersion: SyncConflictVersion = {
    deviceId: params.existingMeta?.deviceId || 'device_previo',
    deviceLabel: params.existingMeta?.deviceLabel || 'Dispositivo anterior',
    savedAt: params.existingMeta?.savedAt || cleanExisting.exportado || detectedAt,
    contentKey: params.existingContentKey,
    slotLabel: params.existingMeta?.slotLabel || null,
    summary: summarizeSnapshotForConflict(cleanExisting),
    snapshot: cleanExisting,
  };

  const incomingVersion: SyncConflictVersion = {
    deviceId: params.incomingMeta?.deviceId || 'device_actual',
    deviceLabel: params.incomingMeta?.deviceLabel || 'Este dispositivo',
    savedAt: params.incomingMeta?.savedAt || cleanIncoming.exportado || detectedAt,
    contentKey: params.incomingContentKey,
    slotLabel: params.incomingMeta?.slotLabel || params.slotLabel,
    summary: summarizeSnapshotForConflict(cleanIncoming),
    snapshot: cleanIncoming,
  };

  return {
    id: `conf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    detectedAt,
    slotLabel: params.slotLabel,
    existingVersion,
    incomingVersion,
    diffHighlights: summarizeSnapshotDiff(cleanExisting, cleanIncoming),
  };
}

/** Envía una señal a todas las pestañas abiertas del navegador (BroadcastChannel + fallback localStorage). */
export function broadcastAutosaveMessage(msg: AutosaveBroadcastMessage): void {
  if (typeof window === 'undefined') return;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(AUTOSAVE_BROADCAST_CHANNEL);
      ch.postMessage(msg);
      ch.close();
    }
  } catch {
    // fallback below
  }
  try {
    window.localStorage.setItem(AUTOSAVE_STORAGE_SIGNAL_KEY, JSON.stringify(msg));
  } catch {
    // ignore storage errors
  }
}

/** Suscribe esta pestaña a señales de auto-guardado y conflictos procedentes de otras pestañas abiertas. */
export function subscribeToAutosaveBroadcast(
  currentTabId: string,
  onMessage: (msg: AutosaveBroadcastMessage) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const seenKeys = new Set<string>();

  const dispatch = (raw: unknown) => {
    if (!raw || typeof raw !== 'object') return;
    const msg = raw as AutosaveBroadcastMessage;
    if (!msg.type || msg.senderTabId === currentTabId) return;
    const dedupKey = `${msg.type}|${msg.senderTabId}|${msg.sentAt}`;
    if (seenKeys.has(dedupKey)) return;
    seenKeys.add(dedupKey);
    if (seenKeys.size > 40) {
      const first = seenKeys.values().next().value;
      if (first) seenKeys.delete(first);
    }
    onMessage(msg);
  };

  let ch: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      ch = new BroadcastChannel(AUTOSAVE_BROADCAST_CHANNEL);
      ch.onmessage = (ev) => dispatch(ev.data);
    }
  } catch {
    ch = null;
  }

  const onStorage = (ev: StorageEvent) => {
    if (ev.key !== AUTOSAVE_STORAGE_SIGNAL_KEY || !ev.newValue) return;
    try {
      dispatch(JSON.parse(ev.newValue));
    } catch {
      // ignore malformed signal
    }
  };
  window.addEventListener('storage', onStorage);

  return () => {
    window.removeEventListener('storage', onStorage);
    if (ch) {
      try {
        ch.close();
      } catch {
        // ignore
      }
    }
  };
}
