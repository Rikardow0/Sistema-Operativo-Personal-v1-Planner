import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpFromLine,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  CloudUpload,
  ExternalLink,
  FileText,
  Hash,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { DIAS, HORAS, INP, SEL } from '../constants/catalogs';
import type {
  Categoria,
  DailyCalendarSyncConfig,
  DiaNombre,
  FechaDiaInfo,
  MinutesByDateHour,
  SchedulesByDate,
  TaskItem,
  WeeklyCalendarSyncConfig,
  WeeklyCalendarSyncScope,
  WeeklyCalendarSyncTarget,
} from '../types/sop';
import { parseIsoDate } from '../utils/dates';
import {
  computeWeeklySyncDueState,
  formatWeeklySyncScheduleLabel,
  resolveTargetCalendarForWeeklySync,
} from '../utils/googleCalendarWeeklySync';
import {
  INFORME_CALENDAR_NAME,
  SCRIPT_CYCLE_TOKEN_LIMIT,
  SOP_DEDICATED_CALENDAR_NAME,
  SPECIALIST_TAGS,
  GoogleCalendarApiError,
  addMinutesToLocalDateTime,
  appendDriveTagToDescription,
  applyPulledCalendarEventsToSchedules,
  buildLocalIsoDateTime,
  buildSpecialistEventTitle,
  createCalendarEvent,
  createSecondaryCalendar,
  deleteCalendarEvent,
  extractDriveTags,
  findInformeCalendar,
  formatDriveTag,
  getBrowserTimeZone,
  listCalendarEventsForRange,
  listUserCalendars,
  parseCalendarEventSpecialistInfo,
  planPushWeekToCalendar,
  stripErrorPrefixForRetry,
  updateCalendarEvent,
  validateSpecialistBatchSpacing,
  type GoogleCalendarEventItem,
  type GoogleCalendarListItem,
  type PullApplyResult,
  type PushWeekPlan,
  type SpecialistTagKey,
} from '../utils/googleCalendar';
import { clearGoogleCalendarAccessToken } from '../utils/cloudSync';
import { compactarDia, crearCeldaHoraDefault } from '../utils/dates';

export interface GoogleCalendarPrefillSlot {
  isoDate: string;
  hora: number;
  summary: string;
  description: string;
}

export type GoogleCalendarModalTab = 'sync' | 'weekly' | 'schedule' | 'guide';

interface GoogleCalendarModalProps {
  fechasSemanaActiva: Record<DiaNombre, FechaDiaInfo>;
  defaultIsoDate: string;
  schedulesByDate: SchedulesByDate;
  minutesByDateHour: MinutesByDateHour;
  tasks: TaskItem[];
  categorias: Record<string, Categoria>;
  accessToken: string | null;
  connectingCalendar: boolean;
  connectError: string | null;
  prefillSlot?: GoogleCalendarPrefillSlot | null;
  initialTab?: GoogleCalendarModalTab;
  weeklySyncConfig: WeeklyCalendarSyncConfig;
  onUpdateWeeklySyncConfig: (next: WeeklyCalendarSyncConfig) => void;
  dailySyncConfig?: DailyCalendarSyncConfig;
  dailySyncBusy?: boolean;
  onUpdateDailySyncConfig?: (next: DailyCalendarSyncConfig) => void;
  onRunDailySyncNow?: () => void;
  onConnectCalendar: () => void;
  onApplySchedulesUpdate: (nextSchedules: SchedulesByDate, toastMsg: string) => void;
  onNotify: (msg: string) => void;
  onClose: () => void;
}

type ModalTab = GoogleCalendarModalTab;

type PendingConfirmation =
  | {
      kind: 'create';
      calendarId: string;
      calendarName: string;
      isoDate: string;
      hour: number;
      minute: number;
      durationMinutes: number;
      summary: string;
      description: string;
      alsoSaveInSop: boolean;
      warnings: string[];
    }
  | {
      kind: 'pushWeek';
      calendarId: string;
      calendarName: string;
      plan: PushWeekPlan;
      markWeeklyRunWeekKey?: string;
    }
  | {
      kind: 'pullApply';
      calendarId: string;
      calendarName: string;
      preview: PullApplyResult;
      totalEvents: number;
    }
  | {
      kind: 'retryError';
      calendarId: string;
      calendarName: string;
      event: GoogleCalendarEventItem;
      nextSummary: string;
    }
  | {
      kind: 'delete';
      calendarId: string;
      calendarName: string;
      event: GoogleCalendarEventItem;
    };

function formatEventTimeLabel(ev: GoogleCalendarEventItem): string {
  const raw = ev.start?.dateTime || ev.start?.date;
  if (!raw) return 'Sin fecha';
  // Los eventos de todo el día vienen como "YYYY-MM-DD" sin hora; usar new Date(raw)
  // los interpreta en UTC y los corre al día anterior en zonas horarias de América.
  const dt = ev.start?.dateTime ? new Date(ev.start.dateTime) : parseIsoDate(raw);
  if (Number.isNaN(dt.getTime())) return raw;
  const dateStr = dt.toLocaleDateString('es-CO', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
  });
  if (!ev.start?.dateTime) return `${dateStr} · Todo el día`;
  const startTime = dt.toLocaleTimeString('es-CO', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const endDt = ev.end?.dateTime ? new Date(ev.end.dateTime) : null;
  const endTime =
    endDt && !Number.isNaN(endDt.getTime())
      ? endDt.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', hour12: false })
      : '';
  return endTime ? `${dateStr} · ${startTime}–${endTime}` : `${dateStr} · ${startTime}`;
}

