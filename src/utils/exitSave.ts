export type ExitSavePhase = 'idle' | 'saving' | 'closing' | 'ready_to_close' | 'error';

export type ExitSaveStepStatus = 'pending' | 'saving' | 'done' | 'skipped' | 'error';

export interface ExitSaveState {
  phase: ExitSavePhase;
  origin: 'button' | 'beforeunload';
  localStatus: ExitSaveStepStatus;
  cloudStatus: ExitSaveStepStatus;
  driveStatus: ExitSaveStepStatus;
  countdownSec: number;
  detailMessage: string | null;
}

export const INITIAL_EXIT_SAVE_STATE: ExitSaveState = {
  phase: 'idle',
  origin: 'button',
  localStatus: 'pending',
  cloudStatus: 'skipped',
  driveStatus: 'skipped',
  countdownSec: 0,
  detailMessage: null,
};

/**
 * Determina si el navegador debe interceptar el cierre/recarga de la pestaña (`beforeunload`)
 * para dar tiempo a guardar los cambios pendientes.
 */
export function shouldWarnOnPageUnload(params: {
  hasUnsavedChanges: boolean;
  isExitSaving: boolean;
  allowImmediateUnload: boolean;
}): boolean {
  if (params.allowImmediateUnload) return false;
  return params.hasUnsavedChanges || params.isExitSaving;
}

/**
 * Compara la huella actual del snapshot contra la última guardada para detectar cambios
 * sin disparar guardados automáticos en segundo plano.
 */
export function hasSnapshotChanged(
  currentKey: string,
  lastSavedKey: string,
  baselineReady: boolean
): boolean {
  if (!baselineReady || !lastSavedKey) return false;
  return currentKey !== lastSavedKey;
}
