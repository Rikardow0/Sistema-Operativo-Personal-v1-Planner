import { useEffect, useId, useMemo, useState } from 'react';
import {
  Calendar,
  Cloud,
  Database,
  Download,
  HardDrive,
  Loader2,
  Save,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { FirestoreWriteQuotaEstimate } from '../utils/cloudSync';
import { formatCompactWriteCount } from '../utils/cloudSync';
import {
  applySaveDestinationPreset,
  resolveEffectiveSaveTargets,
  type SaveDestinationPreset,
  type SaveDestinationsConfig,
} from '../utils/saveDestinations';

interface SaveDestinationsModalProps {
  open: boolean;
  config: SaveDestinationsConfig;
  hasCloudUser: boolean;
  cloudUserEmail?: string | null;
  hasDriveBridge: boolean;
  weekCalendarHoursCount: number;
  writeQuota: FirestoreWriteQuotaEstimate;
  isSaving: boolean;
  onSavePreferences: (next: SaveDestinationsConfig) => void;
  onConfirmSave: (chosen: SaveDestinationsConfig) => void;
  onOpenAuthGate: () => void;
  onOpenDriveSettings: () => void;
  onClose: () => void;
}

export function SaveDestinationsModal({
  open,
  config,
  hasCloudUser,
  cloudUserEmail,
  hasDriveBridge,
  weekCalendarHoursCount,
  writeQuota,
  isSaving,
  onSavePreferences,
  onConfirmSave,
  onOpenAuthGate,
  onOpenDriveSettings,
  onClose,
}: SaveDestinationsModalProps) {
  const localId = useId();
  const calId = useId();
  const jsonId = useId();
  const driveId = useId();
  const firebaseId = useId();
  const askId = useId();
  const autoFbId = useId();

  const [draft, setDraft] = useState<SaveDestinationsConfig>(config);

  useEffect(() => {
    if (open) {
      setDraft(config);
    }
  }, [open, config]);

  const effective = useMemo(
    () =>
      resolveEffectiveSaveTargets(draft, {
        hasCloudUser,
        hasDriveBridge,
      }),
    [draft, hasCloudUser, hasDriveBridge]
  );

  if (!open) return null;

  const updateDraft = (patch: Partial<SaveDestinationsConfig>) => {
    setDraft((prev) => {
      const next = { ...prev, ...patch };
      onSavePreferences(next);
      return next;
    });
  };

  const handlePreset = (preset: SaveDestinationPreset) => {
    const next = applySaveDestinationPreset(draft, preset, hasCloudUser);
    setDraft(next);
    onSavePreferences(next);
  };

  const handleConfirm = () => {
    if (effective.selectedCount === 0 || isSaving) return;
    onSavePreferences(draft);
    onConfirmSave(draft);
  };

  const estimatedUnitsHint =
    writeQuota.lastWriteKiB > 0 ? `~${writeQuota.lastWriteKiB + 2} uds` : 'consume escritos';

  return (
    <div
      className="fixed inset-0 z-[74] bg-slate-950/75 flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Elegir dónde guardar tus datos"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/90 rounded-2xl shadow-2xl w-full max-w-lg max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-100 dark:bg-indigo-950/80 border border-indigo-200 dark:border-indigo-800/70 flex items-center justify-center shrink-0">
              <Save className="w-4.5 h-4.5 text-indigo-700 dark:text-indigo-300" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 leading-snug">
                ¿Dónde deseas guardar ahora?
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                Elige uno o varios destinos para proteger tu cuota diaria de Firebase.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            aria-label="Cerrar selector de destino de guardado"
            className="w-8 h-8 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500 dark:text-slate-400 cursor-pointer disabled:opacity-50 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 space-y-3.5 overflow-y-auto flex-1">
          {/* Atajos rápidos */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={isSaving}
              onClick={() => handlePreset('local_only')}
              className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer transition-colors"
            >
              Solo Local (0 Firebase)
            </button>
            <button
              type="button"
              disabled={isSaving}
              onClick={() => handlePreset('local_calendar')}
              className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/70 dark:bg-emerald-950/40 hover:bg-emerald-100/80 dark:hover:bg-emerald-900/50 text-emerald-800 dark:text-emerald-200 cursor-pointer transition-colors"
            >
              Local + Calendar (0 Firebase)
            </button>
            <button
              type="button"
              disabled={isSaving}
              onClick={() => handlePreset('local_json')}
              className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-cyan-200 dark:border-cyan-800/80 bg-cyan-50/70 dark:bg-cyan-950/40 hover:bg-cyan-100/80 dark:hover:bg-cyan-900/50 text-cyan-800 dark:text-cyan-200 cursor-pointer transition-colors"
            >
              Local + Archivo JSON
            </button>
          </div>

          {/* Lista de destinos */}
          <div className="space-y-2">
            {/* 1. Local IndexedDB */}
            <label
              htmlFor={localId}
              className={`flex items-start gap-3 p-3 rounded-xl border transition-colors cursor-pointer ${
                draft.local
                  ? 'border-emerald-300 dark:border-emerald-700/80 bg-emerald-50/50 dark:bg-emerald-950/25'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 hover:bg-slate-50 dark:hover:bg-slate-800/50'
              }`}
            >
              <input
                id={localId}
                type="checkbox"
                checked={draft.local}
                disabled={isSaving}
                onChange={(e) => updateDraft({ local: e.target.checked })}
                className="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5">
                    <HardDrive className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" aria-hidden="true" />
                    Este navegador (Local / IndexedDB)
                  </span>
                  <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                    0 escritos Firebase
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                  Guardado instantáneo y gratuito en tu dispositivo. Sin límite diario.
                </p>
              </div>
            </label>

            {/* 2. Google Calendar */}
            <label
              htmlFor={calId}
              className={`flex items-start gap-3 p-3 rounded-xl border transition-colors cursor-pointer ${
                draft.googleCalendar
                  ? 'border-emerald-300 dark:border-emerald-700/80 bg-emerald-50/50 dark:bg-emerald-950/25'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 hover:bg-slate-50 dark:hover:bg-slate-800/50'
              }`}
            >
              <input
                id={calId}
                type="checkbox"
                checked={draft.googleCalendar}
                disabled={isSaving}
                onChange={(e) => updateDraft({ googleCalendar: e.target.checked })}
                className="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    Google Calendar (horas y detalles)
                  </span>
                  <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                    0 escritos Firebase
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                  {weekCalendarHoursCount > 0
                    ? `Abre la vista previa de ${weekCalendarHoursCount} hora(s) y sus detalles para confirmar el envío.`
                    : 'No hay horas configuradas en la semana activa todavía.'}
                </p>
              </div>
            </label>

            {/* 3. Archivo JSON en disco */}
            <label
              htmlFor={jsonId}
              className={`flex items-start gap-3 p-3 rounded-xl border transition-colors cursor-pointer ${
                draft.jsonFile
                  ? 'border-cyan-300 dark:border-cyan-700/80 bg-cyan-50/50 dark:bg-cyan-950/25'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 hover:bg-slate-50 dark:hover:bg-slate-800/50'
              }`}
            >
              <input
                id={jsonId}
                type="checkbox"
                checked={draft.jsonFile}
                disabled={isSaving}
                onChange={(e) => updateDraft({ jsonFile: e.target.checked })}
                className="mt-0.5 rounded border-slate-300 text-cyan-600 focus:ring-cyan-500 cursor-pointer"
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5">
                    <Download className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" aria-hidden="true" />
                    Archivo respaldo (.json en tu equipo)
                  </span>
                  <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                    0 escritos Firebase
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                  Descarga una copia completa que puedes guardar en tu carpeta, USB o nube personal.
                </p>
              </div>
            </label>

            {/* 4. Google Drive Bridge */}
            <div
              className={`flex items-start gap-3 p-3 rounded-xl border transition-colors ${
                draft.drive && hasDriveBridge
                  ? 'border-indigo-300 dark:border-indigo-700/80 bg-indigo-50/40 dark:bg-indigo-950/25'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60'
              }`}
            >
              <input
                id={driveId}
                type="checkbox"
                checked={draft.drive && hasDriveBridge}
                disabled={isSaving || !hasDriveBridge}
                onChange={(e) => updateDraft({ drive: e.target.checked })}
                className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer disabled:opacity-40"
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor={driveId}
                    className={`text-xs font-bold inline-flex items-center gap-1.5 ${
                      hasDriveBridge
                        ? 'text-slate-900 dark:text-slate-100 cursor-pointer'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    <Cloud className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                    Google Drive Bridge
                  </label>
                  <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                    0 escritos Firebase
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                  {hasDriveBridge ? (
                    'Envía el respaldo a tu webhook configurado de Google Drive.'
                  ) : (
                    <>
                      Sin webhook configurado.{' '}
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenDriveSettings();
                        }}
                        className="underline font-semibold text-indigo-600 dark:text-indigo-400 cursor-pointer"
                      >
                        Configurar en Respaldo
                      </button>
                    </>
                  )}
                </p>
              </div>
            </div>

            {/* 5. Firebase Firestore (Opt-in explícito para cuidar cuota) */}
            <div
              className={`flex items-start gap-3 p-3 rounded-xl border transition-colors ${
                draft.firebase && hasCloudUser
                  ? 'border-amber-300 dark:border-amber-700/80 bg-amber-50/50 dark:bg-amber-950/25'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60'
              }`}
            >
              <input
                id={firebaseId}
                type="checkbox"
                checked={draft.firebase && hasCloudUser}
                disabled={isSaving || !hasCloudUser}
                onChange={(e) => updateDraft({ firebase: e.target.checked })}
                className="mt-0.5 rounded border-slate-300 text-amber-600 focus:ring-amber-500 cursor-pointer disabled:opacity-40"
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor={firebaseId}
                    className={`text-xs font-bold inline-flex items-center gap-1.5 ${
                      hasCloudUser
                        ? 'text-slate-900 dark:text-slate-100 cursor-pointer'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    <Database className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                    Firebase Firestore (Nube)
                  </label>
                  <span
                    className={`text-[10px] font-mono-num font-semibold ${
                      writeQuota.quotaExhausted
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {writeQuota.quotaExhausted
                      ? 'Cuota diaria agotada (0)'
                      : `${estimatedUnitsHint} · ~${formatCompactWriteCount(writeQuota.remainingUnits)} rest.`}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                  {hasCloudUser ? (
                    <>
                      Sincroniza tu cuenta ({cloudUserEmail || 'Google'}) entre dispositivos. Déjalo
                      desmarcado cuando no necesites gastar guardados de Firebase.
                    </>
                  ) : (
                    <>
                      Disponible al iniciar sesión con Google.{' '}
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenAuthGate();
                        }}
                        className="underline font-semibold text-indigo-600 dark:text-indigo-400 cursor-pointer"
                      >
                        Entrar con Google
                      </button>
                    </>
                  )}
                </p>
              </div>
            </div>
          </div>

          {/* Protección de cuota para auto-guardados y preferencia de diálogo */}
          <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-3 space-y-2.5">
            <label
              htmlFor={autoFbId}
              className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none"
            >
              <input
                id={autoFbId}
                type="checkbox"
                checked={draft.allowAutomaticFirebaseWrites}
                disabled={isSaving || !hasCloudUser}
                onChange={(e) =>
                  updateDraft({ allowAutomaticFirebaseWrites: e.target.checked })
                }
                className="mt-0.5 rounded border-slate-300 text-amber-600 focus:ring-amber-500 cursor-pointer disabled:opacity-40"
              />
              <span>
                Permitir que el auto-guardado (8 a.m. / 6 p.m. / 11:59 p.m.) escriba en Firebase
                <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                  Desactivado por defecto: los auto-guardados se hacen solo en local sin gastar cuota.
                </span>
              </span>
            </label>

            <label
              htmlFor={askId}
              className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none"
            >
              <input
                id={askId}
                type="checkbox"
                checked={draft.askEveryTime}
                disabled={isSaving}
                onChange={(e) => updateDraft({ askEveryTime: e.target.checked })}
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
              />
              <span>Preguntar dónde guardar cada vez que pulse Guardar</span>
            </label>
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/80 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="text-[11px] font-medium text-slate-600 dark:text-slate-400 inline-flex items-center gap-1.5">
            {!effective.consumesFirebaseQuota ? (
              <>
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                <span className="text-emerald-700 dark:text-emerald-300 font-semibold">
                  0 escritos de Firebase
                </span>
              </>
            ) : (
              <>
                <Database className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
                <span className="text-amber-700 dark:text-amber-300 font-semibold">
                  Usará cuota de Firebase
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isSaving}
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={isSaving || effective.selectedCount === 0}
              onClick={handleConfirm}
              className={`px-4 py-2 rounded-xl text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors ${
                effective.consumesFirebaseQuota
                  ? 'bg-indigo-600 hover:bg-indigo-500'
                  : 'bg-emerald-600 hover:bg-emerald-500'
              }`}
            >
              {isSaving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>
                {isSaving
                  ? 'Guardando…'
                  : effective.consumesFirebaseQuota
                    ? 'Guardar (incluye Firebase)'
                    : 'Guardar ahora'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