export function GoogleCalendarModal({
  fechasSemanaActiva,
  defaultIsoDate,
  schedulesByDate,
  minutesByDateHour,
  tasks,
  categorias,
  accessToken,
  connectingCalendar,
  connectError,
  prefillSlot,
  initialTab,
  weeklySyncConfig,
  onUpdateWeeklySyncConfig,
  dailySyncConfig,
  dailySyncBusy = false,
  onUpdateDailySyncConfig,
  onRunDailySyncNow,
  onConnectCalendar,
  onApplySchedulesUpdate,
  onNotify,
  onClose,
}: GoogleCalendarModalProps) {
  const [activeTab, setActiveTab] = useState<ModalTab>(
    prefillSlot ? 'schedule' : initialTab || 'sync'
  );
  const [calendars, setCalendars] = useState<GoogleCalendarListItem[]>([]);
  const [selectedCalendarId, setSelectedCalendarId] = useState<string>('');
  const [loadingCalendars, setLoadingCalendars] = useState(false);
  const [events, setEvents] = useState<GoogleCalendarEventItem[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [weeklyPreparing, setWeeklyPreparing] = useState(false);

  // Sync tab options
  const [onlySpecialistPush, setOnlySpecialistPush] = useState(true);
  const [pushDurationMin, setPushDurationMin] = useState(30);
  const [newCalendarNameDraft, setNewCalendarNameDraft] = useState(
    dailySyncConfig?.dedicatedCalendarName || SOP_DEDICATED_CALENDAR_NAME
  );
  const [creatingCalendar, setCreatingCalendar] = useState(false);

  // Schedule tab form state
  const initialParsed = useMemo(
    () =>
      prefillSlot
        ? parseCalendarEventSpecialistInfo(prefillSlot.summary, prefillSlot.description)
        : null,
    [prefillSlot]
  );

  const [selectedTag, setSelectedTag] = useState<SpecialistTagKey>(
    initialParsed?.tagSpec?.key || 'INFORME'
  );
  const [formDate, setFormDate] = useState<string>(prefillSlot?.isoDate || defaultIsoDate);
  const [formHour, setFormHour] = useState<number>(
    prefillSlot !== undefined && prefillSlot !== null ? prefillSlot.hora : 9
  );
  const [formMinute, setFormMinute] = useState<number>(0);
  const [formDuration, setFormDuration] = useState<number>(30);
  const [formTitle, setFormTitle] = useState<string>(
    initialParsed?.cleanTitle || prefillSlot?.summary || ''
  );
  const [formDescription, setFormDescription] = useState<string>(
    prefillSlot?.description || ''
  );
  const [driveTagDraft, setDriveTagDraft] = useState<string>('');
  const [alsoSaveInSop, setAlsoSaveInSop] = useState<boolean>(true);

  // Mandatory explicit confirmation dialog state
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmation | null>(null);

  const weekStartIso = fechasSemanaActiva.Lunes.isoDate;
  const weekEndIso = fechasSemanaActiva.Domingo.isoDate;

  const selectedCalendar = useMemo(
    () => calendars.find((c) => c.id === selectedCalendarId) || null,
    [calendars, selectedCalendarId]
  );

  const informeCalendarFound = useMemo(
    () => findInformeCalendar(calendars),
    [calendars]
  );

  const weeklyDueState = useMemo(
    () =>
      computeWeeklySyncDueState({
        config: weeklySyncConfig,
        now: new Date(),
        schedulesByDate,
        minutesByDateHour,
        tasks,
      }),
    [weeklySyncConfig, schedulesByDate, minutesByDateHour, tasks]
  );

  const weeklyTargetCalendar = useMemo(
    () => resolveTargetCalendarForWeeklySync(calendars, weeklySyncConfig),
    [calendars, weeklySyncConfig]
  );

  const updateWeeklyField = useCallback(
    (patch: Partial<WeeklyCalendarSyncConfig>) => {
      onUpdateWeeklySyncConfig({
        ...weeklySyncConfig,
        ...patch,
      });
    },
    [weeklySyncConfig, onUpdateWeeklySyncConfig]
  );

  const selectedTagSpec = useMemo(
    () => SPECIALIST_TAGS.find((t) => t.key === selectedTag) || SPECIALIST_TAGS[0],
    [selectedTag]
  );

  const formattedDraftTitle = useMemo(
    () => buildSpecialistEventTitle(selectedTag, formTitle),
    [selectedTag, formTitle]
  );

  const draftDriveTags = useMemo(
    () => extractDriveTags(formDescription),
    [formDescription]
  );

  // Live spacing & 7,000-token validation for Schedule tab
  const draftValidation = useMemo(() => {
    if (!formDate || !formTitle.trim()) return null;
    const draftStartIso = buildLocalIsoDateTime(formDate, formHour, formMinute);
    const draftStartMs = Date.parse(draftStartIso);
    if (!Number.isFinite(draftStartMs)) return null;

    const combined = [
      ...events
        .map((ev) => ({
          startMs: ev.start?.dateTime ? Date.parse(ev.start.dateTime) : NaN,
          summary: ev.summary || '',
        }))
        .filter((x) => Number.isFinite(x.startMs)),
      {
        startMs: draftStartMs,
        summary: formattedDraftTitle,
      },
    ];
    return validateSpecialistBatchSpacing(combined);
  }, [events, formDate, formHour, formMinute, formTitle, formattedDraftTitle]);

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
        : 'Error inesperado al comunicar con Google Calendar.'
    );
  }, []);

  const loadEventsForCalendar = useCallback(
    async (token: string, calId: string) => {
      if (!token || !calId) return;
      setLoadingEvents(true);
      setApiError(null);
      try {
        const timeMin = buildLocalIsoDateTime(weekStartIso, 0, 0);
        const timeMax = addMinutesToLocalDateTime(weekEndIso, 23, 59, 1);
        const items = await listCalendarEventsForRange(token, calId, timeMin, timeMax);
        setEvents(items);
      } catch (err) {
        handleApiError(err);
      } finally {
        setLoadingEvents(false);
      }
    },
    [weekStartIso, weekEndIso, handleApiError]
  );

  // Load calendars as soon as an in-memory access token is available
  useEffect(() => {
    if (!accessToken) {
      setCalendars([]);
      setSelectedCalendarId('');
      setEvents([]);
      return;
    }
    let active = true;
    setLoadingCalendars(true);
    setApiError(null);

    listUserCalendars(accessToken)
      .then((list) => {
        if (!active) return;
        setCalendars(list);
        const informe = findInformeCalendar(list);
        const primary = list.find((c) => c.primary) || list[0];
        const chosenId = informe?.id || primary?.id || '';
        setSelectedCalendarId(chosenId);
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
  }, [accessToken, handleApiError]);

  // Reload active week events whenever selectedCalendarId or week range changes
  useEffect(() => {
    if (!accessToken || !selectedCalendarId) return;
    void loadEventsForCalendar(accessToken, selectedCalendarId);
  }, [accessToken, selectedCalendarId, loadEventsForCalendar]);

  const handlePreparePull = () => {
    if (!selectedCalendarId || !selectedCalendar) return;
    const preview = applyPulledCalendarEventsToSchedules({
      schedulesByDate,
      events,
      calendarId: selectedCalendarId,
      availableCategories: Object.keys(categorias),
    });

    if (preview.importedCount === 0 && preview.updatedCount === 0) {
      onNotify('No hay eventos con hora en esta semana para importar.');
      return;
    }

    setPendingConfirm({
      kind: 'pullApply',
      calendarId: selectedCalendarId,
      calendarName: selectedCalendar.summary,
      preview,
      totalEvents: events.length,
    });
  };

  const handlePreparePush = () => {
    if (!selectedCalendarId || !selectedCalendar) return;
    const plan = planPushWeekToCalendar({
      fechasSemana: fechasSemanaActiva,
      schedulesByDate,
      minutesByDateHour,
      tasks,
      existingEvents: events,
      onlySpecialistTags: onlySpecialistPush,
      durationMinutes: pushDurationMin,
      includeRichDetails: true,
    });

    if (plan.items.length === 0) {
      if (plan.skippedProtectedCount > 0) {
        onNotify(
          `Todo sincronizado. ${plan.skippedProtectedCount} evento(s) [Procesado] protegidos contra sobrescritura.`
        );
      } else {
        onNotify(
          onlySpecialistPush
            ? 'No hay horas nuevas o modificadas con etiquetas [ESPECIALISTA] esta semana.'
            : 'No hay horas ocupadas nuevas o modificadas para enviar esta semana.'
        );
      }
      return;
    }

    setPendingConfirm({
      kind: 'pushWeek',
      calendarId: selectedCalendarId,
      calendarName: selectedCalendar.summary,
      plan,
    });
  };

  const handlePrepareWeeklyScheduledPush = async () => {
    if (!accessToken) {
      onConnectCalendar();
      return;
    }
    const targetCal = weeklyTargetCalendar || selectedCalendar;
    if (!targetCal) {
      setApiError('Selecciona primero un calendario destino para la subida semanal.');
      return;
    }
    setWeeklyPreparing(true);
    setApiError(null);
    try {
      const targetFechas = weeklyDueState.targetFechas;
      const timeMin = buildLocalIsoDateTime(targetFechas.Lunes.isoDate, 0, 0);
      const timeMax = addMinutesToLocalDateTime(targetFechas.Domingo.isoDate, 23, 59, 1);
      const remoteEvents = await listCalendarEventsForRange(
        accessToken,
        targetCal.id,
        timeMin,
        timeMax
      );
      const plan = planPushWeekToCalendar({
        fechasSemana: targetFechas,
        schedulesByDate,
        minutesByDateHour,
        tasks,
        existingEvents: remoteEvents,
        onlySpecialistTags: weeklySyncConfig.scope === 'specialist_only',
        durationMinutes: weeklySyncConfig.durationMinutes,
        includeRichDetails: true,
      });

      if (plan.items.length === 0) {
        updateWeeklyField({
          lastUploadedWeekKey: weeklyDueState.currentRunWeekKey,
          lastUploadedAt: new Date().toISOString(),
          lastUploadedCount: 0,
          lastUploadedCalendar: targetCal.summary,
          lastError: null,
          dismissedWeekKey: null,
        });
        onNotify(
          plan.skippedProtectedCount > 0
            ? `Semana al día en "${targetCal.summary}". ${plan.skippedProtectedCount} evento(s) [Procesado] protegidos.`
            : `Tu calendario "${targetCal.summary}" ya está al día para esta semana.`
        );
        return;
      }

      setPendingConfirm({
        kind: 'pushWeek',
        calendarId: targetCal.id,
        calendarName: targetCal.summary,
        plan,
        markWeeklyRunWeekKey: weeklyDueState.currentRunWeekKey,
      });
    } catch (err) {
      handleApiError(err);
    } finally {
      setWeeklyPreparing(false);
    }
  };

  const handlePrepareScheduleCreate = () => {
    if (!selectedCalendarId || !selectedCalendar) {
      setApiError('Selecciona un calendario primero.');
      return;
    }
    if (!formTitle.trim()) {
      setApiError('Escribe un título conciso para la investigación.');
      return;
    }
    if (!formDate) {
      setApiError('Selecciona una fecha válida.');
      return;
    }

    setApiError(null);
    setPendingConfirm({
      kind: 'create',
      calendarId: selectedCalendarId,
      calendarName: selectedCalendar.summary,
      isoDate: formDate,
      hour: formHour,
      minute: formMinute,
      durationMinutes: formDuration,
      summary: formattedDraftTitle,
      description: formDescription.trim(),
      alsoSaveInSop,
      warnings: draftValidation?.warnings.map((w) => w.message) || [],
    });
  };

  const executeConfirmedAction = async () => {
    if (!pendingConfirm) return;
    const current = pendingConfirm;

    // Pull apply only mutates local/cloud S.O.P. schedule state
    if (current.kind === 'pullApply') {
      setPendingConfirm(null);
      onApplySchedulesUpdate(
        current.preview.nextSchedules,
        `Google Calendar → S.O.P.: ${current.preview.importedCount} importados, ${current.preview.updatedCount} actualizados`
      );
      return;
    }

    if (!accessToken) {
      setPendingConfirm(null);
      setApiError('Tu sesión de Google Calendar expiró. Conéctate nuevamente.');
      return;
    }

    setActionBusy(true);
    setApiError(null);

    try {
      if (current.kind === 'create') {
        const startDateTime = buildLocalIsoDateTime(
          current.isoDate,
          current.hour,
          current.minute
        );
        const endDateTime = addMinutesToLocalDateTime(
          current.isoDate,
          current.hour,
          current.minute,
          current.durationMinutes
        );
        const slotKey = `${current.isoDate}|${current.hour}`;

        const created = await createCalendarEvent(accessToken, current.calendarId, {
          summary: current.summary,
          description: current.description,
          startDateTime,
          endDateTime,
          timeZone: getBrowserTimeZone(),
          sopSlotKey: current.alsoSaveInSop ? slotKey : undefined,
        });

        if (current.alsoSaveInSop) {
          const parsed = parseCalendarEventSpecialistInfo(created.summary, created.description);
          const nextSched: SchedulesByDate = { ...schedulesByDate };
          const dayObj = { ...(nextSched[current.isoDate] || {}) };
          const existing = dayObj[current.hour];
          const availCats = Object.keys(categorias);
          const targetCat =
            existing && existing.categoria !== 'Sin Asignar'
              ? existing.categoria
              : parsed.tagSpec && availCats.includes(parsed.tagSpec.recommendedCategory)
                ? parsed.tagSpec.recommendedCategory
                : availCats.find((c) => c !== 'Sin Asignar') || 'Sin Asignar';

          dayObj[current.hour] = {
            ...crearCeldaHoraDefault(),
            ...(existing || {}),
            categoria: targetCat,
            actividad: current.summary.slice(0, 200),
            descripcion: current.description,
            gcalEventId: created.id,
            gcalCalendarId: current.calendarId,
            gcalStatus: parsed.status,
            gcalDocUrl: parsed.docUrl || existing?.gcalDocUrl,
            gcalLastSync: new Date().toISOString(),
          };
          const comp = compactarDia(dayObj);
          if (comp) nextSched[current.isoDate] = comp;

          onApplySchedulesUpdate(
            nextSched,
            `Programado en "${current.calendarName}" y guardado en S.O.P.`
          );
        } else {
          onNotify(`Evento creado en Google Calendar ("${current.calendarName}")`);
        }

        setFormTitle('');
        setFormDescription('');
        setDriveTagDraft('');
        setPendingConfirm(null);
        await loadEventsForCalendar(accessToken, current.calendarId);
        setActiveTab('sync');
      } else if (current.kind === 'pushWeek') {
        const nextSched: SchedulesByDate = { ...schedulesByDate };
        let createdCount = 0;
        let updatedCount = 0;
        const nowIso = new Date().toISOString();

        for (const item of current.plan.items) {
          let resultEv: GoogleCalendarEventItem;
          if (item.action === 'update' && item.existingEventId) {
            resultEv = await updateCalendarEvent(
              accessToken,
              current.calendarId,
              item.existingEventId,
              {
                summary: item.draft.summary,
                description: item.draft.description,
                startDateTime: item.draft.startDateTime,
                endDateTime: item.draft.endDateTime,
                timeZone: item.draft.timeZone,
                sopSlotKey: item.draft.sopSlotKey,
              }
            );
            updatedCount++;
          } else {
            resultEv = await createCalendarEvent(accessToken, current.calendarId, item.draft);
            createdCount++;
          }

          const dayObj = { ...(nextSched[item.isoDate] || {}) };
          const curCell = dayObj[item.hora];
          if (curCell) {
            const parsed = parseCalendarEventSpecialistInfo(resultEv.summary, resultEv.description);
            dayObj[item.hora] = {
              ...curCell,
              gcalEventId: resultEv.id,
              gcalCalendarId: current.calendarId,
              gcalStatus: parsed.status,
              gcalDocUrl: parsed.docUrl || curCell.gcalDocUrl,
              gcalLastSync: nowIso,
            };
            const comp = compactarDia(dayObj);
            if (comp) nextSched[item.isoDate] = comp;
          }
        }

        setPendingConfirm(null);
        if (current.markWeeklyRunWeekKey) {
          onUpdateWeeklySyncConfig({
            ...weeklySyncConfig,
            calendarId: current.calendarId,
            calendarSummary: current.calendarName,
            lastUploadedWeekKey: current.markWeeklyRunWeekKey,
            lastUploadedAt: nowIso,
            lastUploadedCount: createdCount + updatedCount,
            lastUploadedCalendar: current.calendarName,
            lastError: null,
            dismissedWeekKey: null,
          });
        }
        onApplySchedulesUpdate(
          nextSched,
          `S.O.P. → Google Calendar: ${createdCount} creados, ${updatedCount} actualizados`
        );
        await loadEventsForCalendar(accessToken, current.calendarId);
      } else if (current.kind === 'retryError') {
        const updated = await updateCalendarEvent(
          accessToken,
          current.calendarId,
          current.event.id,
          { summary: current.nextSummary }
        );

        // Reflect retry status locally if linked in schedulesByDate
        const slotKey = updated.extendedProperties?.private?.sopSlotKey;
        if (slotKey && /^\d{4}-\d{2}-\d{2}\|\d{1,2}$/.test(slotKey)) {
          const [skDate, skHour] = slotKey.split('|');
          const h = Number(skHour);
          const dayObj = schedulesByDate[skDate];
          if (dayObj && dayObj[h]) {
            const nextSched: SchedulesByDate = {
              ...schedulesByDate,
              [skDate]: {
                ...dayObj,
                [h]: {
                  ...dayObj[h],
                  actividad: current.nextSummary,
                  gcalStatus: 'pendiente',
                  gcalLastSync: new Date().toISOString(),
                },
              },
            };
            onApplySchedulesUpdate(
              nextSched,
              'Prefijo [ERROR] retirado. El script reintentará el evento.'
            );
          } else {
            onNotify('Prefijo [ERROR] retirado en Google Calendar.');
          }
        } else {
          onNotify('Prefijo [ERROR] retirado en Google Calendar.');
        }

        setPendingConfirm(null);
        await loadEventsForCalendar(accessToken, current.calendarId);
      } else if (current.kind === 'delete') {
        await deleteCalendarEvent(accessToken, current.calendarId, current.event.id);
        setPendingConfirm(null);
        onNotify('Evento eliminado de Google Calendar.');
        await loadEventsForCalendar(accessToken, current.calendarId);
      }
    } catch (err) {
      setPendingConfirm(null);
      handleApiError(err);
    } finally {
      setActionBusy(false);
    }
  };

  const eventStats = useMemo(() => {
    let pendientes = 0;
    let procesados = 0;
    let errores = 0;
    for (const ev of events) {
      const p = parseCalendarEventSpecialistInfo(ev.summary, ev.description);
      if (p.status === 'pendiente') pendientes++;
      else if (p.status === 'procesado') procesados++;
      else if (p.status === 'error') errores++;
    }
    return { pendientes, procesados, errores, total: events.length };
  }, [events]);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Sincronización bidireccional con Google Calendar"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50/80 dark:bg-slate-950/70">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-600/10 dark:bg-emerald-500/15 border border-emerald-500/20 flex items-center justify-center shrink-0">
              <Calendar className="w-5 h-5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                Google Calendar · Investigación Automática
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Sincronización bidireccional con calendario <strong className="text-slate-700 dark:text-slate-200">"{INFORME_CALENDAR_NAME}"</strong> · Semana {weekStartIso} a {weekEndIso}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana de Google Calendar"
            className="w-8 h-8 rounded-lg hover:bg-slate-200/80 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500 dark:text-slate-400 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-5 pt-3 pb-2 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900">
          <div className="flex gap-1 bg-slate-100 dark:bg-slate-800/80 p-1 rounded-xl text-xs font-semibold">
            <button
              type="button"
              onClick={() => setActiveTab('sync')}
              className={`px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                activeTab === 'sync'
                  ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sincronización</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('weekly')}
              className={`px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                activeTab === 'weekly'
                  ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <CloudUpload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Subida Semanal</span>
              {weeklySyncConfig.enabled && (
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    weeklyDueState.isDue ? 'bg-amber-500' : 'bg-emerald-500'
                  }`}
                />
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('schedule')}
              className={`px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                activeTab === 'schedule'
                  ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Programar Investigación</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('guide')}
              className={`px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                activeTab === 'guide'
                  ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Guía del Gabinete</span>
            </button>
          </div>

          {accessToken && (
            <div className="flex items-center gap-2 text-xs">
              {loadingCalendars ? (
                <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Cargando calendarios…
                </span>
              ) : (
                <>
                  <select
                    aria-label="Calendario destino de Google Calendar"
                    className={`${SEL} !py-1 !px-2.5 text-xs max-w-[220px]`}
                    value={selectedCalendarId}
                    onChange={(e) => setSelectedCalendarId(e.target.value)}
                  >
                    {calendars.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.summary}
                        {c.primary ? ' (Principal)' : ''}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      if (selectedCalendarId) {
                        void loadEventsForCalendar(accessToken, selectedCalendarId);
                      }
                    }}
                    disabled={loadingEvents}
                    title="Actualizar eventos desde Google Calendar"
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${loadingEvents ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {/* Main Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Error Banner */}
          {(apiError || connectError) && (
            <div className="rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/50 px-4 py-3 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
              <div className="flex-1">{apiError || connectError}</div>
              <button
                type="button"
                onClick={() => setApiError(null)}
                className="text-rose-500 hover:text-rose-700 dark:hover:text-rose-300 font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>
          )}

          {/* Empate Automático Diario Bidireccional */}
          {activeTab === 'sync' && dailySyncConfig && onUpdateDailySyncConfig && (
            <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/50 dark:bg-emerald-950/30 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <RefreshCw
                      className={`w-4 h-4 text-emerald-600 dark:text-emerald-400 ${
                        dailySyncBusy ? 'animate-spin' : ''
                      }`}
                      aria-hidden="true"
                    />
                    <span>Empate Automático Diario con Google Calendar</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        dailySyncConfig.enabled
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {dailySyncConfig.enabled ? 'Activo todos los días' : 'Pausado'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">
                    Crea y utiliza un <strong>calendario nuevo dedicado</strong> (sin modificar tu calendario personal principal) para empatar automáticamente lo que colocas cada día.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {accessToken && onRunDailySyncNow && (
                    <button
                      type="button"
                      disabled={dailySyncBusy}
                      onClick={onRunDailySyncNow}
                      className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {dailySyncBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>{dailySyncBusy ? 'Empatando…' : 'Empatar ahora'}</span>
                    </button>
                  )}
                  <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={dailySyncConfig.enabled}
                      onChange={(e) =>
                        onUpdateDailySyncConfig({
                          ...dailySyncConfig,
                          enabled: e.target.checked,
                          updatedAt: new Date().toISOString(),
                        })
                      }
                      className="rounded border-slate-300"
                    />
                    <span>Habilitar</span>
                  </label>
                </div>
              </div>

              {dailySyncConfig.enabled && (
                <div className="space-y-2.5 pt-2 border-t border-emerald-200/60 dark:border-emerald-800/50 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <label className="flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={dailySyncConfig.bidirectional}
                        onChange={(e) =>
                          onUpdateDailySyncConfig({
                            ...dailySyncConfig,
                            bidirectional: e.target.checked,
                            updatedAt: new Date().toISOString(),
                          })
                        }
                        className="rounded border-slate-300"
                      />
                      <span>Bidireccional (subir y traer)</span>
                    </label>

                    <label className="flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={dailySyncConfig.autoPushOnEdit}
                        onChange={(e) =>
                          onUpdateDailySyncConfig({
                            ...dailySyncConfig,
                            autoPushOnEdit: e.target.checked,
                            updatedAt: new Date().toISOString(),
                          })
                        }
                        className="rounded border-slate-300"
                      />
                      <span>Empatar al editar bloques</span>
                    </label>

                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 shrink-0">
                        Calendario dedicado:
                      </span>
                      <select
                        aria-label="Calendario dedicado para empate diario"
                        value={dailySyncConfig.calendarId}
                        onChange={(e) => {
                          const chosen = calendars.find((c) => c.id === e.target.value && !c.primary);
                          onUpdateDailySyncConfig({
                            ...dailySyncConfig,
                            calendarId: chosen ? chosen.id : '',
                            calendarSummary: chosen?.summary || '',
                            dedicatedCalendarName:
                              chosen?.summary ||
                              dailySyncConfig.dedicatedCalendarName ||
                              SOP_DEDICATED_CALENDAR_NAME,
                            updatedAt: new Date().toISOString(),
                          });
                        }}
                        className={`${SEL} !py-1 !px-2 text-xs flex-1`}
                      >
                        <option value="">
                          Auto-crear / usar "{dailySyncConfig.dedicatedCalendarName || SOP_DEDICATED_CALENDAR_NAME}"
                        </option>
                        {calendars
                          .filter((c) => !c.primary)
                          .map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.summary} (Secundario)
                            </option>
                          ))}
                      </select>
                    </div>
                  </div>

                  {/* Crear un nuevo calendario secundario dedicado en 1 clic */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <input
                      type="text"
                      aria-label="Nombre del nuevo calendario dedicado"
                      placeholder="Nombre del nuevo calendario (ej. S.O.P. Planificador)"
                      value={newCalendarNameDraft}
                      onChange={(e) => setNewCalendarNameDraft(e.target.value)}
                      className={`${INP} flex-1 min-w-[200px] !py-1 text-xs`}
                    />
                    <button
                      type="button"
                      disabled={creatingCalendar || !newCalendarNameDraft.trim()}
                      onClick={async () => {
                        const cleanName = newCalendarNameDraft.trim();
                        if (!cleanName) return;
                        if (!accessToken) {
                          onUpdateDailySyncConfig({
                            ...dailySyncConfig,
                            calendarId: '',
                            calendarSummary: cleanName,
                            dedicatedCalendarName: cleanName,
                            updatedAt: new Date().toISOString(),
                          });
                          onNotify(
                            `Se creará automáticamente el calendario "${cleanName}" en cuanto conectes Google Calendar.`
                          );
                          return;
                        }
                        setCreatingCalendar(true);
                        setApiError(null);
                        try {
                          const created = await createSecondaryCalendar(accessToken, cleanName);
                          setCalendars((prev) => [...prev, created]);
                          setSelectedCalendarId(created.id);
                          onUpdateDailySyncConfig({
                            ...dailySyncConfig,
                            calendarId: created.id,
                            calendarSummary: created.summary,
                            dedicatedCalendarName: created.summary,
                            updatedAt: new Date().toISOString(),
                          });
                          onNotify(`Nuevo calendario "${created.summary}" creado y vinculado para modificar.`);
                        } catch (err) {
                          setApiError(
                            err instanceof Error
                              ? err.message
                              : 'No se pudo crear el nuevo calendario en Google Calendar.'
                          );
                        } finally {
                          setCreatingCalendar(false);
                        }
                      }}
                      className="px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      {creatingCalendar ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>
                        {accessToken ? 'Crear nuevo calendario' : 'Definir nombre a crear'}
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {dailySyncConfig.lastSyncedAt && (
                <div className="text-[11px] text-emerald-800 dark:text-emerald-300 font-medium">
                  Último empate en <strong>"{dailySyncConfig.calendarSummary || dailySyncConfig.dedicatedCalendarName}"</strong>:{' '}
                  {new Date(dailySyncConfig.lastSyncedAt).toLocaleString('es-CO')} · Subidos:{' '}
                  {dailySyncConfig.lastPushCount} · Traídos: {dailySyncConfig.lastPullCount}
                  {dailySyncConfig.lastError ? ` · Aviso: ${dailySyncConfig.lastError}` : ''}
                </div>
              )}
            </div>
          )}

          {/* Disconnected Auth Prompt (visible on sync & schedule tabs) */}
          {!accessToken && activeTab !== 'guide' && activeTab !== 'weekly' && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 p-6 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-emerald-600/10 dark:bg-emerald-500/15 border border-emerald-500/20 flex items-center justify-center mx-auto">
                <Calendar className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
              </div>
              <div className="space-y-1 max-w-md mx-auto">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Conecta tu cuenta de Google Calendar
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Autoriza el acceso a tus calendarios para leer y programar eventos en{' '}
                  <strong className="text-slate-800 dark:text-slate-200">"{INFORME_CALENDAR_NAME}"</strong>{' '}
                  con las etiquetas del Gabinete de Especialistas. El permiso se mantiene solo en memoria durante esta sesión.
                </p>
              </div>
              <div className="flex justify-center">
                <button
                  type="button"
                  disabled={connectingCalendar}
                  onClick={onConnectCalendar}
                  className="inline-flex items-center gap-3 px-5 py-2.5 rounded-full bg-white hover:bg-slate-50 active:bg-slate-100 text-[#1f1f1f] border border-[#747775] font-medium text-sm shadow-xs transition-colors cursor-pointer disabled:opacity-60"
                >
                  {connectingCalendar ? (
                    <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                  ) : (
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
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
                    {connectingCalendar ? 'Conectando con Google…' : 'Sign in with Google · Calendar'}
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* Calendar "Informe" Status Notice when connected */}
          {accessToken && activeTab !== 'guide' && activeTab !== 'weekly' && !loadingCalendars && (
            <div
              className={`rounded-xl px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 border ${
                informeCalendarFound && selectedCalendar?.id === informeCalendarFound.id
                  ? 'bg-emerald-50/80 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/70 text-emerald-900 dark:text-emerald-200'
                  : 'bg-amber-50/90 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/70 text-amber-900 dark:text-amber-200'
              }`}
            >
              {informeCalendarFound && selectedCalendar?.id === informeCalendarFound.id ? (
                <div className="flex items-center gap-2 font-medium">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>
                    Calendario <strong>"{informeCalendarFound.summary}"</strong> conectado. Los eventos con etiqueta activarán tu script automáticamente.
                  </span>
                </div>
              ) : informeCalendarFound ? (
                <div className="flex flex-wrap items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>
                    Estás viendo <strong>"{selectedCalendar?.summary}"</strong>. Tu script solo monitorea el calendario <strong>"{informeCalendarFound.summary}"</strong>.
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedCalendarId(informeCalendarFound.id)}
                    className="underline font-bold cursor-pointer"
                  >
                    Cambiar a "{informeCalendarFound.summary}"
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>
                    No se encontró un calendario llamado <strong>"{INFORME_CALENDAR_NAME}"</strong> en tu cuenta. Créalo en Google Calendar para que tu script automático procese los eventos.
                  </span>
                </div>
              )}
              <div className="flex items-center gap-3 font-mono-num text-[11px] opacity-90">
                <span>Pendientes: <strong>{eventStats.pendientes}</strong></span>
                <span>Procesados: <strong>{eventStats.procesados}</strong></span>
                {eventStats.errores > 0 && (
                  <span className="text-rose-600 dark:text-rose-400 font-bold">
                    Errores: {eventStats.errores}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* TAB 1: BIDIRECTIONAL SYNC */}
          {activeTab === 'sync' && accessToken && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {/* Push S.O.P. -> Google Calendar */}
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 space-y-3">
                  <div className="flex items-center gap-2">
                    <ArrowUpFromLine className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wide">
                      Enviar S.O.P. → Google Calendar
                    </h3>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Envía los bloques de esta semana hacia <strong>"{selectedCalendar?.summary || INFORME_CALENDAR_NAME}"</strong> respetando los eventos ya marcados como <code className="font-mono-num">[Procesado]</code>.
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <label className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-300 font-medium cursor-pointer">
                      <input
                        type="checkbox"
                        checked={onlySpecialistPush}
                        onChange={(e) => setOnlySpecialistPush(e.target.checked)}
                      />
                      Solo horas con etiqueta [ESPECIALISTA]
                    </label>
                    <select
                      aria-label="Duración de eventos enviados"
                      className={`${SEL} !py-1 !px-2 text-xs`}
                      value={pushDurationMin}
                      onChange={(e) => setPushDurationMin(Number(e.target.value))}
                    >
                      <option value={15}>15 min</option>
                      <option value={30}>30 min</option>
                      <option value={60}>60 min</option>
                    </select>
                  </div>
                  <button
                    type="button"
                    disabled={!selectedCalendarId || loadingEvents || actionBusy}
                    onClick={handlePreparePush}
                    className="w-full py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                  >
                    <ArrowUpFromLine className="w-3.5 h-3.5" />
                    <span>Revisar y enviar semana a Calendar</span>
                  </button>
                </div>

                {/* Pull Google Calendar -> S.O.P. */}
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 space-y-3">
                  <div className="flex items-center gap-2">
                    <ArrowDownToLine className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wide">
                      Traer Google Calendar → S.O.P.
                    </h3>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Importa eventos creados en Google Calendar y actualiza aquí los resultados del script (<code className="font-mono-num">[Procesado]</code>, enlaces de Google Docs y <code className="font-mono-num">[ERROR]</code>).
                  </p>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Los eventos marcados <strong className="text-emerald-700 dark:text-emerald-400">[Procesado]</strong> se marcan automáticamente como cumplidos (X) con su enlace al documento.
                  </div>
                  <button
                    type="button"
                    disabled={!selectedCalendarId || loadingEvents || actionBusy || events.length === 0}
                    onClick={handlePreparePull}
                    className="w-full py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                  >
                    <ArrowDownToLine className="w-3.5 h-3.5" />
                    <span>Traer {events.length} evento(s) a mi agenda S.O.P.</span>
                  </button>
                </div>
              </div>

              {/* Event List for the Active Week */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                  <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    Eventos de la semana en "{selectedCalendar?.summary || INFORME_CALENDAR_NAME}" ({events.length})
                  </h4>
                  <button
                    type="button"
                    onClick={() => setActiveTab('schedule')}
                    className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Programar nuevo
                  </button>
                </div>

                {loadingEvents ? (
                  <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400 flex items-center justify-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Consultando Google Calendar…
                  </div>
                ) : events.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400 space-y-2">
                    <p>No hay eventos en esta semana dentro de este calendario.</p>
                    <button
                      type="button"
                      onClick={() => setActiveTab('schedule')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      Programar primera investigación
                    </button>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800">
                    {events.map((ev) => {
                      const parsed = parseCalendarEventSpecialistInfo(ev.summary, ev.description);
                      return (
                        <div
                          key={ev.id}
                          className="p-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-3 bg-white dark:bg-slate-900 hover:bg-slate-50/60 dark:hover:bg-slate-800/40"
                        >
                          <div className="space-y-1.5 min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {parsed.status === 'procesado' && (
                                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                                  Procesado
                                </span>
                              )}
                              {parsed.status === 'error' && (
                                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-100 text-rose-800 dark:bg-rose-950/80 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                                  Error
                                </span>
                              )}
                              {parsed.status === 'pendiente' && (
                                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                                  Listo para script
                                </span>
                              )}
                              {parsed.tagSpec && (
                                <span
                                  className="px-2 py-0.5 rounded-md text-[10px] font-bold text-white"
                                  style={{ backgroundColor: parsed.tagSpec.accentColor }}
                                >
                                  {parsed.tagSpec.bracketTag} · {parsed.tagSpec.tokenLimit.toLocaleString('es-CO')} tok
                                </span>
                              )}
                              <span className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                                <Clock className="w-3 h-3" />
                                {formatEventTimeLabel(ev)}
                              </span>
                            </div>

                            <div
                              data-spy-sensitive="true"
                              className="text-xs font-bold text-slate-900 dark:text-slate-100 break-words"
                            >
                              {ev.summary || '(Sin título)'}
                            </div>

                            {ev.description && (
                              <p
                                data-spy-sensitive="true"
                                className="text-[11px] text-slate-600 dark:text-slate-400 line-clamp-2 whitespace-pre-line"
                              >
                                {ev.description}
                              </p>
                            )}

                            {parsed.driveTags.length > 0 && (
                              <div className="flex flex-wrap gap-1 pt-0.5">
                                {parsed.driveTags.map((tag) => (
                                  <span
                                    key={tag}
                                    data-spy-sensitive="true"
                                    className="px-1.5 py-0.5 rounded text-[10px] font-mono-num font-semibold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/70"
                                  >
                                    {tag}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>

                          <div className="flex flex-wrap sm:flex-col items-end gap-1.5 shrink-0">
                            {parsed.docUrl && (
                              <a
                                href={parsed.docUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-600 hover:bg-emerald-500 text-white inline-flex items-center gap-1"
                              >
                                <FileText className="w-3 h-3" />
                                <span>Abrir Google Doc</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                            {parsed.status === 'error' && selectedCalendar && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPendingConfirm({
                                    kind: 'retryError',
                                    calendarId: selectedCalendar.id,
                                    calendarName: selectedCalendar.summary,
                                    event: ev,
                                    nextSummary: stripErrorPrefixForRetry(ev.summary),
                                  })
                                }
                                className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-amber-500 hover:bg-amber-600 text-white inline-flex items-center gap-1 cursor-pointer"
                              >
                                <RotateCcw className="w-3 h-3" />
                                <span>Reintentar</span>
                              </button>
                            )}
                            {selectedCalendar && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPendingConfirm({
                                    kind: 'delete',
                                    calendarId: selectedCalendar.id,
                                    calendarName: selectedCalendar.summary,
                                    event: ev,
                                  })
                                }
                                aria-label={`Eliminar ${ev.summary}`}
                                className="px-2 py-1 rounded-lg text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Eliminar</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 1B: AUTOMATIC WEEKLY CLOUD CALENDAR UPLOAD */}
          {activeTab === 'weekly' && (
            <div className="space-y-4">
              {/* Toggle: ofrecer envío a Google Calendar al guardar */}
              <div className="rounded-2xl border border-emerald-200/80 dark:border-emerald-800/70 bg-emerald-50/50 dark:bg-emerald-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      Enviar horas y detalles al pulsar Guardar
                    </h3>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Cada vez que guardes manualmente, te muestra la vista previa de todas las horas y detalles de la semana (categoría, notas, prioridad, recordatorios y desglose por minutos) para confirmar y enviar a Google Calendar.
                  </p>
                </div>
                <label className="inline-flex items-center gap-2.5 text-xs font-bold text-slate-900 dark:text-slate-100 cursor-pointer shrink-0 select-none px-3 py-2 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900">
                  <input
                    type="checkbox"
                    aria-label="Ofrecer envío a Google Calendar al pulsar Guardar"
                    checked={weeklySyncConfig.syncOnSavePrompt !== false}
                    onChange={(e) =>
                      updateWeeklyField({
                        syncOnSavePrompt: e.target.checked,
                        updatedAt: new Date().toISOString(),
                      })
                    }
                    className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                  />
                  <span>{weeklySyncConfig.syncOnSavePrompt !== false ? 'Activado' : 'Desactivado'}</span>
                </label>
              </div>

              {/* Master Toggle Card */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <CloudUpload className="w-4 h-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      Subida automática semanal a Google Calendar
                    </h3>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Detecta automáticamente cada semana el horario programado, compara tus bloques con la nube del calendario y te presenta la vista previa lista para confirmar con un clic.
                  </p>
                </div>
                <label className="inline-flex items-center gap-2.5 text-xs font-bold text-slate-900 dark:text-slate-100 cursor-pointer shrink-0 select-none px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                  <input
                    type="checkbox"
                    aria-label="Activar subida automática semanal"
                    checked={weeklySyncConfig.enabled}
                    onChange={(e) =>
                      updateWeeklyField({
                        enabled: e.target.checked,
                        dismissedWeekKey: null,
                      })
                    }
                  />
                  <span>{weeklySyncConfig.enabled ? 'Activa' : 'Desactivada'}</span>
                </label>
              </div>

              {/* Status Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-0.5">
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Programación semanal
                  </div>
                  <div className="font-bold text-slate-900 dark:text-slate-100 font-mono-num">
                    {formatWeeklySyncScheduleLabel(weeklySyncConfig.dayOfWeek, weeklySyncConfig.hour)}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {weeklySyncConfig.weekTarget === 'next' ? 'Sube semana siguiente' : 'Sube semana actual'}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-0.5">
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Bloques listos ({weeklyDueState.targetRangeLabel})
                  </div>
                  <div className="font-bold text-slate-900 dark:text-slate-100 font-mono-num">
                    {weeklyDueState.eligibleHoursCount} hora(s)
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {weeklyDueState.isDue
                      ? 'Pendiente por subir esta semana'
                      : weeklyDueState.reason === 'already_uploaded'
                        ? 'Semana ya subida'
                        : weeklyDueState.reason === 'dismissed'
                          ? 'Pospuesta esta semana'
                          : weeklyDueState.reason === 'disabled'
                            ? 'Activa el interruptor para programar'
                            : weeklyDueState.reason === 'no_events'
                              ? 'Sin bloques asignados en esa semana'
                              : 'Esperando día y hora programados'}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-0.5">
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Última subida semanal
                  </div>
                  <div className="font-bold text-slate-900 dark:text-slate-100 truncate">
                    {weeklySyncConfig.lastUploadedAt
                      ? new Date(weeklySyncConfig.lastUploadedAt).toLocaleString('es-CO', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                          hour12: false,
                        })
                      : 'Aún no ejecutada'}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {weeklySyncConfig.lastUploadedAt
                      ? `${weeklySyncConfig.lastUploadedCount} evento(s) · ${weeklySyncConfig.lastUploadedCalendar || 'Google Calendar'}`
                      : 'Sin historial previo'}
                  </div>
                </div>
              </div>

              {/* Configuration Fields */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                  Parámetros de envío semanal
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 space-y-1">
                    <span>Día de subida</span>
                    <select
                      aria-label="Día de subida semanal"
                      className={`${SEL} w-full text-xs`}
                      value={weeklySyncConfig.dayOfWeek}
                      onChange={(e) =>
                        updateWeeklyField({ dayOfWeek: e.target.value as DiaNombre })
                      }
                    >
                      {DIAS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 space-y-1">
                    <span>Hora programada</span>
                    <select
                      aria-label="Hora de subida semanal"
                      className={`${SEL} w-full text-xs`}
                      value={weeklySyncConfig.hour}
                      onChange={(e) => updateWeeklyField({ hour: Number(e.target.value) })}
                    >
                      {HORAS.map((h) => (
                        <option key={h} value={h}>
                          {String(h).padStart(2, '0')}:00
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 space-y-1">
                    <span>Semana a subir</span>
                    <select
                      aria-label="Semana objetivo de subida"
                      className={`${SEL} w-full text-xs`}
                      value={weeklySyncConfig.weekTarget}
                      onChange={(e) =>
                        updateWeeklyField({
                          weekTarget: e.target.value as WeeklyCalendarSyncTarget,
                        })
                      }
                    >
                      <option value="current">Semana actual (Lun–Dom)</option>
                      <option value="next">Semana siguiente (Lun–Dom)</option>
                    </select>
                  </label>

                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 space-y-1">
                    <span>Qué bloques subir</span>
                    <select
                      aria-label="Alcance de bloques a subir"
                      className={`${SEL} w-full text-xs`}
                      value={weeklySyncConfig.scope}
                      onChange={(e) =>
                        updateWeeklyField({
                          scope: e.target.value as WeeklyCalendarSyncScope,
                        })
                      }
                    >
                      <option value="all_assigned">Toda la agenda asignada</option>
                      <option value="specialist_only">Solo eventos [ESPECIALISTA]</option>
                    </select>
                  </label>

                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 space-y-1">
                    <span>Duración de cada bloque</span>
                    <select
                      aria-label="Duración por bloque en Google Calendar"
                      className={`${SEL} w-full text-xs`}
                      value={weeklySyncConfig.durationMinutes}
                      onChange={(e) =>
                        updateWeeklyField({ durationMinutes: Number(e.target.value) })
                      }
                    >
                      <option value={15}>15 minutos</option>
                      <option value={30}>30 minutos</option>
                      <option value={60}>60 minutos (hora completa)</option>
                    </select>
                  </label>

                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 space-y-1">
                    <span>Calendario destino</span>
                    {accessToken && calendars.length > 0 ? (
                      <select
                        aria-label="Calendario destino para subida semanal"
                        className={`${SEL} w-full text-xs`}
                        value={weeklyTargetCalendar?.id || ''}
                        onChange={(e) => {
                          const found = calendars.find((c) => c.id === e.target.value);
                          updateWeeklyField({
                            calendarId: found?.id || '',
                            calendarSummary: found?.summary || '',
                          });
                        }}
                      >
                        {calendars.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.summary}
                            {c.primary ? ' (Principal)' : ''}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <div className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 text-xs font-medium text-slate-600 dark:text-slate-400 truncate">
                        {weeklySyncConfig.calendarSummary ||
                          (weeklySyncConfig.scope === 'specialist_only'
                            ? `"${INFORME_CALENDAR_NAME}" (al conectar)`
                            : 'Calendario principal (al conectar)')}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Privacy & Confirmation Note */}
              <div className="rounded-xl border border-indigo-200/80 dark:border-indigo-900/70 bg-indigo-50/60 dark:bg-indigo-950/40 px-3.5 py-2.5 text-xs text-indigo-900 dark:text-indigo-200 flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Por seguridad, los eventos nunca se sobrescriben en silencio: al llegar el día y hora programados, la app calcula los cambios, protege los bloques marcados como <code className="font-mono-num">[Procesado]</code> y te pide un clic de confirmación antes de escribir en Google Calendar.
                </span>
              </div>

              {/* Dismissed Notice + Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  {weeklyDueState.reason === 'dismissed' && (
                    <button
                      type="button"
                      onClick={() => updateWeeklyField({ dismissedWeekKey: null })}
                      className="px-3 py-1.5 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200 text-xs font-semibold cursor-pointer hover:bg-amber-100 dark:hover:bg-amber-900/60"
                    >
                      Reactivar aviso de esta semana
                    </button>
                  )}
                  {weeklyDueState.reason === 'already_uploaded' && (
                    <button
                      type="button"
                      onClick={() => updateWeeklyField({ lastUploadedWeekKey: null })}
                      className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-xs font-semibold cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      Permitir re-envío esta semana
                    </button>
                  )}
                </div>

                {accessToken ? (
                  <button
                    type="button"
                    disabled={weeklyPreparing || actionBusy || loadingCalendars}
                    onClick={() => void handlePrepareWeeklyScheduledPush()}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                  >
                    {weeklyPreparing ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <CloudUpload className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {weeklyPreparing ? 'Comparando semana…' : 'Revisar y subir semana ahora'}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={connectingCalendar}
                    onClick={onConnectCalendar}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                  >
                    {connectingCalendar ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {connectingCalendar
                        ? 'Conectando…'
                        : 'Conectar Google Calendar para subir ahora'}
                    </span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: SCHEDULE SPECIALIST RESEARCH */}
          {activeTab === 'schedule' && (
            <div className="space-y-4">
              {/* Specialist Tag Picker */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    Elige el Especialista (Etiqueta obligatoria)
                  </label>
                  <span className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400">
                    Tope: {selectedTagSpec.tokenLimit.toLocaleString('es-CO')} / {SCRIPT_CYCLE_TOKEN_LIMIT.toLocaleString('es-CO')} tokens por ciclo
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {SPECIALIST_TAGS.map((spec) => {
                    const active = spec.key === selectedTag;
                    return (
                      <button
                        key={spec.key}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setSelectedTag(spec.key)}
                        className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                          active
                            ? 'border-indigo-600 dark:border-indigo-400 bg-indigo-50/80 dark:bg-indigo-950/60 ring-1 ring-indigo-500'
                            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span
                            className="text-[11px] font-extrabold font-mono-num"
                            style={{ color: spec.accentColor }}
                          >
                            {spec.bracketTag}
                          </span>
                          <span className="text-[10px] font-mono-num text-slate-500 dark:text-slate-400">
                            {(spec.tokenLimit / 1000).toFixed(1)}k
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-400 line-clamp-2 mt-1 leading-tight">
                          {spec.purpose}
                        </div>
                      </button>
                    );
                  })}
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 px-3 py-2 text-[11px] text-slate-600 dark:text-slate-300">
                  <strong className="text-slate-800 dark:text-slate-100">{selectedTagSpec.role}:</strong>{' '}
                  {selectedTagSpec.structureSummary}
                </div>
              </div>

              {/* Date / Time / Duration */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Fecha
                  <input
                    type="date"
                    className={`${INP} mt-1`}
                    value={formDate}
                    onChange={(e) => setFormDate(e.target.value)}
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Hora
                  <select
                    className={`${INP} mt-1`}
                    value={formHour}
                    onChange={(e) => setFormHour(Number(e.target.value))}
                  >
                    {HORAS.map((h) => (
                      <option key={h} value={h}>
                        {String(h).padStart(2, '0')}:00
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Minuto (espaciado)
                  <select
                    className={`${INP} mt-1`}
                    value={formMinute}
                    onChange={(e) => setFormMinute(Number(e.target.value))}
                  >
                    {[0, 15, 20, 30, 45].map((m) => (
                      <option key={m} value={m}>
                        :{String(m).padStart(2, '0')}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Duración
                  <select
                    className={`${INP} mt-1`}
                    value={formDuration}
                    onChange={(e) => setFormDuration(Number(e.target.value))}
                  >
                    <option value={15}>15 min</option>
                    <option value={30}>30 min</option>
                    <option value={60}>60 min</option>
                  </select>
                </label>
              </div>

              {/* Title + Live Preview */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Tema o título conciso
                  <input
                    type="text"
                    className={`${INP} mt-1`}
                    placeholder={selectedTagSpec.example.replace(/^\[[^\]]+\]\s*/, '')}
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                  />
                </label>
                <div className="text-[11px] bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-1.5 flex items-center gap-2">
                  <span className="text-slate-500 dark:text-slate-400 shrink-0">Título final:</span>
                  <code
                    data-spy-sensitive="true"
                    className="font-mono-num font-bold text-indigo-700 dark:text-indigo-300 truncate"
                  >
                    {formattedDraftTitle}
                  </code>
                </div>
              </div>

              {/* Description + #Documento Drive Tag Builder */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Contexto, instrucciones y referencias de Google Drive
                  <textarea
                    rows={3}
                    className={`${INP} mt-1`}
                    placeholder={selectedTagSpec.descriptionHint}
                    value={formDescription}
                    onChange={(e) => setFormDescription(e.target.value)}
                  />
                </label>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1.5 flex-1 min-w-[220px]">
                    <Hash className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                    <input
                      type="text"
                      aria-label="Referenciar Google Doc con hashtag"
                      className={`${INP} !py-1.5 text-xs`}
                      placeholder="Adjuntar documento Drive (ej. Contexto_Proyecto_2026)"
                      value={driveTagDraft}
                      onChange={(e) => setDriveTagDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          if (!driveTagDraft.trim()) return;
                          setFormDescription((prev) =>
                            appendDriveTagToDescription(prev, driveTagDraft)
                          );
                          setDriveTagDraft('');
                        }
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!driveTagDraft.trim()) return;
                        setFormDescription((prev) =>
                          appendDriveTagToDescription(prev, driveTagDraft)
                        );
                        setDriveTagDraft('');
                      }}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 dark:bg-slate-700 hover:bg-slate-700 dark:hover:bg-slate-600 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
                    >
                      Añadir {driveTagDraft.trim() ? formatDriveTag(driveTagDraft) : '#Doc'}
                    </button>
                  </div>
                </div>

                {draftDriveTags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {draftDriveTags.map((tag) => (
                      <span
                        key={tag}
                        data-spy-sensitive="true"
                        className="px-2 py-0.5 rounded-md text-[11px] font-mono-num font-semibold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Live 7,000-token & 15-30 min spacing warnings */}
              {draftValidation && draftValidation.warnings.length > 0 && (
                <div className="rounded-xl border border-amber-200 dark:border-amber-800/80 bg-amber-50 dark:bg-amber-950/50 p-3 space-y-1 text-xs text-amber-900 dark:text-amber-200">
                  <div className="font-bold flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                    <span>Alerta de capacidad o espaciado del script</span>
                  </div>
                  {draftValidation.warnings.map((w, idx) => (
                    <p key={idx} className="text-[11px] pl-5">
                      • {w.message}
                    </p>
                  ))}
                </div>
              )}

              {/* Footer Save Options */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={alsoSaveInSop}
                    onChange={(e) => setAlsoSaveInSop(e.target.checked)}
                  />
                  Guardar también en mi agenda S.O.P. (bidireccional)
                </label>

                <button
                  type="button"
                  disabled={!accessToken || !selectedCalendarId || !formTitle.trim() || actionBusy}
                  onClick={handlePrepareScheduleCreate}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                >
                  <Calendar className="w-3.5 h-3.5" />
                  <span>Revisar y programar en Google Calendar</span>
                </button>
              </div>
            </div>
          )}

          {/* TAB 3: GUIDE */}
          {activeTab === 'guide' && (
            <div className="space-y-4 text-xs text-slate-700 dark:text-slate-300">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5 space-y-1">
                  <div className="font-bold text-slate-900 dark:text-slate-100">
                    Calendario exclusivo
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">
                    Tu script monitorea únicamente el calendario llamado <strong>"{INFORME_CALENDAR_NAME}"</strong>. Los documentos generados se guardan en la carpeta <strong>"{INFORME_CALENDAR_NAME}"</strong> de Drive.
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5 space-y-1">
                  <div className="font-bold text-slate-900 dark:text-slate-100">
                    Ventana y 7.000 tokens
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">
                    Revisa desde <strong>1 hora atrás hasta 15 min adelante</strong> con tope de <strong>7.000 tokens por ciclo</strong>. Espacia múltiples investigaciones <strong>15 a 30 minutos</strong>.
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5 space-y-1">
                  <div className="font-bold text-slate-900 dark:text-slate-100">
                    #Archivo y Estados
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">
                    Usa <code className="font-mono-num">#NombreSinEspacios</code> en la descripción para leer un Doc de Drive. Al finalizar cambia a <code className="font-mono-num">[Procesado]</code> (con link) o <code className="font-mono-num">[ERROR]</code> (reintentable).
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead>
                    <tr className="bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200">
                      <th className="p-2.5 font-bold">Etiqueta</th>
                      <th className="p-2.5 font-bold">Tokens</th>
                      <th className="p-2.5 font-bold">Especialista y enfoque</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {SPECIALIST_TAGS.map((spec) => (
                      <tr key={spec.key} className="bg-white dark:bg-slate-900">
                        <td className="p-2.5 font-mono-num font-bold whitespace-nowrap" style={{ color: spec.accentColor }}>
                          {spec.bracketTag}
                        </td>
                        <td className="p-2.5 font-mono-num whitespace-nowrap text-slate-600 dark:text-slate-400">
                          {spec.tokenLimit.toLocaleString('es-CO')}
                        </td>
                        <td className="p-2.5">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">{spec.purpose}</div>
                          <div className="text-slate-500 dark:text-slate-400">{spec.structureSummary}</div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* MANDATORY EXPLICIT CONFIRMATION OVERLAY FOR ALL MUTATING OPERATIONS */}
      {pendingConfirm && (
        <div
          className="fixed inset-0 z-[60] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
          role="alertdialog"
          aria-modal="true"
          aria-label="Confirmar operación en Google Calendar"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl w-full max-w-lg p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-950/80 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-5 h-5 text-amber-600 dark:text-amber-400" />
              </div>
              <div className="space-y-1 min-w-0">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {pendingConfirm.kind === 'create' && 'Confirmar creación en Google Calendar'}
                  {pendingConfirm.kind === 'pushWeek' && 'Confirmar envío semanal a Google Calendar'}
                  {pendingConfirm.kind === 'pullApply' && 'Confirmar importación hacia S.O.P.'}
                  {pendingConfirm.kind === 'retryError' && 'Confirmar reintento del evento'}
                  {pendingConfirm.kind === 'delete' && 'Confirmar eliminación en Google Calendar'}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Calendario: <strong>"{pendingConfirm.calendarName}"</strong>
                </p>
              </div>
            </div>

            {pendingConfirm.kind === 'create' && (
              <div className="rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-1.5">
                <div data-spy-sensitive="true" className="font-bold text-slate-900 dark:text-slate-100">
                  {pendingConfirm.summary}
                </div>
                <div className="font-mono-num text-slate-600 dark:text-slate-400">
                  {pendingConfirm.isoDate} · {String(pendingConfirm.hour).padStart(2, '0')}:
                  {String(pendingConfirm.minute).padStart(2, '0')} ({pendingConfirm.durationMinutes} min)
                </div>
                {pendingConfirm.description && (
                  <p data-spy-sensitive="true" className="text-[11px] text-slate-600 dark:text-slate-400 whitespace-pre-line line-clamp-4">
                    {pendingConfirm.description}
                  </p>
                )}
                {pendingConfirm.alsoSaveInSop && (
                  <div className="text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold">
                    También se guardará en tu celda S.O.P. de las {String(pendingConfirm.hour).padStart(2, '0')}:00.
                  </div>
                )}
                {pendingConfirm.warnings.length > 0 && (
                  <div className="pt-1 text-[11px] text-amber-700 dark:text-amber-300 space-y-0.5">
                    {pendingConfirm.warnings.map((w, idx) => (
                      <div key={idx}>⚠ {w}</div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {pendingConfirm.kind === 'pushWeek' && (
              <div className="space-y-2 text-xs">
                <div className="rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 p-3 space-y-2 max-h-56 overflow-y-auto">
                  <div className="font-semibold text-slate-800 dark:text-slate-200">
                    Se enviarán {pendingConfirm.plan.items.length} evento(s) ({pendingConfirm.plan.items.filter((i) => i.action === 'create').length} nuevos, {pendingConfirm.plan.items.filter((i) => i.action === 'update').length} actualizados):
                  </div>
                  {pendingConfirm.plan.items.map((item) => (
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
                {pendingConfirm.plan.skippedProtectedCount > 0 && (
                  <div className="text-[11px] text-emerald-700 dark:text-emerald-400">
                    ✓ {pendingConfirm.plan.skippedProtectedCount} evento(s) ya procesados quedan protegidos contra sobrescritura.
                  </div>
                )}
                {pendingConfirm.plan.validation.warnings.length > 0 && (
                  <div className="rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 p-2.5 text-[11px] text-amber-800 dark:text-amber-200 space-y-1">
                    {pendingConfirm.plan.validation.warnings.map((w, i) => (
                      <div key={i}>⚠ {w.message}</div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {pendingConfirm.kind === 'pullApply' && (
              <div className="rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-1.5">
                <div>Eventos leídos esta semana: <strong>{pendingConfirm.totalEvents}</strong></div>
                <div>Nuevas horas a importar en S.O.P.: <strong>{pendingConfirm.preview.importedCount}</strong></div>
                <div>Horas existentes a actualizar: <strong>{pendingConfirm.preview.updatedCount}</strong></div>
                <div>Informes <code className="font-mono-num">[Procesado]</code> detectados: <strong>{pendingConfirm.preview.processedReportsCount}</strong></div>
                {pendingConfirm.preview.errorsCount > 0 && (
                  <div className="text-rose-600 dark:text-rose-400 font-semibold">
                    Eventos con <code className="font-mono-num">[ERROR]</code>: {pendingConfirm.preview.errorsCount}
                  </div>
                )}
              </div>
            )}

            {pendingConfirm.kind === 'retryError' && (
              <div className="rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-1.5">
                <div className="text-slate-500 dark:text-slate-400">Título actual:</div>
                <div data-spy-sensitive="true" className="font-mono-num text-rose-600 dark:text-rose-400">
                  {pendingConfirm.event.summary}
                </div>
                <div className="text-slate-500 dark:text-slate-400 pt-1">Nuevo título (para reintento automático):</div>
                <div data-spy-sensitive="true" className="font-mono-num font-bold text-emerald-700 dark:text-emerald-400">
                  {pendingConfirm.nextSummary}
                </div>
              </div>
            )}

            {pendingConfirm.kind === 'delete' && (
              <div className="rounded-xl bg-rose-50/70 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/70 p-3 text-xs space-y-1">
                <div className="font-bold text-rose-900 dark:text-rose-200" data-spy-sensitive="true">
                  {pendingConfirm.event.summary || '(Sin título)'}
                </div>
                <div className="font-mono-num text-rose-700 dark:text-rose-300">
                  {formatEventTimeLabel(pendingConfirm.event)}
                </div>
                <p className="text-[11px] text-rose-700 dark:text-rose-300 pt-1">
                  Esta acción eliminará el evento directamente en tu Google Calendar.
                </p>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => setPendingConfirm(null)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => void executeConfirmedAction()}
                className={`px-4 py-2 rounded-xl text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                  pendingConfirm.kind === 'delete'
                    ? 'bg-rose-600 hover:bg-rose-500'
                    : 'bg-indigo-600 hover:bg-indigo-500'
                }`}
              >
                {actionBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>
                  {pendingConfirm.kind === 'delete' ? 'Sí, eliminar' : 'Confirmar y aplicar'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
