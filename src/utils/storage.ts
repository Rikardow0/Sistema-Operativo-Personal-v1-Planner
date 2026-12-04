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

export async function loadPersistedSnapshot(): Promise<{
  data: Partial<SopSnapshot> | null;
  migratedFromLocalStorage: boolean;
  error: string | null;
}> {
  try {
    const existing = await idbGet<Partial<SopSnapshot>>(SNAPSHOT_KEY);
    if (existing) {
      return { data: existing, migratedFromLocalStorage: false, error: null };
    }
    const legacy = readLegacyLocalStorageSnapshot();
    if (legacy) {
      await idbSet(SNAPSHOT_KEY, legacy);
      return { data: legacy, migratedFromLocalStorage: true, error: null };
    }
    return { data: null, migratedFromLocalStorage: false, error: null };
  } catch (err) {
    const legacy = readLegacyLocalStorageSnapshot();
    return {
      data: legacy,
      migratedFromLocalStorage: Boolean(legacy),
      error: err instanceof Error ? err.message : 'No se pudo acceder al almacenamiento local',
    };
  }
}

export async function savePersistedSnapshot(snapshot: SopSnapshot): Promise<{ ok: boolean; error?: string }> {
  try {
    await idbSet(SNAPSHOT_KEY, snapshot);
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

export async function loadPersistedUiState(): Promise<Partial<UiState> | null> {
  try {
    return await idbGet<Partial<UiState>>(UI_KEY);
  } catch {
    return null;
  }
}

export async function savePersistedUiState(uiState: UiState): Promise<void> {
  try {
    await idbSet(UI_KEY, uiState);
  } catch {
    // Non-critical UI preference save failure
  }
}

export async function clearAllLocalStorageAndIdb(): Promise<void> {
  try {
    await idbClear();
  } catch {
    // ignore if unavailable
  }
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
