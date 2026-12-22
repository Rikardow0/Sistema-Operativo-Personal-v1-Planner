export interface SaveDestinationsConfig {
  /** Guardado local rápido en IndexedDB del navegador (0 escritos Firebase). */
  local: boolean;
  /** Guardado en Firebase Firestore (consume cuota diaria de escrituras). */
  firebase: boolean;
  /** Respaldo vía webhook de Google Drive Bridge (0 escritos Firebase). */
  drive: boolean;
  /** Envío de horas y detalles de la semana a Google Calendar con confirmación (0 escritos Firebase). */
  googleCalendar: boolean;
  /** Descargar archivo respaldo .json en el dispositivo (0 escritos Firebase). */
  jsonFile: boolean;
  /** Si es true, al pulsar Guardar abre el selector para elegir dónde guardar. */
  askEveryTime: boolean;
  /** Si es false (por defecto), los auto-guardados (8am/6pm/11:59pm) y el cierre NO consumen cuota de Firebase. */
  allowAutomaticFirebaseWrites: boolean;
}

export type SaveDestinationPreset = 'local_only' | 'local_calendar' | 'local_json' | 'include_firebase';

export const DEFAULT_SAVE_DESTINATIONS: SaveDestinationsConfig = {
  local: true,
  firebase: false,
  drive: false,
  googleCalendar: true,
  jsonFile: false,
  askEveryTime: true,
  allowAutomaticFirebaseWrites: false,
};

const STORAGE_PREFIX = 'sop_v6_save_destinations_v1';

function storageKey(uid?: string | null): string {
  return `${STORAGE_PREFIX}:${uid || 'local'}`;
}

export function normalizeSaveDestinationsConfig(raw: unknown): SaveDestinationsConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_SAVE_DESTINATIONS };
  }
  const r = raw as Record<string, unknown>;
  const normalized: SaveDestinationsConfig = {
    local: r.local === undefined ? DEFAULT_SAVE_DESTINATIONS.local : Boolean(r.local),
    firebase: r.firebase === undefined ? DEFAULT_SAVE_DESTINATIONS.firebase : Boolean(r.firebase),
    drive: r.drive === undefined ? DEFAULT_SAVE_DESTINATIONS.drive : Boolean(r.drive),
    googleCalendar:
      r.googleCalendar === undefined
        ? DEFAULT_SAVE_DESTINATIONS.googleCalendar
        : Boolean(r.googleCalendar),
    jsonFile: r.jsonFile === undefined ? DEFAULT_SAVE_DESTINATIONS.jsonFile : Boolean(r.jsonFile),
    askEveryTime:
      r.askEveryTime === undefined ? DEFAULT_SAVE_DESTINATIONS.askEveryTime : Boolean(r.askEveryTime),
    allowAutomaticFirebaseWrites:
      r.allowAutomaticFirebaseWrites === undefined
        ? DEFAULT_SAVE_DESTINATIONS.allowAutomaticFirebaseWrites
        : Boolean(r.allowAutomaticFirebaseWrites),
  };

  // Garantiza que al menos un destino seguro esté activo (por defecto local)
  if (
    !normalized.local &&
    !normalized.firebase &&
    !normalized.drive &&
    !normalized.googleCalendar &&
    !normalized.jsonFile
  ) {
    normalized.local = true;
  }

  return normalized;
}

export function loadSaveDestinationsConfig(uid?: string | null): SaveDestinationsConfig {
  if (typeof window === 'undefined') return { ...DEFAULT_SAVE_DESTINATIONS };
  try {
    const raw = window.localStorage.getItem(storageKey(uid));
    if (!raw) return { ...DEFAULT_SAVE_DESTINATIONS };
    return normalizeSaveDestinationsConfig(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_SAVE_DESTINATIONS };
  }
}

export function saveSaveDestinationsConfig(
  uid: string | null | undefined,
  cfg: SaveDestinationsConfig
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      storageKey(uid),
      JSON.stringify(normalizeSaveDestinationsConfig(cfg))
    );
  } catch {
    // Ignorar errores de almacenamiento restringido
  }
}

export function applySaveDestinationPreset(
  current: SaveDestinationsConfig,
  preset: SaveDestinationPreset,
  hasCloudUser: boolean
): SaveDestinationsConfig {
  if (preset === 'local_only') {
    return {
      ...current,
      local: true,
      firebase: false,
      drive: false,
      googleCalendar: false,
      jsonFile: false,
    };
  }
  if (preset === 'local_calendar') {
    return {
      ...current,
      local: true,
      firebase: false,
      googleCalendar: true,
      jsonFile: false,
    };
  }
  if (preset === 'local_json') {
    return {
      ...current,
      local: true,
      firebase: false,
      jsonFile: true,
    };
  }
  return {
    ...current,
    local: true,
    firebase: hasCloudUser,
  };
}

export interface EffectiveSaveTargets {
  local: boolean;
  firebase: boolean;
  drive: boolean;
  googleCalendar: boolean;
  jsonFile: boolean;
  consumesFirebaseQuota: boolean;
  selectedCount: number;
  summaryLabels: string[];
}

export function resolveEffectiveSaveTargets(
  selection: SaveDestinationsConfig,
  capabilities: {
    hasCloudUser: boolean;
    hasDriveBridge: boolean;
  }
): EffectiveSaveTargets {
  const local = Boolean(selection.local);
  const firebase = Boolean(selection.firebase && capabilities.hasCloudUser);
  const drive = Boolean(selection.drive && capabilities.hasDriveBridge);
  const googleCalendar = Boolean(selection.googleCalendar);
  const jsonFile = Boolean(selection.jsonFile);

  const summaryLabels: string[] = [];
  if (local) summaryLabels.push('Local');
  if (googleCalendar) summaryLabels.push('Google Calendar');
  if (jsonFile) summaryLabels.push('Archivo JSON');
  if (drive) summaryLabels.push('Google Drive');
  if (firebase) summaryLabels.push('Firebase');

  return {
    local,
    firebase,
    drive,
    googleCalendar,
    jsonFile,
    consumesFirebaseQuota: firebase,
    selectedCount: summaryLabels.length,
    summaryLabels,
  };
}

/** Decide si el auto-guardado programado (8am / 6pm / 11:59pm) debe escribir en Firebase Firestore. */
export function shouldWriteToFirebaseOnAutoSave(
  cfg: SaveDestinationsConfig,
  hasCloudUser: boolean
): boolean {
  return Boolean(hasCloudUser && cfg.allowAutomaticFirebaseWrites);
}

/** Decide si "Guardar y cerrar" debe escribir en Firebase Firestore. */
export function shouldWriteToFirebaseOnExit(
  cfg: SaveDestinationsConfig,
  hasCloudUser: boolean
): boolean {
  return Boolean(hasCloudUser && (cfg.allowAutomaticFirebaseWrites || cfg.firebase));
}
