import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  CloudUpload,
  ExternalLink,
  Loader2,
  RefreshCw,
  ShieldAlert,
  X,
} from 'lucide-react';
import { SEL } from '../constants/catalogs';
import type {
  DiaNombre,
  FechaDiaInfo,
  MinutesByDateHour,
  SchedulesByDate,
  TaskItem,
  WeeklyCalendarSyncConfig,
} from '../types/sop';
import { clearGoogleCalendarAccessToken } from '../utils/cloudSync';
import {
  GoogleCalendarApiError,
  addMinutesToLocalDateTime,
  buildLocalIsoDateTime,
  buildLocalWeekCalendarPreview,
  executeCalendarPushPlan,
  listCalendarEventsForRange,
  listUserCalendarsWithFallback,
  planPushWeekToCalendar,
  verifyUploadedCalendarEvents,
  type GoogleCalendarEventItem,
  type GoogleCalendarListItem,
  type PushPlanItem,
  type PushWeekPlan,
  type UploadedCalendarPushItem,
  type VerifyUploadedEventsResult,
} from '../utils/googleCalendar';
import { resolveTargetCalendarForWeeklySync } from '../utils/googleCalendarWeeklySync';

interface CalendarVerificationReceipt {
  calendarName: string;
  calendarId: string;
  createdCount: number;
  updatedCount: number;
  uploadedItems: UploadedCalendarPushItem[];
  verification: VerifyUploadedEventsResult | null;
  verificationError: string | null;
}

interface CalendarSaveConfirmModalProps {
  open: boolean;
  weekLabel: string;
  fechasSemanaActiva: Record<DiaNombre, FechaDiaInfo>;
  schedulesByDate: SchedulesByDate;
  minutesByDateHour: MinutesByDateHour;
  tasks: TaskItem[];
  accessToken: string | null;
  connectingCalendar: boolean;
  connectError: string | null;
  weeklySyncConfig: WeeklyCalendarSyncConfig;
  onUpdateWeeklySyncConfig: (next: WeeklyCalendarSyncConfig) => void;
  onConnectCalendar: () => void;
  onPushCompleted: (params: {
    nextSchedules: SchedulesByDate;
    createdCount: number;
    updatedCount: number;
    verifiedCount?: number;
    verifiedTotal?: number;
    calendarId: string;
    calendarName: string;
    uploadedAtIso: string;
  }) => void;
  onClose: () => void;
}

