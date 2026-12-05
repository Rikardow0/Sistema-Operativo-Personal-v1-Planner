import type { SopSnapshot, UiState } from '../types/sop';
import { validarSnapshotImportado } from './validation';

const DB_NAME = 'sop_v6_indexeddb';
const DB_VERSION = 1;
const STORE_NAME = 'kv';
const SNAPSHOT_KEY = 'sop_snapshot';
const UI_KEY = 'sop_ui_state';

let cachedDbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (cachedDbPromise) return cachedDbPromise;
  cachedDbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      cachedDbPromise = null;
      reject(new Error('IndexedDB no disponible en este entorno'));
      return;
    }
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        cachedDbPromise = null;
        reject(new Error('Tiempo de espera agotado al abrir IndexedDB'));
      }
    }, 3000);

    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onblocked = () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          cachedDbPromise = null;
          reject(new Error('IndexedDB bloqueado por otra pestaña o restricción del navegador'));
        }
      };
      req.onsuccess = () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(req.result);
        }
      };
      req.onerror = () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          cachedDbPromise = null;
          reject(req.error || new Error('No se pudo abrir IndexedDB'));
        }
      };
    } catch (err) {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        cachedDbPromise = null;
        reject(err instanceof Error ? err : new Error('Error iniciando IndexedDB'));
      }
    }
  });
  return cachedDbPromise;
}

async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(key);
    req.onsuccess = () => resolve((req.result as T) ?? null);
    req.onerror = () => reject(req.error || new Error('Error al leer de IndexedDB'));
  });
}

async function idbSet<T>(key: string, value: T): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.put(value, key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error || new Error('Error al guardar en IndexedDB'));
  });
}

async function idbDelete(key: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.delete(key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error || new Error('Error al eliminar clave en IndexedDB'));
  });
}

async function idbClear(): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.clear();
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error || new Error('Error al limpiar IndexedDB'));
  });
}

function readLegacyLocalStorageSnapshot(): Partial<SopSnapshot> | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const rawCiclo = localStorage.getItem('sop_v6_ciclo');
    const rawSched = localStorage.getItem('sop_v6_schedules');
    if (!rawCiclo && !rawSched) return null;

    const parse = (k: string) => {
      const v = localStorage.getItem(k);
      return v ? JSON.parse(v) : undefined;
    };

    const legacyCandidate = {
      cicloConfig: parse('sop_v6_ciclo'),
      categorias: parse('sop_v6_categorias'),
      bloquesDia: parse('sop_v6_bloques_dia'),
      historialBloques: parse('sop_v6_historial_bloques'),
      enfoquesMatrix: parse('sop_v6_enfoques'),
      catalogoCHR: parse('sop_v6_chr'),
      dailyObjectives: parse('sop_v6_daily_objectives'),
      dailyObjectiveMarks: parse('sop_v6_daily_obj_marks'),
      schedulesByWeek: parse('sop_v6_schedules'),
      minutesData: parse('sop_v6_minutes'),
      tasks: parse('sop_v6_tasks'),
      tasks10d: parse('sop_v6_tasks10d'),
      tasks15d: parse('sop_v6_tasks15d'),
      customRanges: parse('sop_v6_custom_ranges'),
      rangosCustomSpaces: parse('sop_v6_rangos_spaces'),
      categoriasRangoLibre: parse('sop_v6_cat_rango_libre'),
      categorias10d: parse('sop_v6_cat10d'),
      categorias15d: parse('sop_v6_cat15d'),
      calendarMarkers: parse('sop_v6_markers'),
      newsConfig: parse('sop_v6_news_cfg'),
      diarioMatrix: parse('sop_v6_diario_matrix'),
      diaryEntries: parse('sop_v6_diary'),
      dailyClusters: parse('sop_v6_clusters'),
      driveBridgeCfg: parse('sop_v6_drive_bridge'),
      finanzas: parse('sop_v6_finanzas'),
      ingresos: parse('sop_v6_ingresos'),
    };
    const res = validarSnapshotImportado(legacyCandidate);
    return res.ok ? res.data : null;
  } catch {
    return null;
  }
}

const SNAPSHOT_KEY_PREFIX = 'sop_snapshot';
const UI_KEY_PREFIX = 'sop_ui_state';
const VALID_DIAS = new Set(['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']);
const VALID_BOT_TABS = new Set([
  'enfoques',
  'diarioCfg',
  'ciclos10y15',
  'fechas',
  'bloques',
  'tareas',
  'analitica',
  'cumplimiento',
]);
const VALID_TOOLS_TABS = new Set(['pinceles', 'noticias', 'finanzas', 'respaldo']);

function snapshotKeyFor(uid?: string | null): string {
  return uid ? `${SNAPSHOT_KEY_PREFIX}_${uid}` : SNAPSHOT_KEY;
}

function uiKeyFor(uid?: string | null): string {
  return uid ? `${UI_KEY_PREFIX}_${uid}` : UI_KEY;
}

