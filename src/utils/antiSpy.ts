export interface AntiSpySettings {
  /** Activa el modo anti-espía (tono oscuro de bajo brillo). */
  enabled: boolean;
  /** Difumina textos personales hasta pasar el cursor o enfocar el campo. */
  blurSensitive: boolean;
  /** Oscurece el resto de la pantalla dejando visible una franja donde apunta el cursor. */
  spotlight: boolean;
  /** Activa automáticamente la pantalla camuflaje al salir de la pestaña/ventana. */
  autoCamouflageOnBlur: boolean;
  /** Atenúa los colores llamativos de categorías para pasar más desapercibido. */
  mutedColors: boolean;
}

export const ANTI_SPY_STORAGE_KEY = 'sop_antispy_settings_v1';

export const DEFAULT_ANTI_SPY_SETTINGS: AntiSpySettings = {
  enabled: false,
  blurSensitive: true,
  spotlight: false,
  autoCamouflageOnBlur: false,
  mutedColors: true,
};

export function loadAntiSpySettings(): AntiSpySettings {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { ...DEFAULT_ANTI_SPY_SETTINGS };
    }
    const raw = window.localStorage.getItem(ANTI_SPY_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_ANTI_SPY_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AntiSpySettings>;
    return {
      enabled: Boolean(parsed.enabled),
      blurSensitive: parsed.blurSensitive !== undefined ? Boolean(parsed.blurSensitive) : true,
      spotlight: Boolean(parsed.spotlight),
      autoCamouflageOnBlur: Boolean(parsed.autoCamouflageOnBlur),
      mutedColors: parsed.mutedColors !== undefined ? Boolean(parsed.mutedColors) : true,
    };
  } catch {
    return { ...DEFAULT_ANTI_SPY_SETTINGS };
  }
}

export function saveAntiSpySettings(settings: AntiSpySettings): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(ANTI_SPY_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignorar cuota de localStorage en modo privado
  }
}

export function getDocumentTitleForAntiSpy(
  settings: AntiSpySettings,
  camouflageActive: boolean
): string {
  if (camouflageActive) return 'Control de Operaciones · Matriz Q4';
  if (settings.enabled) return 'Panel de Operaciones';
  return 'Sistema Operativo Planificador';
}

export function applyAntiSpyToDocument(
  settings: AntiSpySettings,
  camouflageActive: boolean
): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.classList.toggle('dark', settings.enabled);

  if (settings.enabled && settings.blurSensitive && !camouflageActive) {
    root.setAttribute('data-spy-blur', 'true');
  } else {
    root.removeAttribute('data-spy-blur');
  }

  if (settings.enabled && settings.mutedColors && !camouflageActive) {
    root.setAttribute('data-spy-muted', 'true');
  } else {
    root.removeAttribute('data-spy-muted');
  }

  document.title = getDocumentTitleForAntiSpy(settings, camouflageActive);
}