export function CalendarSaveConfirmModal({
  open,
  weekLabel,
  fechasSemanaActiva,
  schedulesByDate,
  minutesByDateHour,
  tasks,
  accessToken,
  connectingCalendar,
  connectError,
  weeklySyncConfig,
  onUpdateWeeklySyncConfig,
  onConnectCalendar,
  onPushCompleted,
  onClose,
}: CalendarSaveConfirmModalProps) {
  const calSelectId = useId();
  const durSelectId = useId();
  const promptToggleId = useId();

  const weeklySyncConfigRef = useRef(weeklySyncConfig);
  weeklySyncConfigRef.current = weeklySyncConfig;

  const [calendars, setCalendars] = useState<GoogleCalendarListItem[]>([]);
  const [usedPrimaryFallback, setUsedPrimaryFallback] = useState(false);
  const [selectedCalendarId, setSelectedCalendarId] = useState<string>('');
  const [durationMinutes, setDurationMinutes] = useState<number>(
    weeklySyncConfig.durationMinutes === 30 || weeklySyncConfig.durationMinutes === 60
      ? weeklySyncConfig.durationMinutes
      : 60
  );
  const [loadingCalendars, setLoadingCalendars] = useState(false);
  const [loadingRemoteEvents, setLoadingRemoteEvents] = useState(false);
  const [remoteEvents, setRemoteEvents] = useState<GoogleCalendarEventItem[] | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const [executing, setExecuting] = useState(false);
  const [progress, setProgress] = useState<{ completed: number; total: number; label: string } | null>(
    null
  );
  const [expandedSlotKey, setExpandedSlotKey] = useState<string | null>(null);
  const [verificationReceipt, setVerificationReceipt] =
    useState<CalendarVerificationReceipt | null>(null);

  const weekStartIso = fechasSemanaActiva.Lunes.isoDate;
  const weekEndIso = fechasSemanaActiva.Domingo.isoDate;
  const weekRangeLabel = `${fechasSemanaActiva.Lunes.diaNumero} ${fechasSemanaActiva.Lunes.mesCorto} – ${fechasSemanaActiva.Domingo.diaNumero} ${fechasSemanaActiva.Domingo.mesCorto} ${fechasSemanaActiva.Domingo.anioReal}`;

  // Vista previa local inmediata de todas las horas y detalles de la semana activa
  const localPreviewPlan = useMemo(
    () =>
      buildLocalWeekCalendarPreview({
        fechasSemana: fechasSemanaActiva,
        schedulesByDate,
        minutesByDateHour,
        tasks,
        durationMinutes,
      }),
    [fechasSemanaActiva, schedulesByDate, minutesByDateHour, tasks, durationMinutes]
  );

  // Plan exacto comparado contra Google Calendar cuando ya se leyeron los eventos remotos
  const livePlan: PushWeekPlan = useMemo(() => {
    if (!accessToken || remoteEvents === null) {
      return localPreviewPlan;
    }
    return planPushWeekToCalendar({
      fechasSemana: fechasSemanaActiva,
      schedulesByDate,
      minutesByDateHour,
      tasks,
      existingEvents: remoteEvents,
      onlySpecialistTags: false,
      durationMinutes,
      includeRichDetails: true,
    });
  }, [
    accessToken,
    remoteEvents,
    localPreviewPlan,
    fechasSemanaActiva,
    schedulesByDate,
    minutesByDateHour,
    tasks,
    durationMinutes,
  ]);

  const selectedCalendar = useMemo(
    () => calendars.find((c) => c.id === selectedCalendarId) || null,
    [calendars, selectedCalendarId]
  );

  const handleApiError = useCallback((err: unknown) => {
    if (err instanceof GoogleCalendarApiError) {
      if (err.isAuthError) {
        clearGoogleCalendarAccessToken();
      }
      setApiError(err.message);
      return;
    }
    setApiError(
      err instanceof Error
        ? err.message
        : 'No se pudo consultar Google Calendar en este momento.'
    );
  }, []);

  // Reset de estado transitorio al abrir/cerrar
  useEffect(() => {
    if (!open) {
      setApiError(null);
      setProgress(null);
      setExpandedSlotKey(null);
      setRemoteEvents(null);
      setVerificationReceipt(null);
      setUsedPrimaryFallback(false);
    }
  }, [open]);

  // Cargar lista de calendarios (solo lectura) si el modal está abierto y hay token
  // Nota: se lee weeklySyncConfig desde ref para evitar recargas al cambiar el dropdown o checkbox.
  useEffect(() => {
    if (!open || !accessToken) {
      setCalendars([]);
      setUsedPrimaryFallback(false);
      setSelectedCalendarId('');
      setRemoteEvents(null);
      return;
    }
    let active = true;
    setLoadingCalendars(true);
    setApiError(null);

    listUserCalendarsWithFallback(accessToken)
      .then(({ calendars: list, usedPrimaryFallback: fallbackUsed }) => {
        if (!active) return;
        setCalendars(list);
        setUsedPrimaryFallback(fallbackUsed);
        const preferred = resolveTargetCalendarForWeeklySync(list, {
          ...weeklySyncConfigRef.current,
          scope: 'all_assigned',
        });
        setSelectedCalendarId(preferred?.id || list[0]?.id || '');
      })
      .catch((err) => {
        if (!active) return;
        handleApiError(err);
      })
      .finally(() => {
        if (active) setLoadingCalendars(false);
      });

    return () => {
      active = false;
    };
  }, [open, accessToken, handleApiError]);

  const loadRemoteWeekEvents = useCallback(
    async (token: string, calId: string) => {
      setLoadingRemoteEvents(true);
      setApiError(null);
      try {
        const timeMin = buildLocalIsoDateTime(weekStartIso, 0, 0);
        const timeMax = addMinutesToLocalDateTime(weekEndIso, 23, 59, 1);
        const items = await listCalendarEventsForRange(token, calId, timeMin, timeMax);
        setRemoteEvents(items);
      } catch (err) {
        setRemoteEvents(null);
        handleApiError(err);
      } finally {
        setLoadingRemoteEvents(false);
      }
    },
    [weekStartIso, weekEndIso, handleApiError]
  );

  // Cargar eventos remotos de la semana (solo lectura) para calcular diff exacto
  useEffect(() => {
    if (!open || !accessToken || !selectedCalendarId) return;
    void loadRemoteWeekEvents(accessToken, selectedCalendarId);
  }, [open, accessToken, selectedCalendarId, loadRemoteWeekEvents]);

  if (!open) return null;

  const isDiffReady = Boolean(accessToken && selectedCalendar && remoteEvents !== null && !loadingRemoteEvents);
  const createCount = livePlan.items.filter((i) => i.action === 'create').length;
  const updateCount = livePlan.items.filter((i) => i.action === 'update').length;
  const promptEnabled = weeklySyncConfig.syncOnSavePrompt !== false;

  const handleTogglePromptOnSave = (checked: boolean) => {
    onUpdateWeeklySyncConfig({
      ...weeklySyncConfig,
      syncOnSavePrompt: checked,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleConfirmPush = async () => {
    if (!accessToken || !selectedCalendar || executing) return;
    if (livePlan.items.length === 0) {
      onClose();
      return;
    }

    setExecuting(true);
    setApiError(null);
    setVerificationReceipt(null);
    setProgress({ completed: 0, total: livePlan.items.length, label: 'Iniciando envío…' });

    try {
      const result = await executeCalendarPushPlan({
        accessToken,
        calendarId: selectedCalendar.id,
        plan: livePlan,
        schedulesByDate,
        onProgress: (completed, total, currentItem: PushPlanItem) => {
          setProgress({
            completed,
            total,
            label: `${currentItem.dia} ${String(currentItem.hora).padStart(2, '0')}:00 · ${currentItem.draft.summary}`,
          });
        },
      });

      const succeeded = result.createdCount + result.updatedCount;
      let verification: VerifyUploadedEventsResult | null = null;
      let verificationError: string | null = null;

      // Verificación real de lectura en Google Calendar tras la subida
      if (result.uploadedItems.length > 0) {
        setProgress({
          completed: livePlan.items.length,
          total: livePlan.items.length,
          label: 'Verificando en vivo que los eventos quedaron en Google Calendar…',
        });
        try {
          verification = await verifyUploadedCalendarEvents({
            accessToken,
            calendarId: selectedCalendar.id,
            timeMinIso: buildLocalIsoDateTime(weekStartIso, 0, 0),
            timeMaxIso: addMinutesToLocalDateTime(weekEndIso, 23, 59, 1),
            expectedEventIds: result.uploadedItems.map((u) => u.eventId),
          });
          setRemoteEvents(verification.remoteEvents);
        } catch (verifyErr) {
          verificationError =
            verifyErr instanceof Error
              ? verifyErr.message
              : 'No se pudo releer Google Calendar para confirmar los eventos.';
        }

        setVerificationReceipt({
          calendarName: selectedCalendar.summary,
          calendarId: selectedCalendar.id,
          createdCount: result.createdCount,
          updatedCount: result.updatedCount,
          uploadedItems: result.uploadedItems,
          verification,
          verificationError,
        });
      }

      if (result.failedItems.length > 0) {
        const firstReason = result.failedItems[0]?.message || 'Error al subir evento';
        setApiError(
          succeeded > 0
            ? `Se subieron ${succeeded} hora(s), pero ${result.failedItems.length} fallaron: ${firstReason}`
            : `No se pudieron subir ${result.failedItems.length} hora(s): ${firstReason}`
        );
        if (succeeded > 0) {
          onPushCompleted({
            nextSchedules: result.nextSchedules,
            createdCount: result.createdCount,
            updatedCount: result.updatedCount,
            verifiedCount: verification?.verifiedCount,
            verifiedTotal: verification?.expectedCount,
            calendarId: selectedCalendar.id,
            calendarName: selectedCalendar.summary,
            uploadedAtIso: result.uploadedAtIso,
          });
        }
        return;
      }

      onPushCompleted({
        nextSchedules: result.nextSchedules,
        createdCount: result.createdCount,
        updatedCount: result.updatedCount,
        verifiedCount: verification?.verifiedCount,
        verifiedTotal: verification?.expectedCount,
        calendarId: selectedCalendar.id,
        calendarName: selectedCalendar.summary,
        uploadedAtIso: result.uploadedAtIso,
      });
    } catch (err) {
      handleApiError(err);
    } finally {
      setExecuting(false);
      setProgress(null);
    }
  };

  const effectiveError = apiError || connectError;
  const allUploadedAndVerified = Boolean(
    verificationReceipt &&
      livePlan.items.length === 0 &&
      !effectiveError
  );

  return (
    <div
      className="fixed inset-0 z-[72] bg-slate-950/75 flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Enviar horario guardado a Google Calendar"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/90 rounded-2xl shadow-2xl w-full max-w-xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-100 dark:bg-emerald-950/80 border border-emerald-200 dark:border-emerald-800/70 flex items-center justify-center shrink-0">
              <Calendar className="w-4.5 h-4.5 text-emerald-700 dark:text-emerald-300" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 leading-snug">
                Enviar horas y detalles a Google Calendar
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                {weekLabel} · {weekRangeLabel}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={executing}
            onClick={onClose}
            aria-label="Cerrar diálogo de envío a Google Calendar"
            className="w-8 h-8 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500 dark:text-slate-400 cursor-pointer disabled:opacity-50 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1">
          {/* Explicación clara de confirmación */}
          <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-3 flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300">
            <ShieldAlert className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="leading-relaxed">
              Tus datos ya quedaron guardados en S.O.P. Revisa cada hora y sus detalles (categoría,
              notas, prioridad, estado, recordatorios, costumbres y desglose minuto a minuto) antes
              de confirmar el envío a Google Calendar.
            </div>
          </div>

          {/* Controles de calendario y duración cuando ya hay sesión */}
          {accessToken ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="sm:col-span-2 space-y-1">
                <label
                  htmlFor={calSelectId}
                  className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400"
                >
                  Calendario destino
                </label>
                <div className="flex items-center gap-1.5">
                  <select
                    id={calSelectId}
                    disabled={loadingCalendars || executing || calendars.length === 0}
                    value={selectedCalendarId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setSelectedCalendarId(nextId);
                      setVerificationReceipt(null);
                      const found = calendars.find((c) => c.id === nextId);
                      if (found) {
                        onUpdateWeeklySyncConfig({
                          ...weeklySyncConfig,
                          calendarId: found.id,
                          calendarSummary: found.summary,
                          updatedAt: new Date().toISOString(),
                        });
                      }
                    }}
                    className={`${SEL} w-full text-xs py-2`}
                  >
                    {loadingCalendars ? (
                      <option value="">Cargando calendarios…</option>
                    ) : calendars.length === 0 ? (
                      <option value="">Sin calendarios con escritura</option>
                    ) : (
                      calendars.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.summary}
                          {c.primary ? ' (Principal)' : ''}
                        </option>
                      ))
                    )}
                  </select>
                  <button
                    type="button"
                    disabled={loadingRemoteEvents || executing || !selectedCalendarId}
                    onClick={() => {
                      setVerificationReceipt(null);
                      if (accessToken && selectedCalendarId) {
                        void loadRemoteWeekEvents(accessToken, selectedCalendarId);
                      }
                    }}
                    aria-label="Actualizar comparación con Google Calendar"
                    className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${loadingRemoteEvents ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                  </button>
                </div>
                {usedPrimaryFallback && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Usando tu calendario principal por defecto (sin lista de calendarios secundarios).
                  </p>
                )}
              </div>

              <div className="space-y-1">
                <label
                  htmlFor={durSelectId}
                  className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400"
                >
                  Duración por hora
                </label>
                <select
                  id={durSelectId}
                  disabled={executing}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Number(e.target.value) || 60)}
                  className={`${SEL} w-full text-xs py-2`}
                >
                  <option value={60}>60 min (hora completa)</option>
                  <option value={30}>30 min</option>
                </select>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-indigo-200 dark:border-indigo-800/70 bg-indigo-50/60 dark:bg-indigo-950/30 p-3.5 space-y-2.5">
              <div className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                Conecta tu cuenta de Google para elegir el calendario destino y comparar qué horas
                son nuevas o tienen detalles modificados antes de enviar.
              </div>
              <button
                type="button"
                disabled={connectingCalendar}
                onClick={onConnectCalendar}
                className="inline-flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 shadow-xs text-xs font-semibold cursor-pointer disabled:opacity-60 transition-colors"
              >
                {connectingCalendar ? (
                  <Loader2 className="w-4 h-4 animate-spin text-slate-600" aria-hidden="true" />
                ) : (
                  <svg
                    viewBox="0 0 48 48"
                    className="w-4 h-4 shrink-0"
                    aria-hidden="true"
                  >
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                  </svg>
                )}
                <span>
                  {connectingCalendar
                    ? 'Conectando con Google…'
                    : 'Conectar con Google Calendar'}
                </span>
              </button>
            </div>
          )}

          {/* Error inline */}
          {effectiveError && (
            <div
              role="alert"
              className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/80 p-3 space-y-2 text-xs text-rose-800 dark:text-rose-200"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span className="leading-relaxed">{effectiveError}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2 pl-6">
                <button
                  type="button"
                  disabled={connectingCalendar || executing}
                  onClick={onConnectCalendar}
                  className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-700 hover:bg-rose-100/60 dark:hover:bg-rose-900/40 text-rose-800 dark:text-rose-200 font-semibold text-[11px] cursor-pointer disabled:opacity-50"
                >
                  {connectingCalendar ? 'Reconectando…' : 'Reconectar Google Calendar'}
                </button>
              </div>
            </div>
          )}

          {/* Comprobante de verificación real post-subida en Google Calendar */}
          {verificationReceipt && (
            <div
              className={`rounded-xl border p-3.5 space-y-2.5 text-xs ${
                verificationReceipt.verification?.allVerified
                  ? 'bg-emerald-50/80 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/80 text-emerald-950 dark:text-emerald-100'
                  : 'bg-amber-50/80 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/80 text-amber-950 dark:text-amber-100'
              }`}
            >
              <div className="flex items-start gap-2">
                {verificationReceipt.verification?.allVerified ? (
                  <CheckCircle2
                    className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                ) : (
                  <AlertTriangle
                    className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                )}
                <div className="space-y-0.5 leading-relaxed">
                  {verificationReceipt.verification ? (
                    verificationReceipt.verification.allVerified ? (
                      <div className="font-bold">
                        Verificado en Google Calendar: {verificationReceipt.verification.verifiedCount}{' '}
                        de {verificationReceipt.verification.expectedCount}{' '}
                        {verificationReceipt.verification.expectedCount === 1
                          ? 'evento confirmado'
                          : 'eventos confirmados'}{' '}
                        en "{verificationReceipt.calendarName}"
                      </div>
                    ) : (
                      <div className="font-bold">
                        Verificación parcial: {verificationReceipt.verification.verifiedCount} de{' '}
                        {verificationReceipt.verification.expectedCount} evento(s) visibles en "
                        {verificationReceipt.calendarName}" ({verificationReceipt.verification.missingIds.length}{' '}
                        sin confirmar aún)
                      </div>
                    )
                  ) : (
                    <div className="font-bold">
                      Envío completado ({verificationReceipt.createdCount} creados,{' '}
                      {verificationReceipt.updatedCount} actualizados), pero no se pudo releer
                      Google Calendar para confirmar.
                    </div>
                  )}
                  <div className="text-[11px] opacity-85">
                    {verificationReceipt.verificationError
                      ? verificationReceipt.verificationError
                      : `${verificationReceipt.createdCount} creado(s), ${verificationReceipt.updatedCount} actualizado(s). Abre cualquiera para comprobarlo directamente en Google Calendar:`}
                  </div>
                </div>
              </div>

              {verificationReceipt.uploadedItems.length > 0 && (
                <div className="rounded-lg bg-white/90 dark:bg-slate-900/85 border border-slate-200/80 dark:border-slate-700/80 divide-y divide-slate-200/70 dark:divide-slate-800 max-h-44 overflow-y-auto">
                  {verificationReceipt.uploadedItems.map((item) => {
                    const verifiedEv = verificationReceipt.verification?.verifiedById[item.eventId];
                    const openHref = verifiedEv?.htmlLink || item.htmlLink;
                    const hourRange = `${String(item.hora).padStart(2, '0')}:00`;
                    return (
                      <div
                        key={item.slotKey}
                        className="px-2.5 py-2 flex items-center justify-between gap-2 text-[11px]"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                            {verifiedEv ? '✓ ' : ''}
                            {item.summary}
                          </div>
                          <div className="text-slate-500 dark:text-slate-400">
                            {item.dia} {item.isoDate} · {hourRange} ·{' '}
                            {item.action === 'create' ? 'Creado' : 'Actualizado'}
                          </div>
                        </div>
                        {openHref && (
                          <a
                            href={openHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200 font-semibold shrink-0 transition-colors"
                          >
                            <span>Abrir</span>
                            <ExternalLink className="w-3 h-3" aria-hidden="true" />
                          </a>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Resumen de horas y detalles */}
          {loadingRemoteEvents ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex items-center justify-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <Loader2 className="w-4 h-4 animate-spin text-emerald-600" aria-hidden="true" />
              <span>Comparando tus horas y detalles con Google Calendar…</span>
            </div>
          ) : livePlan.items.length === 0 ? (
            !verificationReceipt && (
              <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 p-3.5 flex items-start gap-2.5 text-xs text-emerald-900 dark:text-emerald-200">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  {livePlan.unchangedCount > 0 ? (
                    <>
                      Todas las horas configuradas ({livePlan.unchangedCount}) y sus detalles ya están
                      al día en <strong>"{selectedCalendar?.summary || 'Google Calendar'}"</strong>.
                    </>
                  ) : (
                    <>No hay horas con actividades o detalles configurados en esta semana.</>
                  )}
                </div>
              </div>
            )
          ) : (
            <div className="space-y-2.5">
              {/* Métricas claras */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="font-semibold text-slate-800 dark:text-slate-100">
                  {isDiffReady ? (
                    <>
                      {livePlan.items.length}{' '}
                      {livePlan.items.length === 1 ? 'hora por enviar' : 'horas por enviar'}{' '}
                      <span className="font-normal text-slate-500 dark:text-slate-400">
                        ({createCount} nueva{createCount === 1 ? '' : 's'}, {updateCount}{' '}
                        actualizada{updateCount === 1 ? '' : 's'}
                        {livePlan.unchangedCount > 0
                          ? `, ${livePlan.unchangedCount} sin cambios`
                          : ''}
                        )
                      </span>
                    </>
                  ) : (
                    <>
                      {livePlan.items.length}{' '}
                      {livePlan.items.length === 1 ? 'hora lista' : 'horas listas'} con todos sus
                      detalles
                    </>
                  )}
                </div>
                {livePlan.totalMinuteRanges > 0 && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-700 dark:text-indigo-300">
                    <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                    {livePlan.totalMinuteRanges} detalle
                    {livePlan.totalMinuteRanges === 1 ? '' : 's'} por minutos
                  </span>
                )}
              </div>

              {/* Lista de horas con vista previa expandible de cada detalle */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 divide-y divide-slate-200/80 dark:divide-slate-800 max-h-64 overflow-y-auto">
                {livePlan.items.map((item) => {
                  const isExpanded = expandedSlotKey === item.slotKey;
                  const hourRange = `${String(item.hora).padStart(2, '0')}:00`;
                  return (
                    <div key={item.slotKey} className="p-2.5 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedSlotKey(isExpanded ? null : item.slotKey)
                          }
                          aria-expanded={isExpanded}
                          className="flex items-start gap-1.5 text-left min-w-0 flex-1 cursor-pointer group"
                        >
                          {isExpanded ? (
                            <ChevronDown
                              className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5"
                              aria-hidden="true"
                            />
                          ) : (
                            <ChevronRight
                              className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5"
                              aria-hidden="true"
                            />
                          )}
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-800 dark:text-slate-100 truncate group-hover:text-emerald-700 dark:group-hover:text-emerald-300 transition-colors">
                              {isDiffReady ? (item.action === 'create' ? '+ ' : '↻ ') : ''}
                              {item.draft.summary}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span>
                                {item.dia} {item.isoDate} · {hourRange}
                              </span>
                              <span>· {item.estado}</span>
                              <span>· Prioridad {item.prioridad}</span>
                              {item.minuteRangeCount + item.subBlockCount > 0 && (
                                <span className="text-indigo-600 dark:text-indigo-400 font-medium">
                                  · {item.minuteRangeCount + item.subBlockCount} bloque(s) de min
                                </span>
                              )}
                            </div>
                          </div>
                        </button>
                      </div>

                      {isExpanded && (
                        <pre className="mt-2 ml-5 p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[11px] text-slate-700 dark:text-slate-300 whitespace-pre-wrap font-sans leading-relaxed">
                          {item.draft.description || 'Sin descripción adicional.'}
                        </pre>
                      )}
                    </div>
                  );
                })}
              </div>

              {livePlan.skippedProtectedCount > 0 && (
                <div className="text-[11px] text-emerald-700 dark:text-emerald-400">
                  ✓ {livePlan.skippedProtectedCount} evento(s) marcados como [Procesado] en Google
                  Calendar quedan protegidos.
                </div>
              )}

              {livePlan.validation.warnings.length > 0 && (
                <div className="rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 p-2.5 text-[11px] text-amber-800 dark:text-amber-200 space-y-1">
                  {livePlan.validation.warnings.map((w, idx) => (
                    <div key={idx}>⚠ {w.message}</div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Barra de progreso durante el envío */}
          {executing && progress && (
            <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 p-3 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  Enviando a Google Calendar…
                </span>
                <span className="font-mono-num">
                  {progress.completed}/{progress.total}
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-emerald-200/70 dark:bg-emerald-900 overflow-hidden">
                <div
                  className="h-full bg-emerald-600 dark:bg-emerald-400 transition-all duration-200"
                  style={{
                    width: `${progress.total > 0 ? Math.round((progress.completed / progress.total) * 100) : 0}%`,
                  }}
                />
              </div>
              <div className="text-[11px] text-emerald-800/80 dark:text-emerald-300/80 truncate">
                {progress.label}
              </div>
            </div>
          )}

          {/* Preferencia de ofrecer envío al pulsar Guardar */}
          <label
            htmlFor={promptToggleId}
            className="flex items-center gap-2 pt-1 text-xs text-slate-600 dark:text-slate-400 cursor-pointer select-none"
          >
            <input
              id={promptToggleId}
              type="checkbox"
              checked={promptEnabled}
              disabled={executing}
              onChange={(e) => handleTogglePromptOnSave(e.target.checked)}
              className="rounded border-slate-300 dark:border-slate-600 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
            />
            <span>Ofrecer envío a Google Calendar cada vez que pulse Guardar</span>
          </label>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/80 flex flex-wrap items-center justify-end gap-2 shrink-0">
          {allUploadedAndVerified ? (
            <button
              type="button"
              disabled={executing}
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
            >
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Listo · Cerrar</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={executing}
                onClick={onClose}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer disabled:opacity-50 transition-colors"
              >
                Solo guardar en S.O.P.
              </button>

              {accessToken && (
                <button
                  type="button"
                  disabled={
                    executing ||
                    loadingCalendars ||
                    loadingRemoteEvents ||
                    !selectedCalendar ||
                    livePlan.items.length === 0
                  }
                  onClick={() => void handleConfirmPush()}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                >
                  {executing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <CloudUpload className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {executing
                      ? 'Enviando…'
                      : `Confirmar y enviar (${livePlan.items.length})`}
                  </span>
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
