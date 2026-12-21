import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  CloudUpload,
  Loader2,
  Settings2,
  ShieldAlert,
  X,
} from 'lucide-react';
import type { WeeklyCalendarSyncConfig } from '../types/sop';
import type {
  WeeklySyncDueState,
  WeeklySyncPreparedBatch,
} from '../utils/googleCalendarWeeklySync';

interface WeeklyCalendarSyncPromptProps {
  mode?: 'banner' | 'modal' | 'both';
  config: WeeklyCalendarSyncConfig;
  dueState: WeeklySyncDueState;
  hasAccessToken: boolean;
  connectingCalendar: boolean;
  preparingBatch: boolean;
  executingBatch: boolean;
  preparedBatch: WeeklySyncPreparedBatch | null;
  confirmOpen: boolean;
  errorMessage: string | null;
  onConnectAndReview: () => void;
  onOpenReviewConfirm: () => void;
  onConfirmUpload: () => void;
  onCancelConfirm: () => void;
  onPostponeWeek: () => void;
  onOpenSettings: () => void;
  onDismissError: () => void;
}

export function WeeklyCalendarSyncPrompt({
  mode = 'both',
  config,
  dueState,
  hasAccessToken,
  connectingCalendar,
  preparingBatch,
  executingBatch,
  preparedBatch,
  confirmOpen,
  errorMessage,
  onConnectAndReview,
  onOpenReviewConfirm,
  onConfirmUpload,
  onCancelConfirm,
  onPostponeWeek,
  onOpenSettings,
  onDismissError,
}: WeeklyCalendarSyncPromptProps) {
  const showBanner = (mode === 'banner' || mode === 'both') && dueState.isDue;
  const showConfirmModal =
    (mode === 'modal' || mode === 'both') && confirmOpen && Boolean(preparedBatch);

  if (!showBanner && !showConfirmModal) return null;

  const targetCalLabel =
    preparedBatch?.calendar.summary ||
    config.calendarSummary ||
    (config.scope === 'specialist_only' ? 'Informe' : 'Google Calendar');

  const createCount = preparedBatch
    ? preparedBatch.plan.items.filter((i) => i.action === 'create').length
    : 0;
  const updateCount = preparedBatch
    ? preparedBatch.plan.items.filter((i) => i.action === 'update').length
    : 0;

  return (
    <>
      {showBanner && (
        <div
          role="region"
          aria-label="Subida semanal automática a Google Calendar"
          className="bg-emerald-50/90 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/80 rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-600/10 dark:bg-emerald-500/20 border border-emerald-500/25 flex items-center justify-center shrink-0 mt-0.5">
              <CloudUpload className="w-4.5 h-4.5 text-emerald-700 dark:text-emerald-300" aria-hidden="true" />
            </div>
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-xs font-bold text-emerald-950 dark:text-emerald-100">
                  Subida semanal a Google Calendar lista ({dueState.targetRangeLabel})
                </h3>
                <span className="text-[11px] font-mono-num text-emerald-700 dark:text-emerald-300">
                  {dueState.nextScheduledLabel} · {dueState.eligibleHoursCount} bloque(s)
                </span>
              </div>
              <p className="text-xs text-emerald-900/80 dark:text-emerald-200/80">
                {preparingBatch ? (
                  'Comparando tu agenda con Google Calendar para preparar la vista previa…'
                ) : preparedBatch ? (
                  <>
                    Destino: <strong>{targetCalLabel}</strong> ·{' '}
                    {preparedBatch.plan.items.length > 0
                      ? `${createCount} nuevo(s), ${updateCount} por actualizar.`
                      : 'Todo ya está sincronizado esta semana.'}
                  </>
                ) : hasAccessToken ? (
                  <>
                    Destino: <strong>{targetCalLabel}</strong>. Revisa los bloques antes de confirmar la subida.
                  </>
                ) : (
                  <>
                    Conecta tu sesión de Google Calendar para revisar y confirmar el envío hacia{' '}
                    <strong>{targetCalLabel}</strong>.
                  </>
                )}
              </p>
              {errorMessage && (
                <div className="pt-1 flex items-center gap-1.5 text-[11px] text-rose-700 dark:text-rose-300 font-medium">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{errorMessage}</span>
                  <button
                    type="button"
                    onClick={onDismissError}
                    className="underline ml-1 cursor-pointer"
                  >
                    Ocultar
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {hasAccessToken ? (
              <button
                type="button"
                disabled={preparingBatch || executingBatch}
                onClick={onOpenReviewConfirm}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 transition-colors"
              >
                {preparingBatch ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>
                  {preparingBatch ? 'Preparando…' : 'Revisar y subir semana'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                disabled={connectingCalendar}
                onClick={onConnectAndReview}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 transition-colors"
              >
                {connectingCalendar ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>
                  {connectingCalendar ? 'Conectando…' : 'Conectar y revisar subida'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Configurar subida semanal a Google Calendar"
              className="px-2.5 py-2 rounded-xl border border-emerald-300/80 dark:border-emerald-700/80 bg-white/80 dark:bg-slate-900/70 hover:bg-white dark:hover:bg-slate-800 text-emerald-900 dark:text-emerald-200 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
            >
              <Settings2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Configurar</span>
            </button>

            <button
              type="button"
              onClick={onPostponeWeek}
              aria-label="Posponer subida semanal hasta la próxima semana"
              className="px-2.5 py-2 rounded-xl text-xs font-semibold text-emerald-800/80 dark:text-emerald-300/80 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 cursor-pointer transition-colors"
            >
              Posponer
            </button>
          </div>
        </div>
      )}

      {showConfirmModal && preparedBatch && (
        <div
          className="fixed inset-0 z-[65] bg-slate-950/75 flex items-center justify-center p-4"
          role="alertdialog"
          aria-modal="true"
          aria-label="Confirmar subida semanal a Google Calendar"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl w-full max-w-lg p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-emerald-100 dark:bg-emerald-950/80 flex items-center justify-center shrink-0">
                  <ShieldAlert className="w-5 h-5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                </div>
                <div className="space-y-0.5 min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Confirmar subida semanal a Google Calendar
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Calendario destino: <strong>"{preparedBatch.calendar.summary}"</strong> · Semana{' '}
                    {preparedBatch.dueState.targetRangeLabel}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={executingBatch}
                onClick={onCancelConfirm}
                aria-label="Cerrar confirmación de subida semanal"
                className="w-7 h-7 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {preparedBatch.plan.items.length === 0 ? (
              <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 p-3.5 text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  Todos los bloques de esta semana ya están actualizados en{' '}
                  <strong>"{preparedBatch.calendar.summary}"</strong>. No se requiere ningún cambio.
                </div>
              </div>
            ) : (
              <div className="space-y-2 text-xs">
                <div className="rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 p-3 space-y-2 max-h-60 overflow-y-auto">
                  <div className="font-semibold text-slate-800 dark:text-slate-200">
                    Se enviarán {preparedBatch.plan.items.length} evento(s) ({createCount} nuevo(s),{' '}
                    {updateCount} actualizado(s)):
                  </div>
                  {preparedBatch.plan.items.map((item) => (
                    <div
                      key={item.slotKey}
                      data-spy-sensitive="true"
                      className="flex items-center justify-between gap-2 text-[11px] py-1 border-t border-slate-200/70 dark:border-slate-800"
                    >
                      <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                        {item.action === 'create' ? '+ ' : '↻ '}
                        {item.draft.summary}
                      </span>
                      <span className="font-mono-num text-slate-500 dark:text-slate-400 shrink-0">
                        {item.isoDate} {String(item.hora).padStart(2, '0')}:00
                      </span>
                    </div>
                  ))}
                </div>

                {preparedBatch.plan.skippedProtectedCount > 0 && (
                  <div className="text-[11px] text-emerald-700 dark:text-emerald-400">
                    ✓ {preparedBatch.plan.skippedProtectedCount} evento(s) marcados como [Procesado] quedan protegidos.
                  </div>
                )}

                {preparedBatch.plan.validation.warnings.length > 0 && (
                  <div className="rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 p-2.5 text-[11px] text-amber-800 dark:text-amber-200 space-y-1">
                    {preparedBatch.plan.validation.warnings.map((w, i) => (
                      <div key={i}>⚠ {w.message}</div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={executingBatch}
                onClick={onCancelConfirm}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={executingBatch}
                onClick={onConfirmUpload}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {executingBatch && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
                <span>
                  {preparedBatch.plan.items.length === 0
                    ? 'Marcar semana al día'
                    : 'Confirmar y subir ahora'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
