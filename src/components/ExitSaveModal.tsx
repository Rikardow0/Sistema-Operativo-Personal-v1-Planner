import { AlertTriangle, CheckCircle2, Cloud, HardDrive, Loader2, LogOut, RefreshCw, X } from 'lucide-react';
import type { ExitSaveState, ExitSaveStepStatus } from '../utils/exitSave';

interface ExitSaveModalProps {
  state: ExitSaveState;
  showCloudStep: boolean;
  showDriveStep: boolean;
  onRetry: () => void;
  onAttemptClose: () => void;
  onStay: () => void;
  onAllowCloseAnyway: () => void;
}

function StepRow({
  label,
  status,
  icon,
}: {
  label: string;
  status: ExitSaveStepStatus;
  icon: 'local' | 'cloud' | 'drive';
}) {
  if (status === 'skipped') return null;

  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-800/60 px-3 py-2.5 text-xs">
      <div className="flex items-center gap-2 text-slate-700 dark:text-slate-200 font-semibold min-w-0">
        {icon === 'local' ? (
          <HardDrive className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400 shrink-0" aria-hidden="true" />
        ) : (
          <Cloud className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" aria-hidden="true" />
        )}
        <span className="truncate">{label}</span>
      </div>
      <div className="shrink-0 flex items-center gap-1.5 font-semibold">
        {status === 'saving' && (
          <span className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400">
            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            Guardando…
          </span>
        )}
        {status === 'done' && (
          <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
            Guardado
          </span>
        )}
        {status === 'error' && (
          <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
            <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
            Pendiente
          </span>
        )}
        {status === 'pending' && (
          <span className="text-slate-400 dark:text-slate-500">En espera</span>
        )}
      </div>
    </div>
  );
}

export function ExitSaveModal({
  state,
  showCloudStep,
  showDriveStep,
  onRetry,
  onAttemptClose,
  onStay,
  onAllowCloseAnyway,
}: ExitSaveModalProps) {
  if (state.phase === 'idle') return null;

  const isSaving = state.phase === 'saving';
  const isClosing = state.phase === 'closing';
  const isReadyToClose = state.phase === 'ready_to_close';
  const isError = state.phase === 'error';

  return (
    <div
      className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="exit-save-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-5 space-y-4 animate-zoom-in">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                isSaving
                  ? 'bg-indigo-600 text-white'
                  : isClosing || isReadyToClose
                    ? 'bg-emerald-600 text-white'
                    : 'bg-amber-500 text-slate-950'
              }`}
            >
              {isSaving ? (
                <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
              ) : isClosing || isReadyToClose ? (
                <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
              ) : (
                <AlertTriangle className="w-5 h-5" aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0">
              <h2
                id="exit-save-title"
                className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100"
              >
                {isSaving && 'Guardando antes de cerrar…'}
                {isClosing && '¡Cambios guardados!'}
                {isReadyToClose && '¡Todo guardado con éxito!'}
                {isError && 'Revisa el guardado antes de cerrar'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {isSaving &&
                  'Espera un momento mientras guardamos tus datos. Al terminar se cerrará automáticamente.'}
                {isClosing &&
                  `Cerrando automáticamente en ${Math.max(1, state.countdownSec)}s…`}
                {isReadyToClose &&
                  'El navegador impidió el cierre automático de esta pestaña, pero tus datos ya están seguros. Ya puedes cerrarla manualmente sin perder nada.'}
                {isError &&
                  (state.detailMessage ||
                    'Hubo un inconveniente al completar el guardado en la nube.')}
              </p>
            </div>
          </div>

          {!isSaving && (
            <button
              type="button"
              onClick={onStay}
              aria-label="Cerrar aviso y seguir en la página"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Pasos de guardado */}
        <div className="space-y-2">
          <StepRow label="Respaldo local (este navegador)" status={state.localStatus} icon="local" />
          {showCloudStep && (
            <StepRow label="Nube (Firebase Firestore)" status={state.cloudStatus} icon="cloud" />
          )}
          {showDriveStep && (
            <StepRow label="Google Drive Bridge" status={state.driveStatus} icon="drive" />
          )}
        </div>

        {state.detailMessage && !isError && (
          <p className="text-[11px] text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70 rounded-xl px-3 py-2">
            {state.detailMessage}
          </p>
        )}

        {/* Acciones */}
        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          {isSaving && (
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              No cierres todavía para completar el respaldo…
            </span>
          )}

          {isClosing && (
            <>
              <button
                type="button"
                onClick={onStay}
                className="px-3 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Cancelar cierre
              </button>
              <button
                type="button"
                onClick={onAttemptClose}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white inline-flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                Cerrar ahora
              </button>
            </>
          )}

          {isReadyToClose && (
            <>
              <button
                type="button"
                onClick={onStay}
                className="px-3 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Seguir trabajando
              </button>
              <button
                type="button"
                onClick={onAttemptClose}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white inline-flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                Intentar cerrar
              </button>
            </>
          )}

          {isError && (
            <>
              <button
                type="button"
                onClick={onStay}
                className="px-3 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Seguir editando
              </button>
              <button
                type="button"
                onClick={onAllowCloseAnyway}
                className="px-3 py-2 rounded-xl text-xs font-semibold bg-amber-100 dark:bg-amber-950/70 hover:bg-amber-200 dark:hover:bg-amber-900/70 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-800 cursor-pointer"
              >
                Cerrar sin nube
              </button>
              <button
                type="button"
                onClick={onRetry}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                Reintentar
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