function sanitizeUiState(raw: unknown): Partial<UiState> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const out: Partial<UiState> = {};
  if (r.mainTab === 'agenda' || r.mainTab === 'botmatrix' || r.mainTab === 'diario' || r.mainTab === 'herramientas') {
    out.mainTab = r.mainTab;
  }
  if (r.agendaViewMode === 'tabla' || r.agendaViewMode === 'tableroDoble' || r.agendaViewMode === 'modoManana') {
    out.agendaViewMode = r.agendaViewMode;
  }
  if (r.modoBase24h === '24h' || r.modoBase24h === 'asignadas') {
    out.modoBase24h = r.modoBase24h;
  }
  if (typeof r.autoSyncHoy === 'boolean') out.autoSyncHoy = r.autoSyncHoy;
  if (typeof r.quickMarkMode === 'boolean') out.quickMarkMode = r.quickMarkMode;
  if (r.selectedPeriodo === 'P1' || r.selectedPeriodo === 'P2' || r.selectedPeriodo === 'P3' || r.selectedPeriodo === 'P4') {
    out.selectedPeriodo = r.selectedPeriodo;
  }
  if (typeof r.selectedYear === 'string' && /^\d{4}$/.test(r.selectedYear)) {
    out.selectedYear = r.selectedYear;
  }
  if (typeof r.selectedMonthIdx === 'number' && r.selectedMonthIdx >= 0 && r.selectedMonthIdx <= 11) {
    out.selectedMonthIdx = Math.trunc(r.selectedMonthIdx);
  }
  if (typeof r.selectedWeekNum === 'number' && r.selectedWeekNum >= 1 && r.selectedWeekNum <= 5) {
    out.selectedWeekNum = Math.trunc(r.selectedWeekNum);
  }
  if (typeof r.selectedDia === 'string' && VALID_DIAS.has(r.selectedDia)) {
    out.selectedDia = r.selectedDia as UiState['selectedDia'];
  }
  if (typeof r.selectedHora === 'number' && r.selectedHora >= 0 && r.selectedHora <= 23) {
    out.selectedHora = Math.trunc(r.selectedHora);
  }
  if (typeof r.selectedBlockId === 'string' && r.selectedBlockId.length > 0) {
    out.selectedBlockId = r.selectedBlockId;
  }
  if (typeof r.botMatrixTab === 'string' && VALID_BOT_TABS.has(r.botMatrixTab)) {
    out.botMatrixTab = r.botMatrixTab as UiState['botMatrixTab'];
  }
  if (typeof r.toolsSubTab === 'string' && VALID_TOOLS_TABS.has(r.toolsSubTab)) {
    out.toolsSubTab = r.toolsSubTab as UiState['toolsSubTab'];
  }
  return out;
}

export async function loadPersistedSnapshot(uid?: string | null): Promise<{
  data: Partial<SopSnapshot> | null;
  migratedFromLocalStorage: boolean;
  error: string | null;
}> {
  const key = snapshotKeyFor(uid);
  try {
    const existing = await idbGet<unknown>(key);
    if (existing) {
      const validated = validarSnapshotImportado(existing);
      if (validated.ok) {
        return { data: validated.data, migratedFromLocalStorage: false, error: null };
      }
    }
    if (!uid) {
      const legacy = readLegacyLocalStorageSnapshot();
      if (legacy) {
        await idbSet(key, legacy);
        return { data: legacy, migratedFromLocalStorage: true, error: null };
      }
    }
    return { data: null, migratedFromLocalStorage: false, error: null };
  } catch (err) {
    const legacy = uid ? null : readLegacyLocalStorageSnapshot();
    return {
      data: legacy,
      migratedFromLocalStorage: Boolean(legacy),
      error: err instanceof Error ? err.message : 'No se pudo acceder al almacenamiento local',
    };
  }
}

export async function savePersistedSnapshot(
  snapshot: SopSnapshot,
  uid?: string | null
): Promise<{ ok: boolean; error?: string }> {
  try {
    await idbSet(snapshotKeyFor(uid), snapshot);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? `No se pudo guardar en IndexedDB: ${err.message}`
          : 'Error al guardar cambios en IndexedDB (espacio insuficiente o navegador en modo privado)',
    };
  }
}

export async function loadPersistedUiState(uid?: string | null): Promise<Partial<UiState> | null> {
  try {
    const raw = await idbGet<unknown>(uiKeyFor(uid));
    return sanitizeUiState(raw);
  } catch {
    return null;
  }
}

export async function savePersistedUiState(uiState: UiState, uid?: string | null): Promise<void> {
  try {
    await idbSet(uiKeyFor(uid), uiState);
  } catch {
    // Non-critical UI preference save failure
  }
}

export async function clearAllLocalStorageAndIdb(uid?: string | null): Promise<void> {
  try {
    if (uid) {
      await Promise.all([idbDelete(snapshotKeyFor(uid)), idbDelete(uiKeyFor(uid))]);
    } else {
      await idbClear();
    }
  } catch {
    // ignore if unavailable
  }
  if (!uid) {
    try {
      if (typeof localStorage !== 'undefined') {
        Object.keys(localStorage)
          .filter((k) => k.startsWith('sop_v6_'))
          .forEach((k) => localStorage.removeItem(k));
      }
    } catch {
      // ignore
    }
  }
}
