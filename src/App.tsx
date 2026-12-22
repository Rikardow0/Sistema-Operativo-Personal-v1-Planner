import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  BellRing,
  BookOpen,
  Bot,
  Calendar,
  Check,
  CheckSquare,
  Compass,
  Database,
  Eraser,
  Info,
  Loader2,
  LogIn,
  LogOut,
  Monitor,
  Paintbrush,
  Radar,
  Save,
  Settings,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Sun,
  X,
  Zap,
} from 'lucide-react';
import {
  BTN,
  CANONES_PRECONFIGURADOS,
  CATEGORIAS_10D_DEFAULT,
  CATEGORIAS_15D_DEFAULT,
  CATEGORIAS_RANGO_LIBRE_DEFAULT,
  CLUSTER_FIELDS,
  COSTUMBRES_HABITOS_RUTINAS_DEFAULT,
  DEFAULT_BLOQUES_DIA,
  DIARIO_MATRIX_DEFAULT,
  DIAS,
  DRIVE_BRIDGE_DEFAULT,
  FINANZAS_DEFAULT,
  HORAS,
  INP,
  MARCADORES_DEFAULT,
  MESES,
  MODOS_SEMANA,
  NEWS_CONFIG_DEFAULT,
  NOTIFICATIONS_CONFIG_DEFAULT,
  OBJETIVOS_DIARIOS_DEFAULT,
  PERIODOS_PRESIDENCIALES,
  RANGOS_SPACES_DEFAULT,
  SEL,
  TIPOS_SEMANA,
} from './constants/catalogs';
import type {
  BloqueDia,
  BotMatrixTab,
  CalendarMarker,
  Categoria,
  CeldaHora,
  CHRItem,
  CicloConfig,
  CustomRangeSpace,
  DailyCalendarSyncConfig,
  DailyClusterFieldKey,
  DailyClusters,
  DailyObjective,
  DailyObjectiveMarks,
  DiaNombre,
  DiarioMatrix,
  DiaryEntry,
  DriveBridgeConfig,
  EnfoquesMatrix,
  FinanzasData,
  HistorialBloque,
  IngresoItem,
  MainTab,
  MinutesByDateHour,
  NewsConfig,
  NotificationsConfig,
  PendingRangeDraft,
  PeriodoId,
  Prioridad,
  RangeTaskItem,
  ScheduledNotificationRule,
  SchedulesByDate,
  SnapshotSyncMeta,
  SopSnapshot,
  SyncConflictRecord,
  TaskItem,
  ToolsSubTab,
  UiState,
  WeeklyCalendarSyncConfig,
} from './types/sop';
import {
  buildCurrentCalendarPosition,
  compactarDia,
  compactarMinutosDeHora,
  construirSemanaDesdeFechas,
  crearCeldaHoraDefault,
  evaluarMarcadoresDelDia,
  evaluarRangosActivosDelDia,
  formatIsoDate,
  formatearSubtituloBloque,
  generarHorasDeBloque,
  getDecenaQuincena,
  getFechasDeSemana,
  getFechasDeSemanaAnterior,
  getIsoWeekKey,
  mapearDateObjACalendarioSOP,
  obtenerHorasVaciasDeFecha,
  parseIsoDate,
  resolverFechasNoPasadas,
  shouldAutoSnapCalendarToToday,
  sumarDiasAFechaIso,
} from './utils/dates';
import {
  applyClusterFieldUpdate,
  applyDayReportClusterFieldUpdate,
  calcularAnalisisSemanal,
  calcularMetricasCumplimientoSemana,
  contarCamposCluster,
  isMonthlyClusterField,
  resolveClusterForDate,
  toggleDailyLogroConseguido,
  toggleDayReportLogroConseguido,
  verificarCumplimientoObjetivoEnFecha,
} from './utils/metrics';
import { construirPoolNoticias } from './utils/news';
import {
  MAX_MINUTE_COLORS,
  findMinutesAtCapacity,
  formatMinuteList,
  normalizeMinuteRange,
  rebuildHourMinutesAfterRemoval,
} from './utils/minuteBlocks';
import { validarSnapshotImportado } from './utils/validation';
import {
  clearAllLocalStorageAndIdb,
  loadPersistedSnapshot,
  loadPersistedUiState,
  savePersistedSnapshot,
  savePersistedUiState,
} from './utils/storage';
import {
  cancelInFlightGoogleSignIn,
  clearGoogleCalendarAccessToken,
  computeSnapshotContentKey,
  connectGoogleCalendarPopup,
  deleteSnapshotFromFirestore,
  formatCloudErrorForUi,
  formatCompactWriteCount,
  getFirestoreWriteQuotaEstimate,
  getGoogleCalendarAccessToken,
  getRecommendedGoogleAuthMethod,
  getSavedAuthPreference,
  hasPendingRedirectAuth,
  isCloudQuotaPaused,
  isFirebaseConfigured,
  loadSnapshotFromFirestore,
  markSnapshotSyncedInCloud,
  resolvePendingRedirectAuth,
  saveSnapshotToFirestore,
  selectHydrationSource,
  setSavedAuthPreference,
  signInCloudWithGoogle,
  signOutCloud,
  subscribeToCloudAuth,
  subscribeToGoogleCalendarToken,
  subscribeToWriteQuota,
  syncSnapshotToDriveWebhook,
  trackAnalyticsEvent,
  updateUserProfile,
  type CloudProfile,
  type CloudUser,
  type FirestoreWriteQuotaEstimate,
  type GoogleAuthMethod,
} from './utils/cloudSync';
import { exportarExcelCompleto } from './utils/excelExport';
import { applyAgendaAiSlotsToHorizon, buildAgendaSopContext } from './utils/agendaAi';
import { checkAiAccountPermission, type AiPermissionResult } from './utils/aiPermissions';
import { loadGeminiSessionConfig, type GeminiSessionConfig } from './utils/geminiClient';
import {
  applyWeeklyTemplateToFechas,
  copyOrMoveWeekSchedule,
  loadSopWeeklyTemplate,
  saveSopWeeklyTemplate,
  type SopWeeklyTemplate,
  type WeekTargetSpec,
} from './utils/sopTemplate';

import {
  applyAntiSpyToDocument,
  loadAntiSpySettings,
  saveAntiSpySettings,
  type AntiSpySettings,
} from './utils/antiSpy';

import { AgendaAiModal } from './components/AgendaAiModal';
import { AgendaToolbar } from './components/AgendaToolbar';
import { AiSettingsModal, type AiSettingsInitialTab } from './components/AiSettingsModal';
import {
  AntiSpyHeaderControl,
  CamouflageScreen,
  ReadingSpotlightOverlay,
} from './components/AntiSpyControls';
import { AuthGate, AuthLoadingScreen } from './components/AuthGate';
import { BotMatrixView } from './components/BotMatrixView';
import { CoachAgentModal } from './components/CoachAgentPanel';
import { DaySynthesisModal } from './components/DaySynthesisModal';
import { buildCoachSnapshot, type CoachSuggestedView } from './utils/coachAgent';
import { DiaryView } from './components/DiaryView';
import { DualBoardView } from './components/DualBoardView';
import { ExitSaveModal } from './components/ExitSaveModal';
import { SyncConflictModal } from './components/SyncConflictModal';
import {
  INITIAL_EXIT_SAVE_STATE,
  shouldWarnOnPageUnload,
  type ExitSaveState,
} from './utils/exitSave';
import {
  broadcastAutosaveMessage,
  buildSyncConflictRecord,
  detectSnapshotOverlapConflict,
  evaluateScheduledAutosaveSlot,
  getDeviceLabel,
  getOrCreateDeviceId,
  loadLastScheduledAutosaveInfo,
  saveDeviceLabel,
  saveLastScheduledAutosaveInfo,
  stripNestedConflictFromSnapshot,
  subscribeToAutosaveBroadcast,
} from './utils/scheduledAutosave';
import {
  GoogleCalendarModal,
  type GoogleCalendarModalTab,
  type GoogleCalendarPrefillSlot,
} from './components/GoogleCalendarModal';
import { WeeklyCalendarSyncPrompt } from './components/WeeklyCalendarSyncPrompt';
import { GoogleCalendarApiError } from './utils/googleCalendar';
import {
  computeWeeklySyncDueState,
  executeWeeklyCalendarSyncBatch,
  getDefaultWeeklyCalendarSyncConfig,
  loadWeeklyCalendarSyncConfig,
  mergeWeeklyCalendarSyncConfigs,
  prepareWeeklyCalendarSyncBatch,
  saveWeeklyCalendarSyncConfig,
  type WeeklySyncPreparedBatch,
} from './utils/googleCalendarWeeklySync';
import {
  diffChangedScheduleSlots,
  executeDailyCalendarSync,
  getDefaultDailyCalendarSyncConfig,
  loadDailyCalendarSyncConfig,
  loadRemovedGcalSlotKeys,
  mergeDailyCalendarSyncConfigs,
  saveDailyCalendarSyncConfig,
  saveRemovedGcalSlotKeys,
} from './utils/googleCalendarDailySync';
import {
  createInternalSaveEngine,
  type InternalSaveEngine,
  type InternalSaveMetrics,
} from './utils/internalSaveEngine';
import {
  applyAutoFillProposalToSchedules,
  detectProactiveWeekAutoFillSuggestions,
  type BatchAutoFillProposal,
} from './utils/blockAutoFill';
import {
  applyHabitDropToDayBlock,
  applyHabitDropToHourCell,
  extractDraggedHabitFromTransfer,
  removeHabitFromHourCell,
  type DraggedHabitPayload,
} from './utils/habitBag';
import { DayBlocksPanel } from './components/DayBlocksPanel';
import { HabitBagDrawer } from './components/HabitBagDrawer';
import {
  BLOCK_NOTE_META,
  addReminderCategory,
  applyBlockAsPending,
  applyBlockAsTask,
  applyBlockAsWeeklyReminder,
  buildWeeklyReminderNotificationRule,
  clearWeeklyReminderFromWeek,
  getReminderCatalog,
  removeReminderCategory,
} from './utils/blockReminders';
import { HourCommandCenter } from './components/HourCommandCenter';
import { InteractiveCompass } from './components/InteractiveCompass';
import {
  CloseCycleModal,
  DayMiniReportModal,
  RadarPanel,
  RangeStartModal,
  SundayWizardModal,
} from './components/Modals';
import { MobileSideDrawers } from './components/MobileSideDrawers';
import { MorningReadView } from './components/MorningReadView';
import { NewsTicker } from './components/NewsTicker';
import { NotificationCenterModal } from './components/NotificationCenterModal';
import {
  OfflineIndicator,
  PWAInstallButton,
} from './components/PWAInstallBanner';
import { SopTemplateModal } from './components/SopTemplateModal';
import { ToolsView } from './components/ToolsView';
import {
  appendNotificationHistory,
  buildNotificationLiveContext,
  clearNotificationHistory,
  computeDueNotifications,
  dispatchSystemNotification,
  expandNotificationTemplate,
  getBrowserNotificationPermission,
  loadFiredNotificationLog,
  loadNotificationHistory,
  loadSnoozedNotifications,
  requestBrowserNotificationPermission,
  saveFiredNotificationLog,
  saveSnoozedNotifications,
  type BrowserNotificationPermission,
  type NotificationHistoryItem,
  type SnoozedNotificationItem,
} from './utils/notifications';

function buildDefaultUiState(now: Date = new Date()): UiState {
  const info = mapearDateObjACalendarioSOP(now, now.getFullYear());
  return {
    mainTab: 'agenda',
    navSubView: 'semana',
    mobileDrill: 'days',
    agendaViewMode: 'bloquesDia',
    quickMarkMode: false,
    modoBase24h: 'asignadas',
    autoSyncHoy: true,
    selectedBlockId: 'manana',
    selectedPeriodo: info.periodoId,
    selectedYear: info.anio,
    selectedSemester: Math.floor(info.mesIdx / 6) + 1,
    selectedTrimester: Math.floor(info.mesIdx / 3) + 1,
    selectedMonthIdx: info.mesIdx,
    selectedWeekNum: info.semanaNum,
    selectedDia: info.diaNombre,
    selectedHora: 6,
    botMatrixTab: 'enfoques',
    toolsSubTab: 'pinceles',
    diasReplica: [],
  };
}

export default function App() {
  const [hydrated, setHydrated] = useState(false);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [saveNotice, setSaveNotice] = useState<{
    text: string;
    tone: 'cloud' | 'local' | 'warn';
  } | null>(null);
  const saveNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [exitSavingNow, setIsSavingNow] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const justSavedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [lastSavedLabel, setLastSavedLabel] = useState<string | null>(null);
  const [writeQuota, setWriteQuota] = useState<FirestoreWriteQuotaEstimate>(() =>
    getFirestoreWriteQuotaEstimate()
  );

  const showToast = useCallback((msg: string) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast(msg);
    toastTimerRef.current = setTimeout(() => setToast(null), 3400);
  }, []);

  const showSaveNotice = useCallback(
    (text: string, tone: 'cloud' | 'local' | 'warn' = 'cloud') => {
      if (saveNoticeTimerRef.current) clearTimeout(saveNoticeTimerRef.current);
      setSaveNotice({ text, tone });
      saveNoticeTimerRef.current = setTimeout(() => setSaveNotice(null), 2800);
    },
    []
  );

  const triggerJustSaved = useCallback(() => {
    const nowLabel = new Date().toLocaleTimeString('es-CO', {
      hour: '2-digit',
      minute: '2-digit',
    });
    setLastSavedLabel(nowLabel);
    setHasUnsavedChanges(false);
    setJustSaved(true);
    if (justSavedTimerRef.current) clearTimeout(justSavedTimerRef.current);
    justSavedTimerRef.current = setTimeout(() => setJustSaved(false), 2200);
  }, []);

  useEffect(() => {
    const unsub = subscribeToWriteQuota(() => {
      setWriteQuota(getFirestoreWriteQuotaEstimate());
    });
    return () => {
      unsub();
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (saveNoticeTimerRef.current) clearTimeout(saveNoticeTimerRef.current);
      if (justSavedTimerRef.current) clearTimeout(justSavedTimerRef.current);
    };
  }, []);

  // Estados principales
  const [cicloConfig, setCicloConfig] = useState<CicloConfig | null>(null);
  const [setupYearInput, setSetupYearInput] = useState<number>(new Date().getFullYear());
  const [uiState, setUiState] = useState<UiState>(() => buildDefaultUiState());

  const [categorias, setCategorias] = useState<Record<string, Categoria>>(CANONES_PRECONFIGURADOS);
  const [bloquesDia, setBloquesDia] = useState<BloqueDia[]>(DEFAULT_BLOQUES_DIA);
  const [historialBloques, setHistorialBloques] = useState<HistorialBloque[]>([]);
  const [enfoquesMatrix, setEnfoquesMatrix] = useState<EnfoquesMatrix>({
    periodo: {},
    anio: {},
    semestre: {},
    trimestre: {},
    mes: {},
    semana: {},
    dia: {},
  });
  const [catalogoCHR, setCatalogoCHR] = useState<CHRItem[]>(COSTUMBRES_HABITOS_RUTINAS_DEFAULT);
  const [dailyObjectives, setDailyObjectives] = useState<DailyObjective[]>(OBJETIVOS_DIARIOS_DEFAULT);
  const [dailyObjectiveMarks, setDailyObjectiveMarks] = useState<DailyObjectiveMarks>({});
  const [schedulesByDate, setSchedulesByDate] = useState<SchedulesByDate>({});
  const [minutesByDateHour, setMinutesByDateHour] = useState<MinutesByDateHour>({});
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [tasks10d, setTasks10d] = useState<RangeTaskItem[]>([]);
  const [tasks15d, setTasks15d] = useState<RangeTaskItem[]>([]);
  const [customRanges, setCustomRanges] = useState<RangeTaskItem[]>([]);
  const [rangosCustomSpaces, setRangosCustomSpaces] = useState<CustomRangeSpace[]>(RANGOS_SPACES_DEFAULT);
  const [categoriasRangoLibre, setCategoriasRangoLibre] = useState<string[]>(CATEGORIAS_RANGO_LIBRE_DEFAULT);
  const [categorias10d, setCategorias10d] = useState<string[]>(CATEGORIAS_10D_DEFAULT);
  const [categorias15d, setCategorias15d] = useState<string[]>(CATEGORIAS_15D_DEFAULT);
  const [calendarMarkers, setCalendarMarkers] = useState<CalendarMarker[]>(MARCADORES_DEFAULT);
  const [newsConfig, setNewsConfig] = useState<NewsConfig>(NEWS_CONFIG_DEFAULT);
  const [diarioMatrix, setDiarioMatrix] = useState<DiarioMatrix>(DIARIO_MATRIX_DEFAULT);
  const [diaryEntries, setDiaryEntries] = useState<DiaryEntry[]>([]);
  const [dailyClusters, setDailyClusters] = useState<DailyClusters>({});
  const [driveBridgeCfg, setDriveBridgeCfg] = useState<DriveBridgeConfig>(DRIVE_BRIDGE_DEFAULT);
  const [finanzas, setFinanzas] = useState<FinanzasData>(FINANZAS_DEFAULT);
  const [ingresos, setIngresos] = useState<IngresoItem[]>([]);
  const [notificationsConfig, setNotificationsConfig] = useState<NotificationsConfig>(
    NOTIFICATIONS_CONFIG_DEFAULT
  );

  // Estados de overlays y UI transitoria
  const [newsIdx, setNewsIdx] = useState(0);
  const [newsRep, setNewsRep] = useState(1);
  const [tickerCycleKey, setTickerCycleKey] = useState(0);
  const [clusterTargetIso, setClusterTargetIso] = useState('');
  const [synthesisTargetIso, setSynthesisTargetIso] = useState<string | null>(null);
  const ultimoSyncIsoRef = useRef('');
  const [showTomorrowPopup, setShowTomorrowPopup] = useState(false);
  const [tomorrowPopupExpanded, setTomorrowPopupExpanded] = useState(false);
  const [showRadarPanel, setShowRadarPanel] = useState(false);
  const [showNotificationsModal, setShowNotificationsModal] = useState(false);
  const [notificationPermission, setNotificationPermission] =
    useState<BrowserNotificationPermission>(() => getBrowserNotificationPermission());
  const [snoozedNotifications, setSnoozedNotifications] = useState<SnoozedNotificationItem[]>(() =>
    loadSnoozedNotifications()
  );
  const [notificationHistory, setNotificationHistory] = useState<NotificationHistoryItem[]>(() =>
    loadNotificationHistory()
  );
  const [showAgendaAiModal, setShowAgendaAiModal] = useState(false);
  const [showCoachAgentModal, setShowCoachAgentModal] = useState(false);
  const [showAiSettingsModal, setShowAiSettingsModal] = useState(false);
  const [showSopTemplateModal, setShowSopTemplateModal] = useState(false);
  const [sopTemplateInitialMode, setSopTemplateInitialMode] = useState<'editor' | 'copyCurrentWeek'>('editor');
  const [showGoogleCalendarModal, setShowGoogleCalendarModal] = useState(false);
  const [gcalInitialTab, setGcalInitialTab] = useState<GoogleCalendarModalTab>('sync');
  const [gcalPrefillSlot, setGcalPrefillSlot] = useState<GoogleCalendarPrefillSlot | null>(null);
  const [gcalAccessToken, setGcalAccessToken] = useState<string | null>(() =>
    getGoogleCalendarAccessToken()
  );
  const [gcalConnecting, setGcalConnecting] = useState(false);
  const [gcalConnectError, setGcalConnectError] = useState<string | null>(null);
  const [weeklyCalendarSync, setWeeklyCalendarSync] = useState<WeeklyCalendarSyncConfig>(() =>
    loadWeeklyCalendarSyncConfig(null)
  );
  const [weeklySyncClockMs, setWeeklySyncClockMs] = useState<number>(() => Date.now());
  const [weeklySyncPreparing, setWeeklySyncPreparing] = useState(false);
  const [weeklySyncExecuting, setWeeklySyncExecuting] = useState(false);
  const [weeklySyncPreparedBatch, setWeeklySyncPreparedBatch] =
    useState<WeeklySyncPreparedBatch | null>(null);
  const [weeklySyncConfirmOpen, setWeeklySyncConfirmOpen] = useState(false);
  const [weeklySyncError, setWeeklySyncError] = useState<string | null>(null);
  const weeklySyncPreparedKeyRef = useRef<string>('');
  const weeklySyncAutoOpenAfterConnectRef = useRef<boolean>(false);
  const [dailyCalendarSync, setDailyCalendarSync] = useState<DailyCalendarSyncConfig>(() =>
    loadDailyCalendarSyncConfig(null)
  );
  const [dailySyncBusy, setDailySyncBusy] = useState(false);
  const dailySyncInFlightRef = useRef<boolean>(false);
  const prevSchedulesForGcalRef = useRef<SchedulesByDate | null>(null);
  const dirtyGcalSlotsRef = useRef<Set<string>>(new Set());
  const removedGcalSlotsRef = useRef<Set<string>>(loadRemovedGcalSlotKeys(null));
  const [dirtyGcalRevision, setDirtyGcalRevision] = useState(0);
  const [habitBagOpen, setHabitBagOpen] = useState(false);
  const [activeTouchHabit, setActiveTouchHabit] = useState<DraggedHabitPayload | null>(null);
  const [isDraggingHabit, setIsDraggingHabit] = useState(false);
  const [dismissedAutoFillIds, setDismissedAutoFillIds] = useState<Set<string>>(() => new Set());
  const [internalSaveMetrics, setInternalSaveMetrics] = useState<InternalSaveMetrics>({
    phase: 'idle',
    lastInternalSaveAt: null,
    lastDurationMs: 0,
    fastSavesCount: 0,
    pendingRemoteSync: false,
    lastContentKey: null,
    errorMessage: null,
  });
  const isSavingNow = exitSavingNow || internalSaveMetrics.phase === 'saving_internal';
  const [sopWeeklyTemplate, setSopWeeklyTemplate] = useState<SopWeeklyTemplate>(() =>
    loadSopWeeklyTemplate(null)
  );
  const [aiSettingsInitialTab, setAiSettingsInitialTab] = useState<AiSettingsInitialTab>('conexion');
  const [geminiConfig, setGeminiConfig] = useState<GeminiSessionConfig>(() => loadGeminiSessionConfig());
  const [aiPermission, setAiPermission] = useState<AiPermissionResult>({
    allowed: false,
    isAdmin: false,
    reason: 'not_signed_in',
  });
  const [aiPermissionLoading, setAiPermissionLoading] = useState(false);
  const [aiPermissionRev, setAiPermissionRev] = useState(0);
  const [showSundayWizard, setShowSundayWizard] = useState(false);
  const [sundayStep, setSundayStep] = useState(1);
  const [showCierre, setShowCierre] = useState(false);
  const [miniInformeDia, setMiniInformeDia] = useState<DiaNombre | null>(null);
  const [pendingRangeModal, setPendingRangeModal] = useState<PendingRangeDraft | null>(null);
  const [isPaintingCompliance, setIsPaintingCompliance] = useState(false);
  const [planBrushActive, setPlanBrushActive] = useState(false);
  const [activeBrushTool, setActiveBrushTool] = useState<
    { kind: 'category'; catKey: string } | { kind: 'eraser' } | { kind: 'markX' }
  >({ kind: 'category', catKey: '⚡ Productividad' });
  const [brushActivityText, setBrushActivityText] = useState('');
  const paintTargetRef = useRef<'Cumplido' | 'Pendiente'>('Cumplido');
  const [layoutMode, setLayoutMode] = useState<'auto' | 'pc' | 'mobile'>('auto');
  const [isNarrowViewport, setIsNarrowViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 767px)').matches : false
  );
  const [realTodayIso, setRealTodayIso] = useState<string>(() => formatIsoDate(new Date()));
  const [antiSpy, setAntiSpy] = useState<AntiSpySettings>(() => loadAntiSpySettings());
  const [camouflageActive, setCamouflageActive] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 767px)');
    const sync = () => setIsNarrowViewport(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const isMobileViewActive =
    layoutMode === 'mobile' || (layoutMode === 'auto' && isNarrowViewport);

  const updateAntiSpy = useCallback((patch: Partial<AntiSpySettings>) => {
    setAntiSpy((prev) => {
      const next = { ...prev, ...patch };
      saveAntiSpySettings(next);
      return next;
    });
  }, []);

  useEffect(() => {
    applyAntiSpyToDocument(antiSpy, camouflageActive);
  }, [antiSpy, camouflageActive]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setCamouflageActive((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!antiSpy.enabled || !antiSpy.autoCamouflageOnBlur) return;
    const onHide = () => {
      if (document.hidden) setCamouflageActive(true);
    };
    const onWindowBlur = () => setCamouflageActive(true);
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, [antiSpy.enabled, antiSpy.autoCamouflageOnBlur]);

  // Firebase Auth + Perfil único en la nube por cuenta de Google
  const [authReady, setAuthReady] = useState(false);
  const [resolvingRedirect, setResolvingRedirect] = useState<boolean>(() => hasPendingRedirectAuth());
  const [cloudUser, setCloudUser] = useState<CloudUser | null>(null);
  const cloudUserRef = useRef<CloudUser | null>(null);
  const [cloudProfile, setCloudProfile] = useState<CloudProfile | null>(null);
  const [cloudHydrated, setCloudHydrated] = useState(false);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<string>('Modo local (navegador)');
  const [cloudAuthBusy, setCloudAuthBusy] = useState(false);
  const [authStepLabel, setAuthStepLabel] = useState<string>('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSuggestRedirect, setAuthSuggestRedirect] = useState(false);
  const [hasLocalBrowserData, setHasLocalBrowserData] = useState(false);
  const [guestMode, setGuestMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const isAutostart = new URLSearchParams(window.location.search).get('autostart') === '1';
    return isAutostart || getSavedAuthPreference() === 'local';
  });

  const updateUi = useCallback((patch: Partial<UiState>) => {
    setUiState((prev) => ({ ...prev, ...patch }));
  }, []);

  // Verifica en Firestore si la cuenta autenticada tiene permiso para usar la IA
  useEffect(() => {
    let active = true;
    setAiPermissionLoading(true);
    void checkAiAccountPermission(cloudUser).then((result) => {
      if (!active) return;
      setAiPermission(result);
      setAiPermissionLoading(false);
    });
    return () => {
      active = false;
    };
  }, [cloudUser, aiPermissionRev]);

  // Carga la plantilla semanal 7×24 personalizada y las configuraciones de sincronización con Google Calendar del usuario activo
  useEffect(() => {
    const uid = cloudUser?.uid || null;
    setSopWeeklyTemplate(loadSopWeeklyTemplate(uid));
    setWeeklyCalendarSync(loadWeeklyCalendarSyncConfig(uid));
    setDailyCalendarSync(loadDailyCalendarSyncConfig(uid));
    removedGcalSlotsRef.current = loadRemovedGcalSlotKeys(uid);
    dirtyGcalSlotsRef.current.clear();
    weeklySyncPreparedKeyRef.current = '';
    setWeeklySyncPreparedBatch(null);
    setWeeklySyncConfirmOpen(false);
  }, [cloudUser?.uid]);

  const handleUpdateWeeklyCalendarSync = useCallback(
    (next: WeeklyCalendarSyncConfig) => {
      const stamped: WeeklyCalendarSyncConfig = {
        ...next,
        updatedAt: new Date().toISOString(),
      };
      setWeeklyCalendarSync(stamped);
      saveWeeklyCalendarSyncConfig(cloudUser?.uid || null, stamped);
      weeklySyncPreparedKeyRef.current = '';
      setWeeklySyncPreparedBatch(null);
      setWeeklySyncError(null);
    },
    [cloudUser?.uid]
  );

  const handleUpdateDailyCalendarSync = useCallback(
    (next: DailyCalendarSyncConfig) => {
      const stamped: DailyCalendarSyncConfig = {
        ...next,
        updatedAt: new Date().toISOString(),
      };
      setDailyCalendarSync(stamped);
      saveDailyCalendarSyncConfig(cloudUser?.uid || null, stamped);
    },
    [cloudUser?.uid]
  );

  const aplicarSnapshot = useCallback((d: Partial<SopSnapshot>) => {
    if (d.cicloConfig !== undefined) setCicloConfig(d.cicloConfig);
    if (d.categorias) setCategorias(d.categorias);
    if (d.bloquesDia) setBloquesDia(d.bloquesDia);
    if (d.historialBloques) setHistorialBloques(d.historialBloques);
    if (d.enfoquesMatrix) setEnfoquesMatrix(d.enfoquesMatrix);
    if (d.catalogoCHR) setCatalogoCHR(d.catalogoCHR);
    if (d.dailyObjectives) setDailyObjectives(d.dailyObjectives);
    if (d.dailyObjectiveMarks) setDailyObjectiveMarks(d.dailyObjectiveMarks);
    if (d.schedulesByDate) {
      prevSchedulesForGcalRef.current = d.schedulesByDate;
      setSchedulesByDate(d.schedulesByDate);
    }
    if (d.minutesByDateHour) setMinutesByDateHour(d.minutesByDateHour);
    if (d.tasks) setTasks(d.tasks);
    if (d.tasks10d) setTasks10d(d.tasks10d);
    if (d.tasks15d) setTasks15d(d.tasks15d);
    if (d.customRanges) setCustomRanges(d.customRanges);
    if (d.rangosCustomSpaces) setRangosCustomSpaces(d.rangosCustomSpaces);
    if (d.categoriasRangoLibre) setCategoriasRangoLibre(d.categoriasRangoLibre);
    if (d.categorias10d) setCategorias10d(d.categorias10d);
    if (d.categorias15d) setCategorias15d(d.categorias15d);
    if (d.calendarMarkers) setCalendarMarkers(d.calendarMarkers);
    if (d.newsConfig) setNewsConfig(d.newsConfig);
    if (d.diarioMatrix) setDiarioMatrix(d.diarioMatrix);
    if (d.diaryEntries) setDiaryEntries(d.diaryEntries);
    if (d.dailyClusters) setDailyClusters(d.dailyClusters);
    if (d.driveBridgeCfg) setDriveBridgeCfg(d.driveBridgeCfg);
    if (d.finanzas) setFinanzas(d.finanzas);
    if (d.ingresos) setIngresos(d.ingresos);
    if (d.notificationsConfig) setNotificationsConfig(d.notificationsConfig);
    if (d.weeklyCalendarSync) {
      const uid = cloudUserRef.current?.uid || null;
      const merged = mergeWeeklyCalendarSyncConfigs(
        loadWeeklyCalendarSyncConfig(uid),
        d.weeklyCalendarSync
      );
      setWeeklyCalendarSync(merged);
      saveWeeklyCalendarSyncConfig(uid, merged);
    }
    if (d.dailyCalendarSync) {
      const uid = cloudUserRef.current?.uid || null;
      const mergedDaily = mergeDailyCalendarSyncConfigs(
        loadDailyCalendarSyncConfig(uid),
        d.dailyCalendarSync
      );
      setDailyCalendarSync(mergedDaily);
      saveDailyCalendarSyncConfig(uid, mergedDaily);
    }
  }, []);

  const resetEstadoEnMemoria = useCallback(() => {
    ultimoSyncIsoRef.current = '';
    setClusterTargetIso('');
    setCicloConfig(null);
    setUiState(buildDefaultUiState());
    setCategorias(CANONES_PRECONFIGURADOS);
    setBloquesDia(DEFAULT_BLOQUES_DIA);
    setHistorialBloques([]);
    setEnfoquesMatrix({
      periodo: {},
      anio: {},
      semestre: {},
      trimestre: {},
      mes: {},
      semana: {},
      dia: {},
    });
    setCatalogoCHR(COSTUMBRES_HABITOS_RUTINAS_DEFAULT);
    setDailyObjectives(OBJETIVOS_DIARIOS_DEFAULT);
    setDailyObjectiveMarks({});
    prevSchedulesForGcalRef.current = {};
    dirtyGcalSlotsRef.current.clear();
    removedGcalSlotsRef.current.clear();
    setSchedulesByDate({});
    setMinutesByDateHour({});
    setTasks([]);
    setTasks10d([]);
    setTasks15d([]);
    setCustomRanges([]);
    setRangosCustomSpaces(RANGOS_SPACES_DEFAULT);
    setCategoriasRangoLibre(CATEGORIAS_RANGO_LIBRE_DEFAULT);
    setCategorias10d(CATEGORIAS_10D_DEFAULT);
    setCategorias15d(CATEGORIAS_15D_DEFAULT);
    setCalendarMarkers(MARCADORES_DEFAULT);
    setNewsConfig(NEWS_CONFIG_DEFAULT);
    setDiarioMatrix(DIARIO_MATRIX_DEFAULT);
    setDiaryEntries([]);
    setDailyClusters({});
    setDriveBridgeCfg(DRIVE_BRIDGE_DEFAULT);
    setFinanzas(FINANZAS_DEFAULT);
    setIngresos([]);
    setNotificationsConfig(NOTIFICATIONS_CONFIG_DEFAULT);
    setWeeklyCalendarSync(getDefaultWeeklyCalendarSyncConfig());
    setDailyCalendarSync(getDefaultDailyCalendarSyncConfig());
    setActiveTouchHabit(null);
    setHabitBagOpen(false);
    weeklySyncPreparedKeyRef.current = '';
    setWeeklySyncPreparedBatch(null);
    setWeeklySyncConfirmOpen(false);
  }, []);

  // 1. Suscripción a Firebase Auth + resolución de regreso tras redirect en la misma pestaña
  useEffect(() => {
    let active = true;
    resolvePendingRedirectAuth()
      .then((res) => {
        if (!active || !res) return;
        if (res.ok && res.user) {
          setAuthError(null);
          setAuthSuggestRedirect(false);
          setGuestMode(false);
          setCloudUser((prev) => (prev?.uid === res.user!.uid ? prev : res.user!));
          showToast(`Sesión verificada: ${res.user.displayName || res.user.email || 'Google'}`);
        } else if (!res.ok && res.error) {
          setAuthError(res.error);
          setAuthSuggestRedirect(Boolean(res.suggestRedirect));
        }
      })
      .finally(() => {
        if (active) setResolvingRedirect(false);
      });

    const unsub = subscribeToCloudAuth((user, ready) => {
      if (!active) return;
      cloudUserRef.current = user;
      setCloudUser((prev) => {
        if (prev?.uid === user?.uid && prev?.email === user?.email) return prev;
        return user;
      });
      setAuthReady(ready);
      if (!user) {
        setCloudProfile(null);
        setCloudHydrated(false);
        setCloudSyncStatus('Modo local (navegador)');
      } else {
        setCloudAuthBusy(false);
        setAuthStepLabel('');
        setAuthError(null);
        setAuthSuggestRedirect(false);
        setGuestMode(false);
        setSavedAuthPreference(null);
        setCloudSyncStatus('Verificando cuenta y cargando datos…');
      }
    });

    return () => {
      active = false;
      unsub();
    };
  }, [showToast]);

  // Detectar si existen datos guardados localmente en este navegador para avisar en la pantalla de acceso
  useEffect(() => {
    if (cloudUser) return;
    let active = true;
    loadPersistedSnapshot(null).then((res) => {
      if (!active) return;
      setHasLocalBrowserData(Boolean(res.data?.cicloConfig));
    });
    return () => {
      active = false;
    };
  }, [cloudUser, guestMode, cicloConfig]);

  // Métodos centralizados de autenticación con Google (SÍNCRONO antes de cualquier await) y acceso local
  const handleGoogleSignIn = useCallback(
    (method?: GoogleAuthMethod) => {
      if (cloudAuthBusy) return;
      const resolvedMethod = method ?? getRecommendedGoogleAuthMethod();

      // CRÍTICO: llamar a signInCloudWithGoogle en la primera línea síncrona del clic
      // para preservar la activación de usuario del navegador y evitar bloqueos de ventana emergente.
      const signInRequest = signInCloudWithGoogle(resolvedMethod);

      setAuthError(null);
      setAuthSuggestRedirect(false);
      setCloudAuthBusy(true);
      setAuthStepLabel(
        resolvedMethod === 'redirect'
          ? 'Redirigiendo a Google en esta misma pestaña…'
          : 'Esperando confirmación en la ventana de Google…'
      );

      void signInRequest.then((res) => {
        if (res.redirecting) {
          return;
        }
        setCloudAuthBusy(false);
        setAuthStepLabel('');
        // Si onAuthStateChanged ya confirmó la sesión antes de que cerrara la ventana, no mostramos error tardío
        if (cloudUserRef.current && (!res.ok || !res.user)) {
          return;
        }
        if (!res.ok || !res.user) {
          const msg = res.error || 'No se pudo iniciar sesión con Google.';
          setAuthError(msg);
          setAuthSuggestRedirect(Boolean(res.suggestRedirect));
          if (guestMode || cicloConfig) showToast(msg);
          return;
        }
        cloudUserRef.current = res.user;
        setGuestMode(false);
        setCloudUser((prev) => (prev?.uid === res.user!.uid ? prev : res.user!));
        showToast(`Sesión verificada: ${res.user.displayName || res.user.email || 'Google'}`);
      });
    },
    [cloudAuthBusy, guestMode, cicloConfig, showToast]
  );

  // Suscripción al token en memoria de Google Workspace (Calendar + Tasks, nunca se guarda en localStorage)
  useEffect(() => {
    return subscribeToGoogleCalendarToken((token) => {
      setGcalAccessToken(token);
    });
  }, []);

  // Registrar evento inicial app_abierta en Google Analytics de Firebase al cargar la página
  useEffect(() => {
    trackAnalyticsEvent('app_abierta', { origen: 'Tetascomoplanes' });
  }, []);

  const handleConnectGoogleCalendar = useCallback(() => {
    if (gcalConnecting) return;
    // CRÍTICO: llamar a connectGoogleCalendarPopup en la primera línea síncrona del clic
    const req = connectGoogleCalendarPopup();
    setGcalConnectError(null);
    setGcalConnecting(true);

    void req.then((res) => {
      setGcalConnecting(false);
      if (!res.ok || !res.accessToken) {
        const msg = res.error || 'No se pudo conectar Google Calendar.';
        setGcalConnectError(msg);
        showToast(msg);
        return;
      }
      setGcalAccessToken(res.accessToken);
      if (res.user && !cloudUserRef.current) {
        cloudUserRef.current = res.user;
        setGuestMode(false);
        setCloudUser(res.user);
      }
      showToast('Google Calendar conectado');
    });
  }, [gcalConnecting, showToast]);

  const handleCancelAuth = useCallback(() => {
    cancelInFlightGoogleSignIn();
    setCloudAuthBusy(false);
    setAuthStepLabel('');
    setAuthError(null);
    setAuthSuggestRedirect(false);
  }, []);

  const handleContinueLocal = useCallback(() => {
    cancelInFlightGoogleSignIn();
    setCloudAuthBusy(false);
    setAuthStepLabel('');
    setAuthError(null);
    setAuthSuggestRedirect(false);
    setSavedAuthPreference('local');
    setGuestMode(true);
  }, []);

  const handleSignOut = useCallback(async () => {
    await signOutCloud();
    setCloudUser(null);
    setCloudProfile(null);
    setCloudHydrated(false);
    setCloudAuthBusy(false);
    setAuthStepLabel('');
    setGuestMode(false);
    setAuthError(null);
    setAuthSuggestRedirect(false);
    resetEstadoEnMemoria();
    showToast('Sesión cerrada. Elige una cuenta o continúa en el navegador.');
  }, [resetEstadoEnMemoria, showToast]);

  // 2. Hidratación aislada por cuenta (UID de Google o modo local/navegador)
  useEffect(() => {
    if (!authReady || resolvingRedirect) return;
    if (isFirebaseConfigured() && !cloudUser && !guestMode) {
      setHydrated(true);
      return;
    }

    let active = true;
    const uidScope = cloudUser?.uid || null;
    setHydrated(false);
    setCloudHydrated(false);
    resetEstadoEnMemoria();

    (async () => {
      try {
        const [persisted, savedUi] = await Promise.all([
          loadPersistedSnapshot(uidScope),
          loadPersistedUiState(uidScope),
        ]);
        if (!active) return;

        if (persisted.error) setStorageError(persisted.error);
        if (savedUi) {
          const livePos = buildCurrentCalendarPosition(
            new Date(),
            persisted.data?.cicloConfig?.anioBase || new Date().getFullYear()
          );
          setUiState((prev) => ({
            ...prev,
            ...savedUi,
            autoSyncHoy: true,
            selectedPeriodo: livePos.selectedPeriodo,
            selectedYear: livePos.selectedYear,
            selectedSemester: livePos.selectedSemester,
            selectedTrimester: livePos.selectedTrimester,
            selectedMonthIdx: livePos.selectedMonthIdx,
            selectedWeekNum: livePos.selectedWeekNum,
            selectedDia: livePos.selectedDia,
          }));
        }

        const hasUidLocalCiclo = Boolean(persisted.data?.cicloConfig);
        if (persisted.data) {
          aplicarSnapshot(persisted.data);
          if (persisted.migratedFromLocalStorage) {
            showToast('Datos migrados de localStorage a IndexedDB (formato ISO)');
          }
        }
        const localPersistedKey =
          hasUidLocalCiclo && persisted.data
            ? computeSnapshotContentKey(persisted.data as SopSnapshot)
            : '';

        if (cloudUser) {
          setCloudSyncStatus('Verificando perfil y cargando datos desde la nube…');
          try {
            const [res, guestBrowser] = await Promise.all([
              loadSnapshotFromFirestore(cloudUser),
              hasUidLocalCiclo ? Promise.resolve(null) : loadPersistedSnapshot(null),
            ]);
            if (!active) return;
            if (res.profile) {
              setCloudProfile(res.profile);
              setSetupYearInput(res.profile.anioBase);
            }

            const validatedCloud =
              res.ok && res.raw ? validarSnapshotImportado(res.raw) : { ok: false as const, error: '' };
            const hasValidCloudSnapshot = Boolean(validatedCloud.ok && validatedCloud.data.cicloConfig);
            const hasGuestLocalCiclo = Boolean(guestBrowser?.data?.cicloConfig);

            const decision = selectHydrationSource({
              hasValidCloudSnapshot,
              hasUidLocalCiclo,
              hasGuestLocalCiclo,
            });

            if (decision.source === 'cloud' && validatedCloud.ok) {
              const cloudData = validatedCloud.data;
              const cloudKey = computeSnapshotContentKey(cloudData as SopSnapshot);
              markSnapshotSyncedInCloud(cloudUser.uid, cloudData);

              // 1. Si la nube ya trae un conflicto pendiente de decisión, se muestra al abrir este dispositivo
              if (cloudData.syncConflict) {
                aplicarSnapshot(cloudData);
                baseContentKeyRef.current = cloudKey;
                setPendingSyncConflict(cloudData.syncConflict);
                void savePersistedSnapshot(cloudData as SopSnapshot, cloudUser.uid);
                setCloudSyncStatus('Conflicto detectado · elige qué versión conservar');
              } else if (persisted.data?.syncConflict) {
                // 2. Si este navegador tenía un conflicto local sin resolver
                aplicarSnapshot(cloudData);
                baseContentKeyRef.current = cloudKey;
                setPendingSyncConflict(persisted.data.syncConflict);
                setCloudSyncStatus('Conflicto local pendiente de decisión');
              } else if (
                hasUidLocalCiclo &&
                persisted.data &&
                localPersistedKey &&
                localPersistedKey !== cloudKey &&
                persisted.data.syncMeta?.deviceId === deviceIdRef.current &&
                cloudData.syncMeta?.deviceId &&
                cloudData.syncMeta.deviceId !== deviceIdRef.current &&
                persisted.data.syncMeta?.savedAt &&
                (!cloudData.syncMeta?.savedAt ||
                  new Date(persisted.data.syncMeta.savedAt).getTime() >
                    new Date(cloudData.syncMeta.savedAt).getTime())
              ) {
                // 3. Ambos dispositivos guardaron versiones diferentes sin sincronizar antes
                const overlapConflict = buildSyncConflictRecord({
                  slotLabel: 'Sincronización entre dispositivos',
                  existingSnapshot: cloudData as SopSnapshot,
                  existingContentKey: cloudKey,
                  existingMeta: cloudData.syncMeta || null,
                  incomingSnapshot: persisted.data as SopSnapshot,
                  incomingContentKey: localPersistedKey,
                  incomingMeta: persisted.data.syncMeta || null,
                });
                aplicarSnapshot(cloudData);
                baseContentKeyRef.current = cloudKey;
                setPendingSyncConflict(overlapConflict);
                setCloudSyncStatus('Datos sobrepuestos detectados · elige qué versión conservar');
              } else {
                aplicarSnapshot(cloudData);
                baseContentKeyRef.current = cloudKey;
                setPendingSyncConflict(null);
                void savePersistedSnapshot(cloudData as SopSnapshot, cloudUser.uid);
                setCloudSyncStatus('Perfil sincronizado en la nube');
                showToast(`Datos cargados: ${res.profile?.displayName || cloudUser.email || 'Google'}`);
              }
            } else if (decision.source === 'uid_local') {
              baseContentKeyRef.current = localPersistedKey || null;
              if (persisted.data?.syncConflict) {
                setPendingSyncConflict(persisted.data.syncConflict);
              }
              setCloudSyncStatus(
                res.quotaExceeded
                  ? res.error || 'Cuota diaria de Firestore alcanzada · respaldo local activo'
                  : 'Cuenta verificada · respaldo local cargado (guarda manual o al cerrar)'
              );
            } else if (decision.source === 'migrate_guest_local' && guestBrowser?.data) {
              const guestKey = computeSnapshotContentKey(guestBrowser.data as SopSnapshot);
              baseContentKeyRef.current = guestKey;
              aplicarSnapshot(guestBrowser.data);
              if (guestBrowser.data.syncConflict) {
                setPendingSyncConflict(guestBrowser.data.syncConflict);
              }
              void savePersistedSnapshot(guestBrowser.data as SopSnapshot, cloudUser.uid);
              setCloudSyncStatus('Datos locales vinculados · guarda manual o al cerrar para subir a la nube');
              showToast('Tus datos locales se vincularon a tu cuenta de Google');
            } else {
              baseContentKeyRef.current = null;
              setCloudSyncStatus(
                res.quotaExceeded
                  ? res.error || 'Cuota diaria de Firestore alcanzada · respaldo local activo'
                  : 'Cuenta verificada · crea tu ciclo para guardar en la nube'
              );
            }
          } catch (err) {
            if (!active) return;
            baseContentKeyRef.current = localPersistedKey || null;
            if (persisted.data?.syncConflict) {
              setPendingSyncConflict(persisted.data.syncConflict);
            }
            setCloudSyncStatus(formatCloudErrorForUi(err));
          } finally {
            if (active) setCloudHydrated(true);
          }
        } else {
          baseContentKeyRef.current = localPersistedKey || null;
          if (persisted.data?.syncConflict) {
            setPendingSyncConflict(persisted.data.syncConflict);
          } else if (
            !hasUidLocalCiclo &&
            typeof window !== 'undefined' &&
            new URLSearchParams(window.location.search).get('autostart') === '1'
          ) {
            const y = new Date().getFullYear();
            setCicloConfig({ anioBase: y });
          }
        }
      } finally {
        if (active) setHydrated(true);
      }
    })();

    return () => {
      active = false;
    };
  }, [authReady, resolvingRedirect, cloudUser, guestMode, aplicarSnapshot, resetEstadoEnMemoria, showToast]);

  const buildSnapshot = useCallback((): SopSnapshot => {
    return {
      version: 'V6.5-ISO',
      exportado: new Date().toISOString(),
      cicloConfig,
      categorias,
      bloquesDia,
      historialBloques,
      enfoquesMatrix,
      catalogoCHR,
      dailyObjectives,
      dailyObjectiveMarks,
      schedulesByDate,
      minutesByDateHour,
      tasks,
      tasks10d,
      tasks15d,
      customRanges,
      rangosCustomSpaces,
      categoriasRangoLibre,
      categorias10d,
      categorias15d,
      calendarMarkers,
      newsConfig,
      diarioMatrix,
      diaryEntries,
      dailyClusters,
      driveBridgeCfg,
      finanzas,
      ingresos,
      notificationsConfig,
      weeklyCalendarSync,
      dailyCalendarSync,
    };
  }, [
    cicloConfig,
    categorias,
    bloquesDia,
    historialBloques,
    enfoquesMatrix,
    catalogoCHR,
    dailyObjectives,
    dailyObjectiveMarks,
    schedulesByDate,
    minutesByDateHour,
    tasks,
    tasks10d,
    tasks15d,
    customRanges,
    rangosCustomSpaces,
    categoriasRangoLibre,
    categorias10d,
    categorias15d,
    calendarMarkers,
    newsConfig,
    diarioMatrix,
    diaryEntries,
    dailyClusters,
    driveBridgeCfg,
    finanzas,
    ingresos,
    notificationsConfig,
    weeklyCalendarSync,
    dailyCalendarSync,
  ]);

  const handleOpenAuthGate = useCallback(() => {
    cancelInFlightGoogleSignIn();
    if (cicloConfig && !cloudUser) {
      void savePersistedSnapshot(buildSnapshot(), null);
      setHasLocalBrowserData(true);
    }
    setCloudAuthBusy(false);
    setAuthStepLabel('');
    setSavedAuthPreference(null);
    setGuestMode(false);
    setAuthError(null);
    setAuthSuggestRedirect(false);
  }, [cicloConfig, cloudUser, buildSnapshot]);

  const lastDriveContentKeyRef = useRef<string>('');
  const lastLocalSavedKeyRef = useRef<string>('');
  const initialLocalBaselineSetRef = useRef<boolean>(false);

  // Identificación de dispositivo, pestaña y estado de auto-guardado programado (8:00 a.m., 6:00 p.m., 11:59 p.m.)
  const deviceIdRef = useRef<string>(getOrCreateDeviceId());
  const tabIdRef = useRef<string>(
    `tab_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`
  );
  const [deviceLabel, setDeviceLabel] = useState<string>(() => getDeviceLabel());
  const deviceLabelRef = useRef<string>(deviceLabel);
  const baseContentKeyRef = useRef<string | null>(null);
  const [pendingSyncConflict, setPendingSyncConflict] = useState<SyncConflictRecord | null>(null);
  const pendingSyncConflictRef = useRef<SyncConflictRecord | null>(null);
  const [resolvingSyncConflict, setResolvingSyncConflict] = useState(false);
  const [lastScheduledAutosave, setLastScheduledAutosave] = useState<{
    slotKey: string;
    savedAt: string;
    slotLabel: string;
  } | null>(() => loadLastScheduledAutosaveInfo(null));
  const executedAutosaveSlotsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    deviceLabelRef.current = deviceLabel;
  }, [deviceLabel]);

  useEffect(() => {
    pendingSyncConflictRef.current = pendingSyncConflict;
  }, [pendingSyncConflict]);

  useEffect(() => {
    setLastScheduledAutosave(loadLastScheduledAutosaveInfo(cloudUser?.uid || null));
  }, [cloudUser?.uid]);

  const handleSaveDeviceLabel = useCallback(
    (raw: string) => {
      const clean = saveDeviceLabel(raw);
      setDeviceLabel(clean);
      showToast(`Dispositivo identificado como "${clean}"`);
    },
    [showToast]
  );

  const stampSnapshotSyncMeta = useCallback(
    (
      snap: SopSnapshot,
      trigger: SnapshotSyncMeta['trigger'],
      slotLabel: string | null,
      contentKey?: string
    ): SopSnapshot => {
      const resolvedKey = contentKey || computeSnapshotContentKey(snap);
      return {
        ...snap,
        syncMeta: {
          deviceId: deviceIdRef.current,
          deviceLabel: deviceLabelRef.current,
          savedAt: new Date().toISOString(),
          contentKey: resolvedKey,
          trigger,
          slotLabel,
        },
      };
    },
    []
  );

  // Estado y referencias para el guardado al cerrar la página
  const [exitSaveState, setExitSaveState] = useState<ExitSaveState>(INITIAL_EXIT_SAVE_STATE);
  const exitSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const exitSaveIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const allowImmediateUnloadRef = useRef<boolean>(false);
  const hasUnsavedChangesRef = useRef<boolean>(false);
  const exitSavePhaseRef = useRef<ExitSaveState['phase']>('idle');
  const buildSnapshotRef = useRef(buildSnapshot);
  const uiStateRef = useRef(uiState);
  const cloudUserIdRef = useRef<string | null>(cloudUser?.uid || null);
  const cicloConfigRef = useRef(cicloConfig);

  useEffect(() => {
    hasUnsavedChangesRef.current = hasUnsavedChanges;
  }, [hasUnsavedChanges]);

  useEffect(() => {
    exitSavePhaseRef.current = exitSaveState.phase;
  }, [exitSaveState.phase]);

  useEffect(() => {
    buildSnapshotRef.current = buildSnapshot;
  }, [buildSnapshot]);

  useEffect(() => {
    uiStateRef.current = uiState;
  }, [uiState]);

  useEffect(() => {
    cloudUserIdRef.current = cloudUser?.uid || null;
  }, [cloudUser?.uid]);

  useEffect(() => {
    cicloConfigRef.current = cicloConfig;
  }, [cicloConfig]);

  const clearExitSaveTimers = useCallback(() => {
    if (exitSaveTimerRef.current) {
      clearTimeout(exitSaveTimerRef.current);
      exitSaveTimerRef.current = null;
    }
    if (exitSaveIntervalRef.current) {
      clearInterval(exitSaveIntervalRef.current);
      exitSaveIntervalRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearExitSaveTimers();
    };
  }, [clearExitSaveTimers]);

  const internalSaveEngineRef = useRef<InternalSaveEngine<SopSnapshot> | null>(null);
  if (!internalSaveEngineRef.current) {
    internalSaveEngineRef.current = createInternalSaveEngine<SopSnapshot>({
      debounceMs: 320,
      computeKey: (snap) => computeSnapshotContentKey(snap),
      persistLocal: async (rawSnap, contentKey) => {
        if (pendingSyncConflictRef.current) {
          return { ok: true };
        }
        const uidScope = cloudUserIdRef.current;
        const stamped = {
          ...rawSnap,
          syncMeta: {
            deviceId: deviceIdRef.current,
            deviceLabel: deviceLabelRef.current,
            savedAt: new Date().toISOString(),
            contentKey,
            trigger: 'internal_fast' as const,
            slotLabel: 'Guardado interno rápido',
          },
        };
        const [localRes] = await Promise.all([
          savePersistedSnapshot(stamped, uidScope),
          savePersistedUiState(uiStateRef.current, uidScope),
        ]);
        if (localRes.ok) {
          setStorageError(null);
          lastLocalSavedKeyRef.current = contentKey;
          initialLocalBaselineSetRef.current = true;
          setHasUnsavedChanges(Boolean(cloudUserIdRef.current && baseContentKeyRef.current !== contentKey));
        } else {
          setStorageError(localRes.error || 'Error guardando en motor interno');
        }
        return localRes;
      },
      onMetricsChange: (m) => setInternalSaveMetrics(m),
    });
  }

  useEffect(() => {
    return () => {
      internalSaveEngineRef.current?.dispose();
    };
  }, []);

  // Reinicia la línea base local cuando cambia de usuario/sesión
  useEffect(() => {
    initialLocalBaselineSetRef.current = false;
    lastLocalSavedKeyRef.current = '';
    baseContentKeyRef.current = null;
    internalSaveEngineRef.current?.setBaselineKey(null);
    allowImmediateUnloadRef.current = false;
    setHasUnsavedChanges(false);
    setPendingSyncConflict(null);
    clearExitSaveTimers();
    setExitSaveState(INITIAL_EXIT_SAVE_STATE);
  }, [cloudUser?.uid, guestMode, clearExitSaveTimers]);

  // Motor de guardado interno rápido (write-behind coalescido en IndexedDB sin bloquear tipeo ni gastar cuota de nube)
  useEffect(() => {
    if (!hydrated || !cicloConfig || (!cloudUser && isFirebaseConfigured() && !guestMode)) return;
    if (cloudUser && !cloudHydrated) return;

    if (!initialLocalBaselineSetRef.current) {
      const snap = buildSnapshot();
      const contentKey = computeSnapshotContentKey(snap);
      lastLocalSavedKeyRef.current = contentKey;
      if (!baseContentKeyRef.current) {
        baseContentKeyRef.current = contentKey;
      }
      internalSaveEngineRef.current?.setBaselineKey(contentKey);
      initialLocalBaselineSetRef.current = true;
      setHasUnsavedChanges(false);
      return;
    }

    setHasUnsavedChanges(true);
    allowImmediateUnloadRef.current = false;
    internalSaveEngineRef.current?.scheduleLocalSave(() =>
      pendingSyncConflictRef.current ? null : buildSnapshotRef.current()
    );
  }, [hydrated, cloudHydrated, cicloConfig, guestMode, buildSnapshot, cloudUser]);

  const isDriveBridgeReady =
    driveBridgeCfg.autoSync &&
    driveBridgeCfg.webhookUrl.trim().startsWith('https://script.google.com/macros/') &&
    driveBridgeCfg.token.trim().length >= 12;

  // Resolución explícita de conflicto cuando dos dispositivos o pestañas sobrepusieron datos
  const handleResolveSyncConflict = useCallback(
    async (choice: 'existing' | 'incoming') => {
      const conflict = pendingSyncConflictRef.current;
      if (!conflict || resolvingSyncConflict) return;
      setResolvingSyncConflict(true);
      try {
        const rawChosen =
          choice === 'existing'
            ? conflict.existingVersion.snapshot
            : conflict.incomingVersion.snapshot;
        const cleanChosen = stripNestedConflictFromSnapshot(rawChosen);
        const chosenKey = computeSnapshotContentKey(cleanChosen);
        const resolvedSnapshot: SopSnapshot = {
          ...stampSnapshotSyncMeta(
            cleanChosen,
            'conflict_resolution',
            `Resolución (${choice === 'existing' ? 'Versión A' : 'Versión B'})`,
            chosenKey
          ),
          syncConflict: null,
        };

        aplicarSnapshot(resolvedSnapshot);
        const uidScope = cloudUserRef.current?.uid || null;
        await savePersistedSnapshot(resolvedSnapshot, uidScope);

        if (cloudUserRef.current) {
          const cloudRes = await saveSnapshotToFirestore(
            cloudUserRef.current,
            resolvedSnapshot,
            { force: true }
          );
          if (cloudRes.ok) {
            setCloudSyncStatus('Conflicto resuelto · sincronizado en la nube');
          } else {
            setCloudSyncStatus(cloudRes.error || 'Conflicto resuelto en local');
          }
        }

        baseContentKeyRef.current = chosenKey;
        lastLocalSavedKeyRef.current = chosenKey;
        initialLocalBaselineSetRef.current = true;
        setHasUnsavedChanges(false);
        setPendingSyncConflict(null);

        broadcastAutosaveMessage({
          type: 'CONFLICT_RESOLVED',
          conflictId: conflict.id,
          chosenContentKey: chosenKey,
          senderTabId: tabIdRef.current,
          sentAt: new Date().toISOString(),
        });

        showToast(
          `${choice === 'existing' ? 'Versión A' : 'Versión B'} conservada y sincronizada`
        );
      } finally {
        setResolvingSyncConflict(false);
      }
    },
    [aplicarSnapshot, resolvingSyncConflict, showToast, stampSnapshotSyncMeta]
  );

  // Auto-guardado programado multi-pestaña (8:00 a.m., 6:00 p.m., 11:59 p.m.) con detección de sobreposición
  const runScheduledAutosaveForSlot = useCallback(
    async (slotKey: string, slotLabel: string) => {
      if (!cicloConfigRef.current || pendingSyncConflictRef.current) return;
      if (executedAutosaveSlotsRef.current.has(slotKey)) return;
      executedAutosaveSlotsRef.current.add(slotKey);

      const uidScope = cloudUserIdRef.current;
      const rawSnap = buildSnapshotRef.current();
      const contentKey = computeSnapshotContentKey(rawSnap);
      const stampedSnap = stampSnapshotSyncMeta(rawSnap, 'scheduled', slotLabel, contentKey);

      try {
        // 1. Verificar sobreposición contra otra pestaña abierta que ya guardó en IndexedDB
        const existingLocal = await loadPersistedSnapshot(uidScope);
        if (existingLocal.data?.syncConflict) {
          setPendingSyncConflict(existingLocal.data.syncConflict);
          return;
        }
        if (existingLocal.data?.cicloConfig) {
          const existingLocalKey = computeSnapshotContentKey(existingLocal.data as SopSnapshot);
          const localOverlap = detectSnapshotOverlapConflict({
            baseContentKey: baseContentKeyRef.current,
            existingContentKey: existingLocalKey,
            incomingContentKey: contentKey,
          });
          if (localOverlap) {
            const conflict = buildSyncConflictRecord({
              slotLabel,
              existingSnapshot: existingLocal.data as SopSnapshot,
              existingContentKey: existingLocalKey,
              existingMeta: existingLocal.data.syncMeta || null,
              incomingSnapshot: stampedSnap,
              incomingContentKey: contentKey,
              incomingMeta: stampedSnap.syncMeta || null,
            });
            const localConflictSnap: SopSnapshot = {
              ...(existingLocal.data as SopSnapshot),
              syncConflict: conflict,
            };
            await savePersistedSnapshot(localConflictSnap, uidScope);
            if (cloudUserRef.current) {
              await saveSnapshotToFirestore(cloudUserRef.current, localConflictSnap, {
                force: true,
              });
            }
            setPendingSyncConflict(conflict);
            broadcastAutosaveMessage({
              type: 'CONFLICT_DETECTED',
              conflictId: conflict.id,
              senderTabId: tabIdRef.current,
              sentAt: new Date().toISOString(),
            });
            showSaveNotice(`Sobreposición detectada (${slotLabel}): elige qué conservar`, 'warn');
            return;
          }
        }

        // 2. Guardar en almacenamiento local de esta pestaña
        const [localRes] = await Promise.all([
          savePersistedSnapshot(stampedSnap, uidScope),
          savePersistedUiState(uiStateRef.current, uidScope),
        ]);
        if (!localRes.ok) {
          setStorageError(localRes.error || 'Error en auto-guardado local');
          return;
        }
        setStorageError(null);

        // 3. Si hay cuenta en la nube, guardar verificando sobreposición entre dispositivos
        const activeCloudUser = cloudUserRef.current;
        if (activeCloudUser) {
          const cloudRes = await saveSnapshotToFirestore(activeCloudUser, stampedSnap, {
            force: false,
            checkOverlap: {
              baseContentKey: baseContentKeyRef.current,
              slotLabel,
              deviceId: deviceIdRef.current,
              deviceLabel: deviceLabelRef.current,
            },
          });
          if (cloudRes.quotaEstimate) {
            setWriteQuota(cloudRes.quotaEstimate);
          }
          if (cloudRes.conflict) {
            const conflictCarry: SopSnapshot = {
              ...stampedSnap,
              syncConflict: cloudRes.conflict,
            };
            await savePersistedSnapshot(conflictCarry, uidScope);
            setPendingSyncConflict(cloudRes.conflict);
            setCloudSyncStatus('Datos sobrepuestos detectados · decisión pendiente');
            broadcastAutosaveMessage({
              type: 'CONFLICT_DETECTED',
              conflictId: cloudRes.conflict.id,
              senderTabId: tabIdRef.current,
              sentAt: new Date().toISOString(),
            });
            showSaveNotice(`Sobreposición detectada (${slotLabel}): decide qué conservar`, 'warn');
            return;
          }
          if (cloudRes.ok) {
            setCloudSyncStatus('Sincronizado en la nube');
          }
        }

        baseContentKeyRef.current = contentKey;
        lastLocalSavedKeyRef.current = contentKey;
        initialLocalBaselineSetRef.current = true;
        setHasUnsavedChanges(false);

        const info = { slotKey, savedAt: new Date().toISOString(), slotLabel };
        saveLastScheduledAutosaveInfo(uidScope, info);
        setLastScheduledAutosave(info);
        triggerJustSaved();
        showSaveNotice(
          activeCloudUser ? `${slotLabel} guardado en la nube` : `${slotLabel} guardado en local`,
          activeCloudUser ? 'cloud' : 'local'
        );
      } catch {
        // Mantiene datos intactos en memoria si falla un auto-guardado programado
      }
    },
    [showSaveNotice, stampSnapshotSyncMeta, triggerJustSaved]
  );

  const runScheduledAutosaveForSlotRef = useRef(runScheduledAutosaveForSlot);
  useEffect(() => {
    runScheduledAutosaveForSlotRef.current = runScheduledAutosaveForSlot;
  }, [runScheduledAutosaveForSlot]);

  // Reloj de auto-guardado (8:00 a.m., 6:00 p.m., 11:59 p.m.) + coordinación entre todas las pestañas abiertas
  useEffect(() => {
    if (!hydrated || !cicloConfig || (!cloudUser && isFirebaseConfigured() && !guestMode)) return;
    if (cloudUser && !cloudHydrated) return;

    const checkScheduleNow = () => {
      const due = evaluateScheduledAutosaveSlot({
        now: new Date(),
        executedSlotKeys: executedAutosaveSlotsRef.current,
      });
      if (!due) return;
      const slotLabel = `Auto-guardado ${due.slot.label}`;
      broadcastAutosaveMessage({
        type: 'TRIGGER_SCHEDULED_SAVE',
        slotKey: due.slotKey,
        slotLabel,
        senderTabId: tabIdRef.current,
        sentAt: new Date().toISOString(),
      });
      void runScheduledAutosaveForSlotRef.current(due.slotKey, slotLabel);
    };

    const unsubscribeBroadcast = subscribeToAutosaveBroadcast(tabIdRef.current, (msg) => {
      if (msg.type === 'TRIGGER_SCHEDULED_SAVE') {
        void runScheduledAutosaveForSlotRef.current(msg.slotKey, msg.slotLabel);
      } else if (msg.type === 'CONFLICT_DETECTED') {
        void loadPersistedSnapshot(cloudUserIdRef.current).then((res) => {
          if (res.data?.syncConflict) {
            setPendingSyncConflict(res.data.syncConflict);
          }
        });
      } else if (msg.type === 'CONFLICT_RESOLVED') {
        setPendingSyncConflict(null);
        void loadPersistedSnapshot(cloudUserIdRef.current).then((res) => {
          if (res.data?.cicloConfig) {
            aplicarSnapshot(res.data);
            const k = computeSnapshotContentKey(res.data as SopSnapshot);
            baseContentKeyRef.current = k;
            lastLocalSavedKeyRef.current = k;
            initialLocalBaselineSetRef.current = true;
            setHasUnsavedChanges(false);
          }
        });
      }
    });

    checkScheduleNow();
    const timer = setInterval(checkScheduleNow, 15_000);
    const onVisibilityOrFocus = () => {
      if (!document.hidden) checkScheduleNow();
    };
    document.addEventListener('visibilitychange', onVisibilityOrFocus);
    window.addEventListener('focus', onVisibilityOrFocus);

    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
      window.removeEventListener('focus', onVisibilityOrFocus);
      unsubscribeBroadcast();
    };
  }, [hydrated, cloudHydrated, cicloConfig, cloudUser, guestMode, aplicarSnapshot]);

  // Guardado manual instantáneo (vuelca al motor interno en milisegundos y sincroniza nube/Drive en segundo plano sin bloquear)
  const handleManualSave = useCallback(async () => {
    if (!cicloConfig) return;
    const flushRes = await internalSaveEngineRef.current?.flushLocalNow(() =>
      buildSnapshotRef.current()
    );
    if (flushRes && !flushRes.ok) {
      setStorageError(flushRes.error || 'Error guardando en IndexedDB');
      showSaveNotice('Error al guardar en almacenamiento interno', 'warn');
      return;
    }

    const rawSnap = buildSnapshotRef.current();
    const contentKey = flushRes?.contentKey || computeSnapshotContentKey(rawSnap);
    const snap = stampSnapshotSyncMeta(rawSnap, 'manual', 'Guardado manual', contentKey);
    const uidScope = cloudUser?.uid || null;

    setStorageError(null);
    lastLocalSavedKeyRef.current = contentKey;
    initialLocalBaselineSetRef.current = true;
    setHasUnsavedChanges(false);
    triggerJustSaved();

    if (!cloudUser && !isDriveBridgeReady) {
      baseContentKeyRef.current = contentKey;
      showSaveNotice(
        `Guardado interno rápido ⚡ (${internalSaveMetrics.lastDurationMs || 1} ms)`,
        'local'
      );
      return;
    }

    showSaveNotice('Guardado interno listo ⚡ · sincronizando respaldo…', 'local');

    void internalSaveEngineRef.current?.enqueueRemoteSync(async () => {
      if (isDriveBridgeReady && lastDriveContentKeyRef.current !== contentKey) {
        lastDriveContentKeyRef.current = contentKey;
        const driveRes = await syncSnapshotToDriveWebhook(driveBridgeCfg, snap);
        setDriveBridgeCfg((prev) => ({
          ...prev,
          lastSync: driveRes.ok ? new Date().toLocaleString('es-CO') : prev.lastSync,
          lastStatus: driveRes.ok ? 'ok' : 'error',
          lastError: driveRes.ok ? null : driveRes.message,
        }));
      }

      if (cloudUser) {
        setCloudSyncStatus('Sincronizando cola interna…');
        try {
          const cloudRes = await saveSnapshotToFirestore(cloudUser, snap, {
            force: true,
            checkOverlap: {
              baseContentKey: baseContentKeyRef.current,
              slotLabel: 'Guardado rápido',
              deviceId: deviceIdRef.current,
              deviceLabel: deviceLabelRef.current,
            },
          });
          const nextEstimate = cloudRes.quotaEstimate || getFirestoreWriteQuotaEstimate();
          setWriteQuota(nextEstimate);
          if (cloudRes.conflict) {
            await savePersistedSnapshot({ ...snap, syncConflict: cloudRes.conflict }, uidScope);
            setPendingSyncConflict(cloudRes.conflict);
            setCloudSyncStatus('Datos sobrepuestos detectados · elige qué conservar');
            showSaveNotice('Conflicto entre dispositivos detectado', 'warn');
          } else if (cloudRes.ok) {
            baseContentKeyRef.current = contentKey;
            setHasUnsavedChanges(false);
            setCloudSyncStatus(
              cloudRes.trimmedDrawings
                ? 'Sincronizado (dibujos pesados solo en local)'
                : 'Sincronizado en la nube'
            );
            const savesHint =
              nextEstimate.estimatedRemainingSaves !== null
                ? ` · ~${nextEstimate.estimatedRemainingSaves.toLocaleString('es-CO')} guardados hoy`
                : ` · ~${formatCompactWriteCount(nextEstimate.remainingUnits)} uds restantes`;
            showSaveNotice(`Guardado en la nube${savesHint}`, 'cloud');
          } else {
            const msg = cloudRes.error || 'Error guardando en la nube';
            setCloudSyncStatus(msg);
            showSaveNotice(
              cloudRes.quotaExceeded
                ? 'Guardado interno seguro · cuota diaria de la nube agotada'
                : 'Guardado interno seguro · nube en pausa',
              'warn'
            );
          }
        } catch (err) {
          const formatted = formatCloudErrorForUi(err);
          setCloudSyncStatus(formatted);
          showSaveNotice('Guardado interno seguro · sin respuesta de la nube', 'warn');
        }
      }
    });
  }, [
    cicloConfig,
    cloudUser,
    driveBridgeCfg,
    internalSaveMetrics.lastDurationMs,
    isDriveBridgeReady,
    showSaveNotice,
    stampSnapshotSyncMeta,
    triggerJustSaved,
  ]);

  const attemptAutoCloseWindow = useCallback(() => {
    clearExitSaveTimers();
    allowImmediateUnloadRef.current = true;
    setHasUnsavedChanges(false);
    try {
      window.close();
    } catch {
      // Algunos navegadores bloquean el cierre programático en pestañas abiertas por el usuario
    }
    exitSaveTimerRef.current = setTimeout(() => {
      setExitSaveState((prev) =>
        prev.phase === 'closing' || prev.phase === 'ready_to_close' || prev.phase === 'error'
          ? {
              ...prev,
              phase: 'ready_to_close',
              countdownSec: 0,
            }
          : prev
      );
    }, 260);
  }, [clearExitSaveTimers]);

  const handleStayAfterExitSave = useCallback(() => {
    clearExitSaveTimers();
    allowImmediateUnloadRef.current = false;
    setExitSaveState(INITIAL_EXIT_SAVE_STATE);
  }, [clearExitSaveTimers]);

  const handleAllowCloseAnyway = useCallback(() => {
    attemptAutoCloseWindow();
  }, [attemptAutoCloseWindow]);

  const runExitSaveFlow = useCallback(
    async (origin: 'button' | 'beforeunload') => {
      if (!cicloConfig || exitSavePhaseRef.current === 'saving') return;

      clearExitSaveTimers();
      allowImmediateUnloadRef.current = false;
      setIsSavingNow(true);

      const showCloud = Boolean(cloudUser);
      const showDrive = isDriveBridgeReady;

      setExitSaveState({
        phase: 'saving',
        origin,
        localStatus: 'saving',
        cloudStatus: showCloud ? 'pending' : 'skipped',
        driveStatus: showDrive ? 'pending' : 'skipped',
        countdownSec: 0,
        detailMessage: null,
      });

      let localOk = false;
      let cloudFailed = false;
      let driveFailed = false;
      let failureDetail: string | null = null;

      try {
        const rawSnap = buildSnapshot();
        const contentKey = computeSnapshotContentKey(rawSnap);
        const snap = stampSnapshotSyncMeta(rawSnap, 'exit', 'Guardado al cerrar', contentKey);
        const uidScope = cloudUser?.uid || null;

        const [localRes] = await Promise.all([
          savePersistedSnapshot(snap, uidScope),
          savePersistedUiState(uiState, uidScope),
        ]);

        if (!localRes.ok) {
          const errMsg = localRes.error || 'No se pudo guardar en el almacenamiento local.';
          setStorageError(errMsg);
          setExitSaveState((prev) => ({
            ...prev,
            phase: 'error',
            localStatus: 'error',
            detailMessage: errMsg,
          }));
          return;
        }

        localOk = true;
        setStorageError(null);
        lastLocalSavedKeyRef.current = contentKey;
        initialLocalBaselineSetRef.current = true;

        setExitSaveState((prev) => ({
          ...prev,
          localStatus: 'done',
          cloudStatus: showCloud ? 'saving' : prev.cloudStatus,
        }));

        if (cloudUser) {
          if (isCloudQuotaPaused()) {
            cloudFailed = true;
            failureDetail =
              'Tus cambios quedaron seguros en local, pero la cuota diaria de Firebase Firestore está pausada temporalmente.';
            setWriteQuota(getFirestoreWriteQuotaEstimate());
            setCloudSyncStatus('Guardado en local · cuota diaria de la nube agotada');
            setExitSaveState((prev) => ({ ...prev, cloudStatus: 'error' }));
          } else {
            setCloudSyncStatus('Guardando antes de cerrar…');
            try {
              const cloudRes = await saveSnapshotToFirestore(cloudUser, snap, {
                force: true,
                checkOverlap: {
                  baseContentKey: baseContentKeyRef.current,
                  slotLabel: 'Guardado al cerrar',
                  deviceId: deviceIdRef.current,
                  deviceLabel: deviceLabelRef.current,
                },
              });
              const nextEstimate = cloudRes.quotaEstimate || getFirestoreWriteQuotaEstimate();
              setWriteQuota(nextEstimate);
              if (cloudRes.conflict) {
                await savePersistedSnapshot({ ...snap, syncConflict: cloudRes.conflict }, uidScope);
                setPendingSyncConflict(cloudRes.conflict);
                setCloudSyncStatus('Sobreposición guardada para decidir en el próximo dispositivo');
                setExitSaveState((prev) => ({ ...prev, cloudStatus: 'done' }));
              } else if (cloudRes.ok) {
                baseContentKeyRef.current = contentKey;
                setCloudSyncStatus(
                  cloudRes.trimmedDrawings
                    ? 'Sincronizado (dibujos pesados solo en local)'
                    : 'Sincronizado en la nube'
                );
                setExitSaveState((prev) => ({ ...prev, cloudStatus: 'done' }));
              } else {
                cloudFailed = true;
                failureDetail =
                  cloudRes.error ||
                  'Los cambios se guardaron en local, pero falló la sincronización con la nube.';
                setCloudSyncStatus(failureDetail);
                setExitSaveState((prev) => ({ ...prev, cloudStatus: 'error' }));
              }
            } catch (err) {
              cloudFailed = true;
              failureDetail = formatCloudErrorForUi(err);
              setCloudSyncStatus(failureDetail);
              setExitSaveState((prev) => ({ ...prev, cloudStatus: 'error' }));
            }
          }
        }

        if (showDrive) {
          setExitSaveState((prev) => ({ ...prev, driveStatus: 'saving' }));
          const driveRes = await syncSnapshotToDriveWebhook(driveBridgeCfg, snap);
          setDriveBridgeCfg((prev) => ({
            ...prev,
            lastSync: driveRes.ok ? new Date().toLocaleString('es-CO') : prev.lastSync,
            lastStatus: driveRes.ok ? 'ok' : 'error',
            lastError: driveRes.ok ? null : driveRes.message,
          }));
          if (driveRes.ok) {
            lastDriveContentKeyRef.current = contentKey;
            setExitSaveState((prev) => ({ ...prev, driveStatus: 'done' }));
          } else {
            driveFailed = true;
            failureDetail = failureDetail || driveRes.message || 'No se pudo respaldar en Drive Bridge.';
            setExitSaveState((prev) => ({ ...prev, driveStatus: 'error' }));
          }
        }

        if (localOk && !cloudFailed && !driveFailed) {
          setHasUnsavedChanges(false);
          allowImmediateUnloadRef.current = true;
          triggerJustSaved();

          let remaining = 2;
          setExitSaveState((prev) => ({
            ...prev,
            phase: 'closing',
            countdownSec: remaining,
            detailMessage: null,
          }));

          exitSaveIntervalRef.current = setInterval(() => {
            remaining -= 1;
            if (remaining <= 0) {
              attemptAutoCloseWindow();
            } else {
              setExitSaveState((prev) => ({ ...prev, countdownSec: remaining }));
            }
          }, 800);
        } else {
          setExitSaveState((prev) => ({
            ...prev,
            phase: 'error',
            detailMessage:
              failureDetail ||
              'Tu respaldo local está completo, pero faltó sincronizar un destino externo.',
          }));
        }
      } finally {
        setIsSavingNow(false);
      }
    },
    [
      attemptAutoCloseWindow,
      buildSnapshot,
      cicloConfig,
      clearExitSaveTimers,
      cloudUser,
      driveBridgeCfg,
      isDriveBridgeReady,
      stampSnapshotSyncMeta,
      triggerJustSaved,
      uiState,
    ]
  );

  const runExitSaveFlowRef = useRef(runExitSaveFlow);
  useEffect(() => {
    runExitSaveFlowRef.current = runExitSaveFlow;
  }, [runExitSaveFlow]);

  // Intercepta el cierre o recarga de la página para esperar a guardar y luego cerrar automáticamente
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (
        !shouldWarnOnPageUnload({
          hasUnsavedChanges: hasUnsavedChangesRef.current,
          isExitSaving: exitSavePhaseRef.current === 'saving',
          allowImmediateUnload: allowImmediateUnloadRef.current,
        })
      ) {
        return;
      }
      e.preventDefault();
      e.returnValue = '';
      if (exitSavePhaseRef.current === 'idle' && cicloConfigRef.current) {
        void runExitSaveFlowRef.current('beforeunload');
      }
    };

    const onPageHide = () => {
      if (!cicloConfigRef.current || !hasUnsavedChangesRef.current) return;
      const uidScope = cloudUserIdRef.current;
      void savePersistedSnapshot(buildSnapshotRef.current(), uidScope);
      void savePersistedUiState(uiStateRef.current, uidScope);
    };

    window.addEventListener('beforeunload', onBeforeUnload);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, []);

  // Atajo de teclado Ctrl+S / Cmd+S para guardar al instante
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void handleManualSave();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleManualSave]);

  // Año base efectivo: siempre cubre el año real actual para que "Hoy" nunca quede fuera de rango
  const effectiveBaseYear = useMemo(() => {
    const todayYear = parseIsoDate(realTodayIso).getFullYear();
    const configured = Number(cicloConfig?.anioBase);
    if (!Number.isFinite(configured) || configured <= 0) return todayYear;
    if (todayYear < configured) return todayYear;
    if (todayYear > configured + 15) return todayYear - 15;
    return configured;
  }, [cicloConfig?.anioBase, realTodayIso]);

  // Periodos presidenciales (4 periodos × 4 años = 16 años)
  const mapaPeriodos = useMemo(() => {
    const base = effectiveBaseYear;
    return {
      P1: { id: 'P1' as PeriodoId, label: 'P1', anios: [base, base + 1, base + 2, base + 3].map(String) },
      P2: { id: 'P2' as PeriodoId, label: 'P2', anios: [base + 4, base + 5, base + 6, base + 7].map(String) },
      P3: { id: 'P3' as PeriodoId, label: 'P3', anios: [base + 8, base + 9, base + 10, base + 11].map(String) },
      P4: { id: 'P4' as PeriodoId, label: 'P4', anios: [base + 12, base + 13, base + 14, base + 15].map(String) },
    };
  }, [effectiveBaseYear]);

  const aniosDelPeriodoActivo = mapaPeriodos[uiState.selectedPeriodo]?.anios || ['2026', '2027', '2028', '2029'];

  useEffect(() => {
    if (cicloConfig && !aniosDelPeriodoActivo.includes(String(uiState.selectedYear))) {
      updateUi({ selectedYear: aniosDelPeriodoActivo[0] });
    }
  }, [cicloConfig, aniosDelPeriodoActivo, uiState.selectedYear, updateUi]);

  // Fechas de la semana activa (basadas en calendario real, datos leídos por ISO date)
  const fechasSemanaActiva = useMemo(
    () => getFechasDeSemana(uiState.selectedYear, uiState.selectedMonthIdx, uiState.selectedWeekNum),
    [uiState.selectedYear, uiState.selectedMonthIdx, uiState.selectedWeekNum]
  );
  const fechaDiaActivo = fechasSemanaActiva[uiState.selectedDia] || fechasSemanaActiva.Lunes;
  const currentIsoWeekKey = fechaDiaActivo.isoWeekKey;
  const info10y15Activo = useMemo(() => getDecenaQuincena(fechaDiaActivo), [fechaDiaActivo]);

  const currentSchedule = useMemo(
    () => construirSemanaDesdeFechas(schedulesByDate, fechasSemanaActiva),
    [schedulesByDate, fechasSemanaActiva]
  );

  // Sincronizar objetivos diarios automáticamente cuando se añaden hábitos/costumbres/rutinas
  useEffect(() => {
    setDailyObjectives((prev) => {
      let changed = false;
      const next = [...prev];
      catalogoCHR.forEach((chr) => {
        if (!next.some((o) => o.chrId === chr.id || o.nombre === chr.nombre)) {
          next.push({
            id: `obj_${chr.id}`,
            chrId: chr.id,
            tipo: chr.tipo,
            nombre: chr.nombre,
            metaSemanal: chr.tipo === 'Rutina' ? 6 : 7,
            activo: true,
          });
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [catalogoCHR]);

  // Parar arrastre de pintado con mouseup global
  useEffect(() => {
    const stopPaint = () => setIsPaintingCompliance(false);
    window.addEventListener('mouseup', stopPaint);
    return () => window.removeEventListener('mouseup', stopPaint);
  }, []);

  const lastManualCalendarNavAtRef = useRef<number | null>(null);
  const realTodayIsoRef = useRef<string>(realTodayIso);
  const realIsoWeekKeyRef = useRef<string>(getIsoWeekKey(new Date()));

  const markManualCalendarNavigation = useCallback(() => {
    lastManualCalendarNavAtRef.current = Date.now();
  }, []);

  // Sincronización constante con hoy: periodo, año, semestre, trimestre, mes, semana y día
  const sincronizarConHoy = useCallback(
    (forzar = false, avisar = false, resetNavView = forzar) => {
      if (!cicloConfig) return;
      const hoy = new Date();
      const pos = buildCurrentCalendarPosition(hoy, effectiveBaseYear);
      realTodayIsoRef.current = pos.isoDate;
      realIsoWeekKeyRef.current = pos.isoWeekKey;
      setRealTodayIso((prev) => (prev === pos.isoDate ? prev : pos.isoDate));
      ultimoSyncIsoRef.current = pos.isoDate;
      lastManualCalendarNavAtRef.current = null;
      setClusterTargetIso('');
      updateUi({
        selectedPeriodo: pos.selectedPeriodo,
        selectedYear: pos.selectedYear,
        selectedSemester: pos.selectedSemester,
        selectedTrimester: pos.selectedTrimester,
        selectedMonthIdx: pos.selectedMonthIdx,
        selectedWeekNum: pos.selectedWeekNum,
        selectedDia: pos.selectedDia,
        ...(resetNavView ? { navSubView: 'semana' as const, mobileDrill: 'days' as const } : {}),
      });
      if (avisar) {
        showToast(
          `Ubicado en hoy: ${pos.selectedPeriodo} · S${pos.selectedSemester} · Q${pos.selectedTrimester} · Sem ${pos.selectedWeekNum} (${pos.selectedDia} ${pos.diaNumero} de ${pos.mesNombre})`
        );
      }
    },
    [cicloConfig, effectiveBaseYear, showToast, updateUi]
  );

  // Al terminar de hidratar (local o nube) o al reactivar auto-ubicación, siempre ubica en la semana/periodo/trimestre/semestre real
  useEffect(() => {
    if (hydrated && cicloConfig && uiState.autoSyncHoy) {
      sincronizarConHoy(true, false, false);
    }
  }, [hydrated, cloudHydrated, cicloConfig, uiState.autoSyncHoy, sincronizarConHoy]);

  // Reloj vivo (cada 30 s + al volver a la pestaña/dispositivo) para avanzar automáticamente de día, semana, mes, trimestre, semestre y periodo
  useEffect(() => {
    const evaluateLiveCalendarSync = (trigger: 'periodic_tick' | 'focus_or_visibility') => {
      const now = new Date();
      setWeeklySyncClockMs(now.getTime());
      const pos = buildCurrentCalendarPosition(now, effectiveBaseYear);
      const dayOrWeekRolledOver =
        pos.isoDate !== realTodayIsoRef.current || pos.isoWeekKey !== realIsoWeekKeyRef.current;

      if (dayOrWeekRolledOver) {
        realTodayIsoRef.current = pos.isoDate;
        realIsoWeekKeyRef.current = pos.isoWeekKey;
        setRealTodayIso(pos.isoDate);
      }

      if (!cicloConfigRef.current) return;
      const currentUi = uiStateRef.current;

      const shouldSnap = shouldAutoSnapCalendarToToday({
        trigger: dayOrWeekRolledOver ? 'day_or_week_rollover' : trigger,
        autoSyncHoy: currentUi.autoSyncHoy,
        current: currentUi,
        now,
        anioBase: effectiveBaseYear,
        lastManualNavAtMs: lastManualCalendarNavAtRef.current,
      });

      if (shouldSnap) {
        sincronizarConHoy(true, false, false);
      }
    };

    const alVolver = () => {
      if (document.visibilityState !== 'hidden') {
        evaluateLiveCalendarSync('focus_or_visibility');
      }
    };

    const timer = window.setInterval(() => evaluateLiveCalendarSync('periodic_tick'), 30_000);
    document.addEventListener('visibilitychange', alVolver);
    window.addEventListener('focus', alVolver);
    window.addEventListener('pageshow', alVolver);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', alVolver);
      window.removeEventListener('focus', alVolver);
      window.removeEventListener('pageshow', alVolver);
    };
  }, [effectiveBaseYear, sincronizarConHoy]);

  // =========================================================================
  // MOTOR DE SUBIDA AUTOMÁTICA SEMANAL A GOOGLE CALENDAR (CON CONFIRMACIÓN)
  // =========================================================================
  const weeklyCalendarSyncDue = useMemo(
    () =>
      computeWeeklySyncDueState({
        config: weeklyCalendarSync,
        now: new Date(weeklySyncClockMs),
        schedulesByDate,
      }),
    [weeklyCalendarSync, weeklySyncClockMs, schedulesByDate]
  );

  const runPrepareWeeklyCalendarBatch = useCallback(
    async (openConfirmAfter: boolean) => {
      if (!gcalAccessToken || weeklySyncPreparing) return;
      setWeeklySyncPreparing(true);
      setWeeklySyncError(null);
      try {
        const batch = await prepareWeeklyCalendarSyncBatch({
          accessToken: gcalAccessToken,
          config: weeklyCalendarSync,
          schedulesByDate,
          now: new Date(),
        });
        setWeeklySyncPreparedBatch(batch);

        if (batch.plan.items.length === 0) {
          const nowIso = new Date().toISOString();
          const updatedCfg: WeeklyCalendarSyncConfig = {
            ...weeklyCalendarSync,
            calendarId: batch.calendar.id,
            calendarSummary: batch.calendar.summary,
            lastUploadedWeekKey: batch.dueState.currentRunWeekKey,
            lastUploadedAt: nowIso,
            lastUploadedCount: 0,
            lastUploadedCalendar: batch.calendar.summary,
            lastError: null,
            dismissedWeekKey: null,
            updatedAt: nowIso,
          };
          setWeeklyCalendarSync(updatedCfg);
          saveWeeklyCalendarSyncConfig(cloudUser?.uid || null, updatedCfg);
          setWeeklySyncConfirmOpen(false);
          showToast(`Google Calendar ("${batch.calendar.summary}") ya está al día esta semana`);
          return;
        }

        if (openConfirmAfter) {
          setWeeklySyncConfirmOpen(true);
        }
      } catch (err) {
        if (err instanceof GoogleCalendarApiError && err.isAuthError) {
          clearGoogleCalendarAccessToken();
        }
        const msg =
          err instanceof Error
            ? err.message
            : 'No se pudo preparar la subida semanal a Google Calendar.';
        setWeeklySyncError(msg);
      } finally {
        setWeeklySyncPreparing(false);
      }
    },
    [gcalAccessToken, weeklySyncPreparing, weeklyCalendarSync, schedulesByDate, cloudUser?.uid, showToast]
  );

  useEffect(() => {
    if (!hydrated || !cicloConfig) return;
    if (!weeklyCalendarSyncDue.isDue) {
      setWeeklySyncPreparedBatch(null);
      setWeeklySyncConfirmOpen(false);
      return;
    }
    if (!gcalAccessToken) return;

    const prepKey = [
      weeklyCalendarSyncDue.currentRunWeekKey,
      weeklyCalendarSyncDue.targetWeekKey,
      weeklyCalendarSync.scope,
      weeklyCalendarSync.durationMinutes,
      weeklyCalendarSync.calendarId,
      weeklyCalendarSyncDue.eligibleHoursCount,
    ].join('|');

    if (weeklySyncPreparedKeyRef.current === prepKey) return;
    weeklySyncPreparedKeyRef.current = prepKey;

    const shouldAutoOpen = weeklySyncAutoOpenAfterConnectRef.current;
    weeklySyncAutoOpenAfterConnectRef.current = false;
    void runPrepareWeeklyCalendarBatch(shouldAutoOpen);
  }, [
    hydrated,
    cicloConfig,
    weeklyCalendarSyncDue.isDue,
    weeklyCalendarSyncDue.currentRunWeekKey,
    weeklyCalendarSyncDue.targetWeekKey,
    weeklyCalendarSyncDue.eligibleHoursCount,
    weeklyCalendarSync.scope,
    weeklyCalendarSync.durationMinutes,
    weeklyCalendarSync.calendarId,
    gcalAccessToken,
    runPrepareWeeklyCalendarBatch,
  ]);

  const handleConnectAndReviewWeeklySync = useCallback(() => {
    weeklySyncAutoOpenAfterConnectRef.current = true;
    handleConnectGoogleCalendar();
  }, [handleConnectGoogleCalendar]);

  const handleOpenWeeklySyncReview = useCallback(() => {
    if (weeklySyncPreparedBatch) {
      setWeeklySyncConfirmOpen(true);
      return;
    }
    void runPrepareWeeklyCalendarBatch(true);
  }, [weeklySyncPreparedBatch, runPrepareWeeklyCalendarBatch]);

  const handleConfirmWeeklyCalendarUpload = useCallback(async () => {
    if (!weeklySyncPreparedBatch || weeklySyncExecuting) return;
    if (!gcalAccessToken) {
      setWeeklySyncConfirmOpen(false);
      setWeeklySyncError('Tu sesión de Google Calendar expiró. Conéctate de nuevo para subir.');
      return;
    }

    if (weeklySyncPreparedBatch.plan.items.length === 0) {
      const nowIso = new Date().toISOString();
      const updatedCfg: WeeklyCalendarSyncConfig = {
        ...weeklyCalendarSync,
        calendarId: weeklySyncPreparedBatch.calendar.id,
        calendarSummary: weeklySyncPreparedBatch.calendar.summary,
        lastUploadedWeekKey: weeklySyncPreparedBatch.dueState.currentRunWeekKey,
        lastUploadedAt: nowIso,
        lastUploadedCount: 0,
        lastUploadedCalendar: weeklySyncPreparedBatch.calendar.summary,
        lastError: null,
        dismissedWeekKey: null,
        updatedAt: nowIso,
      };
      setWeeklyCalendarSync(updatedCfg);
      saveWeeklyCalendarSyncConfig(cloudUser?.uid || null, updatedCfg);
      setWeeklySyncConfirmOpen(false);
      setWeeklySyncPreparedBatch(null);
      showToast('Semana marcada al día en Google Calendar');
      return;
    }

    setWeeklySyncExecuting(true);
    setWeeklySyncError(null);
    try {
      const res = await executeWeeklyCalendarSyncBatch({
        accessToken: gcalAccessToken,
        calendar: weeklySyncPreparedBatch.calendar,
        plan: weeklySyncPreparedBatch.plan,
        schedulesByDate,
      });
      setSchedulesByDate(res.nextSchedules);
      const updatedCfg: WeeklyCalendarSyncConfig = {
        ...weeklyCalendarSync,
        calendarId: res.calendarId,
        calendarSummary: res.calendarName,
        lastUploadedWeekKey: weeklySyncPreparedBatch.dueState.currentRunWeekKey,
        lastUploadedAt: res.uploadedAtIso,
        lastUploadedCount: res.createdCount + res.updatedCount,
        lastUploadedCalendar: res.calendarName,
        lastError: null,
        dismissedWeekKey: null,
        updatedAt: res.uploadedAtIso,
      };
      setWeeklyCalendarSync(updatedCfg);
      saveWeeklyCalendarSyncConfig(cloudUser?.uid || null, updatedCfg);
      setWeeklySyncConfirmOpen(false);
      setWeeklySyncPreparedBatch(null);
      trackAnalyticsEvent('google_calendar_subida_semanal', {
        creados: res.createdCount,
        actualizados: res.updatedCount,
      });
      showToast(
        `Subida semanal completada en "${res.calendarName}": ${res.createdCount} creados, ${res.updatedCount} actualizados`
      );
    } catch (err) {
      if (err instanceof GoogleCalendarApiError && err.isAuthError) {
        clearGoogleCalendarAccessToken();
      }
      const msg =
        err instanceof Error ? err.message : 'Error al subir la semana a Google Calendar.';
      setWeeklySyncError(msg);
      setWeeklySyncConfirmOpen(false);
      showToast(msg);
    } finally {
      setWeeklySyncExecuting(false);
    }
  }, [
    weeklySyncPreparedBatch,
    weeklySyncExecuting,
    gcalAccessToken,
    weeklyCalendarSync,
    schedulesByDate,
    cloudUser?.uid,
    showToast,
  ]);

  const handlePostponeWeeklySync = useCallback(() => {
    const updatedCfg: WeeklyCalendarSyncConfig = {
      ...weeklyCalendarSync,
      dismissedWeekKey: weeklyCalendarSyncDue.currentRunWeekKey,
      updatedAt: new Date().toISOString(),
    };
    setWeeklyCalendarSync(updatedCfg);
    saveWeeklyCalendarSyncConfig(cloudUser?.uid || null, updatedCfg);
    setWeeklySyncConfirmOpen(false);
    showToast('Subida semanal pospuesta hasta la próxima semana');
  }, [weeklyCalendarSync, weeklyCalendarSyncDue.currentRunWeekKey, cloudUser?.uid, showToast]);

  // =========================================================================
  // MOTOR DE EMPATE AUTOMÁTICO DIARIO CON CALENDARIO DEDICADO DE GOOGLE CALENDAR
  // =========================================================================
  const dailySyncCtxRef = useRef({
    gcalAccessToken,
    dailyCalendarSync,
    realTodayIso,
    fechasSemanaActiva,
    schedulesByDate,
    categorias,
    uid: cloudUser?.uid || null,
  });
  dailySyncCtxRef.current = {
    gcalAccessToken,
    dailyCalendarSync,
    realTodayIso,
    fechasSemanaActiva,
    schedulesByDate,
    categorias,
    uid: cloudUser?.uid || null,
  };

  // Detecta ediciones y limpiezas del usuario en schedulesByDate para sincronizarlas automáticamente
  useEffect(() => {
    if (!hydrated || !cicloConfig) return;
    if (prevSchedulesForGcalRef.current === null) {
      prevSchedulesForGcalRef.current = schedulesByDate;
      return;
    }
    if (prevSchedulesForGcalRef.current === schedulesByDate) return;

    const diff = diffChangedScheduleSlots(prevSchedulesForGcalRef.current, schedulesByDate);
    prevSchedulesForGcalRef.current = schedulesByDate;

    if (diff.dirtySlotKeys.length === 0 && diff.clearedSlotKeys.length === 0) {
      return;
    }

    diff.dirtySlotKeys.forEach((k) => {
      dirtyGcalSlotsRef.current.add(k);
      removedGcalSlotsRef.current.delete(k);
    });
    if (diff.clearedSlotKeys.length > 0) {
      diff.clearedSlotKeys.forEach((k) => {
        removedGcalSlotsRef.current.add(k);
        dirtyGcalSlotsRef.current.delete(k);
      });
      saveRemovedGcalSlotKeys(cloudUser?.uid || null, removedGcalSlotsRef.current);
    }
    setDirtyGcalRevision((r) => r + 1);
  }, [hydrated, cicloConfig, schedulesByDate, cloudUser?.uid]);

  const runDailyGoogleCalendarSync = useCallback(
    async (origin: 'auto_daily' | 'auto_edit' | 'manual') => {
      const ctx = dailySyncCtxRef.current;
      if (!ctx.gcalAccessToken) {
        if (origin === 'manual') {
          setGcalPrefillSlot(null);
          setGcalConnectError(null);
          setGcalInitialTab('sync');
          setShowGoogleCalendarModal(true);
        }
        return;
      }
      if (dailySyncInFlightRef.current) {
        if (origin === 'manual') {
          showToast('Empate con Google Calendar en progreso…');
        }
        return;
      }

      dailySyncInFlightRef.current = true;
      setDailySyncBusy(true);

      const dirtySnapshot = new Set(dirtyGcalSlotsRef.current);
      const removedSnapshot = new Set(removedGcalSlotsRef.current);

      try {
        const availableCategories = Object.keys(ctx.categorias).filter((k) => k !== 'Sin Asignar');
        const res = await executeDailyCalendarSync({
          accessToken: ctx.gcalAccessToken,
          config: ctx.dailyCalendarSync,
          todayIso: ctx.realTodayIso,
          fechasSemanaActiva: ctx.fechasSemanaActiva,
          schedulesByDate: ctx.schedulesByDate,
          availableCategories,
          dirtySlotKeys: dirtySnapshot,
          removedSlotKeys: removedSnapshot,
        });

        if (res.schedulesChanged) {
          prevSchedulesForGcalRef.current = res.nextSchedules;
          setSchedulesByDate(res.nextSchedules);
        }

        dirtySnapshot.forEach((k) => dirtyGcalSlotsRef.current.delete(k));
        if (removedSnapshot.size > 0) {
          removedSnapshot.forEach((k) => removedGcalSlotsRef.current.delete(k));
          saveRemovedGcalSlotKeys(ctx.uid, removedGcalSlotsRef.current);
        }

        const pushedTotal = res.createdCount + res.updatedCount + res.deletedCount;
        const pulledTotal = res.pulledImportedCount + res.pulledUpdatedCount;

        const nextCfg: DailyCalendarSyncConfig = {
          ...dailySyncCtxRef.current.dailyCalendarSync,
          calendarId: res.calendarId,
          calendarSummary: res.calendarName,
          lastSyncedDateIso: res.syncedDateIso,
          lastSyncedAt: res.syncedAtIso,
          lastPushCount: pushedTotal,
          lastPullCount: pulledTotal,
          lastError: null,
          updatedAt: res.syncedAtIso,
        };
        setDailyCalendarSync(nextCfg);
        saveDailyCalendarSyncConfig(ctx.uid, nextCfg);

        if (res.wasCalendarCreated) {
          showToast(
            `Calendario dedicado "${res.calendarName}" creado y empatado (${res.createdCount} bloques subidos)`
          );
        } else if (origin === 'manual') {
          showToast(
            `Empate listo en "${res.calendarName}" · ↑${res.createdCount + res.updatedCount} subidos · ↓${pulledTotal} traídos`
          );
        } else if (pulledTotal > 0) {
          showToast(
            `Google Calendar ("${res.calendarName}"): ${pulledTotal} bloque(s) empatados en tu agenda`
          );
        }
      } catch (err) {
        if (err instanceof GoogleCalendarApiError && err.isAuthError) {
          clearGoogleCalendarAccessToken();
        }
        const msg =
          err instanceof Error
            ? err.message
            : 'No se pudo completar el empate automático con Google Calendar.';
        const errCfg: DailyCalendarSyncConfig = {
          ...dailySyncCtxRef.current.dailyCalendarSync,
          lastError: msg,
          updatedAt: new Date().toISOString(),
        };
        setDailyCalendarSync(errCfg);
        saveDailyCalendarSyncConfig(ctx.uid, errCfg);
        if (origin === 'manual') {
          showToast(msg);
        }
      } finally {
        dailySyncInFlightRef.current = false;
        setDailySyncBusy(false);
      }
    },
    [showToast]
  );

  // Disparo automático todos los días (al cambiar de día o conectar token) + refresco periódico cada 15 min
  useEffect(() => {
    if (!hydrated || !cicloConfig || !gcalAccessToken || !dailyCalendarSync.enabled) return;

    const needsDailyRun = dailyCalendarSync.lastSyncedDateIso !== realTodayIso;
    if (needsDailyRun) {
      void runDailyGoogleCalendarSync('auto_daily');
    }

    if (!dailyCalendarSync.autoPullDaily) return;

    const intervalId = window.setInterval(() => {
      if (!document.hidden) {
        void runDailyGoogleCalendarSync('auto_daily');
      }
    }, 15 * 60 * 1000);

    const onVisibility = () => {
      if (document.hidden) return;
      const latest = dailySyncCtxRef.current.dailyCalendarSync;
      const lastMs = latest.lastSyncedAt ? Date.parse(latest.lastSyncedAt) : 0;
      if (
        latest.lastSyncedDateIso !== dailySyncCtxRef.current.realTodayIso ||
        !lastMs ||
        Date.now() - lastMs > 10 * 60 * 1000
      ) {
        void runDailyGoogleCalendarSync('auto_daily');
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [
    hydrated,
    cicloConfig,
    gcalAccessToken,
    dailyCalendarSync.enabled,
    dailyCalendarSync.autoPullDaily,
    dailyCalendarSync.lastSyncedDateIso,
    realTodayIso,
    runDailyGoogleCalendarSync,
  ]);

  // Empate incremental automático (~3.2 s después de colocar o editar bloques en S.O.P.)
  useEffect(() => {
    if (
      !hydrated ||
      !cicloConfig ||
      !gcalAccessToken ||
      !dailyCalendarSync.enabled ||
      !dailyCalendarSync.autoPushOnEdit
    ) {
      return;
    }
    if (dirtyGcalSlotsRef.current.size === 0 && removedGcalSlotsRef.current.size === 0) {
      return;
    }

    const timer = window.setTimeout(() => {
      void runDailyGoogleCalendarSync('auto_edit');
    }, 3200);

    return () => window.clearTimeout(timer);
  }, [
    hydrated,
    cicloConfig,
    gcalAccessToken,
    dailyCalendarSync.enabled,
    dailyCalendarSync.autoPushOnEdit,
    dirtyGcalRevision,
    runDailyGoogleCalendarSync,
  ]);

  // Métricas y analítica
  const metricasCumplimientoSem = useMemo(
    () =>
      calcularMetricasCumplimientoSemana(
        currentSchedule,
        fechasSemanaActiva,
        dailyObjectives,
        dailyObjectiveMarks,
        catalogoCHR,
        uiState.modoBase24h
      ),
    [currentSchedule, fechasSemanaActiva, dailyObjectives, dailyObjectiveMarks, catalogoCHR, uiState.modoBase24h]
  );

  // =========================================================================
  // MOTOR DE NOTIFICACIONES PROGRAMABLES (PC + CELULAR)
  // =========================================================================
  const handleSnoozeNotification = useCallback(
    (payload: { titulo: string; mensaje: string; targetTab: MainTab; ruleId?: string | null }, minutes: number) => {
      const triggerAtMs = Date.now() + Math.max(1, minutes) * 60 * 1000;
      const item: SnoozedNotificationItem = {
        id: `sn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        occurrenceKey: `snooze:${triggerAtMs}:${payload.titulo.slice(0, 24)}`,
        titulo: payload.titulo,
        mensaje: payload.mensaje,
        triggerAtMs,
        targetTab: payload.targetTab || 'agenda',
        ruleId: payload.ruleId || null,
        sonido: true,
        vibrar: true,
      };
      setSnoozedNotifications((prev) => {
        const next = [...prev, item];
        saveSnoozedNotifications(next);
        return next;
      });
      showToast(`Notificación pospuesta ${minutes} min`);
    },
    [showToast]
  );

  const handleRequestNotificationPermission = useCallback(async () => {
    const nextPerm = await requestBrowserNotificationPermission();
    setNotificationPermission(nextPerm);
    if (nextPerm === 'granted') {
      trackAnalyticsEvent('notificaciones_activadas', { origen: 'Tetascomoplanes' });
      showToast('Notificaciones activadas en este dispositivo');
    } else if (nextPerm === 'denied') {
      showToast('El navegador bloqueó el permiso. Habilítalo en el ícono de candado de la URL.');
    } else if (nextPerm === 'unsupported') {
      showToast('Instala la app en tu pantalla de inicio o ábrela en pestaña nueva para activar avisos nativos.');
    }
  }, [showToast]);

  const handleSendTestNotification = useCallback(
    async (rule?: ScheduledNotificationRule) => {
      let currentPerm = getBrowserNotificationPermission();
      if (currentPerm === 'default') {
        currentPerm = await requestBrowserNotificationPermission();
        setNotificationPermission(currentPerm);
      }

      const now = new Date();
      const ctx = buildNotificationLiveContext({
        now,
        schedulesByDate,
        tasks,
        compliancePct: metricasCumplimientoSem.pctGlobalSemana,
      });

      const titulo = rule
        ? expandNotificationTemplate(rule.titulo, ctx, now) || rule.titulo
        : 'Prueba S.O.P. · PC y Celular';
      const mensaje = rule
        ? expandNotificationTemplate(rule.mensaje, ctx, now) || 'Vista previa de tu alerta programada.'
        : `¡Todo listo! Siguiente bloque: ${ctx.nextBlockLabel}. Tareas pendientes: ${ctx.pendingTasksCount}.`;
      const targetTab = rule?.vincularVista || 'agenda';

      const res = await dispatchSystemNotification({
        titulo,
        mensaje,
        tag: `sop-test-${Date.now()}`,
        targetTab,
        ruleId: rule?.id,
        sonido: rule ? rule.sonido && notificationsConfig.soundEnabled : notificationsConfig.soundEnabled,
        vibrar: rule ? rule.vibrar && notificationsConfig.vibrateEnabled : notificationsConfig.vibrateEnabled,
      });

      const nextHist = appendNotificationHistory({
        id: `hist_${Date.now()}`,
        occurrenceKey: `test:${Date.now()}`,
        source: 'prueba',
        titulo,
        mensaje,
        firedAtIso: now.toISOString(),
        deliveredVia: res.deliveredVia,
        targetTab,
      });
      setNotificationHistory(nextHist);

      if (res.deliveredVia === 'blocked') {
        showToast(
          res.error || 'Autoriza las notificaciones del dispositivo para recibir avisos del sistema'
        );
      } else {
        showToast('Notificación de prueba enviada al dispositivo');
      }
    },
    [
      schedulesByDate,
      tasks,
      metricasCumplimientoSem.pctGlobalSemana,
      notificationsConfig.soundEnabled,
      notificationsConfig.vibrateEnabled,
      showToast,
    ]
  );

  // Escucha clics y posponer desde el Service Worker (notificaciones nativas en PC/Celular)
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const onSwMessage = (event: MessageEvent) => {
      const data = event.data;
      if (!data || typeof data !== 'object') return;
      if (data.type === 'SOP_NOTIFICATION_OPEN') {
        const targetTab = (data.targetTab as MainTab) || 'agenda';
        updateUi({ mainTab: targetTab });
        if (typeof data.hour === 'number' && data.hour >= 0 && data.hour <= 23) {
          updateUi({ selectedHora: data.hour });
        }
      } else if (data.type === 'SOP_NOTIFICATION_SNOOZE') {
        handleSnoozeNotification(
          {
            titulo: String(data.title || 'Recordatorio S.O.P.'),
            mensaje: String(data.body || ''),
            targetTab: (data.targetTab as MainTab) || 'agenda',
            ruleId: data.ruleId || null,
          },
          Number(data.minutes) || 10
        );
      }
    };
    navigator.serviceWorker.addEventListener('message', onSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', onSwMessage);
    };
  }, [updateUi, handleSnoozeNotification]);

  // Evaluador periódico cada 15s + al volver a la pestaña (despertar celular/PC)
  useEffect(() => {
    if (!hydrated || !cicloConfig || !notificationsConfig.enabled) return;

    let cancelled = false;
    const evaluateDue = async () => {
      if (cancelled) return;
      const now = new Date();
      setNotificationPermission(getBrowserNotificationPermission());
      const firedLog = loadFiredNotificationLog(now.getTime());
      const dueList = computeDueNotifications({
        now,
        config: notificationsConfig,
        schedulesByDate,
        tasks,
        firedKeys: firedLog,
        snoozedItems: snoozedNotifications,
        compliancePct: metricasCumplimientoSem.pctGlobalSemana,
      });

      if (dueList.length === 0) return;

      let snoozeChanged = false;
      const firedSnoozeKeys = new Set<string>();

      for (const item of dueList) {
        firedLog[item.occurrenceKey] = now.getTime();
        if (item.source === 'pospuesta') {
          firedSnoozeKeys.add(item.occurrenceKey);
          snoozeChanged = true;
        }

        const res = await dispatchSystemNotification({
          titulo: item.titulo,
          mensaje: item.mensaje,
          tag: item.occurrenceKey,
          targetTab: item.targetTab,
          isoDate: item.isoDate,
          hour: item.hour,
          ruleId: item.ruleId,
          sonido: item.sonido,
          vibrar: item.vibrar,
        });

        if (cancelled) return;

        const nextHist = appendNotificationHistory({
          id: `hist_${now.getTime()}_${Math.random().toString(36).slice(2, 6)}`,
          occurrenceKey: item.occurrenceKey,
          source: item.source,
          titulo: item.titulo,
          mensaje: item.mensaje,
          firedAtIso: now.toISOString(),
          deliveredVia: res.deliveredVia,
          targetTab: item.targetTab,
        });
        setNotificationHistory(nextHist);
      }

      saveFiredNotificationLog(firedLog);
      if (snoozeChanged) {
        setSnoozedNotifications((prev) => {
          const next = prev.filter((s) => !firedSnoozeKeys.has(s.occurrenceKey));
          saveSnoozedNotifications(next);
          return next;
        });
      }
    };

    void evaluateDue();
    const intervalId = window.setInterval(() => {
      void evaluateDue();
    }, 15000);

    const onVisibility = () => {
      if (!document.hidden) {
        void evaluateDue();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [
    hydrated,
    cicloConfig,
    notificationsConfig,
    schedulesByDate,
    tasks,
    snoozedNotifications,
    metricasCumplimientoSem.pctGlobalSemana,
  ]);

  const matrixAnalysis = useMemo(
    () =>
      calcularAnalisisSemanal(
        schedulesByDate,
        minutesByDateHour,
        fechasSemanaActiva,
        categorias,
        uiState.selectedWeekNum
      ),
    [schedulesByDate, minutesByDateHour, fechasSemanaActiva, categorias, uiState.selectedWeekNum]
  );

  const rangosSemanaActiva = useMemo(() => {
    const map = {} as Record<DiaNombre, ReturnType<typeof evaluarRangosActivosDelDia>>;
    DIAS.forEach((d) => {
      map[d] = evaluarRangosActivosDelDia(fechasSemanaActiva[d], tasks10d, tasks15d, customRanges);
    });
    return map;
  }, [fechasSemanaActiva, tasks10d, tasks15d, customRanges]);

  const rangosDiaActivo = rangosSemanaActiva[uiState.selectedDia] || [];

  const fechasNoPasadas = useMemo(() => {
    const realTodayDate = parseIsoDate(realTodayIso);
    return resolverFechasNoPasadas(
      fechaDiaActivo.dateObj,
      realTodayDate,
      effectiveBaseYear
    );
  }, [fechaDiaActivo.dateObj, realTodayIso, effectiveBaseYear]);

  const datosManana = useMemo(() => {
    const dNext = fechasNoPasadas.diaSiguienteInfo.dateObj;
    const { info, horasVacias } = obtenerHorasVaciasDeFecha(
      dNext,
      schedulesByDate,
      effectiveBaseYear
    );
    const clusterObj = resolveClusterForDate(dailyClusters, info.isoDate);
    const clusterStats = contarCamposCluster(clusterObj);
    return { info, horasVacias, clusterObj, clusterStats };
  }, [fechasNoPasadas, schedulesByDate, dailyClusters, effectiveBaseYear]);

  // Siempre representa el día real de mañana (hoy local + 1), independiente del día clickeado en Agenda
  const datosMananaReal = useMemo(() => {
    const baseReal = fechasNoPasadas.hoyRealDate;
    const dMananaReal = new Date(baseReal.getFullYear(), baseReal.getMonth(), baseReal.getDate() + 1);
    const { info, horasVacias } = obtenerHorasVaciasDeFecha(
      dMananaReal,
      schedulesByDate,
      effectiveBaseYear
    );
    const clusterObj = resolveClusterForDate(dailyClusters, info.isoDate);
    const clusterStats = contarCamposCluster(clusterObj);
    return { info, horasVacias, clusterObj, clusterStats };
  }, [fechasNoPasadas.hoyRealDate, schedulesByDate, dailyClusters, effectiveBaseYear]);

  // Diario & Proyecto de la semana (indexado por semana ISO!)
  const configDiarioSemanaActiva = useMemo(() => {
    const base = diarioMatrix.porSemana[currentIsoWeekKey] || {};
    const catD = diarioMatrix.catalogoDiarios || DIARIO_MATRIX_DEFAULT.catalogoDiarios;
    const catP = diarioMatrix.catalogoProyectos || DIARIO_MATRIX_DEFAULT.catalogoProyectos;
    return {
      diario: base.diario || catD[0] || 'Diario Estratégico',
      proyecto: base.proyecto || catP[0] || 'S.O.P. V6',
      tipoSemana: base.tipoSemana || TIPOS_SEMANA[0],
      modoSemana: base.modoSemana || MODOS_SEMANA[0],
      objetivo: base.objetivo || '',
      porDia: base.porDia || {},
    };
  }, [diarioMatrix, currentIsoWeekKey]);

  const coachSnapshot = useMemo(
    () =>
      buildCoachSnapshot({
        selectedDia: uiState.selectedDia,
        selectedYear: uiState.selectedYear,
        selectedMonthIdx: uiState.selectedMonthIdx,
        selectedWeekNum: uiState.selectedWeekNum,
        currentIsoWeekKey,
        fechasSemanaActiva,
        currentSchedule,
        bloquesDia,
        categorias,
        matrixAnalysis,
        metricasCumplimientoSem,
        dailyObjectives,
        diaryEntries,
        tasks,
        rangosSemanaActiva,
        enfoquesMatrix,
        clusterDiaActivo: resolveClusterForDate(dailyClusters, fechaDiaActivo.isoDate),
        horasVaciasManana: datosMananaReal.horasVacias.length,
        configSemana: configDiarioSemanaActiva,
      }),
    [
      uiState.selectedDia,
      uiState.selectedYear,
      uiState.selectedMonthIdx,
      uiState.selectedWeekNum,
      currentIsoWeekKey,
      fechasSemanaActiva,
      currentSchedule,
      bloquesDia,
      categorias,
      matrixAnalysis,
      metricasCumplimientoSem,
      dailyObjectives,
      diaryEntries,
      tasks,
      rangosSemanaActiva,
      enfoquesMatrix,
      dailyClusters,
      fechaDiaActivo.isoDate,
      datosMananaReal.horasVacias.length,
      configDiarioSemanaActiva,
    ]
  );

  const handleCoachNavigateView = useCallback((view: CoachSuggestedView) => {
    if (view === 'agenda') {
      updateUi({ mainTab: 'agenda', navSubView: 'semana' });
    } else if (view === 'diario') {
      updateUi({ mainTab: 'diario' });
    } else if (view === 'tareas') {
      updateUi({ mainTab: 'botmatrix', botMatrixTab: 'tareas' });
    } else {
      updateUi({ mainTab: 'botmatrix', botMatrixTab: 'cumplimiento' });
    }
  }, []);

  const getDiarioProyectoDeDia = useCallback(
    (diaNombre: DiaNombre) => {
      const override = configDiarioSemanaActiva.porDia[diaNombre] || {};
      return {
        diario: override.diario || configDiarioSemanaActiva.diario,
        proyecto: override.proyecto || configDiarioSemanaActiva.proyecto,
      };
    },
    [configDiarioSemanaActiva]
  );

  const nivelesEnfoque = useMemo(
    (): Array<[string, string, string]> => [
      ['periodo', 'Periodo Presidencial', uiState.selectedPeriodo],
      ['anio', 'Año', uiState.selectedYear],
      ['semestre', 'Semestre', `${uiState.selectedYear}-S${Math.floor(uiState.selectedMonthIdx / 6) + 1}`],
      ['trimestre', 'Trimestre', `${uiState.selectedYear}-T${Math.floor(uiState.selectedMonthIdx / 3) + 1}`],
      ['mes', 'Mes', `${uiState.selectedYear}-${uiState.selectedMonthIdx}`],
      ['quincena15', `Quincena 15d (${info10y15Activo.quincenaLabel})`, info10y15Activo.quincenaKey],
      ['decena10', `Decena 10d (${info10y15Activo.decenaLabel})`, info10y15Activo.decenaKey],
      ['semana', 'Semana', currentIsoWeekKey],
      ['dia', 'Día', fechaDiaActivo.isoDate],
    ],
    [
      uiState.selectedPeriodo,
      uiState.selectedYear,
      uiState.selectedMonthIdx,
      info10y15Activo,
      currentIsoWeekKey,
      fechaDiaActivo.isoDate,
    ]
  );

  const enfoqueVigente = useMemo((): [string, string] | null => {
    const found = nivelesEnfoque
      .slice()
      .reverse()
      .find((x) => ((enfoquesMatrix[x[0]] || {})[x[2]] || '').trim() !== '');
    return found ? [found[1], enfoquesMatrix[found[0]][found[2]]] : null;
  }, [nivelesEnfoque, enfoquesMatrix]);

  // Pool determinista de noticias (SIN Math.random dentro de useMemo!)
  const poolNoticias = useMemo(
    () =>
      construirPoolNoticias({
        newsConfig,
        fechaDiaActivo,
        hoyRealDate: fechasNoPasadas.hoyRealDate,
        calendarMarkers,
        matrixAnalysis,
        metricasCumplimientoSem,
        tasks,
        tasks10d,
        tasks15d,
        customRanges,
        rangosDiaActivo,
        diaryEntries,
        enfoquesMatrix,
        nivelesEnfoque,
        selectedWeekNum: uiState.selectedWeekNum,
        info10y15Activo,
        datosManana: datosMananaReal,
        dailyClusters,
        configDiarioSemanaActiva,
      }),
    [
      newsConfig,
      fechaDiaActivo,
      fechasNoPasadas.hoyRealDate,
      calendarMarkers,
      matrixAnalysis,
      metricasCumplimientoSem,
      tasks,
      tasks10d,
      tasks15d,
      customRanges,
      rangosDiaActivo,
      diaryEntries,
      enfoquesMatrix,
      nivelesEnfoque,
      uiState.selectedWeekNum,
      info10y15Activo,
      datosMananaReal,
      dailyClusters,
      configDiarioSemanaActiva,
    ]
  );

  const avanzarNoticia = useCallback(() => {
    setNewsRep(1);
    setTickerCycleKey((prev) => prev + 1);
    if (poolNoticias.length <= 1) {
      setNewsIdx(0);
      return;
    }
    if (newsConfig.modoRandom) {
      setNewsIdx((prev) => {
        let next = Math.floor(Math.random() * poolNoticias.length);
        if (next === prev) next = (prev + 1) % poolNoticias.length;
        return next;
      });
    } else {
      setNewsIdx((prev) => (prev + 1) % poolNoticias.length);
    }
  }, [poolNoticias.length, newsConfig.modoRandom]);

  // Mutaciones de horarios indexados por fecha ISO
  const setCeldaEnFecha = useCallback((isoDate: string, hora: number, cell: CeldaHora) => {
    setSchedulesByDate((prev) => {
      const next = { ...prev };
      const day = { ...(next[isoDate] || {}), [hora]: cell };
      const comp = compactarDia(day);
      if (comp) next[isoDate] = comp;
      else delete next[isoDate];
      return next;
    });
    trackAnalyticsEvent('hora_modificada', { categoria: cell.categoria });
  }, []);

  const toggleCumplimientoHora = useCallback(
    (dia: DiaNombre, hora: number, forzar: 'Cumplido' | 'Pendiente' | null = null) => {
      const iso = fechasSemanaActiva[dia].isoDate;
      setSchedulesByDate((prev) => {
        const next = { ...prev };
        const cur = next[iso]?.[hora]
          ? { ...crearCeldaHoraDefault(), ...next[iso][hora] }
          : crearCeldaHoraDefault();
        const nuevoEstado = forzar || (cur.estado === 'Cumplido' ? 'Pendiente' : 'Cumplido');
        const comp = compactarDia({ ...(next[iso] || {}), [hora]: { ...cur, estado: nuevoEstado } });
        if (comp) next[iso] = comp;
        else delete next[iso];
        return next;
      });
      trackAnalyticsEvent('hora_cumplimiento_cambiado', { dia });
    },
    [fechasSemanaActiva]
  );

  const handleQuickSaveHour = useCallback((isoDate: string, hora: number, patch: Partial<CeldaHora>) => {
    setSchedulesByDate((prev) => {
      const next = { ...prev };
      const existing = next[isoDate]?.[hora]
        ? { ...crearCeldaHoraDefault(), ...next[isoDate][hora] }
        : crearCeldaHoraDefault();
      const updated = { ...existing, ...patch };
      const comp = compactarDia({ ...(next[isoDate] || {}), [hora]: updated });
      if (comp) next[isoDate] = comp;
      else delete next[isoDate];
      return next;
    });
    trackAnalyticsEvent('hora_modificada', { modo: 'quick_bloques_dia' });
  }, []);

  const handleDropHabitOnHour = useCallback(
    (isoDate: string, hora: number, habit: DraggedHabitPayload) => {
      const hh = `${String(hora).padStart(2, '0')}:00`;
      setSchedulesByDate((prev) => {
        const res = applyHabitDropToHourCell({
          schedulesByDate: prev,
          isoDate,
          hora,
          habit,
          categorias,
        });
        if (res.alreadyPresent) {
          showToast(`"${habit.nombre}" ya estaba en las ${hh}`);
          return prev;
        }
        showToast(
          res.assignedAsPrimaryActivity
            ? `Hábito "${habit.nombre}" colocado en las ${hh}`
            : `Hábito "${habit.nombre}" agregado al bloque de las ${hh}`
        );
        return res.nextSchedules;
      });
      setIsDraggingHabit(false);
    },
    [categorias, showToast]
  );

  const handleDropHabitOnBlock = useCallback(
    (isoDate: string, _blockId: string, blockHours: number[], habit: DraggedHabitPayload) => {
      setSchedulesByDate((prev) => {
        const res = applyHabitDropToDayBlock({
          schedulesByDate: prev,
          isoDate,
          blockHours,
          habit,
          categorias,
        });
        if (!res.added || res.targetHora === null) {
          showToast(`"${habit.nombre}" ya está en todas las horas de este bloque`);
          return prev;
        }
        showToast(
          `Hábito "${habit.nombre}" soltado a las ${String(res.targetHora).padStart(2, '0')}:00`
        );
        return res.nextSchedules;
      });
      setIsDraggingHabit(false);
    },
    [categorias, showToast]
  );

  const handleRemoveHabitFromHour = useCallback(
    (isoDate: string, hora: number, habitName: string) => {
      setSchedulesByDate((prev) =>
        removeHabitFromHourCell({
          schedulesByDate: prev,
          isoDate,
          hora,
          habitName,
        })
      );
      showToast(`Hábito "${habitName}" retirado de las ${String(hora).padStart(2, '0')}:00`);
    },
    [showToast]
  );

  const handleQuickAddCHR = useCallback(
    (item: Omit<CHRItem, 'id'>) => {
      const newId = `chr_${Date.now()}`;
      setCatalogoCHR((prev) => [...prev, { ...item, id: newId }]);
      showToast(`${item.tipo} "${item.nombre}" añadido a la Bolsa de Hábitos`);
    },
    [showToast]
  );

  const handleApplyAutoFillBatch = useCallback(
    (proposal: BatchAutoFillProposal) => {
      setSchedulesByDate((prev) => {
        const res = applyAutoFillProposalToSchedules(prev, proposal);
        if (res.updatedCount === 0) {
          showToast('Los bloques sugeridos ya estaban completos');
          return prev;
        }
        showToast(
          `Rellenado automático aplicado en ${res.updatedCount} ${res.updatedCount === 1 ? 'bloque' : 'bloques'}`
        );
        return res.nextSchedules;
      });
      setDismissedAutoFillIds((prev) => {
        const next = new Set(prev);
        next.add(proposal.id);
        return next;
      });
    },
    [showToast]
  );

  const handleDismissAutoFillProposal = useCallback((id: string) => {
    setDismissedAutoFillIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  }, []);

  const proactiveAutoFillProposals = useMemo(
    () =>
      detectProactiveWeekAutoFillSuggestions({
        schedulesByDate,
        fechasSemanaActiva,
        dismissedIds: dismissedAutoFillIds,
        maxResults: 4,
      }),
    [schedulesByDate, fechasSemanaActiva, dismissedAutoFillIds]
  );

  const pintarCeldaConPincel = useCallback(
    (dia: DiaNombre, hora: number) => {
      const iso = fechasSemanaActiva[dia].isoDate;
      if (activeBrushTool.kind === 'eraser') {
        setSchedulesByDate((prev) => {
          const next = { ...prev };
          const day = { ...(next[iso] || {}), [hora]: crearCeldaHoraDefault() };
          const comp = compactarDia(day);
          if (comp) next[iso] = comp;
          else delete next[iso];
          return next;
        });
        return;
      }

      if (activeBrushTool.kind === 'category') {
        const catKey = categorias[activeBrushTool.catKey]
          ? activeBrushTool.catKey
          : Object.keys(categorias).find((k) => k !== 'Sin Asignar') || 'Sin Asignar';
        const catCfg = categorias[catKey];
        const customAct = brushActivityText.trim();
        setSchedulesByDate((prev) => {
          const next = { ...prev };
          const cur = next[iso]?.[hora]
            ? { ...crearCeldaHoraDefault(), ...next[iso][hora] }
            : crearCeldaHoraDefault();
          const nextActividad =
            customAct ||
            (cur.categoria === catKey && cur.actividad.trim()
              ? cur.actividad
              : catCfg?.shortLabel || '');
          const updated: CeldaHora = {
            ...cur,
            categoria: catKey,
            actividad: nextActividad,
          };
          const comp = compactarDia({ ...(next[iso] || {}), [hora]: updated });
          if (comp) next[iso] = comp;
          else delete next[iso];
          return next;
        });
      }
    },
    [fechasSemanaActiva, activeBrushTool, categorias, brushActivityText]
  );

  const marcarHorasDiaEnLote = (dia: DiaNombre) => {
    const iso = fechasSemanaActiva[dia].isoDate;
    setSchedulesByDate((prev) => {
      const next = { ...prev };
      const day = { ...(next[iso] || {}) };
      HORAS.forEach((h) => {
        const c = day[h];
        if (!c) return;
        const asg =
          (c.categoria && c.categoria !== 'Sin Asignar') || (c.actividad && c.actividad.trim() !== '');
        if (asg) day[h] = { ...c, estado: 'Cumplido' };
      });
      const comp = compactarDia(day);
      if (comp) next[iso] = comp;
      return next;
    });
    showToast(`Horas asignadas marcadas con X en ${dia}`);
  };

  const propagarCeldaFija = () => {
    const c = currentSchedule[uiState.selectedDia][uiState.selectedHora];
    if (c.tipoAsignacion !== 'Fija') return;
    const diasTarget =
      uiState.diasReplica && uiState.diasReplica.length > 0 ? uiState.diasReplica : null;
    const startDate = new Date(fechaDiaActivo.dateObj);
    const yr = Number(uiState.selectedYear);
    const mIdx = Number(uiState.selectedMonthIdx);
    let endDate = new Date(startDate);

    if (c.alcanceFijo === 'semana') {
      endDate = new Date(fechasSemanaActiva.Domingo.dateObj);
    } else if (c.alcanceFijo === 'mes') {
      endDate = new Date(yr, mIdx + 1, 0);
    } else if (c.alcanceFijo === 'trimestre') {
      const mEnd = Math.floor(mIdx / 3) * 3 + 3;
      endDate = new Date(yr, mEnd, 0);
    } else if (c.alcanceFijo === 'semestre') {
      const mEnd = Math.floor(mIdx / 6) * 6 + 6;
      endDate = new Date(yr, mEnd, 0);
    } else if (c.alcanceFijo === 'anio') {
      endDate = new Date(yr, 11, 31);
    } else {
      const lastYear = Number(aniosDelPeriodoActivo[aniosDelPeriodoActivo.length - 1]) || yr + 3;
      endDate = new Date(lastYear, 11, 31);
    }

    setSchedulesByDate((prev) => {
      const next = { ...prev };
      const cursor = new Date(startDate);
      let safety = 0;
      while (cursor <= endDate && safety < 1500) {
        const dName = DIAS[(cursor.getDay() + 6) % 7];
        const matchDay = diasTarget
          ? diasTarget.includes(dName)
          : c.alcanceFijo === 'semana'
          ? true
          : dName === uiState.selectedDia;
        if (matchDay) {
          const iso = formatIsoDate(cursor);
          const comp = compactarDia({
            ...(next[iso] || {}),
            [uiState.selectedHora]: { ...c },
          });
          if (comp) next[iso] = comp;
        }
        cursor.setDate(cursor.getDate() + 1);
        safety++;
      }
      return next;
    });
    showToast(`Bloque fijo replicado hasta fin de ${c.alcanceFijo}`);
  };

  const navegarAWeekTarget = (target: WeekTargetSpec) => {
    const targetFechas = getFechasDeSemana(target.year, target.monthIdx, target.weekNum);
    navegarAFechaSOP(targetFechas.Lunes.dateObj, { mainTab: 'agenda', navSubView: 'semana' });
  };

  const aplicarPlantillaSemanalADestino = (
    templateToApply: SopWeeklyTemplate,
    target: WeekTargetSpec,
    opts?: { onlyEmpty?: boolean; sourceLabel?: string; navigateToTarget?: boolean }
  ) => {
    const targetFechas = getFechasDeSemana(target.year, target.monthIdx, target.weekNum);
    const onlyEmpty = Boolean(opts?.onlyEmpty);
    const res = applyWeeklyTemplateToFechas(schedulesByDate, targetFechas, templateToApply, {
      onlyEmpty,
    });
    setSchedulesByDate(res.nextSchedules);
    if (opts?.navigateToTarget) {
      navegarAWeekTarget(target);
    }
    const destinoLabel = `Semana ${target.weekNum} · ${MESES[target.monthIdx]} ${target.year}`;
    showToast(
      onlyEmpty
        ? `${opts?.sourceLabel || 'Plantilla 7×24'} aplicada en ${res.appliedCells} huecos de ${destinoLabel}`
        : `${opts?.sourceLabel || 'Plantilla 7×24'} aplicada a ${destinoLabel} (${res.appliedCells}h)`
    );
  };

  const copiarOTrasladarSemana = (
    source: WeekTargetSpec,
    target: WeekTargetSpec,
    opts: {
      mode: 'copy' | 'move';
      onlyEmpty?: boolean;
      sourceLabel?: string;
      navigateToTarget?: boolean;
    }
  ) => {
    const sourceFechas = getFechasDeSemana(source.year, source.monthIdx, source.weekNum);
    const targetFechas = getFechasDeSemana(target.year, target.monthIdx, target.weekNum);
    const res = copyOrMoveWeekSchedule({
      schedulesByDate,
      minutesByDateHour,
      sourceFechas,
      targetFechas,
      mode: opts.mode,
      onlyEmpty: opts.onlyEmpty,
    });
    if (res.sameWeek) {
      showToast('La semana destino es la misma que la semana origen; elige otra semana.');
      return;
    }
    if (res.copiedHours === 0 && res.copiedMinuteHours === 0) {
      showToast(
        opts.onlyEmpty
          ? 'La semana destino ya tiene esas horas ocupadas (no hubo huecos libres para copiar).'
          : 'La semana origen no tiene horas asignadas para copiar.'
      );
      return;
    }
    setSchedulesByDate(res.nextSchedules);
    setMinutesByDateHour(res.nextMinutes);
    if (opts.navigateToTarget !== false) {
      navegarAWeekTarget(target);
    }
    const destinoLabel = `Semana ${target.weekNum} · ${MESES[target.monthIdx]} ${target.year}`;
    const verbo = opts.mode === 'move' ? 'trasladada' : 'copiada';
    const totalDetalle =
      res.copiedMinuteHours > 0
        ? `${res.copiedHours}h + ${res.copiedMinuteHours} bloques por minuto`
        : `${res.copiedHours}h`;
    showToast(
      `${opts.sourceLabel || 'Semana'} ${verbo} a ${destinoLabel} (${totalDetalle})`
    );
  };

  const clonarSemanaAnteriorAActual = () => {
    const prevFechas = getFechasDeSemanaAnterior(fechasSemanaActiva);
    const res = copyOrMoveWeekSchedule({
      schedulesByDate,
      minutesByDateHour,
      sourceFechas: prevFechas,
      targetFechas: fechasSemanaActiva,
      mode: 'copy',
      onlyEmpty: false,
    });

    if (res.copiedHours === 0 && res.copiedMinuteHours === 0) {
      showToast('La semana anterior no tiene horas asignadas; usa la Plantilla Base S.O.P.');
      return;
    }

    setSchedulesByDate(res.nextSchedules);
    setMinutesByDateHour(res.nextMinutes);
    showToast(`Se copiaron ${res.copiedHours} horas desde la semana anterior`);
  };

  const toggleObjetivoFranklin = (obj: DailyObjective, iso: string) => {
    const nuevo = !verificarCumplimientoObjetivoEnFecha(obj, iso, dailyObjectiveMarks, catalogoCHR);
    setDailyObjectiveMarks((prev) => {
      const next = { ...prev };
      const dm = { ...(next[iso] || {}) };
      if (nuevo) dm[obj.id] = true;
      else delete dm[obj.id];
      if (Object.keys(dm).length) next[iso] = dm;
      else delete next[iso];
      return next;
    });
    if (obj.chrId) {
      setCatalogoCHR((prev) =>
        prev.map((it) =>
          it.id !== obj.chrId || it.tipo !== 'Rutina'
            ? it
            : {
                ...it,
                cumplimiento: {
                  ...(it.cumplimiento || {}),
                  [iso]: nuevo ? Number(it.vecesDia) || 1 : 0,
                },
              }
        )
      );
    }
  };

  const asignarTareaConBot = (t: TaskItem, diaTarget: DiaNombre = uiState.selectedDia) => {
    const iso = fechasSemanaActiva[diaTarget].isoDate;
    const hora = HORAS.find((h) => {
      const c = currentSchedule[diaTarget][h];
      return c.aceptaTareas && !c.actividad && c.categoria === 'Sin Asignar';
    });
    if (hora === undefined) {
      showToast('No hay horas libres que acepten tareas en este día');
      return;
    }
    setCeldaEnFecha(iso, hora, {
      ...currentSchedule[diaTarget][hora],
      categoria: t.categoria,
      actividad: t.titulo,
      prioridad: t.prioridad,
    });
    const etiqueta = `${fechasSemanaActiva[diaTarget].etiquetaCompleta} · ${String(hora).padStart(2, '0')}:00`;
    setTasks((prev) => prev.map((x) => (x.id === t.id ? { ...x, asignada: etiqueta } : x)));
    showToast(`Tarea asignada: ${etiqueta}`);
  };

  const repartirTareasPendientes = () => {
    const usadas = new Set<string>();
    const plan: Array<{ tk: TaskItem; d: DiaNombre; h: number }> = [];
    tasks
      .filter((x) => !x.asignada)
      .forEach((tk) => {
        for (const d of DIAS) {
          const h = HORAS.find((x) => {
            const c = currentSchedule[d][x];
            return c.aceptaTareas && !c.actividad && c.categoria === 'Sin Asignar' && !usadas.has(`${d}-${x}`);
          });
          if (h !== undefined) {
            usadas.add(`${d}-${h}`);
            plan.push({ tk, d, h });
            break;
          }
        }
      });
    if (!plan.length) {
      showToast('No hay tareas pendientes o no quedan horas libres');
      return;
    }
    setSchedulesByDate((prev) => {
      const next = { ...prev };
      plan.forEach(({ tk, d, h }) => {
        const iso = fechasSemanaActiva[d].isoDate;
        const cur = next[iso]?.[h] || crearCeldaHoraDefault();
        const comp = compactarDia({
          ...(next[iso] || {}),
          [h]: {
            ...cur,
            categoria: tk.categoria || 'Sin Asignar',
            actividad: tk.titulo,
            prioridad: tk.prioridad || 'Media',
          },
        });
        if (comp) next[iso] = comp;
      });
      return next;
    });
    setTasks((prev) =>
      prev.map((x) => {
        const p = plan.find((q) => q.tk.id === x.id);
        return p
          ? { ...x, asignada: `${fechasSemanaActiva[p.d].etiquetaCompleta} · ${String(p.h).padStart(2, '0')}:00` }
          : x;
      })
    );
    showToast(`${plan.length} tarea(s) repartidas en huecos libres`);
  };

  const navegarAFechaSOP = (
    dateObj: Date,
    opciones: {
      hora?: number;
      mainTab?: MainTab;
      botMatrixTab?: BotMatrixTab;
      navSubView?: UiState['navSubView'];
      mobileDrill?: UiState['mobileDrill'];
      clusterIso?: string;
    } = {}
  ) => {
    const info = mapearDateObjACalendarioSOP(dateObj, effectiveBaseYear);
    const patch: Partial<UiState> = {
      selectedPeriodo: info.periodoId,
      selectedYear: info.anio,
      selectedSemester: Math.floor(info.mesIdx / 6) + 1,
      selectedTrimester: Math.floor(info.mesIdx / 3) + 1,
      selectedMonthIdx: info.mesIdx,
      selectedWeekNum: info.semanaNum,
      selectedDia: info.diaNombre,
    };
    if (opciones.hora !== undefined) patch.selectedHora = opciones.hora;
    if (opciones.mainTab) patch.mainTab = opciones.mainTab;
    if (opciones.botMatrixTab) patch.botMatrixTab = opciones.botMatrixTab;
    if (opciones.navSubView) patch.navSubView = opciones.navSubView;
    if (opciones.mobileDrill) patch.mobileDrill = opciones.mobileDrill;
    updateUi(patch);
    if (opciones.clusterIso) setClusterTargetIso(opciones.clusterIso);
  };

  const setCampoCluster = (isoOrMonth: string, key: DailyClusterFieldKey, valor: string) => {
    setDailyClusters((prev) => applyClusterFieldUpdate(prev, isoOrMonth, key, valor));
  };

  const setCampoDayReport = (isoDate: string, key: DailyClusterFieldKey, valor: string) => {
    setDailyClusters((prev) => applyDayReportClusterFieldUpdate(prev, isoDate, key, valor));
  };

  const toggleLogroConseguido = (isoDate: string) => {
    setDailyClusters((prev) => toggleDailyLogroConseguido(prev, isoDate));
  };

  const toggleDayReportLogro = (isoDate: string) => {
    setDailyClusters((prev) => toggleDayReportLogroConseguido(prev, isoDate));
  };

  const setEnfoqueNivel = (nivel: string, key: string, val: string) => {
    setEnfoquesMatrix((prev) => ({
      ...prev,
      [nivel]: { ...(prev[nivel] || {}), [key]: val },
    }));
  };

  const confirmarGuardarRangoConFechaInicio = () => {
    if (!pendingRangeModal) return;
    const dur = Math.max(1, Number(pendingRangeModal.diasRango) || 10);
    const fIni = pendingRangeModal.fechaInicio || fechaDiaActivo.isoDate;
    const fFin = sumarDiasAFechaIso(fIni, dur);
    const nuevoItem: RangeTaskItem = {
      id: pendingRangeModal.idExistente || `rng_${Date.now()}`,
      titulo: pendingRangeModal.titulo,
      clasificacion: pendingRangeModal.clasificacion,
      canon: pendingRangeModal.canon,
      prioridad: pendingRangeModal.prioridad,
      diasRango: dur,
      fechaInicio: fIni,
      fechaFin: fFin,
      repetirCiclo: !!pendingRangeModal.repetirCiclo,
      color: pendingRangeModal.color,
      spaceId: pendingRangeModal.spaceId || null,
      decenaKey: info10y15Activo.decenaKey,
      quincenaKey: info10y15Activo.quincenaKey,
      hecha: false,
    };

    if (pendingRangeModal.destino === '10d') {
      setTasks10d((prev) =>
        pendingRangeModal.idExistente
          ? prev.map((x) => (x.id === pendingRangeModal.idExistente ? nuevoItem : x))
          : [nuevoItem, ...prev]
      );
    } else if (pendingRangeModal.destino === '15d') {
      setTasks15d((prev) =>
        pendingRangeModal.idExistente
          ? prev.map((x) => (x.id === pendingRangeModal.idExistente ? nuevoItem : x))
          : [nuevoItem, ...prev]
      );
    } else {
      setCustomRanges((prev) =>
        pendingRangeModal.idExistente
          ? prev.map((x) => (x.id === pendingRangeModal.idExistente ? nuevoItem : x))
          : [nuevoItem, ...prev]
      );
    }

    if (pendingRangeModal.aplicarEnHoraTabla) {
      const startDt = parseIsoDate(fIni);
      const rawHora = Number(pendingRangeModal.horaTabla);
      const horaDest = Number.isFinite(rawHora) ? Math.max(0, Math.min(23, Math.trunc(rawHora))) : 8;
      const maxPaintDays = Math.min(dur, 366);
      setSchedulesByDate((prev) => {
        const next = { ...prev };
        for (let offset = 0; offset < maxPaintDays; offset++) {
          const curDate = new Date(startDt);
          curDate.setDate(curDate.getDate() + offset);
          const iso = formatIsoDate(curDate);
          const cur = next[iso]?.[horaDest] || crearCeldaHoraDefault();
          const comp = compactarDia({
            ...(next[iso] || {}),
            [horaDest]: {
              ...cur,
              categoria: nuevoItem.canon,
              actividad: `[Día ${offset + 1}/${dur} · ${nuevoItem.clasificacion}] ${nuevoItem.titulo}`,
              prioridad: nuevoItem.prioridad,
            },
          });
          if (comp) next[iso] = comp;
        }
        return next;
      });
    }

    setPendingRangeModal(null);
    showToast(`Rango de ${dur} días activado: ${fIni} al ${fFin}`);
  };

  // Exportación / Importación validada / Cierre
  const descargarBlob = (nombre: string, blob: Blob) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = nombre;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  const exportarJSON = () => {
    if (!cicloConfig) return;
    descargarBlob(
      `sop_v6_respaldo_${cicloConfig.anioBase}.json`,
      new Blob([JSON.stringify(buildSnapshot(), null, 2)], { type: 'application/json' })
    );
  };

  const exportarXLSX = async () => {
    if (!cicloConfig) return;
    try {
      await exportarExcelCompleto({
        anioBase: cicloConfig.anioBase,
        currentIsoWeekKey,
        fechaDiaActivoIso: fechaDiaActivo.isoDate,
        schedulesByDate,
        minutesByDateHour,
        diaryEntries,
        finanzas,
        ingresos,
        dailyClusters,
        tasks10d,
        tasks15d,
        customRanges,
        dailyObjectives,
        dailyObjectiveMarks,
        metricasCumplimientoSem,
      });
      showToast('Libro Excel (.xlsx) de 9 hojas descargado');
    } catch {
      showToast('No se pudo exportar el archivo Excel');
    }
  };

  const importarJSON = (file: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ''));
        const validation = validarSnapshotImportado(parsed);
        if (!validation.ok) {
          showToast(`Importación rechazada: ${validation.error}`);
          return;
        }
        aplicarSnapshot(validation.data);
        showToast(
          validation.migratedLegacy
            ? 'Respaldo importado correctamente'
            : 'Respaldo validado e importado correctamente'
        );
      } catch {
        showToast('Error: el archivo seleccionado no es un JSON válido');
      }
    };
    reader.readAsText(file);
  };

  const cerrarCiclo = async () => {
    exportarJSON();
    await exportarXLSX();
    if (cloudUser) await deleteSnapshotFromFirestore(cloudUser.uid);
    await clearAllLocalStorageAndIdb(cloudUser?.uid || null);
    setShowCierre(false);
    resetEstadoEnMemoria();
    showToast('Ciclo exportado y reiniciado');
  };

  const activeBlockObj = useMemo(
    () =>
      bloquesDia.find((b) => b.id === uiState.selectedBlockId) ||
      bloquesDia[0] ||
      DEFAULT_BLOQUES_DIA[0],
    [bloquesDia, uiState.selectedBlockId]
  );
  const horasDelBloqueActivo = useMemo(
    () => generarHorasDeBloque(activeBlockObj.horaInicio, activeBlockObj.horaFin),
    [activeBlockObj]
  );

  // =========================================================================
  // PANTALLA DE CARGA, INICIO DE SESIÓN ÚNICO (GOOGLE) E INICIALIZACIÓN DE CICLO
  // =========================================================================
  if (!authReady || resolvingRedirect || !hydrated) {
    return (
      <AuthLoadingScreen
        cloudUser={cloudUser}
        statusLabel={
          resolvingRedirect
            ? 'Completando verificación de tu cuenta de Google…'
            : cloudUser
              ? cloudSyncStatus
              : 'Verificando sesión guardada…'
        }
        onFallbackLocal={!cloudUser ? handleContinueLocal : undefined}
      />
    );
  }

  // Gate de cuenta única con Google (misma pestaña sin popup en navegador directo + popup síncrono en iframe)
  if (isFirebaseConfigured() && !cloudUser && !guestMode) {
    return (
      <AuthGate
        cloudAuthBusy={cloudAuthBusy}
        authStepLabel={authStepLabel}
        authError={authError}
        authSuggestRedirect={authSuggestRedirect}
        hasLocalBrowserData={hasLocalBrowserData}
        onSignInGoogle={handleGoogleSignIn}
        onCancelAuth={handleCancelAuth}
        onContinueLocal={handleContinueLocal}
      />
    );
  }

  if (!cicloConfig) {
    return (
      <main className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-4">
        <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-7 shadow-2xl animate-zoom-in space-y-5">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 flex items-center justify-center">
              <Compass className="w-5 h-5 text-white" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-white">Sistema Operativo Planificador</h1>
              <p className="text-xs text-slate-400">
                {cloudUser ? 'Perfil verificado en la nube' : 'Guardado local en este navegador'}
              </p>
            </div>
          </div>

          <p className="text-xs text-slate-300 leading-relaxed">
            Define el año base de tu horizonte estratégico para generar{' '}
            <strong className="text-white">4 periodos de 4 años (16 años en total)</strong>.
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const y = Math.max(2020, Math.min(2100, Math.trunc(Number(setupYearInput) || new Date().getFullYear())));
              const nextCiclo = { anioBase: y };
              setCicloConfig(nextCiclo);
              updateUi({ selectedYear: String(y) });
              // Guardar de inmediato en IndexedDB para evitar pérdida si se recarga antes del debounce
              const immediateSnap: SopSnapshot = { ...buildSnapshot(), cicloConfig: nextCiclo };
              void savePersistedSnapshot(immediateSnap, cloudUser?.uid || null);
              if (!cloudUser) setHasLocalBrowserData(true);
            }}
            className="space-y-4"
          >
            <label className="block text-xs font-semibold text-slate-300">
              Año base de inicio ({setupYearInput}–{Number(setupYearInput) + 15})
              <input
                type="number"
                min={2020}
                max={2100}
                value={setupYearInput}
                onChange={(e) => setSetupYearInput(Number(e.target.value))}
                className="mt-1.5 w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-3 text-base font-mono-num font-bold text-white focus:outline-none focus:border-indigo-500"
              />
            </label>
            <button
              type="submit"
              className="w-full bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-sm py-3 rounded-xl transition-colors cursor-pointer"
            >
              {cloudUser ? 'Crear mi perfil S.O.P. en la nube' : 'Iniciar S.O.P. en este navegador'}
            </button>
          </form>

          {isFirebaseConfigured() && (
            <div className="pt-4 border-t border-slate-800 space-y-2.5">
              {cloudUser ? (
                <div className="flex items-center justify-between gap-2 bg-slate-950 border border-emerald-500/40 rounded-xl px-3 py-2.5 text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold text-emerald-300 truncate">
                      Cuenta conectada: {cloudProfile?.displayName || cloudUser.displayName || cloudUser.email}
                    </div>
                    <div className="text-[11px] text-slate-400 truncate">{cloudSyncStatus}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleSignOut()}
                    className="text-xs text-slate-300 hover:text-white underline shrink-0 cursor-pointer"
                  >
                    Cambiar
                  </button>
                </div>
              ) : (
                <>
                  <p className="text-[11px] text-slate-400 text-center">
                    ¿Ya tienes un perfil o quieres guardar tus datos en la nube?
                  </p>
                  {authError && !cloudAuthBusy && (
                    <div
                      role="alert"
                      className="bg-rose-950/70 border border-rose-500/40 text-rose-200 text-xs rounded-xl p-2.5 leading-relaxed"
                    >
                      {authError}
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={cloudAuthBusy}
                      onClick={() => handleGoogleSignIn()}
                      className="flex-1 bg-white hover:bg-slate-100 text-slate-900 font-semibold text-sm py-2.5 rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                    >
                      <LogIn className="w-4 h-4" aria-hidden="true" />
                      <span>{cloudAuthBusy ? 'Verificando en Google…' : 'Entrar con Google (Perfil en la Nube)'}</span>
                    </button>
                    {cloudAuthBusy && (
                      <button
                        type="button"
                        onClick={handleCancelAuth}
                        className="bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold px-3 py-2.5 rounded-xl cursor-pointer"
                      >
                        Cancelar
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </main>
    );
  }

  // =========================================================================
  // BLOQUES REUTILIZABLES DE LA INTERFAZ
  // =========================================================================
  const irAMes = (m: number) => {
    markManualCalendarNavigation();
    updateUi({
      selectedMonthIdx: m,
      selectedTrimester: Math.floor(m / 3) + 1,
      selectedSemester: Math.floor(m / 6) + 1,
    });
  };

  const stepAgendaWeek = (delta: -1 | 1) => {
    markManualCalendarNavigation();
    const nextDate = new Date(fechasSemanaActiva.Lunes.dateObj);
    nextDate.setDate(nextDate.getDate() + delta * 7);
    const mapped = mapearDateObjACalendarioSOP(nextDate, effectiveBaseYear);
    updateUi({
      selectedPeriodo: mapped.periodoId,
      selectedYear: mapped.anio,
      selectedMonthIdx: mapped.mesIdx,
      selectedTrimester: Math.floor(mapped.mesIdx / 3) + 1,
      selectedSemester: Math.floor(mapped.mesIdx / 6) + 1,
      selectedWeekNum: mapped.semanaNum,
    });
  };

  const renderBannerDiarioSemana = () => {
    const refIso = fechasNoPasadas.diaReferenciaInfo.isoDate;
    const stHoy = contarCamposCluster(resolveClusterForDate(dailyClusters, refIso));
    if (stHoy.completo) return null;
    const dpHoy = getDiarioProyectoDeDia(fechasNoPasadas.diaReferenciaInfo.diaNombre);
    return (
      <div className="bg-slate-900 text-white rounded-2xl p-4 border border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1" data-spy-sensitive="true">
          <div className="text-xs text-slate-300 flex flex-wrap items-center gap-2">
            <span className="font-semibold text-cyan-300">
              Semana {uiState.selectedWeekNum}
            </span>
            <span aria-hidden="true">·</span>
            <span>Diario: <strong className="text-white">{dpHoy.diario}</strong></span>
            <span aria-hidden="true">·</span>
            <span>Proyecto: <strong className="text-white">{dpHoy.proyecto}</strong></span>
          </div>
          <div className="text-xs text-slate-400">
            {configDiarioSemanaActiva.tipoSemana} · Modo: {configDiarioSemanaActiva.modoSemana}
            {configDiarioSemanaActiva.objetivo ? ` · Foco: ${configDiarioSemanaActiva.objetivo}` : ''}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => updateUi({ mainTab: 'diario' })}
            className="bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs px-3 py-1.5 rounded-lg whitespace-nowrap cursor-pointer"
          >
            Escribir en Diario
          </button>
          <button
            type="button"
            onClick={() => setSynthesisTargetIso(refIso)}
            className="bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs px-3 py-1.5 rounded-lg whitespace-nowrap cursor-pointer"
          >
            Síntesis ({stHoy.dailyLlenos}/2)
          </button>
          <button
            type="button"
            onClick={() => {
              setClusterTargetIso(refIso.slice(0, 7));
              updateUi({ mainTab: 'botmatrix', botMatrixTab: 'diarioCfg' });
            }}
            className="bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 font-semibold text-xs px-3 py-1.5 rounded-lg whitespace-nowrap cursor-pointer"
          >
            Clúster Mensual ({stHoy.monthlyLlenos}/7)
          </button>
        </div>
      </div>
    );
  };

  const renderAgendaToolbar = (compact = false, showWeekControls = true) => {
    const clusterDiaActivo = resolveClusterForDate(dailyClusters, fechaDiaActivo.isoDate);
    const stSintesisDia = contarCamposCluster(clusterDiaActivo);
    const planBrushTone = !planBrushActive
      ? 'default'
      : activeBrushTool.kind === 'markX'
        ? 'markX'
        : activeBrushTool.kind === 'eraser'
          ? 'eraser'
          : 'cat';
    const planBrushLabel =
      activeBrushTool.kind === 'markX'
        ? 'Pincel: Marcar (X)'
        : activeBrushTool.kind === 'eraser'
          ? 'Pincel: Borrador'
          : `Pincel: ${categorias[activeBrushTool.catKey]?.shortLabel || 'Categoría'}`;

    return (
      <AgendaToolbar
        compact={compact}
        showWeekControls={showWeekControls}
        selectedPeriodo={uiState.selectedPeriodo}
        mapaPeriodos={mapaPeriodos}
        selectedYear={uiState.selectedYear}
        aniosDelPeriodoActivo={aniosDelPeriodoActivo}
        selectedMonthIdx={uiState.selectedMonthIdx}
        selectedWeekNum={uiState.selectedWeekNum}
        autoSyncHoy={uiState.autoSyncHoy}
        onChangePeriodo={(p) => {
          markManualCalendarNavigation();
          updateUi({ selectedPeriodo: p });
        }}
        onChangeYear={(y) => {
          markManualCalendarNavigation();
          updateUi({ selectedYear: y });
        }}
        onChangeMonth={irAMes}
        onChangeWeek={(w) => {
          markManualCalendarNavigation();
          updateUi({ selectedWeekNum: w });
        }}
        onStepWeek={stepAgendaWeek}
        onGoToday={() => sincronizarConHoy(true, true, true)}
        onToggleAutoSyncHoy={() => {
          const nextAuto = !uiState.autoSyncHoy;
          updateUi({ autoSyncHoy: nextAuto });
          if (nextAuto) sincronizarConHoy(true, true, false);
        }}
        agendaViewMode={uiState.agendaViewMode}
        onChangeAgendaViewMode={(mode) => {
          if (mode !== 'tabla' && planBrushActive) setPlanBrushActive(false);
          updateUi({ agendaViewMode: mode, mobileDrill: 'days' });
        }}
        planBrushActive={planBrushActive}
        planBrushLabel={planBrushLabel}
        planBrushTone={planBrushTone}
        onTogglePlanBrush={() => {
          const nextActive = !planBrushActive;
          setPlanBrushActive(nextActive);
          if (uiState.quickMarkMode) updateUi({ quickMarkMode: false });
          if (nextActive) {
            if (uiState.agendaViewMode !== 'tabla') {
              updateUi({ agendaViewMode: 'tabla' });
            }
            showToast('Modo Pincel activo: elige una categoría en Progreso Sem y arrastra sobre el calendario');
          }
        }}
        habitBagOpen={habitBagOpen}
        onToggleHabitBag={() => setHabitBagOpen((prev) => !prev)}
        sintesisLlenos={stSintesisDia.dailyLlenos}
        sintesisTotal={stSintesisDia.dailyTotal}
        logroDiaActivoOk={Boolean(clusterDiaActivo.logroConseguido)}
        onOpenSynthesis={() => setSynthesisTargetIso(fechaDiaActivo.isoDate)}
        gcalConnected={Boolean(gcalAccessToken)}
        gcalDailyAutoEnabled={dailyCalendarSync.enabled}
        gcalDailySyncing={dailySyncBusy}
        onTriggerDailyGcalSync={() => {
          if (dailyCalendarSync.enabled) {
            void runDailyGoogleCalendarSync('manual');
          } else {
            setGcalPrefillSlot(null);
            setGcalConnectError(null);
            setGcalInitialTab('sync');
            setShowGoogleCalendarModal(true);
          }
        }}
        gcalWeeklyEnabled={weeklyCalendarSync.enabled}
        gcalWeeklyDue={weeklyCalendarSyncDue.isDue}
        onOpenGoogleCalendar={() => {
          setGcalPrefillSlot(null);
          setGcalConnectError(null);
          setGcalInitialTab(weeklyCalendarSyncDue.isDue ? 'weekly' : 'sync');
          setShowGoogleCalendarModal(true);
        }}
        onOpenSopTemplate={() => {
          setSopTemplateInitialMode('editor');
          setShowSopTemplateModal(true);
        }}
        onCopyCurrentWeek={() => {
          setSopTemplateInitialMode('copyCurrentWeek');
          setShowSopTemplateModal(true);
        }}
        onOpenAgendaAi={() => setShowAgendaAiModal(true)}
        onOpenCoachAgent={() => setShowCoachAgentModal(true)}
        onOpenAiSettings={() => {
          setAiSettingsInitialTab('conexion');
          setShowAiSettingsModal(true);
        }}
        onOpenSundayWizard={() => {
          setSundayStep(1);
          setShowSundayWizard(true);
        }}
      />
    );
  };

  const renderHabitBag = () => (
    <HabitBagDrawer
      catalogoCHR={catalogoCHR}
      isOpen={habitBagOpen}
      onToggleOpen={() => setHabitBagOpen((prev) => !prev)}
      activeTouchHabit={activeTouchHabit}
      onSelectTouchHabit={setActiveTouchHabit}
      onDraggingChange={setIsDraggingHabit}
      onAddCHR={handleQuickAddCHR}
    />
  );

  const renderDayBlocksWorkspace = (fromMobile: boolean) => (
    <DayBlocksPanel
      selectedDia={uiState.selectedDia}
      realTodayIso={realTodayIso}
      fechasSemanaActiva={fechasSemanaActiva}
      bloquesDia={bloquesDia}
      selectedBlockId={uiState.selectedBlockId}
      currentSchedule={currentSchedule}
      schedulesByDate={schedulesByDate}
      categorias={categorias}
      proactiveProposals={proactiveAutoFillProposals}
      onApplyBatchProposal={handleApplyAutoFillBatch}
      onDismissProposal={handleDismissAutoFillProposal}
      onSelectDia={(dia) => updateUi({ selectedDia: dia })}
      onSelectBlock={(blockId) => updateUi({ selectedBlockId: blockId })}
      onOpenHourCommand={(dia, hora) =>
        updateUi(
          fromMobile
            ? { selectedDia: dia, selectedHora: hora, mobileDrill: 'hourCommand' }
            : { selectedDia: dia, selectedHora: hora, navSubView: 'hora' }
        )
      }
      onQuickSaveHour={handleQuickSaveHour}
      onToggleCumplimientoHora={(dia, hora) => toggleCumplimientoHora(dia, hora)}
      activeTouchHabit={activeTouchHabit}
      isDraggingHabit={isDraggingHabit}
      onDropHabitOnHour={handleDropHabitOnHour}
      onDropHabitOnBlock={handleDropHabitOnBlock}
      onRemoveHabitFromHour={handleRemoveHabitFromHour}
      onSwitchClassicView={(mode) => {
        if (mode !== 'tabla' && planBrushActive) setPlanBrushActive(false);
        updateUi({ agendaViewMode: mode, mobileDrill: 'days' });
      }}
    />
  );

  const renderBarrasProgreso = () => {
    const doneTotalHours =
      Object.values(matrixAnalysis.doneByCat).reduce((a, b) => a + b, 0) / 60;
    return (
      <div
        className={`bg-white dark:bg-slate-900 rounded-2xl border p-4 space-y-3 transition-colors ${
          planBrushActive
            ? 'border-indigo-400 ring-2 ring-indigo-100 dark:ring-indigo-900/50'
            : 'border-slate-200 dark:border-slate-800'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
          <h2 className="text-xs font-bold text-slate-700 dark:text-slate-200 whitespace-nowrap flex items-center gap-1.5">
            {planBrushActive && <Paintbrush className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />}
            <span>Progreso Sem {uiState.selectedWeekNum}</span>
          </h2>
          <span className="text-[11px] font-mono-num font-bold text-indigo-600 dark:text-indigo-400 whitespace-nowrap">
            {matrixAnalysis.totalCurrentHours.toFixed(0)}/168h · ✓ {doneTotalHours.toFixed(0)}h
          </span>
        </div>

        {planBrushActive && (
          <div className="bg-indigo-50/80 border border-indigo-200/80 rounded-xl p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-[11px] font-bold text-indigo-900">
                Pincel activo · arrastra en la tabla
              </span>
              <button
                type="button"
                onClick={() => setPlanBrushActive(false)}
                className="text-[11px] font-semibold text-slate-600 hover:text-slate-900 px-1.5 py-0.5 rounded bg-white border border-slate-200 cursor-pointer"
              >
                Salir
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                aria-pressed={activeBrushTool.kind === 'eraser'}
                onClick={() => setActiveBrushTool({ kind: 'eraser' })}
                className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                  activeBrushTool.kind === 'eraser'
                    ? 'bg-rose-600 text-white'
                    : 'bg-white text-slate-700 border border-slate-200 hover:bg-rose-50'
                }`}
              >
                <Eraser className="w-3 h-3" aria-hidden="true" />
                <span>Borrar</span>
              </button>
              <button
                type="button"
                aria-pressed={activeBrushTool.kind === 'markX'}
                onClick={() => setActiveBrushTool({ kind: 'markX' })}
                className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                  activeBrushTool.kind === 'markX'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-white text-slate-700 border border-slate-200 hover:bg-emerald-50'
                }`}
              >
                <CheckSquare className="w-3 h-3" aria-hidden="true" />
                <span>Marcar (X)</span>
              </button>
            </div>
            {activeBrushTool.kind === 'category' && (
              <input
                type="text"
                maxLength={80}
                aria-label="Actividad personalizada para el pincel"
                placeholder="Etiqueta al pintar (opcional)…"
                value={brushActivityText}
                onChange={(e) => setBrushActivityText(e.target.value)}
                className="w-full rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-[11px] text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500"
              />
            )}
          </div>
        )}

        <div className="space-y-1.5 max-h-[380px] overflow-y-auto pr-1">
          {Object.keys(categorias)
            .filter((c) => c !== 'Sin Asignar')
            .map((catKey) => {
              const cat = categorias[catKey];
              const totalMin = matrixAnalysis.currentByCat[catKey] || 0;
              const totalH = totalMin / 60;
              const pct = cat.meta > 0 ? Math.min(100, (totalH / cat.meta) * 100) : 0;
              const doneMin = matrixAnalysis.doneByCat[catKey] || 0;
              const donePct = totalMin > 0 ? Math.min(100, (doneMin / totalMin) * 100) : 0;
              const isSelectedBrush =
                planBrushActive &&
                activeBrushTool.kind === 'category' &&
                activeBrushTool.catKey === catKey;
              return (
                <button
                  key={cat.nombre}
                  type="button"
                  aria-pressed={isSelectedBrush}
                  onClick={() => {
                    setActiveBrushTool({ kind: 'category', catKey });
                    if (!planBrushActive) {
                      setPlanBrushActive(true);
                      if (uiState.agendaViewMode !== 'tabla') {
                        updateUi({ agendaViewMode: 'tabla' });
                      }
                      showToast(`Pincel "${cat.shortLabel}" seleccionado · arrastra sobre la tabla 24h`);
                    }
                  }}
                  title={`Usar ${cat.shortLabel} como pincel para pintar horas en el calendario`}
                  className={`w-full text-left p-2 rounded-xl border transition-all cursor-pointer ${
                    isSelectedBrush
                      ? 'bg-indigo-50/90 dark:bg-indigo-950/60 border-indigo-500 ring-2 ring-indigo-200/80 dark:ring-indigo-900 shadow-xs'
                      : 'bg-slate-50 dark:bg-slate-800/70 border-slate-200/70 dark:border-slate-700/70 hover:border-indigo-300 dark:hover:border-indigo-500/60 hover:bg-white dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="flex justify-between items-center text-[11px] mb-1 gap-1">
                    <span className="font-semibold text-slate-700 dark:text-slate-200 truncate">
                      {cat.emoji} {cat.shortLabel}
                    </span>
                    <span className="font-mono-num font-semibold text-slate-600 dark:text-slate-400 shrink-0">
                      {isSelectedBrush ? 'Pincel · ' : ''}
                      {totalH.toFixed(1)}h/{cat.meta}h
                    </span>
                  </div>
                  <div className="w-full bg-slate-200 dark:bg-slate-700 h-1.5 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${pct}%`, backgroundColor: cat.color }}
                    />
                  </div>
                  <div className="flex items-center gap-1.5 mt-1">
                    <div className="flex-1 bg-slate-200 dark:bg-slate-700 h-1 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full bg-emerald-500 transition-all"
                        style={{ width: `${donePct}%` }}
                      />
                    </div>
                    <span className="text-[10px] font-mono-num text-emerald-700 dark:text-emerald-400 font-semibold">
                      {(doneMin / 60).toFixed(1)}h
                    </span>
                  </div>
                </button>
              );
            })}
        </div>
      </div>
    );
  };

  const renderHourCommandView = (fromMobile: boolean) => {
    const curCell = currentSchedule[uiState.selectedDia][uiState.selectedHora];
    const minKeyActual = `${fechaDiaActivo.isoDate}-${uiState.selectedHora}`;
    return (
      <HourCommandCenter
        selectedPeriodoLabel={mapaPeriodos[uiState.selectedPeriodo].label}
        selectedYear={uiState.selectedYear}
        selectedMonthIdx={uiState.selectedMonthIdx}
        selectedWeekNum={uiState.selectedWeekNum}
        selectedDia={uiState.selectedDia}
        selectedHora={uiState.selectedHora}
        fechaDiaActivo={fechaDiaActivo}
        enfoqueVigente={enfoqueVigente}
        enfoqueDiaValor={(enfoquesMatrix.dia || {})[fechaDiaActivo.isoDate] || ''}
        onChangeEnfoqueDia={(val) => setEnfoqueNivel('dia', fechaDiaActivo.isoDate, val)}
        currentHourData={curCell}
        categorias={categorias}
        catalogoCHR={catalogoCHR}
        minutesByDateHour={minutesByDateHour}
        diasReplica={uiState.diasReplica || []}
        onChangeDiasReplica={(dias) => updateUi({ diasReplica: dias })}
        onBack={() =>
          updateUi(
            fromMobile
              ? { mobileDrill: uiState.agendaViewMode === 'bloquesDia' ? 'days' : 'hours' }
              : { navSubView: 'semana' }
          )
        }
        onUpdateHour={(patch) =>
          setCeldaEnFecha(fechaDiaActivo.isoDate, uiState.selectedHora, { ...curCell, ...patch })
        }
        schedulesByDate={schedulesByDate}
        fechasSemanaActiva={fechasSemanaActiva}
        onApplyAutoFillBatch={handleApplyAutoFillBatch}
        activeTouchHabit={activeTouchHabit}
        onDropHabitOnCurrentHour={(habit) =>
          handleDropHabitOnHour(fechaDiaActivo.isoDate, uiState.selectedHora, habit)
        }
        catalogoRecordatorios={getReminderCatalog(diarioMatrix.catalogoRecordatorios)}
        onApplyWeeklyReminder={(catRec) => {
          const res = applyBlockAsWeeklyReminder({
            schedulesByDate,
            fechasSemana: fechasSemanaActiva,
            sourceDia: uiState.selectedDia,
            hora: uiState.selectedHora,
            cell: curCell,
            categoriaRecordatorio: catRec,
          });
          setSchedulesByDate(res.nextSchedules);
          const rule = buildWeeklyReminderNotificationRule({
            hora: uiState.selectedHora,
            cell: curCell,
            categoriaRecordatorio: catRec,
          });
          setNotificationsConfig((prev) => ({
            ...prev,
            rules: [...prev.rules.filter((r) => r.id !== rule.id), rule],
          }));
          const hhLbl = String(uiState.selectedHora).padStart(2, '0');
          showToast(
            `Recordatorio aplicado a los ${res.appliedDays} días de la semana (${hhLbl}:00${catRec ? ` · ${catRec}` : ''})`
          );
        }}
        onApplyPending={(catRec) => {
          const nextCell = applyBlockAsPending(curCell, catRec);
          setCeldaEnFecha(fechaDiaActivo.isoDate, uiState.selectedHora, nextCell);
          showToast(`Bloque marcado como Pendiente${catRec ? ` · ${catRec}` : ''}`);
        }}
        onApplyTask={(catRec) => {
          const { nextCell, createdTask } = applyBlockAsTask({
            cell: curCell,
            categoriaRecordatorio: catRec,
            isoDate: fechaDiaActivo.isoDate,
            hora: uiState.selectedHora,
            existingTasks: tasks,
          });
          setCeldaEnFecha(fechaDiaActivo.isoDate, uiState.selectedHora, nextCell);
          if (createdTask) {
            setTasks((prev) => [...prev, createdTask]);
            trackAnalyticsEvent('tarea_creada', {
              prioridad: createdTask.prioridad,
              categoria: createdTask.categoria,
            });
            showToast('Bloque marcado como Tarea y añadido a Bot Matrix → Tareas');
          } else {
            showToast(`Bloque marcado como Tarea${catRec ? ` · ${catRec}` : ''}`);
          }
        }}
        onClearBlockNote={(alsoClearWeek) => {
          if (alsoClearWeek) {
            setSchedulesByDate((prev) =>
              clearWeeklyReminderFromWeek({
                schedulesByDate: prev,
                fechasSemana: fechasSemanaActiva,
                hora: uiState.selectedHora,
              })
            );
            const ruleId = `rem_week_h_${uiState.selectedHora}`;
            setNotificationsConfig((prev) => ({
              ...prev,
              rules: prev.rules.filter((r) => r.id !== ruleId),
            }));
            showToast('Recordatorio semanal retirado de esta semana');
          } else {
            setCeldaEnFecha(fechaDiaActivo.isoDate, uiState.selectedHora, {
              ...curCell,
              tipoNota: null,
              recordatorioSemanal: false,
              categoriaRecordatorio: '',
            });
            showToast('Clasificación del bloque retirada');
          }
        }}
        onChangeReminderCategory={(catRec) => {
          if (curCell.tipoNota === 'recordatorio' && curCell.recordatorioSemanal) {
            const res = applyBlockAsWeeklyReminder({
              schedulesByDate,
              fechasSemana: fechasSemanaActiva,
              sourceDia: uiState.selectedDia,
              hora: uiState.selectedHora,
              cell: curCell,
              categoriaRecordatorio: catRec,
            });
            setSchedulesByDate(res.nextSchedules);
            const rule = buildWeeklyReminderNotificationRule({
              hora: uiState.selectedHora,
              cell: curCell,
              categoriaRecordatorio: catRec,
            });
            setNotificationsConfig((prev) => ({
              ...prev,
              rules: [...prev.rules.filter((r) => r.id !== rule.id), rule],
            }));
          } else {
            setCeldaEnFecha(fechaDiaActivo.isoDate, uiState.selectedHora, {
              ...curCell,
              categoriaRecordatorio: catRec,
            });
          }
        }}
        onOpenReminderCatalog={() =>
          updateUi({ mainTab: 'botmatrix', botMatrixTab: 'diarioCfg' })
        }
        onOpenCalendarForHour={(slot) => {
          setGcalPrefillSlot(slot);
          setGcalConnectError(null);
          setShowGoogleCalendarModal(true);
        }}
        onPropagateFixed={propagarCeldaFija}
        onCloneHour={(horasTarget, diasTarget) => {
          if (!horasTarget.length) {
            showToast('Selecciona al menos una hora destino');
            return;
          }
          const minsOrigen = minutesByDateHour[minKeyActual]
            ? JSON.parse(JSON.stringify(minutesByDateHour[minKeyActual]))
            : null;
          setSchedulesByDate((prev) => {
            const next = { ...prev };
            diasTarget.forEach((dName) => {
              const iso = fechasSemanaActiva[dName].isoDate;
              const day = { ...(next[iso] || {}) };
              horasTarget.forEach((hDest) => {
                day[hDest] = JSON.parse(JSON.stringify(curCell));
              });
              const comp = compactarDia(day);
              if (comp) next[iso] = comp;
            });
            return next;
          });
          if (minsOrigen) {
            setMinutesByDateHour((prev) => {
              const nextM = { ...prev };
              diasTarget.forEach((dName) => {
                const iso = fechasSemanaActiva[dName].isoDate;
                horasTarget.forEach((hDest) => {
                  nextM[`${iso}-${hDest}`] = JSON.parse(JSON.stringify(minsOrigen));
                });
              });
              return nextM;
            });
          }
          showToast(`Copiado a ${horasTarget.length} hora(s) en ${diasTarget.join(', ')}`);
        }}
        onAddMinuteSubBlock={(desde, hasta, titulo, desc, cat) => {
          const { desde: d, hasta: hMax } = normalizeMinuteRange(desde, hasta);
          const existingBlocks = curCell.subBloquesMinutos || [];
          const saturated = findMinutesAtCapacity(existingBlocks, d, hMax, MAX_MINUTE_COLORS);
          if (saturated.length > 0) {
            showToast(
              `Capacidad máxima (${MAX_MINUTE_COLORS} colores/min) alcanzada en ${formatMinuteList(saturated)}`
            );
            return false;
          }
          setMinutesByDateHour((prev) => {
            const cur = { ...(prev[minKeyActual] || {}) };
            for (let i = d; i <= hMax; i++) {
              cur[i] = {
                minute: i,
                categoria: cat,
                actividad: titulo || curCell.actividad || 'Sub-bloque',
                descripcion: desc,
                estado: 'Pendiente',
              };
            }
            const comp = compactarMinutosDeHora(cur);
            const next = { ...prev };
            if (comp) next[minKeyActual] = comp;
            else delete next[minKeyActual];
            return next;
          });
          setCeldaEnFecha(fechaDiaActivo.isoDate, uiState.selectedHora, {
            ...curCell,
            subBloquesMinutos: [
              ...existingBlocks,
              { desde: d, hasta: hMax, titulo, categoria: cat },
            ],
          });
          return true;
        }}
        onRemoveMinuteSubBlock={(idx) => {
          const sb = curCell.subBloquesMinutos[idx];
          if (!sb) return;
          const remainingSubBloques = curCell.subBloquesMinutos.filter((_, i) => i !== idx);
          setMinutesByDateHour((prev) => {
            const rebuilt = rebuildHourMinutesAfterRemoval({
              existingMinutes: prev[minKeyActual],
              remainingSubBloques,
              removedBlock: sb,
              fallbackActivity: curCell.actividad || 'Sub-bloque',
            });
            const comp = compactarMinutosDeHora(rebuilt);
            const next = { ...prev };
            if (comp) next[minKeyActual] = comp;
            else delete next[minKeyActual];
            return next;
          });
          setCeldaEnFecha(fechaDiaActivo.isoDate, uiState.selectedHora, {
            ...curCell,
            subBloquesMinutos: remainingSubBloques,
          });
        }}
      />
    );
  };

  const renderMainActiveView = () => {
    if (uiState.mainTab === 'botmatrix') {
      return (
        <BotMatrixView
          activeTab={uiState.botMatrixTab}
          onChangeTab={(tab) => updateUi({ botMatrixTab: tab })}
          selectedYear={uiState.selectedYear}
          selectedMonthIdx={uiState.selectedMonthIdx}
          selectedWeekNum={uiState.selectedWeekNum}
          currentIsoWeekKey={currentIsoWeekKey}
          fechaDiaActivo={fechaDiaActivo}
          hoyRealInfo={fechasNoPasadas.hoyRealInfo}
          fechasSemanaActiva={fechasSemanaActiva}
          info10y15Activo={info10y15Activo}
          nivelesEnfoque={nivelesEnfoque}
          enfoquesMatrix={enfoquesMatrix}
          onSetEnfoqueNivel={setEnfoqueNivel}
          diarioMatrix={diarioMatrix}
          configDiarioSemanaActiva={configDiarioSemanaActiva}
          onSetDiarioSemana={(patch) =>
            setDiarioMatrix((prev) => ({
              ...prev,
              porSemana: {
                ...prev.porSemana,
                [currentIsoWeekKey]: { ...(prev.porSemana[currentIsoWeekKey] || {}), ...patch },
              },
            }))
          }
          onSetDiarioDiaSemana={(dia, patch) =>
            setDiarioMatrix((prev) => {
              const sem = prev.porSemana[currentIsoWeekKey] || {};
              return {
                ...prev,
                porSemana: {
                  ...prev.porSemana,
                  [currentIsoWeekKey]: {
                    ...sem,
                    porDia: { ...(sem.porDia || {}), [dia]: { ...(sem.porDia?.[dia] || {}), ...patch } },
                  },
                },
              };
            })
          }
          onReplicarDiarioMes={() => {
            setDiarioMatrix((prev) => {
              const nextPorSem = { ...prev.porSemana };
              for (let w = uiState.selectedWeekNum; w <= 5; w++) {
                const wkIso = getFechasDeSemana(uiState.selectedYear, uiState.selectedMonthIdx, w).Lunes
                  .isoWeekKey;
                nextPorSem[wkIso] = {
                  ...(nextPorSem[wkIso] || {}),
                  diario: configDiarioSemanaActiva.diario,
                  proyecto: configDiarioSemanaActiva.proyecto,
                  objetivo: configDiarioSemanaActiva.objetivo,
                };
              }
              return { ...prev, porSemana: nextPorSem };
            });
            showToast(`Diario y Proyecto replicados hasta fin de ${MESES[uiState.selectedMonthIdx]}`);
          }}
          onAddDiarioCatalogo={(name) =>
            setDiarioMatrix((prev) => ({
              ...prev,
              catalogoDiarios: [...new Set([...prev.catalogoDiarios, name])],
            }))
          }
          onRemoveDiarioCatalogo={(name) =>
            setDiarioMatrix((prev) => ({
              ...prev,
              catalogoDiarios: prev.catalogoDiarios.filter((x) => x !== name),
            }))
          }
          onAddProyectoCatalogo={(name) =>
            setDiarioMatrix((prev) => ({
              ...prev,
              catalogoProyectos: [...new Set([...prev.catalogoProyectos, name])],
            }))
          }
          onRemoveProyectoCatalogo={(name) =>
            setDiarioMatrix((prev) => ({
              ...prev,
              catalogoProyectos: prev.catalogoProyectos.filter((x) => x !== name),
            }))
          }
          catalogoRecordatorios={getReminderCatalog(diarioMatrix.catalogoRecordatorios)}
          onAddRecordatorioCatalogo={(name) =>
            setDiarioMatrix((prev) => ({
              ...prev,
              catalogoRecordatorios: addReminderCategory(prev.catalogoRecordatorios, name),
            }))
          }
          onRemoveRecordatorioCatalogo={(name) =>
            setDiarioMatrix((prev) => ({
              ...prev,
              catalogoRecordatorios: removeReminderCategory(prev.catalogoRecordatorios, name),
            }))
          }
          clusterTargetIso={clusterTargetIso}
          onChangeClusterTargetIso={setClusterTargetIso}
          datosManana={datosMananaReal}
          dailyClusters={dailyClusters}
          schedulesByDate={schedulesByDate}
          anioBase={effectiveBaseYear}
          onSetCampoCluster={setCampoCluster}
          onNavigateToHour={(d, h) =>
            navegarAFechaSOP(d, { hora: h, mainTab: 'agenda', navSubView: 'hora', mobileDrill: 'hourCommand' })
          }
          onSyncClusterWithDayFocus={(iso, text) => {
            if (!text) {
              showToast('Llena al menos un espacio del Clúster primero');
              return;
            }
            setEnfoqueNivel('dia', iso, text);
            showToast(`Síntesis sincronizada con el Enfoque del Día (${iso})`);
          }}
          bloquesDia={bloquesDia}
          historialBloques={historialBloques}
          onGuardarBloqueHorario={(id, campo, valor) => {
            const v = Math.max(0, Math.min(23, Number(valor) || 0));
            const b = bloquesDia.find((x) => x.id === id);
            if (!b) return;
            setHistorialBloques((prev) => [
              ...prev,
              { fecha: new Date().toISOString(), bloque: b.nombre, campo, de: b[campo], a: v },
            ]);
            setBloquesDia((prev) => prev.map((x) => (x.id === id ? { ...x, [campo]: v } : x)));
          }}
          categorias={categorias}
          tasks={tasks}
          onAddTask={(titulo, prioridad, categoria) => {
            setTasks((prev) => [
              ...prev,
              { id: `task_${Date.now()}`, titulo, prioridad, categoria, asignada: null },
            ]);
            trackAnalyticsEvent('tarea_creada', { prioridad, categoria });
          }}
          onDeleteTask={(id) => {
            setTasks((prev) => prev.filter((x) => x.id !== id));
            trackAnalyticsEvent('tarea_eliminada');
          }}
          onAssignTaskWithBot={(t) => asignarTareaConBot(t)}
          onReplaceTasks={(nextTasks, toastMsg) => {
            setTasks(nextTasks);
            showToast(toastMsg);
          }}
          googleAccessToken={gcalAccessToken}
          connectingGoogle={gcalConnecting}
          googleConnectError={gcalConnectError}
          onConnectGoogle={handleConnectGoogleCalendar}
          onNotify={showToast}
          tasks10d={tasks10d}
          tasks15d={tasks15d}
          customRanges={customRanges}
          rangosCustomSpaces={rangosCustomSpaces}
          categoriasRangoLibre={categoriasRangoLibre}
          categorias10d={categorias10d}
          categorias15d={categorias15d}
          onAddCatRangoLibre={(val) =>
            setCategoriasRangoLibre((prev) => (prev.includes(val) ? prev : [...prev, val]))
          }
          onAddCat10d={(val) => setCategorias10d((prev) => (prev.includes(val) ? prev : [...prev, val]))}
          onAddCat15d={(val) => setCategorias15d((prev) => (prev.includes(val) ? prev : [...prev, val]))}
          onAddCustomSpace={(dias, nombre, color) => {
            setRangosCustomSpaces((prev) => [
              ...prev,
              {
                id: `space_${dias}d_${Date.now()}`,
                dias,
                nombre,
                color,
                clasificaciones: [`Sprint ${dias}d`, `Meta ${dias}d`, `Hábito ${dias}d`],
              },
            ]);
            showToast(`Caja de ${dias} días creada`);
          }}
          onRemoveCustomSpace={(id) =>
            setRangosCustomSpaces((prev) => prev.filter((x) => x.id !== id))
          }
          onAddCatToSpace={(spaceId, val) =>
            setRangosCustomSpaces((prev) =>
              prev.map((x) =>
                x.id === spaceId
                  ? { ...x, clasificaciones: [...new Set([...x.clasificaciones, val])] }
                  : x
              )
            )
          }
          onRequestSaveRange={(borrador) => {
            const tituloLimpio = String(borrador.titulo || '').trim();
            if (!tituloLimpio) {
              showToast('Escribe primero el título o actividad del rango');
              return;
            }
            setPendingRangeModal({
              idExistente: borrador.idExistente || null,
              destino: borrador.destino || 'custom',
              spaceId: borrador.spaceId || null,
              titulo: tituloLimpio,
              clasificacion: borrador.clasificacion || 'Rango Personalizado',
              canon: borrador.canon || '⚡ Productividad',
              prioridad: borrador.prioridad || 'Alta',
              diasRango: Math.max(1, Number(borrador.diasRango) || 10),
              fechaInicio: borrador.fechaInicio || fechaDiaActivo.isoDate,
              repetirCiclo: !!borrador.repetirCiclo,
              aplicarEnHoraTabla: !!borrador.aplicarEnHoraTabla,
              horaTabla: borrador.horaTabla ?? 8,
              color: borrador.color || '#0891b2',
            });
          }}
          onToggleRangeDone={(origen, id) => {
            const toggle = (arr: RangeTaskItem[]) =>
              arr.map((x) => (x.id === id ? { ...x, hecha: !x.hecha } : x));
            if (origen === '10d') setTasks10d(toggle);
            else if (origen === '15d') setTasks15d(toggle);
            else setCustomRanges(toggle);
          }}
          onDeleteRange={(origen, id) => {
            const del = (arr: RangeTaskItem[]) => arr.filter((x) => x.id !== id);
            if (origen === '10d') setTasks10d(del);
            else if (origen === '15d') setTasks15d(del);
            else setCustomRanges(del);
          }}
          onAssignRangeToday={(t, label) => {
            const hoySparse = schedulesByDate[realTodayIso] || {};
            const hora = HORAS.find((h) => {
              const c = hoySparse[h] ? { ...crearCeldaHoraDefault(), ...hoySparse[h] } : crearCeldaHoraDefault();
              return c.aceptaTareas && !c.actividad && c.categoria === 'Sin Asignar';
            });
            if (hora === undefined) {
              showToast('No hay horas libres que acepten tareas hoy');
              return;
            }
            const baseCell = hoySparse[hora]
              ? { ...crearCeldaHoraDefault(), ...hoySparse[hora] }
              : crearCeldaHoraDefault();
            setCeldaEnFecha(realTodayIso, hora, {
              ...baseCell,
              categoria: t.canon || '⚡ Productividad',
              actividad: `[${label} · ${t.clasificacion}] ${t.titulo}`,
              prioridad: t.prioridad || 'Alta',
            });
            showToast(
              `Asignado hoy (${fechasNoPasadas.hoyRealInfo.etiquetaCorta}) a las ${String(hora).padStart(2, '0')}:00`
            );
          }}
          onPropagateRangeEveryN={(t, cadaDias) => {
            const step = Math.max(1, Math.trunc(Number(cadaDias) || 1));
            const cursor = new Date(fechaDiaActivo.dateObj);
            const finAnio = Number(aniosDelPeriodoActivo[aniosDelPeriodoActivo.length - 1]) || Number(uiState.selectedYear) + 1;
            const limite = new Date(finAnio, 11, 31);
            const targetIsos: string[] = [];
            while (cursor <= limite && targetIsos.length < 120) {
              targetIsos.push(formatIsoDate(cursor));
              cursor.setDate(cursor.getDate() + step);
            }
            if (targetIsos.length === 0) {
              showToast('No hay fechas disponibles dentro del periodo activo');
              return;
            }
            setSchedulesByDate((prev) => {
              const next = { ...prev };
              for (const iso of targetIsos) {
                const day = next[iso] || {};
                const hLibre =
                  HORAS.find((h) => !day[h] || (day[h].aceptaTareas && !day[h].actividad && day[h].categoria === 'Sin Asignar')) ?? 8;
                const comp = compactarDia({
                  ...day,
                  [hLibre]: {
                    ...(day[hLibre] || crearCeldaHoraDefault()),
                    categoria: t.canon || '⚡ Productividad',
                    actividad: `[Cada ${step}d · ${t.clasificacion}] ${t.titulo}`,
                    prioridad: t.prioridad || 'Alta',
                  },
                });
                if (comp) next[iso] = comp;
              }
              return next;
            });
            showToast(`Programado cada ${step} días (${targetIsos.length} repeticiones)`);
          }}
          calendarMarkers={calendarMarkers}
          onAddCalendarMarker={(mk) => {
            setCalendarMarkers((prev) => [{ ...mk, id: `mk_${Date.now()}` }, ...prev]);
            showToast('Regla agregada al calendario y a la Barra de Noticias');
          }}
          onToggleCalendarMarker={(id) =>
            setCalendarMarkers((prev) =>
              prev.map((x) => (x.id === id ? { ...x, activo: !x.activo } : x))
            )
          }
          onDeleteCalendarMarker={(id) =>
            setCalendarMarkers((prev) => prev.filter((x) => x.id !== id))
          }
          matrixAnalysis={matrixAnalysis}
          metricasCumplimientoSem={metricasCumplimientoSem}
          modoBase24h={uiState.modoBase24h}
          onToggleModoBase24h={() =>
            updateUi({ modoBase24h: uiState.modoBase24h === '24h' ? 'asignadas' : '24h' })
          }
          currentSchedule={currentSchedule}
          dailyObjectives={dailyObjectives}
          dailyObjectiveMarks={dailyObjectiveMarks}
          catalogoCHR={catalogoCHR}
          onToggleCumplimientoHora={(d, h) => toggleCumplimientoHora(d, h)}
          onMarcarDiaCompleto={marcarHorasDiaEnLote}
          onToggleObjetivoFranklin={toggleObjetivoFranklin}
          onToggleActivoObjetivo={(id, activo) =>
            setDailyObjectives((prev) => prev.map((x) => (x.id === id ? { ...x, activo } : x)))
          }
          onAgregarObjetivo={(titulo) => {
            setDailyObjectives((prev) => [
              ...prev,
              {
                id: `obj_${Date.now()}`,
                chrId: null,
                tipo: 'Objetivo Diario',
                nombre: titulo,
                metaSemanal: 7,
                activo: true,
              },
            ]);
            showToast('Objetivo agregado al Tablero Diario');
          }}
          coachSnapshot={coachSnapshot}
          onCoachNavigateView={handleCoachNavigateView}
          showToast={showToast}
        />
      );
    }

    if (uiState.mainTab === 'diario') {
      return (
        <DiaryView
          fechaDiaActivo={fechaDiaActivo}
          hoyRealInfo={fechasNoPasadas.hoyRealInfo}
          fechasSemanaActiva={fechasSemanaActiva}
          dpHoy={getDiarioProyectoDeDia(uiState.selectedDia)}
          diarioMatrix={diarioMatrix}
          categorias={categorias}
          diaryEntries={diaryEntries}
          tasks={tasks}
          onImportKeepNotes={(newEntries, extraTasks, summaryMsg) => {
            const nextDiary = newEntries.length > 0 ? [...newEntries, ...diaryEntries] : diaryEntries;
            const nextTasks = extraTasks.length > 0 ? [...tasks, ...extraTasks] : tasks;
            if (newEntries.length > 0) setDiaryEntries(nextDiary);
            if (extraTasks.length > 0) setTasks(nextTasks);
            trackAnalyticsEvent('google_keep_importado', {
              notas: newEntries.length,
              tareas: extraTasks.length,
            });
            showToast(summaryMsg);
          }}
          onSaveEntry={({ texto, canon, color, img, notificar }) => {
            const dpHoy = getDiarioProyectoDeDia(uiState.selectedDia);
            setDiaryEntries((prev) => [
              {
                id: `note_${Date.now()}`,
                fecha: fechaDiaActivo.isoDate,
                semanaKey: currentIsoWeekKey,
                diarioTipo: dpHoy.diario,
                proyecto: dpHoy.proyecto,
                texto,
                canon,
                color,
                img,
                notificar,
              },
              ...prev,
            ]);
            trackAnalyticsEvent('nota_diario_creada', { canon });
            showToast(`Nota guardada en ${dpHoy.diario}`);
          }}
          onToggleNotify={(id) =>
            setDiaryEntries((prev) =>
              prev.map((x) => (x.id === id ? { ...x, notificar: !x.notificar } : x))
            )
          }
          onDeleteEntry={(id) => setDiaryEntries((prev) => prev.filter((x) => x.id !== id))}
          clusterTargetIso={clusterTargetIso}
          onChangeClusterTargetIso={setClusterTargetIso}
          datosManana={datosMananaReal}
          dailyClusters={dailyClusters}
          schedulesByDate={schedulesByDate}
          anioBase={effectiveBaseYear}
          onSetCampoCluster={setCampoCluster}
          onNavigateToHour={(d, h) =>
            navegarAFechaSOP(d, { hora: h, mainTab: 'agenda', navSubView: 'hora', mobileDrill: 'hourCommand' })
          }
          onSyncClusterWithDayFocus={(iso, text) => {
            if (!text) {
              showToast('Llena al menos un espacio del Clúster primero');
              return;
            }
            setEnfoqueNivel('dia', iso, text);
            showToast(`Sincronizado con el Enfoque del Día (${iso})`);
          }}
          banner={renderBannerDiarioSemana()}
          showToast={showToast}
        />
      );
    }

    if (uiState.mainTab === 'herramientas') {
      return (
        <ToolsView
          activeTab={uiState.toolsSubTab}
          onChangeTab={(tab: ToolsSubTab) => updateUi({ toolsSubTab: tab })}
          selectedYear={uiState.selectedYear}
          selectedMonthIdx={uiState.selectedMonthIdx}
          fechaDiaActivo={fechaDiaActivo}
          categorias={categorias}
          onUpdateCategoria={(key, patch) =>
            setCategorias((prev) => (prev[key] ? { ...prev, [key]: { ...prev[key], ...patch } } : prev))
          }
          onDeleteCategoria={(key) => {
            if (key === 'Sin Asignar') return;
            setCategorias((prev) => {
              const n = { ...prev };
              delete n[key];
              return n;
            });
          }}
          onCreateCategoria={(nombre, emoji, color, meta) => {
            const full = `${emoji} ${nombre}`;
            setCategorias((prev) => ({
              ...prev,
              [full]: { nombre: full, emoji, shortLabel: nombre, color, meta },
            }));
            showToast(`Canon "${nombre}" creado`);
          }}
          catalogoCHR={catalogoCHR}
          onAddCHR={(item) =>
            setCatalogoCHR((prev) => [...prev, { ...item, id: `chr_${Date.now()}` }])
          }
          onDeleteCHR={(id) => setCatalogoCHR((prev) => prev.filter((x) => x.id !== id))}
          onMarkRoutine={(id, delta) => {
            const iso = fechaDiaActivo.isoDate;
            setCatalogoCHR((prev) =>
              prev.map((x) => {
                if (x.id !== id) return x;
                const act = Number(x.cumplimiento?.[iso]) || 0;
                return { ...x, cumplimiento: { ...(x.cumplimiento || {}), [iso]: Math.max(0, act + delta) } };
              })
            );
          }}
          newsConfig={newsConfig}
          onChangeNewsConfig={setNewsConfig}
          finanzas={finanzas}
          onChangeFinanzas={(patch) => setFinanzas((prev) => ({ ...prev, ...patch }))}
          ingresos={ingresos}
          onAddIngreso={(concepto, monto) => {
            setIngresos((prev) => [
              {
                id: `ing_${Date.now()}`,
                anio: String(uiState.selectedYear),
                mes: Number(uiState.selectedMonthIdx),
                fecha: fechaDiaActivo.isoDate,
                concepto,
                monto,
              },
              ...prev,
            ]);
            showToast('Ingreso registrado');
          }}
          onDeleteIngreso={(id) => setIngresos((prev) => prev.filter((x) => x.id !== id))}
          driveBridgeCfg={driveBridgeCfg}
          onChangeDriveBridge={(patch) => setDriveBridgeCfg((prev) => ({ ...prev, ...patch }))}
          onSyncDriveNow={async () => {
            const res = await syncSnapshotToDriveWebhook(driveBridgeCfg, buildSnapshot());
            setDriveBridgeCfg((prev) => ({
              ...prev,
              lastSync: res.ok ? new Date().toLocaleString('es-CO') : prev.lastSync,
              lastStatus: res.ok ? 'ok' : 'error',
              lastError: res.ok ? null : res.message,
            }));
            showToast(res.message);
          }}
          cloudUser={cloudUser}
          cloudProfile={cloudProfile}
          cloudSyncStatus={cloudSyncStatus}
          cloudAuthBusy={cloudAuthBusy}
          authError={authError}
          authSuggestRedirect={authSuggestRedirect}
          onCloudSignIn={handleGoogleSignIn}
          onCancelAuth={handleCancelAuth}
          onCloudSignOut={() => void handleSignOut()}
          onOpenAuthGate={handleOpenAuthGate}
          onCloudPushNow={async () => {
            if (!cloudUser) return;
            setCloudSyncStatus('Guardando…');
            try {
              const res = await saveSnapshotToFirestore(cloudUser, buildSnapshot(), { force: true });
              setCloudSyncStatus(res.ok ? 'Sincronizado en la nube' : res.error || 'Error guardando');
              showToast(res.ok ? 'Perfil guardado en la nube' : res.error || 'Error guardando en la nube');
            } catch (err) {
              setCloudSyncStatus(formatCloudErrorForUi(err));
              showToast(formatCloudErrorForUi(err));
            }
          }}
          onUpdateProfileName={async (newName) => {
            if (!cloudUser) return;
            try {
              const res = await updateUserProfile(cloudUser, { displayName: newName });
              if (res.ok && res.profile) {
                setCloudProfile(res.profile);
                showToast(`Nombre de perfil actualizado a ${res.profile.displayName}`);
              } else {
                showToast(res.error || 'No se pudo actualizar el nombre');
              }
            } catch (err) {
              showToast(formatCloudErrorForUi(err));
            }
          }}
          onCloudPull={async () => {
            if (!cloudUser) return;
            try {
              const res = await loadSnapshotFromFirestore(cloudUser, { force: true });
              if (!res.ok) {
                showToast(res.error || 'Error leyendo desde Firebase');
                return;
              }
              if (res.profile) setCloudProfile(res.profile);
              if (!res.raw) {
                showToast('No hay respaldo guardado aún para tu cuenta');
                return;
              }
              const validated = validarSnapshotImportado(res.raw);
              if (!validated.ok) {
                showToast(`Respaldo remoto inválido: ${validated.error}`);
                return;
              }
              aplicarSnapshot(validated.data);
              void savePersistedSnapshot(validated.data as SopSnapshot, cloudUser.uid);
              const pulledKey = computeSnapshotContentKey(validated.data as SopSnapshot);
              baseContentKeyRef.current = pulledKey;
              lastLocalSavedKeyRef.current = pulledKey;
              initialLocalBaselineSetRef.current = true;
              setHasUnsavedChanges(false);
              if (validated.data.syncConflict) {
                setPendingSyncConflict(validated.data.syncConflict);
                showToast('La nube tiene un conflicto pendiente · elige qué versión conservar');
              } else {
                setPendingSyncConflict(null);
                showToast('Datos restaurados desde tu perfil en la nube');
              }
            } catch (err) {
              showToast(formatCloudErrorForUi(err));
            }
          }}
          onExportJSON={exportarJSON}
          onExportXLSX={exportarXLSX}
          onImportJSON={importarJSON}
          onRequestCloseCycle={() => setShowCierre(true)}
          deviceLabel={deviceLabel}
          onSaveDeviceLabel={handleSaveDeviceLabel}
          lastScheduledAutosave={lastScheduledAutosave}
          pendingSyncConflict={pendingSyncConflict}
          showToast={showToast}
        />
      );
    }

    return null;
  };

  return (
    <div className="min-h-screen w-full bg-slate-50 dark:bg-[#090e1a] text-slate-900 dark:text-slate-100 transition-colors">
      {/* Barra de Noticias */}
      <div className="sticky top-0 z-50">
        <NewsTicker
          newsConfig={newsConfig}
          poolNoticias={poolNoticias}
          newsIdx={newsIdx}
          newsRep={newsRep}
          tickerCycleKey={tickerCycleKey}
          datosManana={datosMananaReal}
          onOpenTomorrowPopup={() => setShowTomorrowPopup(true)}
          onAnimationIteration={() => setNewsRep((prev) => Math.min(5, prev + 1))}
          onAdvanceNews={avanzarNoticia}
          onToggleRandom={() =>
            setNewsConfig((prev) => ({ ...prev, modoRandom: !prev.modoRandom }))
          }
          onOpenNewsSettings={() =>
            updateUi({ mainTab: 'herramientas', toolsSubTab: 'noticias' })
          }
        />
      </div>

      {/* Alerta explícita si falla IndexedDB */}
      {storageError && (
        <div
          role="alert"
          className="bg-rose-600 text-white text-xs font-semibold px-4 py-2 flex items-center justify-between gap-2"
        >
          <span>Alerta de almacenamiento: {storageError}</span>
          <button
            type="button"
            onClick={() => setStorageError(null)}
            className="underline cursor-pointer"
          >
            Descartar
          </button>
        </div>
      )}

      {/* ===================== VISTA ESCRITORIO (md+ o modo PC forzado) ===================== */}
      <div
        className={
          layoutMode === 'pc'
            ? 'block pb-20'
            : layoutMode === 'mobile'
              ? 'hidden'
              : 'hidden md:block pb-20'
        }
      >
        <header className="relative z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs border-b border-slate-200 dark:border-slate-800 px-3 lg:px-4 py-2.5 flex items-center justify-between gap-2 lg:gap-3 transition-colors">
          <a
            href="#agenda"
            onClick={(e) => {
              e.preventDefault();
              updateUi({ mainTab: 'agenda', navSubView: 'semana' });
            }}
            className="inline-flex items-center gap-2 text-slate-950 dark:text-slate-100 whitespace-nowrap shrink-0 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded-lg"
          >
            <InteractiveCompass size={32} className="shadow-xs rounded-[9px]" />
            <span className="font-brand-italic text-lg lg:text-xl 2xl:text-2xl leading-tight font-bold tracking-normal text-slate-900 dark:text-slate-100 group-hover:text-indigo-700 dark:group-hover:text-indigo-300 transition-colors">
              Sistema Operativo Planificador
            </span>
          </a>

          <nav
            aria-label="Navegación principal"
            className="flex items-center gap-0.5 bg-slate-100/90 dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/80 p-1 rounded-xl text-xs 2xl:text-sm font-semibold"
          >
            {(
              [
                ['agenda', 'Agenda', Calendar],
                ['botmatrix', 'Bot Matrix', Bot],
                ['diario', 'Diario', BookOpen],
                ['herramientas', 'Herramientas', SlidersHorizontal],
              ] as Array<[MainTab, string, typeof Calendar]>
            ).map(([tabId, label, Icon]) => {
              const active = uiState.mainTab === tabId;
              return (
                <button
                  key={tabId}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => updateUi({ mainTab: tabId })}
                  className={`whitespace-nowrap shrink-0 px-2 lg:px-2.5 2xl:px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 transition-all duration-150 cursor-pointer ${
                    active
                      ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-xs ring-1 ring-slate-900/5 dark:ring-white/10'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-slate-100 hover:bg-white/60 dark:hover:bg-slate-700/50'
                  }`}
                >
                  <Icon
                    className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-400 dark:text-slate-500'}`}
                    aria-hidden="true"
                  />
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>

          <div className="shrink-0 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowCoachAgentModal(true)}
              title={`Abrir Agente Coach de Productividad y Cumplimiento (Cumplimiento semanal: ${metricasCumplimientoSem.pctGlobalSemana}%)`}
              aria-label="Abrir Agente Coach"
              className="px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/90 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
            >
              <Bot className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
              <span className="hidden lg:inline">Coach</span>
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  metricasCumplimientoSem.enZonaOptima80
                    ? 'bg-emerald-500'
                    : metricasCumplimientoSem.pctGlobalSemana >= 55
                      ? 'bg-amber-500'
                      : 'bg-rose-500'
                }`}
                aria-hidden="true"
              />
            </button>

            {/* Botón de guardado rápido + contador discreto de escritos diarios restantes */}
            <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-800/80 overflow-hidden">
              <button
                type="button"
                disabled={isSavingNow}
                onClick={() => void handleManualSave()}
                title={
                  internalSaveMetrics.pendingRemoteSync
                    ? 'Guardado interno listo ⚡ · Sincronizando respaldo en segundo plano…'
                    : lastSavedLabel
                      ? `Motor interno activo (${internalSaveMetrics.fastSavesCount} auto-guardados locales) · Guardar ahora (Ctrl+S) · Último: ${lastSavedLabel}`
                      : 'Motor de guardado interno rápido activo · Guardar ahora (Ctrl+S)'
                }
                aria-label="Guardar cambios"
                className={`relative px-2 py-1.5 text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-60 ${
                  justSaved
                    ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                    : hasUnsavedChanges
                      ? 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/70'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-700/70'
                }`}
              >
                {isSavingNow ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : justSaved ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                ) : (
                  <Save className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span className="hidden xl:inline">
                  {isSavingNow ? 'Guardando…' : justSaved ? 'Guardado' : 'Guardar'}
                </span>
                {internalSaveMetrics.pendingRemoteSync && !isSavingNow ? (
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-indigo-500 animate-pulse shrink-0"
                    title="Sincronizando con la nube en segundo plano"
                  />
                ) : (
                  hasUnsavedChanges &&
                  !isSavingNow &&
                  !justSaved && (
                    <span
                      className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0"
                      title="Guardado en motor interno local · pendiente sincronizar en nube"
                    />
                  )
                )}
              </button>
              <button
                type="button"
                disabled={isSavingNow}
                onClick={() => void runExitSaveFlow('button')}
                title="Guardar todos los cambios y cerrar automáticamente la página"
                aria-label="Guardar y cerrar página"
                className="border-l border-slate-200 dark:border-slate-700 px-2 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700/70 hover:text-indigo-700 dark:hover:text-indigo-300 inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-60"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden 2xl:inline">Salir</span>
              </button>
              {isFirebaseConfigured() && (
                <button
                  type="button"
                  onClick={() => updateUi({ mainTab: 'herramientas', toolsSubTab: 'respaldo' })}
                  title={
                    writeQuota.quotaExhausted
                      ? 'Cuota diaria gratuita agotada (0 / 40,000 uds · reinicia medianoche Pacífico). Clic para ver respaldo.'
                      : `Escritos estimados restantes hoy: ~${writeQuota.remainingUnits.toLocaleString('es-CO')} / ${writeQuota.dailyLimitUnits.toLocaleString('es-CO')} uds${
                          writeQuota.estimatedRemainingSaves !== null
                            ? ` (~${writeQuota.estimatedRemainingSaves.toLocaleString('es-CO')} guardados aprox. de ${writeQuota.lastWriteKiB} KiB)`
                            : ''
                        } · Reinicia medianoche Pacífico`
                  }
                  aria-label={`Escritos diarios restantes estimados: ${writeQuota.remainingUnits}`}
                  className={`border-l border-slate-200 dark:border-slate-700 px-2 py-1.5 text-[11px] font-mono-num font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer transition-colors ${
                    writeQuota.quotaExhausted
                      ? 'bg-rose-50 text-rose-700 hover:bg-rose-100 dark:bg-rose-950/60 dark:text-rose-300 dark:hover:bg-rose-900/60'
                      : writeQuota.remainingUnits < 6000
                        ? 'bg-amber-50 text-amber-800 hover:bg-amber-100 dark:bg-amber-950/60 dark:text-amber-300 dark:hover:bg-amber-900/60'
                        : 'text-slate-500 hover:text-slate-800 hover:bg-white dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-700/70'
                  }`}
                >
                  <Database className="w-3 h-3 shrink-0 opacity-75" aria-hidden="true" />
                  <span>
                    {writeQuota.quotaExhausted
                      ? '0'
                      : `~${formatCompactWriteCount(writeQuota.remainingUnits)}`}
                  </span>
                </button>
              )}
            </div>

            {isFirebaseConfigured() &&
              (cloudUser ? (
                <button
                  type="button"
                  onClick={() => updateUi({ mainTab: 'herramientas', toolsSubTab: 'respaldo' })}
                  title={`${cloudProfile?.displayName || cloudUser.displayName || cloudUser.email} · ${cloudSyncStatus}`}
                  className="border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-900 dark:text-emerald-200 text-xs font-semibold pl-1.5 pr-2 py-1 rounded-lg whitespace-nowrap flex items-center gap-1.5 cursor-pointer"
                >
                  {cloudUser.photoURL ? (
                    <img
                      src={cloudUser.photoURL}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="w-5 h-5 rounded-full object-cover"
                    />
                  ) : (
                    <span className="w-5 h-5 rounded-full bg-emerald-600 text-white text-[10px] font-bold flex items-center justify-center">
                      {(cloudProfile?.displayName || cloudUser.displayName || cloudUser.email || 'U')
                        .slice(0, 1)
                        .toUpperCase()}
                    </span>
                  )}
                  <span className="max-w-[96px] truncate hidden 2xl:inline">
                    {cloudProfile?.displayName || cloudUser.displayName || 'Mi Perfil'}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={cloudAuthBusy}
                  onClick={() => handleGoogleSignIn()}
                  title="Conectar Perfil Google"
                  className="border border-indigo-200 dark:border-indigo-800/70 bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-800 dark:text-indigo-200 text-xs font-semibold px-2 py-1.5 rounded-lg whitespace-nowrap flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden 2xl:inline">{cloudAuthBusy ? 'Conectando…' : 'Perfil Google'}</span>
                </button>
              ))}
            <PWAInstallButton />
            <button
              type="button"
              onClick={() => setShowNotificationsModal(true)}
              title="Notificaciones programables (PC y Celular)"
              aria-label="Abrir centro de notificaciones programables"
              className={`relative border text-xs font-semibold px-2 py-1.5 rounded-lg whitespace-nowrap flex items-center gap-1.5 cursor-pointer transition-colors ${
                notificationsConfig.enabled && notificationPermission === 'granted'
                  ? 'border-indigo-200 dark:border-indigo-800/70 bg-indigo-50/70 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/70 text-indigo-800 dark:text-indigo-200'
                  : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200'
              }`}
            >
              {notificationsConfig.enabled && notificationPermission === 'granted' ? (
                <BellRing className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
              ) : (
                <Bell className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span className="hidden 2xl:inline">Alertas</span>
              {notificationsConfig.enabled &&
                notificationsConfig.rules.some((r) => r.activa) && (
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      notificationPermission === 'granted' ? 'bg-emerald-500' : 'bg-amber-500'
                    }`}
                  />
                )}
            </button>
            <AntiSpyHeaderControl
              settings={antiSpy}
              onUpdate={updateAntiSpy}
              onActivateCamouflage={() => setCamouflageActive(true)}
            />
            <button
              type="button"
              onClick={() => setLayoutMode('mobile')}
              title="Cambiar a vista móvil"
              aria-label="Cambiar a vista móvil"
              className="border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold px-2 py-1.5 rounded-lg whitespace-nowrap flex items-center gap-1.5 cursor-pointer"
            >
              <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden 2xl:inline">Móvil</span>
            </button>
            <button
              type="button"
              onClick={() => setShowRadarPanel((prev) => !prev)}
              title="Abrir Radar de Vacíos"
              className="bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 border border-transparent dark:border-slate-700 text-white text-xs font-semibold px-2.5 2xl:px-3.5 py-1.5 rounded-lg whitespace-nowrap flex items-center gap-1.5 cursor-pointer"
            >
              <Radar className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden 2xl:inline">Radar de Vacíos</span>
              <span className="2xl:hidden">Radar</span>
            </button>
          </div>
        </header>

        <main
          className={
            uiState.mainTab === 'agenda' &&
            uiState.navSubView === 'semana' &&
            uiState.agendaViewMode === 'bloquesDia'
              ? 'p-4 lg:p-5 max-w-4xl mx-auto grid grid-cols-1 gap-4 items-start'
              : 'p-4 lg:p-5 max-w-[1680px] mx-auto grid grid-cols-1 md:grid-cols-[230px_minmax(0,1fr)] lg:grid-cols-[260px_minmax(0,1fr)] gap-4 lg:gap-5 items-start'
          }
        >
          {/* Sidebar Izquierda (oculta cuando se usa el panel enfocado solo para Bloques del Día, conservada en vistas clásicas y demás pestañas) */}
          {!(
            uiState.mainTab === 'agenda' &&
            uiState.navSubView === 'semana' &&
            uiState.agendaViewMode === 'bloquesDia'
          ) && (
          <aside className="flex flex-col gap-4 md:sticky md:top-16">
            {renderBarrasProgreso()}

            {(() => {
              const refInfo = fechasNoPasadas.diaReferenciaInfo;
              const stHoySide = contarCamposCluster(resolveClusterForDate(dailyClusters, refInfo.isoDate));
              const mesLabel = refInfo.mesNombre;
              const clusterRows: Array<{
                key: string;
                label: string;
                llenos: number;
                total: number;
                completo: boolean;
                onClick: () => void;
              }> = [
                {
                  key: `mes-${refInfo.isoDate.slice(0, 7)}`,
                  label: `Clúster · ${mesLabel}`,
                  llenos: stHoySide.monthlyLlenos,
                  total: stHoySide.monthlyTotal,
                  completo: stHoySide.monthlyCompleto,
                  onClick: () => {
                    setClusterTargetIso(refInfo.isoDate.slice(0, 7));
                    updateUi({ mainTab: 'botmatrix', botMatrixTab: 'diarioCfg' });
                  },
                },
                {
                  key: `hoy-${refInfo.isoDate}`,
                  label: `Síntesis · ${fechasNoPasadas.etiquetaDiaReferencia}`,
                  llenos: stHoySide.dailyLlenos,
                  total: stHoySide.dailyTotal,
                  completo: stHoySide.dailyCompleto,
                  onClick: () => setSynthesisTargetIso(refInfo.isoDate),
                },
                {
                  key: `manana-${datosManana.info.isoDate}`,
                  label: `Síntesis · ${fechasNoPasadas.etiquetaDiaSiguiente}`,
                  llenos: datosManana.clusterStats.dailyLlenos,
                  total: datosManana.clusterStats.dailyTotal,
                  completo: datosManana.clusterStats.dailyCompleto,
                  onClick: () => setSynthesisTargetIso(datosManana.info.isoDate),
                },
              ];
              return (
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h2 className="text-xs font-bold text-slate-700 dark:text-slate-200">Síntesis y Clúster</h2>
                    <button
                      type="button"
                      onClick={() => {
                        setClusterTargetIso(refInfo.isoDate.slice(0, 7));
                        updateUi({ mainTab: 'botmatrix', botMatrixTab: 'diarioCfg' });
                      }}
                      className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                    >
                      Mes
                    </button>
                  </div>
                  {clusterRows.map((row) => (
                    <button
                      key={row.key}
                      type="button"
                      onClick={row.onClick}
                      className="w-full text-left bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200/80 dark:border-slate-700/70 rounded-xl p-2.5 space-y-1 transition-colors cursor-pointer"
                    >
                      <div className="flex justify-between items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                        <span className="truncate">{row.label}</span>
                        <span className={`font-mono-num shrink-0 ${row.completo ? 'text-emerald-700 dark:text-emerald-400' : 'text-purple-700 dark:text-purple-400'}`}>
                          {row.llenos}/{row.total}
                        </span>
                      </div>
                      <div className="w-full bg-slate-200 dark:bg-slate-700 h-1.5 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${row.completo ? 'bg-emerald-600' : 'bg-purple-600'}`}
                          style={{ width: `${(row.llenos / row.total) * 100}%` }}
                        />
                      </div>
                    </button>
                  ))}
                </div>
              );
            })()}

            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  {fechasNoPasadas.etiquetaDiaSiguiente}
                </h2>
                <span className="text-xs font-mono-num font-semibold text-slate-600 dark:text-slate-400">
                  {datosManana.horasVacias.length}h libres
                </span>
              </div>
              {datosManana.horasVacias.length === 0 ? (
                <p className="text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60 rounded-xl p-2.5">
                  Día siguiente 100% asignado.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1 max-h-28 overflow-y-auto">
                  {datosManana.horasVacias.map((h) => (
                    <button
                      key={h}
                      type="button"
                      onClick={() =>
                        navegarAFechaSOP(datosManana.info.dateObj, {
                          hora: h,
                          mainTab: 'agenda',
                          navSubView: 'hora',
                        })
                      }
                      className="px-2 py-1 rounded-md bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-600 hover:text-white text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60 text-[11px] font-mono-num font-semibold transition-colors cursor-pointer"
                    >
                      {String(h).padStart(2, '0')}:00
                    </button>
                  ))}
                </div>
              )}
            </div>
          </aside>
          )}

          {/* Workspace Principal */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 min-w-0 overflow-hidden transition-colors">
            {uiState.mainTab === 'agenda' ? (
              <div className="flex flex-col gap-4 animate-fade-in">
                {renderAgendaToolbar(false, uiState.navSubView === 'semana')}
                <WeeklyCalendarSyncPrompt
                  mode="banner"
                  config={weeklyCalendarSync}
                  dueState={weeklyCalendarSyncDue}
                  hasAccessToken={Boolean(gcalAccessToken)}
                  connectingCalendar={gcalConnecting}
                  preparingBatch={weeklySyncPreparing}
                  executingBatch={weeklySyncExecuting}
                  preparedBatch={weeklySyncPreparedBatch}
                  confirmOpen={weeklySyncConfirmOpen}
                  errorMessage={weeklySyncError}
                  onConnectAndReview={handleConnectAndReviewWeeklySync}
                  onOpenReviewConfirm={handleOpenWeeklySyncReview}
                  onConfirmUpload={() => void handleConfirmWeeklyCalendarUpload()}
                  onCancelConfirm={() => setWeeklySyncConfirmOpen(false)}
                  onPostponeWeek={handlePostponeWeeklySync}
                  onOpenSettings={() => {
                    setGcalPrefillSlot(null);
                    setGcalConnectError(null);
                    setGcalInitialTab('weekly');
                    setShowGoogleCalendarModal(true);
                  }}
                  onDismissError={() => setWeeklySyncError(null)}
                />
                {uiState.navSubView === 'semana' && renderHabitBag()}
                {uiState.agendaViewMode !== 'bloquesDia' && renderBannerDiarioSemana()}

                {uiState.navSubView !== 'semana' ? (
                  renderHourCommandView(false)
                ) : uiState.agendaViewMode === 'bloquesDia' ? (
                  renderDayBlocksWorkspace(false)
                ) : uiState.agendaViewMode === 'tableroDoble' ? (
                  <DualBoardView
                    metrics={metricasCumplimientoSem}
                    modoBase24h={uiState.modoBase24h}
                    onToggleModoBase24h={() =>
                      updateUi({ modoBase24h: uiState.modoBase24h === '24h' ? 'asignadas' : '24h' })
                    }
                    currentSchedule={currentSchedule}
                    fechasSemanaActiva={fechasSemanaActiva}
                    categorias={categorias}
                    dailyObjectives={dailyObjectives}
                    dailyObjectiveMarks={dailyObjectiveMarks}
                    catalogoCHR={catalogoCHR}
                    onToggleCumplimientoHora={(d, h) => toggleCumplimientoHora(d, h)}
                    onMarcarDiaCompleto={marcarHorasDiaEnLote}
                    onToggleObjetivoFranklin={toggleObjetivoFranklin}
                    onToggleActivoObjetivo={(id, activo) =>
                      setDailyObjectives((prev) =>
                        prev.map((x) => (x.id === id ? { ...x, activo } : x))
                      )
                    }
                    onAgregarObjetivo={(titulo) => {
                      setDailyObjectives((prev) => [
                        ...prev,
                        {
                          id: `obj_${Date.now()}`,
                          chrId: null,
                          tipo: 'Objetivo Diario',
                          nombre: titulo,
                          metaSemanal: 7,
                          activo: true,
                        },
                      ]);
                      showToast('Objetivo agregado');
                    }}
                  />
                ) : uiState.agendaViewMode === 'modoManana' ? (
                  <MorningReadView
                    fechaDiaActivo={fechaDiaActivo}
                    selectedDia={uiState.selectedDia}
                    enfoqueVigente={enfoqueVigente}
                    clusterHoy={resolveClusterForDate(dailyClusters, fechaDiaActivo.isoDate)}
                    rangosDiaActivo={rangosDiaActivo}
                    bloquesDia={bloquesDia}
                    activeBlockObj={activeBlockObj}
                    horasDelBloqueActivo={horasDelBloqueActivo}
                    onSelectBlock={(id) => updateUi({ selectedBlockId: id })}
                    currentScheduleDay={currentSchedule[uiState.selectedDia]}
                    categorias={categorias}
                    dailyObjectives={dailyObjectives}
                    dailyObjectiveMarks={dailyObjectiveMarks}
                    catalogoCHR={catalogoCHR}
                    dayMetrics={metricasCumplimientoSem.porDia[uiState.selectedDia]}
                    onToggleCumplimientoHora={(d, h) => toggleCumplimientoHora(d, h)}
                    onToggleObjetivoFranklin={toggleObjetivoFranklin}
                    onToggleLogroConseguido={toggleLogroConseguido}
                  />
                ) : (
                  <div className="w-full overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                    <table
                      className={`w-full min-w-[760px] table-fixed text-left excel-table text-xs ${
                        planBrushActive ? 'select-none' : ''
                      }`}
                    >
                      <thead>
                        <tr className="bg-slate-100 dark:bg-slate-800/90 text-slate-700 dark:text-slate-200 font-bold">
                          <th className="p-1.5 w-[74px] text-center align-top">
                            <div>Hora</div>
                            <button
                              type="button"
                              onClick={() => setMiniInformeDia(uiState.selectedDia)}
                              className="mt-1.5 w-full bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-[10px] px-1 py-1 rounded-md cursor-pointer"
                            >
                              Inf. ({rangosDiaActivo.length})
                            </button>
                          </th>
                          {DIAS.map((d) => {
                            const fInfo = fechasSemanaActiva[d];
                            const isHoy = fInfo.isoDate === realTodayIso;
                            const mks = evaluarMarcadoresDelDia(fInfo, calendarMarkers);
                            const rgsDia = rangosSemanaActiva[d] || [];
                            const clusterDiaCol = resolveClusterForDate(dailyClusters, fInfo.isoDate);
                            const stCl = contarCamposCluster(clusterDiaCol);
                            const logroDiaOk = Boolean(clusterDiaCol.logroConseguido);
                            return (
                              <th
                                key={d}
                                className={`p-1.5 text-center align-top ${
                                  isHoy
                                    ? 'bg-indigo-50/90 dark:bg-indigo-950/60 ring-1 ring-inset ring-indigo-300 dark:ring-indigo-700'
                                    : ''
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    updateUi({ selectedDia: d });
                                    setMiniInformeDia(d);
                                  }}
                                  title={`Abrir Mini Informe de ${fInfo.etiquetaCompleta}`}
                                  className={`font-bold text-[11px] inline-flex items-center justify-center gap-1 cursor-pointer max-w-full ${
                                    isHoy
                                      ? 'text-indigo-700 dark:text-indigo-300'
                                      : 'text-slate-800 dark:text-slate-100 hover:text-indigo-600 dark:hover:text-indigo-300'
                                  }`}
                                >
                                  <span className="whitespace-nowrap">
                                    {fInfo.diaNombre.slice(0, 3)} {fInfo.diaNumero} · {fInfo.mesCorto}
                                  </span>
                                  {isHoy && (
                                    <span className="text-[9px] font-bold px-1 py-0.25 rounded bg-indigo-600 text-white shrink-0">
                                      Hoy
                                    </span>
                                  )}
                                  <Info className="w-3 h-3 text-indigo-500 shrink-0" aria-hidden="true" />
                                </button>
                                <div className="mt-1 flex items-center justify-center gap-1 max-w-full">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      updateUi({ selectedDia: d });
                                      setSynthesisTargetIso(fInfo.isoDate);
                                    }}
                                    title={
                                      logroDiaOk
                                        ? `Editar Síntesis y Dirección de ${fInfo.etiquetaCorta} · Logro conseguido`
                                        : `Editar Síntesis y Dirección de ${fInfo.etiquetaCorta}`
                                    }
                                    aria-label={`Síntesis de ${fInfo.etiquetaCorta} (${stCl.dailyLlenos} de ${stCl.dailyTotal})${logroDiaOk ? ' · Logro conseguido' : ''}`}
                                    className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-md border transition-colors inline-flex items-center gap-1 cursor-pointer max-w-full ${
                                      stCl.dailyCompleto || logroDiaOk
                                        ? 'bg-emerald-50/80 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70 hover:bg-emerald-100 dark:hover:bg-emerald-900/60'
                                        : 'bg-white/80 dark:bg-slate-900/80 text-indigo-700 dark:text-indigo-300 border-indigo-200/80 dark:border-indigo-800/70 hover:bg-indigo-50 dark:hover:bg-indigo-950/60'
                                    }`}
                                  >
                                    <Compass className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                                    <span className="truncate">Síntesis {stCl.dailyLlenos}/{stCl.dailyTotal}</span>
                                    {logroDiaOk && (
                                      <Check className="w-2.5 h-2.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                                    )}
                                  </button>
                                </div>
                                {(mks.length > 0 || rgsDia.length > 0) && (
                                  <div data-spy-sensitive="true" className="flex flex-col items-center gap-1 mt-1">
                                    {mks.map((m) => (
                                      <span
                                        key={m.id}
                                        className="text-[10px] font-semibold px-1.5 py-0.5 rounded text-white max-w-[130px] truncate"
                                        style={{ backgroundColor: m.color }}
                                      >
                                        {m.titulo}
                                      </span>
                                    ))}
                                    {rgsDia.map((rg) => (
                                      <button
                                        key={rg.id}
                                        type="button"
                                        onClick={() => {
                                          updateUi({ selectedDia: d });
                                          setMiniInformeDia(d);
                                        }}
                                        className="text-[10px] font-semibold px-1.5 py-0.5 rounded text-white max-w-[130px] truncate cursor-pointer"
                                        style={{ backgroundColor: rg.color }}
                                      >
                                        {rg.etiquetaConteo} · {rg.titulo}
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </th>
                            );
                          })}
                        </tr>
                      </thead>
                      <tbody className="bg-white dark:bg-slate-900">
                        {HORAS.map((h) => (
                          <tr key={h} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                            <td className="p-2 text-center font-mono-num font-bold text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-950/70">
                              {String(h).padStart(2, '0')}:00
                            </td>
                            {DIAS.map((d) => {
                              const cell = currentSchedule[d][h];
                              const isAss = cell.categoria !== 'Sin Asignar';
                              const cat = categorias[cell.categoria] || CANONES_PRECONFIGURADOS['Sin Asignar'];
                              const isoCell = fechasSemanaActiva[d].isoDate;
                              const habitsCount = Array.isArray(cell.costumbresActivas)
                                ? cell.costumbresActivas.length
                                : 0;
                              return (
                                <td
                                  key={d}
                                  onDragOver={(e) => {
                                    if (isDraggingHabit || e.dataTransfer.types.includes('application/x-sop-habit')) {
                                      e.preventDefault();
                                      e.dataTransfer.dropEffect = 'copy';
                                    }
                                  }}
                                  onDrop={(e) => {
                                    const dropped = extractDraggedHabitFromTransfer(e.dataTransfer);
                                    if (dropped) {
                                      e.preventDefault();
                                      handleDropHabitOnHour(isoCell, h, dropped);
                                    }
                                  }}
                                  onMouseDown={(e) => {
                                    if (!planBrushActive) return;
                                    e.preventDefault();
                                    setIsPaintingCompliance(true);
                                    if (activeBrushTool.kind === 'markX') {
                                      paintTargetRef.current =
                                        cell.estado === 'Cumplido' ? 'Pendiente' : 'Cumplido';
                                      toggleCumplimientoHora(d, h, paintTargetRef.current);
                                    } else {
                                      pintarCeldaConPincel(d, h);
                                    }
                                  }}
                                  onMouseEnter={() => {
                                    if (!planBrushActive || !isPaintingCompliance) return;
                                    if (activeBrushTool.kind === 'markX') {
                                      if (cell.estado !== paintTargetRef.current) {
                                        toggleCumplimientoHora(d, h, paintTargetRef.current);
                                      }
                                    } else {
                                      pintarCeldaConPincel(d, h);
                                    }
                                  }}
                                  className={`p-1.5 align-top relative min-h-[54px] transition-colors bg-white dark:bg-slate-900 ${
                                    cell.estado === 'Cumplido' ? 'cell-cumplida-ring' : ''
                                  } ${planBrushActive ? 'cursor-crosshair hover:ring-2 hover:ring-inset hover:ring-indigo-400/70' : ''} ${
                                    isDraggingHabit || activeTouchHabit
                                      ? 'hover:ring-2 hover:ring-inset hover:ring-emerald-400/80'
                                      : ''
                                  }`}
                                  style={
                                    isAss
                                      ? { backgroundColor: `${cat.color}${antiSpy.enabled ? '22' : '14'}` }
                                      : undefined
                                  }
                                >
                                  <button
                                    type="button"
                                    aria-label={`Abrir ${d} ${String(h).padStart(2, '0')}:00 ${cell.actividad || 'Bloque libre'}`}
                                    onClick={() => {
                                      if (activeTouchHabit) {
                                        handleDropHabitOnHour(isoCell, h, activeTouchHabit);
                                        return;
                                      }
                                      if (!planBrushActive) {
                                        updateUi({ selectedDia: d, selectedHora: h, navSubView: 'hora' });
                                      }
                                    }}
                                    className={`w-full text-left pr-6 ${
                                      planBrushActive ? 'cursor-crosshair' : 'cursor-pointer'
                                    }`}
                                  >
                                    <div
                                      className="font-semibold text-[11px] truncate"
                                      style={{ color: isAss ? cat.color : '#64748b' }}
                                    >
                                      {cat.emoji} {cat.shortLabel}
                                    </div>
                                    <div
                                      className={`text-[11px] mt-0.5 truncate ${
                                        isAss
                                          ? 'text-slate-800 dark:text-slate-200 font-medium'
                                          : 'text-slate-400 dark:text-slate-500 italic'
                                      }`}
                                    >
                                      {cell.actividad || 'Bloque libre'}
                                    </div>
                                    {(habitsCount > 0 ||
                                      cell.tipoNota ||
                                      (cell.categoriaRecordatorio && cell.categoriaRecordatorio.trim()) ||
                                      cell.gcalEventId ||
                                      cell.gcalDocUrl ||
                                      cell.gcalStatus === 'error') && (
                                      <div className="mt-1 flex flex-wrap items-center gap-1">
                                        {habitsCount > 0 && (
                                          <span
                                            title={`Hábitos: ${(cell.costumbresActivas || []).join(', ')}`}
                                            className="px-1 py-0.5 rounded text-[9px] font-bold leading-tight bg-emerald-50 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/70"
                                          >
                                            🌱 {habitsCount}
                                          </span>
                                        )}
                                        {cell.tipoNota && (
                                          <span
                                            className={`px-1 py-0.5 rounded text-[9px] font-bold leading-tight ${BLOCK_NOTE_META[cell.tipoNota].badgeClass}`}
                                          >
                                            {BLOCK_NOTE_META[cell.tipoNota].shortLabel}
                                          </span>
                                        )}
                                        {cell.categoriaRecordatorio && cell.categoriaRecordatorio.trim() && (
                                          <span className="px-1 py-0.5 rounded text-[9px] font-semibold leading-tight max-w-[96px] truncate bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700">
                                            {cell.categoriaRecordatorio.trim()}
                                          </span>
                                        )}
                                        {(cell.gcalEventId || cell.gcalDocUrl || cell.gcalStatus === 'error') &&
                                          (cell.gcalStatus === 'procesado' ? (
                                            <span className="px-1 py-0.5 rounded text-[9px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/90 dark:text-emerald-300">
                                              {cell.gcalDocUrl ? 'Doc ✓' : 'Procesado'}
                                            </span>
                                          ) : cell.gcalStatus === 'error' ? (
                                            <span className="px-1 py-0.5 rounded text-[9px] font-bold bg-rose-100 text-rose-800 dark:bg-rose-950/90 dark:text-rose-300">
                                              Error
                                            </span>
                                          ) : (
                                            <span className="px-1 py-0.5 rounded text-[9px] font-semibold bg-indigo-50 text-indigo-700 dark:bg-indigo-950/80 dark:text-indigo-300">
                                              GCal
                                            </span>
                                          ))}
                                      </div>
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    aria-label={`Marcar ${d} ${String(h).padStart(2, '0')}:00 como ${cell.estado === 'Cumplido' ? 'pendiente' : 'cumplida'}`}
                                    aria-pressed={cell.estado === 'Cumplido'}
                                    onMouseDown={(e) => e.stopPropagation()}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      toggleCumplimientoHora(d, h);
                                    }}
                                    className={`absolute top-1.5 right-1.5 w-5 h-5 rounded text-[10px] font-bold leading-none cursor-pointer ${
                                      cell.estado === 'Cumplido'
                                        ? 'bg-emerald-600 text-white'
                                        : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:bg-emerald-100 dark:hover:bg-emerald-900/60'
                                    }`}
                                  >
                                    {cell.estado === 'Cumplido' ? 'X' : ''}
                                  </button>
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ) : (
              renderMainActiveView()
            )}
          </section>
        </main>
      </div>

      {/* ===================== VISTA MÓVIL (<md o modo móvil forzado) ===================== */}
      <div
        className={
          layoutMode === 'mobile'
            ? 'block pb-24 min-h-screen bg-slate-50 dark:bg-[#090e1a]'
            : layoutMode === 'pc'
              ? 'hidden'
              : 'block md:hidden pb-24 min-h-screen bg-slate-50 dark:bg-[#090e1a]'
        }
      >
        {/* Barra superior persistente en modo teléfono con botón siempre visible para volver a PC */}
        <div className="sticky top-0 z-40 h-11 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs border-b border-slate-200 dark:border-slate-800 px-3 flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2 min-w-0">
            <InteractiveCompass size={22} className="rounded-md" />
            <span className="font-brand-italic text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
              Sistema Operativo Planificador
            </span>
          </div>
          <div className="inline-flex items-center gap-1.5 shrink-0">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={() => setShowNotificationsModal(true)}
              aria-label="Notificaciones programables"
              title="Notificaciones programables (PC y Celular)"
              className={`relative p-1.5 rounded-lg border cursor-pointer ${
                notificationsConfig.enabled && notificationPermission === 'granted'
                  ? 'border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
              }`}
            >
              {notificationsConfig.enabled && notificationPermission === 'granted' ? (
                <BellRing className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Bell className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              {notificationsConfig.enabled &&
                notificationsConfig.rules.some((r) => r.activa) && (
                  <span
                    className={`absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full ${
                      notificationPermission === 'granted' ? 'bg-emerald-500' : 'bg-amber-500'
                    }`}
                  />
                )}
            </button>
            <AntiSpyHeaderControl
              settings={antiSpy}
              onUpdate={updateAntiSpy}
              onActivateCamouflage={() => setCamouflageActive(true)}
              compact
            />
            <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 overflow-hidden">
              <button
                type="button"
                disabled={isSavingNow}
                onClick={() => void handleManualSave()}
                aria-label="Guardar cambios"
                title="Guardar ahora"
                className={`px-2 py-1 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60 ${
                  justSaved
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : hasUnsavedChanges
                      ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                      : 'text-slate-700 dark:text-slate-200'
                }`}
              >
                {isSavingNow ? (
                  <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                ) : justSaved ? (
                  <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                ) : (
                  <Save className="w-3 h-3" aria-hidden="true" />
                )}
                {hasUnsavedChanges && !isSavingNow && !justSaved && (
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                )}
              </button>
              <button
                type="button"
                disabled={isSavingNow}
                onClick={() => void runExitSaveFlow('button')}
                aria-label="Guardar y cerrar página"
                title="Guardar y cerrar automáticamente"
                className="border-l border-slate-200 dark:border-slate-700 px-1.5 py-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 inline-flex items-center cursor-pointer disabled:opacity-60"
              >
                <LogOut className="w-3 h-3" aria-hidden="true" />
              </button>
              {isFirebaseConfigured() && (
                <button
                  type="button"
                  onClick={() => updateUi({ mainTab: 'herramientas', toolsSubTab: 'respaldo' })}
                  title={`Escritos estimados restantes hoy: ~${writeQuota.remainingUnits.toLocaleString('es-CO')} / ${writeQuota.dailyLimitUnits.toLocaleString('es-CO')} uds`}
                  className={`border-l border-slate-200 dark:border-slate-700 px-1.5 py-1 text-[10px] font-mono-num font-semibold cursor-pointer ${
                    writeQuota.quotaExhausted
                      ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {writeQuota.quotaExhausted
                    ? '0'
                    : `~${formatCompactWriteCount(writeQuota.remainingUnits)}`}
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => setLayoutMode('pc')}
              className="bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
            >
              <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Volver a Escritorio</span>
            </button>
          </div>
        </div>

        {/* Menús laterales desplegables y arrastrables para celular (solo en el apartado de Agenda) */}
        {uiState.mainTab === 'agenda' && (
          <MobileSideDrawers
            enabled={isMobileViewActive}
            leftTitle={`Semana ${uiState.selectedWeekNum} · ${MESES[uiState.selectedMonthIdx]}`}
          leftSubtitle={`${mapaPeriodos[uiState.selectedPeriodo].label} · S${Math.floor(uiState.selectedMonthIdx / 6) + 1} · Q${Math.floor(uiState.selectedMonthIdx / 3) + 1} · ${uiState.selectedYear}`}
          leftHandleLabel="Agenda"
          leftContent={(closeDrawer) => {
            const drawerSelectCls =
              'w-full min-h-[40px] bg-white text-slate-900 border border-slate-300 dark:bg-slate-800 dark:text-slate-100 dark:border-slate-700 rounded-xl px-2.5 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500/40 cursor-pointer';
            return (
              <div className="space-y-4">
                {/* Accesos rápidos de sesión, modo PC y Radar */}
                <div className="grid grid-cols-3 gap-2">
                  {isFirebaseConfigured() && (
                    <button
                      type="button"
                      disabled={cloudAuthBusy}
                      onClick={() => {
                        closeDrawer();
                        if (cloudUser) {
                          updateUi({ mainTab: 'herramientas', toolsSubTab: 'respaldo' });
                        } else {
                          handleGoogleSignIn();
                        }
                      }}
                      className={`min-h-[40px] text-xs font-semibold px-2.5 py-2 rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 transition-colors ${
                        cloudUser
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/30'
                          : 'bg-indigo-600 hover:bg-indigo-500 text-white'
                      }`}
                    >
                      <LogIn className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">
                        {cloudUser ? 'Nube' : cloudAuthBusy ? 'Conectando…' : 'Google'}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      closeDrawer();
                      setLayoutMode('pc');
                    }}
                    className="min-h-[40px] text-xs font-semibold text-slate-100 hover:text-white bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2.5 py-2 rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Monitor className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>PC</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      closeDrawer();
                      setShowRadarPanel((prev) => !prev);
                    }}
                    className="min-h-[40px] text-xs font-semibold text-cyan-300 hover:text-cyan-200 bg-cyan-950/50 hover:bg-cyan-900/50 border border-cyan-500/30 px-2.5 py-2 rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Radar className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Radar</span>
                  </button>
                </div>

                {/* Selectores de periodo y fecha */}
                <div className="space-y-2">
                  <p className="text-[11px] font-semibold text-slate-400">
                    Navegador de fechas
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1">
                      <span className="block text-[11px] text-slate-400">Periodo</span>
                      <select
                        aria-label="Periodo presidencial"
                        className={drawerSelectCls}
                        value={uiState.selectedPeriodo}
                        onChange={(e) => {
                          markManualCalendarNavigation();
                          updateUi({ selectedPeriodo: e.target.value as PeriodoId });
                        }}
                      >
                        {PERIODOS_PRESIDENCIALES.map((p) => (
                          <option key={p} value={p}>
                            {mapaPeriodos[p].label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="block text-[11px] text-slate-400">Año</span>
                      <select
                        aria-label="Año"
                        className={drawerSelectCls}
                        value={uiState.selectedYear}
                        onChange={(e) => {
                          markManualCalendarNavigation();
                          updateUi({ selectedYear: e.target.value });
                        }}
                      >
                        {aniosDelPeriodoActivo.map((y) => (
                          <option key={y} value={y}>
                            Año {y}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="block text-[11px] text-slate-400">Semestre</span>
                      <select
                        aria-label="Semestre"
                        className={drawerSelectCls}
                        value={Math.floor(uiState.selectedMonthIdx / 6) + 1}
                        onChange={(e) => irAMes((Number(e.target.value) - 1) * 6)}
                      >
                        <option value={1}>Semestre 1</option>
                        <option value={2}>Semestre 2</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="block text-[11px] text-slate-400">Trimestre</span>
                      <select
                        aria-label="Trimestre"
                        className={drawerSelectCls}
                        value={Math.floor(uiState.selectedMonthIdx / 3) + 1}
                        onChange={(e) => irAMes((Number(e.target.value) - 1) * 3)}
                      >
                        {[1, 2, 3, 4].map((t) => (
                          <option key={t} value={t}>
                            Q{t}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="block text-[11px] text-slate-400">Mes</span>
                      <select
                        aria-label="Mes"
                        className={drawerSelectCls}
                        value={uiState.selectedMonthIdx}
                        onChange={(e) => irAMes(Number(e.target.value))}
                      >
                        {MESES.map((m, i) => (
                          <option key={m} value={i}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="block text-[11px] text-slate-400">Semana</span>
                      <select
                        aria-label="Semana"
                        className={drawerSelectCls}
                        value={uiState.selectedWeekNum}
                        onChange={(e) => {
                          markManualCalendarNavigation();
                          updateUi({ selectedWeekNum: Number(e.target.value) });
                        }}
                      >
                        {[1, 2, 3, 4, 5].map((w) => (
                          <option key={w} value={w}>
                            Sem {w}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </div>

                {/* Integraciones y acciones de planificación */}
                <div className="space-y-2 pt-2 border-t border-slate-800">
                  <p className="text-[11px] font-semibold text-slate-400">
                    Herramientas de agenda
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      closeDrawer();
                      setGcalPrefillSlot(null);
                      setGcalConnectError(null);
                      setShowGoogleCalendarModal(true);
                    }}
                    className="w-full min-h-[44px] bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/70 dark:text-emerald-200 dark:border-emerald-800/80 font-semibold text-xs px-3 py-2.5 rounded-xl inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
                  >
                    <Calendar className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Google Calendar</span>
                    {gcalAccessToken && (
                      <span
                        className="w-2 h-2 rounded-full bg-emerald-500 shrink-0"
                        title="Conectado"
                      />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      closeDrawer();
                      setShowSopTemplateModal(true);
                    }}
                    className="w-full min-h-[44px] bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/60 dark:hover:bg-indigo-900/70 dark:text-indigo-200 dark:border-indigo-800/80 font-semibold text-xs px-3 py-2.5 rounded-xl inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
                  >
                    <Zap className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Plantilla S.O.P.</span>
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        closeDrawer();
                        setShowAgendaAiModal(true);
                      }}
                      className="flex-1 min-h-[44px] bg-indigo-600 hover:bg-indigo-500 text-white border border-indigo-500 font-semibold text-xs px-3 py-2.5 rounded-xl inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
                    >
                      <Sparkles className="w-4 h-4 text-cyan-200 shrink-0" aria-hidden="true" />
                      <span>Rellenar con IA</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        closeDrawer();
                        setAiSettingsInitialTab('conexion');
                        setShowAiSettingsModal(true);
                      }}
                      title="Configuración IA (Modo Proxy / Directo, modelo y cuentas con permiso)"
                      aria-label="Configuración IA"
                      className="min-w-[44px] min-h-[44px] bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 dark:border-slate-700 rounded-xl inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                    >
                      <Settings className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      closeDrawer();
                      setShowCoachAgentModal(true);
                    }}
                    className="w-full min-h-[44px] bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-500 font-semibold text-xs px-3 py-2.5 rounded-xl inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
                  >
                    <Bot className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Agente Coach ({metricasCumplimientoSem.pctGlobalSemana}%)</span>
                  </button>
                </div>
              </div>
            );
          }}
          rightTitle={`Semana ${uiState.selectedWeekNum}`}
          rightSubtitle={`${MESES[uiState.selectedMonthIdx]} · Diario y Clúster`}
          rightHandleLabel="Diario"
          rightContent={(closeDrawer) => {
            const refIso = fechasNoPasadas.diaReferenciaInfo.isoDate;
            const stHoy = contarCamposCluster(resolveClusterForDate(dailyClusters, refIso));
            const dpHoy = getDiarioProyectoDeDia(fechasNoPasadas.diaReferenciaInfo.diaNombre);
            const totalProgreso = Math.round(
              ((stHoy.monthlyLlenos + stHoy.dailyLlenos) / 9) * 100
            );
            return (
              <div className="space-y-4">
                {/* Resumen semanal y diario */}
                <div className="space-y-3" data-spy-sensitive="true">
                  <div className="space-y-2 pb-3 border-b border-slate-800">
                    <div className="text-xs text-slate-400">Diario activo</div>
                    <div className="text-sm font-bold text-white">{dpHoy.diario}</div>
                    <div className="text-xs text-slate-400 pt-1">Proyecto</div>
                    <div className="text-sm font-bold text-white">{dpHoy.proyecto}</div>
                  </div>

                  <div className="space-y-1.5 text-xs text-slate-300 pb-3 border-b border-slate-800">
                    <div>
                      <span className="text-slate-400">Ritmo: </span>
                      <span className="font-semibold text-white">
                        {configDiarioSemanaActiva.tipoSemana}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400">Modo: </span>
                      <span className="font-semibold text-white">
                        {configDiarioSemanaActiva.modoSemana}
                      </span>
                    </div>
                    {configDiarioSemanaActiva.objetivo && (
                      <div>
                        <span className="text-slate-400">Foco: </span>
                        <span className="font-semibold text-cyan-200">
                          {configDiarioSemanaActiva.objetivo}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Estado del Clúster */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400">Avance de Clúster</span>
                      <span className="font-mono-num font-semibold text-slate-200">
                        {stHoy.monthlyLlenos}/7 · Día {stHoy.dailyLlenos}/2
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          stHoy.completo ? 'bg-emerald-400' : 'bg-cyan-400'
                        }`}
                        style={{ width: `${Math.min(100, Math.max(0, totalProgreso))}%` }}
                      />
                    </div>
                    {stHoy.completo && (
                      <p className="text-[11px] font-semibold text-emerald-300">
                        Clúster de hoy completado
                      </p>
                    )}
                  </div>
                </div>

                {/* Botones de acción principales */}
                <div className="space-y-2.5 pt-2 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      closeDrawer();
                      setSynthesisTargetIso(refIso);
                    }}
                    className="w-full min-h-[44px] bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs px-4 py-2.5 rounded-xl whitespace-nowrap cursor-pointer transition-colors"
                  >
                    Síntesis del Día ({stHoy.dailyLlenos}/2)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      closeDrawer();
                      updateUi({ mainTab: 'diario' });
                    }}
                    className="w-full min-h-[44px] bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs px-4 py-2.5 rounded-xl whitespace-nowrap cursor-pointer transition-colors"
                  >
                    Escribir en Diario
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      closeDrawer();
                      setClusterTargetIso(refIso.slice(0, 7));
                      updateUi({ mainTab: 'botmatrix', botMatrixTab: 'diarioCfg' });
                    }}
                    className="w-full min-h-[44px] bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 font-semibold text-xs px-4 py-2.5 rounded-xl whitespace-nowrap cursor-pointer transition-colors"
                  >
                    Clúster Mensual ({stHoy.monthlyLlenos}/7)
                  </button>
                </div>
              </div>
            );
          }}
        />
        )}

        {uiState.mainTab === 'agenda' ? (
          <div className="p-4 max-w-md mx-auto space-y-4 animate-fade-in">
            {uiState.mobileDrill === 'days' && (
              <>
                {renderAgendaToolbar(true, true)}
                <WeeklyCalendarSyncPrompt
                  mode="banner"
                  config={weeklyCalendarSync}
                  dueState={weeklyCalendarSyncDue}
                  hasAccessToken={Boolean(gcalAccessToken)}
                  connectingCalendar={gcalConnecting}
                  preparingBatch={weeklySyncPreparing}
                  executingBatch={weeklySyncExecuting}
                  preparedBatch={weeklySyncPreparedBatch}
                  confirmOpen={weeklySyncConfirmOpen}
                  errorMessage={weeklySyncError}
                  onConnectAndReview={handleConnectAndReviewWeeklySync}
                  onOpenReviewConfirm={handleOpenWeeklySyncReview}
                  onConfirmUpload={() => void handleConfirmWeeklyCalendarUpload()}
                  onCancelConfirm={() => setWeeklySyncConfirmOpen(false)}
                  onPostponeWeek={handlePostponeWeeklySync}
                  onOpenSettings={() => {
                    setGcalPrefillSlot(null);
                    setGcalConnectError(null);
                    setGcalInitialTab('weekly');
                    setShowGoogleCalendarModal(true);
                  }}
                  onDismissError={() => setWeeklySyncError(null)}
                />
                {renderHabitBag()}

                {uiState.agendaViewMode === 'bloquesDia' ? (
                  renderDayBlocksWorkspace(true)
                ) : uiState.agendaViewMode === 'tableroDoble' ? (
                  <DualBoardView
                    metrics={metricasCumplimientoSem}
                    modoBase24h={uiState.modoBase24h}
                    onToggleModoBase24h={() =>
                      updateUi({ modoBase24h: uiState.modoBase24h === '24h' ? 'asignadas' : '24h' })
                    }
                    currentSchedule={currentSchedule}
                    fechasSemanaActiva={fechasSemanaActiva}
                    categorias={categorias}
                    dailyObjectives={dailyObjectives}
                    dailyObjectiveMarks={dailyObjectiveMarks}
                    catalogoCHR={catalogoCHR}
                    onToggleCumplimientoHora={(d, h) => toggleCumplimientoHora(d, h)}
                    onMarcarDiaCompleto={marcarHorasDiaEnLote}
                    onToggleObjetivoFranklin={toggleObjetivoFranklin}
                    onToggleActivoObjetivo={(id, activo) =>
                      setDailyObjectives((prev) =>
                        prev.map((x) => (x.id === id ? { ...x, activo } : x))
                      )
                    }
                    onAgregarObjetivo={(titulo) =>
                      setDailyObjectives((prev) => [
                        ...prev,
                        { id: `obj_${Date.now()}`, chrId: null, tipo: 'Objetivo Diario', nombre: titulo, metaSemanal: 7, activo: true },
                      ])
                    }
                  />
                ) : uiState.agendaViewMode === 'modoManana' ? (
                  <MorningReadView
                    fechaDiaActivo={fechaDiaActivo}
                    selectedDia={uiState.selectedDia}
                    enfoqueVigente={enfoqueVigente}
                    clusterHoy={resolveClusterForDate(dailyClusters, fechaDiaActivo.isoDate)}
                    rangosDiaActivo={rangosDiaActivo}
                    bloquesDia={bloquesDia}
                    activeBlockObj={activeBlockObj}
                    horasDelBloqueActivo={horasDelBloqueActivo}
                    onSelectBlock={(id) => updateUi({ selectedBlockId: id })}
                    currentScheduleDay={currentSchedule[uiState.selectedDia]}
                    categorias={categorias}
                    dailyObjectives={dailyObjectives}
                    dailyObjectiveMarks={dailyObjectiveMarks}
                    catalogoCHR={catalogoCHR}
                    dayMetrics={metricasCumplimientoSem.porDia[uiState.selectedDia]}
                    onToggleCumplimientoHora={(d, h) => toggleCumplimientoHora(d, h)}
                    onToggleObjetivoFranklin={toggleObjetivoFranklin}
                    onToggleLogroConseguido={toggleLogroConseguido}
                  />
                ) : (
                  <div className="space-y-2.5">
                    {DIAS.map((dia) => {
                      const fInfo = fechasSemanaActiva[dia];
                      const isHoy = fInfo.isoDate === realTodayIso;
                      const rgsDia = rangosSemanaActiva[dia] || [];
                      return (
                        <button
                          key={dia}
                          type="button"
                          onClick={() => updateUi({ selectedDia: dia, mobileDrill: 'blocks' })}
                          className={`w-full text-left rounded-2xl p-3.5 border flex items-center justify-between cursor-pointer transition-colors ${
                            isHoy
                              ? 'bg-indigo-50/70 dark:bg-indigo-950/40 border-indigo-300 dark:border-indigo-700'
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <div
                              className={`w-11 h-11 rounded-xl border flex flex-col items-center justify-center font-mono-num font-bold ${
                                isHoy
                                  ? 'bg-indigo-600 border-indigo-500 text-white'
                                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100'
                              }`}
                            >
                              <span className="text-sm">{fInfo.diaNumero}</span>
                              <span
                                className={`text-[10px] ${
                                  isHoy ? 'text-indigo-100' : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                {fInfo.mesCorto}
                              </span>
                            </div>
                            <div>
                              <span className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                                <span>{fInfo.diaNombre}</span>
                                {isHoy && (
                                  <span className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                                    · Hoy
                                  </span>
                                )}
                              </span>
                              <span className="text-xs text-slate-500 dark:text-slate-400" data-spy-sensitive="true">
                                {getDiarioProyectoDeDia(dia).diario} · {rgsDia.length} rango(s)
                              </span>
                            </div>
                          </div>
                          <ArrowRight className="w-4 h-4 text-slate-400 dark:text-slate-500" aria-hidden="true" />
                        </button>
                      );
                    })}
                  </div>
                )}
              </>
            )}

            {uiState.mobileDrill === 'blocks' && (
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    aria-label="Volver a días"
                    onClick={() => updateUi({ mobileDrill: 'days' })}
                    className="w-10 h-10 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">{fechaDiaActivo.etiquetaCompleta}</h2>
                </div>
                {bloquesDia.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => updateUi({ selectedBlockId: b.id, mobileDrill: 'hours' })}
                    className={`w-full text-left ${b.cardBg} ${b.cardBorder} dark:bg-slate-900 dark:border-slate-800 border rounded-2xl p-4 flex items-center justify-between cursor-pointer`}
                  >
                    <div>
                      <h3 className={`text-base font-bold ${b.titleColor} dark:text-slate-100`}>{b.nombre}</h3>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        {formatearSubtituloBloque(b.horaInicio, b.horaFin)}
                      </p>
                    </div>
                    <Sun className={`w-5 h-5 ${b.iconColor}`} aria-hidden="true" />
                  </button>
                ))}
                {(() => {
                  const clusterMob = resolveClusterForDate(dailyClusters, fechaDiaActivo.isoDate);
                  const stMob = contarCamposCluster(clusterMob);
                  const logroMobOk = Boolean(clusterMob.logroConseguido);
                  return (
                    <button
                      type="button"
                      onClick={() => setSynthesisTargetIso(fechaDiaActivo.isoDate)}
                      className="w-full py-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-800 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-800/70 font-semibold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Compass className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Síntesis y Dirección del Día ({stMob.dailyLlenos}/2)</span>
                      {logroMobOk && (
                        <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                      )}
                    </button>
                  );
                })()}
                <button
                  type="button"
                  onClick={() => setMiniInformeDia(uiState.selectedDia)}
                  className={`${BTN} w-full py-2.5`}
                >
                  Abrir Mini Informe del Día ({rangosDiaActivo.length} rangos)
                </button>
              </div>
            )}

            {uiState.mobileDrill === 'hours' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    aria-label="Volver a bloques"
                    onClick={() => updateUi({ mobileDrill: 'blocks' })}
                    className="w-10 h-10 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <div className="text-center">
                    <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">{fechaDiaActivo.etiquetaCompleta}</h2>
                    <p className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">{activeBlockObj.nombre}</p>
                  </div>
                  <div className="w-10" />
                </div>
                {horasDelBloqueActivo.map((h) => {
                  const cell = currentSchedule[uiState.selectedDia][h];
                  const catObj = categorias[cell.categoria] || CANONES_PRECONFIGURADOS['Sin Asignar'];
                  return (
                    <div
                      key={h}
                      className="bg-white dark:bg-slate-900 rounded-xl p-3 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
                    >
                      <button
                        type="button"
                        onClick={() => updateUi({ selectedHora: h, mobileDrill: 'hourCommand' })}
                        className="flex items-center gap-3 flex-1 text-left cursor-pointer"
                      >
                        <span className="text-base font-mono-num font-bold text-slate-800 dark:text-slate-200 w-10 border-r border-slate-200 dark:border-slate-700">
                          {String(h).padStart(2, '0')}
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold" style={{ color: catObj.color }}>
                            {catObj.emoji} {catObj.shortLabel}
                          </div>
                          <div className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate" data-spy-sensitive="true">
                            {cell.actividad || 'Bloque libre'}
                          </div>
                          {(cell.tipoNota || (cell.categoriaRecordatorio && cell.categoriaRecordatorio.trim())) && (
                            <div className="mt-1 flex flex-wrap items-center gap-1">
                              {cell.tipoNota && (
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold leading-tight ${BLOCK_NOTE_META[cell.tipoNota].badgeClass}`}
                                >
                                  {BLOCK_NOTE_META[cell.tipoNota].shortLabel}
                                </span>
                              )}
                              {cell.categoriaRecordatorio && cell.categoriaRecordatorio.trim() && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold leading-tight truncate max-w-[140px] bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700">
                                  {cell.categoriaRecordatorio.trim()}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </button>
                      <button
                        type="button"
                        aria-label={`Marcar hora ${h}:00`}
                        aria-pressed={cell.estado === 'Cumplido'}
                        onClick={() => toggleCumplimientoHora(uiState.selectedDia, h)}
                        className={`w-9 h-9 rounded-lg font-bold text-sm cursor-pointer ${
                          cell.estado === 'Cumplido'
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                        }`}
                      >
                        {cell.estado === 'Cumplido' ? 'X' : ''}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {(uiState.mobileDrill === 'hourCommand' || uiState.mobileDrill === 'minutes') &&
              renderHourCommandView(true)}
          </div>
        ) : (
          <div className="p-4">{renderMainActiveView()}</div>
        )}

        {/* Navegación inferior móvil (accesible, altura compacta) */}
        <nav
          aria-label="Navegación móvil"
          className="fixed bottom-0 inset-x-0 h-15 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 z-50 flex items-center justify-around px-2"
        >
          {(
            [
              ['agenda', 'Agenda', Calendar],
              ['botmatrix', 'Matrix', Bot],
              ['diario', 'Diario', BookOpen],
              ['herramientas', 'Ajustes', SlidersHorizontal],
            ] as Array<[MainTab, string, typeof Calendar]>
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              aria-current={uiState.mainTab === id ? 'page' : undefined}
              onClick={() =>
                updateUi(id === 'agenda' ? { mainTab: 'agenda', mobileDrill: 'days' } : { mainTab: id })
              }
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold px-3 py-1.5 cursor-pointer ${
                uiState.mainTab === id
                  ? 'text-indigo-700 dark:text-indigo-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-4 h-4" aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </nav>
      </div>

      {/* ===================== TOAST, NOTIFICACIÓN DE GUARDADO & MODALES ===================== */}
      {saveNotice && (
        <div
          role="status"
          aria-live="polite"
          data-save-notice="true"
          className={`fixed bottom-20 md:bottom-5 right-4 z-[115] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold shadow-lg border pointer-events-none animate-fade-in max-w-[90vw] ${
            saveNotice.tone === 'warn'
              ? 'bg-amber-950/95 text-amber-100 border-amber-700/70'
              : saveNotice.tone === 'cloud'
                ? 'bg-emerald-950/95 text-emerald-50 border-emerald-700/70'
                : 'bg-slate-900/95 text-slate-100 border-slate-700/70'
          }`}
        >
          <Check
            className={`w-3.5 h-3.5 shrink-0 ${
              saveNotice.tone === 'warn' ? 'text-amber-400' : 'text-emerald-400'
            }`}
            aria-hidden="true"
          />
          <span>{saveNotice.text}</span>
        </div>
      )}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 bg-slate-900/95 text-white text-xs font-semibold px-4 py-2.5 rounded-xl z-[120] shadow-xl border border-slate-700/70 pointer-events-none animate-fade-in max-w-[90vw] text-center"
        >
          {toast}
        </div>
      )}

      {showCierre && (
        <CloseCycleModal onCancel={() => setShowCierre(false)} onConfirm={cerrarCiclo} />
      )}

      {pendingRangeModal && (
        <RangeStartModal
          draft={pendingRangeModal}
          onChange={(updater) => setPendingRangeModal((prev) => (prev ? updater(prev) : prev))}
          onCancel={() => setPendingRangeModal(null)}
          onConfirm={confirmarGuardarRangoConFechaInicio}
        />
      )}

      {showSundayWizard && (
        <SundayWizardModal
          step={sundayStep}
          onChangeStep={setSundayStep}
          metrics={metricasCumplimientoSem}
          pendingTasksCount={tasks.filter((x) => !x.asignada).length}
          dailyObjectives={dailyObjectives}
          onToggleObjectiveActive={(id, activo) =>
            setDailyObjectives((prev) => prev.map((x) => (x.id === id ? { ...x, activo } : x)))
          }
          onGoNextWeek={() => {
            const n = new Date(fechasSemanaActiva.Lunes.dateObj);
            n.setDate(n.getDate() + 7);
            navegarAFechaSOP(n, { mainTab: 'agenda', navSubView: 'semana' });
            showToast('Navegando a la semana siguiente');
          }}
          onGoBotMatrixTab={(tab) => {
            setShowSundayWizard(false);
            updateUi({ mainTab: 'botmatrix', botMatrixTab: tab });
          }}
          onApplyTemplate={() => {
            setShowSundayWizard(false);
            setSopTemplateInitialMode('editor');
            setShowSopTemplateModal(true);
          }}
          onClonePrevWeek={clonarSemanaAnteriorAActual}
          onDistributeTasks={repartirTareasPendientes}
          onClose={() => setShowSundayWizard(false)}
        />
      )}

      {showTomorrowPopup && (
        <div
          role="dialog"
          aria-label="Preparación del día siguiente"
          className="fixed bottom-20 lg:bottom-6 left-4 z-[92] max-w-md w-[calc(100vw-2rem)] bg-slate-900 text-white border border-slate-700 rounded-2xl p-4 shadow-2xl animate-fade-in space-y-2.5"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-purple-300">Preparación de Mañana</p>
              <h4 className="text-sm font-bold">{datosMananaReal.info.etiquetaCompleta}</h4>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setTomorrowPopupExpanded((prev) => !prev)}
                className="text-cyan-300 text-xs font-semibold bg-slate-800 px-2.5 py-1 rounded-lg cursor-pointer"
              >
                {tomorrowPopupExpanded ? 'Compactar' : 'Rellenar aquí'}
              </button>
              <button
                type="button"
                aria-label="Cerrar preparación de mañana"
                onClick={() => setShowTomorrowPopup(false)}
                className="text-slate-400 hover:text-white p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="bg-slate-800 rounded-xl p-2.5 text-xs">
            <div className="flex justify-between font-semibold text-purple-200">
              <span>Clúster de Mañana</span>
              <span className="font-mono-num">
                Día {datosMananaReal.clusterStats.dailyLlenos}/{datosMananaReal.clusterStats.dailyTotal} · Mes{' '}
                {datosMananaReal.clusterStats.monthlyLlenos}/{datosMananaReal.clusterStats.monthlyTotal}
              </span>
            </div>
            <div className="text-slate-300 mt-0.5">
              {datosMananaReal.clusterStats.faltantes.length > 0
                ? `Pendiente: ${datosMananaReal.clusterStats.faltantes.join(', ')}`
                : 'Clúster 100% completado.'}
            </div>
          </div>

          {tomorrowPopupExpanded && (
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-2.5 max-h-56 overflow-y-auto space-y-2">
              {CLUSTER_FIELDS.map((fl) => (
                <label key={fl.key} className="block">
                  <span className="text-[11px] font-semibold text-slate-400 flex items-center justify-between gap-2 mb-0.5">
                    <span>{fl.label}</span>
                    <span className="text-[10px] font-medium text-slate-500">
                      {isMonthlyClusterField(fl.key) ? 'Mes' : 'Día'}
                    </span>
                  </span>
                  <input
                    type="text"
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-xs text-white"
                    placeholder={fl.placeholder}
                    value={datosMananaReal.clusterObj[fl.key] || ''}
                    onChange={(e) => setCampoCluster(datosMananaReal.info.isoDate, fl.key, e.target.value)}
                  />
                </label>
              ))}
            </div>
          )}

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                setSynthesisTargetIso(datosMananaReal.info.isoDate);
                setShowTomorrowPopup(false);
              }}
              className="flex-1 bg-purple-600 hover:bg-purple-500 text-white font-semibold text-xs py-2 rounded-xl cursor-pointer"
            >
              Abrir Síntesis Mañana
            </button>
            {datosMananaReal.horasVacias.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  navegarAFechaSOP(datosMananaReal.info.dateObj, {
                    hora: datosMananaReal.horasVacias[0],
                    mainTab: 'agenda',
                    navSubView: 'hora',
                    mobileDrill: 'hourCommand',
                  });
                  setShowTomorrowPopup(false);
                }}
                className="flex-1 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs py-2 rounded-xl cursor-pointer"
              >
                Asignar Horas
              </button>
            )}
          </div>
        </div>
      )}

      {showRadarPanel && (
        <RadarPanel
          baseDate={fechasNoPasadas.diaReferenciaInfo.dateObj}
          schedulesByDate={schedulesByDate}
          dailyClusters={dailyClusters}
          anioBase={effectiveBaseYear}
          onClose={() => setShowRadarPanel(false)}
          onJumpToHour={(d, h) =>
            navegarAFechaSOP(d, { hora: h, mainTab: 'agenda', navSubView: 'hora', mobileDrill: 'hourCommand' })
          }
          onJumpToCluster={(d, iso) =>
            navegarAFechaSOP(d, { mainTab: 'botmatrix', botMatrixTab: 'diarioCfg', clusterIso: iso })
          }
          onJumpToDay={(d, iso) =>
            navegarAFechaSOP(d, { mainTab: 'agenda', navSubView: 'semana', mobileDrill: 'days', clusterIso: iso })
          }
        />
      )}

      {miniInformeDia && (
        <DayMiniReportModal
          dia={miniInformeDia}
          fechasSemanaActiva={fechasSemanaActiva}
          rangosSemanaActiva={rangosSemanaActiva}
          getDiarioProyectoDeDia={getDiarioProyectoDeDia}
          configObjetivoSemana={configDiarioSemanaActiva.objetivo}
          dailyClusters={dailyClusters}
          tasks={tasks}
          diaryEntries={diaryEntries}
          metricasCumplimientoSem={metricasCumplimientoSem}
          selectedPeriodo={uiState.selectedPeriodo}
          selectedYear={uiState.selectedYear}
          selectedMonthIdx={uiState.selectedMonthIdx}
          selectedWeekNum={uiState.selectedWeekNum}
          currentIsoWeekKey={currentIsoWeekKey}
          enfoquesMatrix={enfoquesMatrix}
          onSelectDia={(d) => {
            updateUi({ selectedDia: d });
            setMiniInformeDia(d);
          }}
          onSetCampoCluster={setCampoDayReport}
          onToggleLogroConseguido={toggleDayReportLogro}
          onGoRanges={() => {
            setMiniInformeDia(null);
            updateUi({ mainTab: 'botmatrix', botMatrixTab: 'ciclos10y15' });
          }}
          onGoTasks={() => {
            setMiniInformeDia(null);
            updateUi({ mainTab: 'botmatrix', botMatrixTab: 'tareas' });
          }}
          onAssignTaskToDay={(t, d) => asignarTareaConBot(t, d)}
          onClose={() => setMiniInformeDia(null)}
        />
      )}

      {synthesisTargetIso && (
        <DaySynthesisModal
          targetIso={synthesisTargetIso}
          onChangeTargetIso={(iso) => setSynthesisTargetIso(iso)}
          hoyRealInfo={{
            isoDate: fechasNoPasadas.hoyRealInfo.isoDate,
            etiquetaCorta: fechasNoPasadas.hoyRealInfo.etiquetaCorta,
          }}
          mananaRealInfo={{
            isoDate: datosMananaReal.info.isoDate,
            etiquetaCorta: datosMananaReal.info.etiquetaCorta,
          }}
          fechasSemanaActiva={fechasSemanaActiva}
          dailyClusters={dailyClusters}
          schedulesByDate={schedulesByDate}
          anioBase={effectiveBaseYear}
          onSetCampoCluster={setCampoCluster}
          onToggleLogroConseguido={toggleLogroConseguido}
          onNavigateToHour={(d, h) =>
            navegarAFechaSOP(d, {
              hora: h,
              mainTab: 'agenda',
              navSubView: 'hora',
              mobileDrill: 'hourCommand',
            })
          }
          onSyncWithDayFocus={(iso, text) => {
            setEnfoqueNivel('dia', iso, text);
            showToast('Tema sincronizado con Enfoque del Día');
          }}
          onClose={() => setSynthesisTargetIso(null)}
        />
      )}

      {showAgendaAiModal && (
        <AgendaAiModal
          selectedDia={uiState.selectedDia}
          selectedPeriodo={uiState.selectedPeriodo}
          aniosDelPeriodoActivo={aniosDelPeriodoActivo}
          weekLabel={`Semana ${uiState.selectedWeekNum}`}
          fechasSemanaActiva={fechasSemanaActiva}
          categorias={categorias}
          currentHoursByCat={matrixAnalysis.currentByCat}
          schedulesByDate={schedulesByDate}
          contextoSop={buildAgendaSopContext({
            selectedDia: uiState.selectedDia,
            selectedYear: uiState.selectedYear,
            selectedMonthIdx: uiState.selectedMonthIdx,
            currentIsoWeekKey,
            fechasSemanaActiva,
            configSemana: configDiarioSemanaActiva,
            enfoquesMatrix,
            tasks,
            rangosSemanaActiva,
            clusterDiaActivo: resolveClusterForDate(dailyClusters, fechaDiaActivo.isoDate),
          })}
          cloudUser={cloudUser}
          permission={aiPermission}
          permissionLoading={aiPermissionLoading}
          geminiConfig={geminiConfig}
          onOpenAiSettings={(tab = 'conexion') => {
            setAiSettingsInitialTab(tab);
            setShowAiSettingsModal(true);
          }}
          onOpenAuthGate={handleOpenAuthGate}
          onApplySlots={(slots, horizon, onlyEmpty) => {
            const { nextSchedules, appliedCells, touchedDays } = applyAgendaAiSlotsToHorizon({
              schedulesByDate,
              horizon,
              slots,
              onlyEmpty,
            });
            setSchedulesByDate(nextSchedules);
            setShowAgendaAiModal(false);
            showToast(
              `IA aplicó ${appliedCells} ${appliedCells === 1 ? 'bloque' : 'bloques'} en ${touchedDays} ${touchedDays === 1 ? 'día' : 'días'} (${horizon.shortLabel})`
            );
          }}
          onClose={() => setShowAgendaAiModal(false)}
        />
      )}

      {showCoachAgentModal && (
        <CoachAgentModal
          snapshot={coachSnapshot}
          onNavigateView={handleCoachNavigateView}
          onClose={() => setShowCoachAgentModal(false)}
        />
      )}

      {showSopTemplateModal && (
        <SopTemplateModal
          selectedYear={Number(uiState.selectedYear)}
          selectedMonthIdx={uiState.selectedMonthIdx}
          selectedWeekNum={uiState.selectedWeekNum}
          initialMode={sopTemplateInitialMode}
          weeklyTemplate={sopWeeklyTemplate}
          schedulesByDate={schedulesByDate}
          minutesByDateHour={minutesByDateHour}
          categorias={categorias}
          bloquesDia={bloquesDia}
          historialBloques={historialBloques}
          pendingTasksCount={tasks.filter((x) => !x.asignada).length}
          onSaveWeeklyTemplate={(nextTemplate, message) => {
            setSopWeeklyTemplate(nextTemplate);
            saveSopWeeklyTemplate(cloudUser?.uid || null, nextTemplate);
            if (message) showToast(message);
          }}
          onApplyWeeklyTemplateToTarget={(templateToApply, target, opts) => {
            aplicarPlantillaSemanalADestino(templateToApply, target, opts);
          }}
          onCopyOrMoveWeek={(source, target, opts) => {
            copiarOTrasladarSemana(source, target, opts);
          }}
          onDistributeTasks={repartirTareasPendientes}
          onGuardarBloqueHorario={(id, campo, valor) => {
            const v = Math.max(0, Math.min(23, Number(valor) || 0));
            const b = bloquesDia.find((x) => x.id === id);
            if (!b) return;
            setHistorialBloques((prev) => [
              ...prev,
              { fecha: new Date().toISOString(), bloque: b.nombre, campo, de: b[campo], a: v },
            ]);
            setBloquesDia((prev) => prev.map((x) => (x.id === id ? { ...x, [campo]: v } : x)));
          }}
          onUpdateCategoria={(key, patch) =>
            setCategorias((prev) => (prev[key] ? { ...prev, [key]: { ...prev[key], ...patch } } : prev))
          }
          onDeleteCategoria={(key) => {
            if (key === 'Sin Asignar') return;
            setCategorias((prev) => {
              const n = { ...prev };
              delete n[key];
              return n;
            });
          }}
          onCreateCategoria={(nombre, emoji, color, meta) => {
            const full = `${emoji} ${nombre}`;
            setCategorias((prev) => ({
              ...prev,
              [full]: { nombre: full, emoji, shortLabel: nombre, color, meta },
            }));
            showToast(`Canon "${nombre}" creado`);
          }}
          onClose={() => setShowSopTemplateModal(false)}
        />
      )}

      <WeeklyCalendarSyncPrompt
        mode="modal"
        config={weeklyCalendarSync}
        dueState={weeklyCalendarSyncDue}
        hasAccessToken={Boolean(gcalAccessToken)}
        connectingCalendar={gcalConnecting}
        preparingBatch={weeklySyncPreparing}
        executingBatch={weeklySyncExecuting}
        preparedBatch={weeklySyncPreparedBatch}
        confirmOpen={weeklySyncConfirmOpen}
        errorMessage={weeklySyncError}
        onConnectAndReview={handleConnectAndReviewWeeklySync}
        onOpenReviewConfirm={handleOpenWeeklySyncReview}
        onConfirmUpload={() => void handleConfirmWeeklyCalendarUpload()}
        onCancelConfirm={() => setWeeklySyncConfirmOpen(false)}
        onPostponeWeek={handlePostponeWeeklySync}
        onOpenSettings={() => {
          setGcalPrefillSlot(null);
          setGcalConnectError(null);
          setGcalInitialTab('weekly');
          setShowGoogleCalendarModal(true);
        }}
        onDismissError={() => setWeeklySyncError(null)}
      />

      {showGoogleCalendarModal && (
        <GoogleCalendarModal
          fechasSemanaActiva={fechasSemanaActiva}
          defaultIsoDate={fechasNoPasadas.diaReferenciaInfo.isoDate}
          schedulesByDate={schedulesByDate}
          categorias={categorias}
          accessToken={gcalAccessToken}
          connectingCalendar={gcalConnecting}
          connectError={gcalConnectError}
          prefillSlot={gcalPrefillSlot}
          initialTab={gcalInitialTab}
          weeklySyncConfig={weeklyCalendarSync}
          onUpdateWeeklySyncConfig={handleUpdateWeeklyCalendarSync}
          dailySyncConfig={dailyCalendarSync}
          dailySyncBusy={dailySyncBusy}
          onUpdateDailySyncConfig={handleUpdateDailyCalendarSync}
          onRunDailySyncNow={() => void runDailyGoogleCalendarSync('manual')}
          onConnectCalendar={handleConnectGoogleCalendar}
          onApplySchedulesUpdate={(nextSchedules, toastMsg) => {
            prevSchedulesForGcalRef.current = nextSchedules;
            setSchedulesByDate(nextSchedules);
            trackAnalyticsEvent('google_calendar_sincronizado');
            showToast(toastMsg);
          }}
          onNotify={(msg) => showToast(msg)}
          onClose={() => {
            setShowGoogleCalendarModal(false);
            setGcalPrefillSlot(null);
            setGcalInitialTab('sync');
          }}
        />
      )}

      {showAiSettingsModal && (
        <AiSettingsModal
          cloudUser={cloudUser}
          permission={aiPermission}
          initialTab={aiSettingsInitialTab}
          onConfigSaved={(nextCfg) => {
            setGeminiConfig(nextCfg);
            showToast('Configuración IA guardada');
          }}
          onPermissionChanged={() => setAiPermissionRev((r) => r + 1)}
          onOpenAuthGate={handleOpenAuthGate}
          onClose={() => setShowAiSettingsModal(false)}
        />
      )}
      {showNotificationsModal && (
        <NotificationCenterModal
          config={notificationsConfig}
          permission={notificationPermission}
          schedulesByDate={schedulesByDate}
          tasks={tasks}
          compliancePct={metricasCumplimientoSem.pctGlobalSemana}
          snoozedItems={snoozedNotifications}
          history={notificationHistory}
          onUpdateConfig={(nextCfg) => {
            setNotificationsConfig(nextCfg);
            trackAnalyticsEvent('notificacion_programada', {
              activas: nextCfg.rules.filter((r) => r.activa).length,
            });
          }}
          onRequestPermission={handleRequestNotificationPermission}
          onSendTestNotification={handleSendTestNotification}
          onCancelSnooze={(id) => {
            setSnoozedNotifications((prev) => {
              const next = prev.filter((s) => s.id !== id);
              saveSnoozedNotifications(next);
              return next;
            });
          }}
          onClearHistory={() => {
            clearNotificationHistory();
            setNotificationHistory([]);
          }}
          onClose={() => setShowNotificationsModal(false)}
        />
      )}

      <ExitSaveModal
        state={exitSaveState}
        showCloudStep={Boolean(cloudUser)}
        showDriveStep={isDriveBridgeReady}
        onRetry={() => void runExitSaveFlow(exitSaveState.origin)}
        onAttemptClose={attemptAutoCloseWindow}
        onStay={handleStayAfterExitSave}
        onAllowCloseAnyway={handleAllowCloseAnyway}
      />

      <SyncConflictModal
        conflict={pendingSyncConflict}
        resolving={resolvingSyncConflict}
        onChoose={(choice) => void handleResolveSyncConflict(choice)}
      />

      <OfflineIndicator />

      <ReadingSpotlightOverlay
        active={antiSpy.enabled && antiSpy.spotlight && !camouflageActive}
      />
      <CamouflageScreen
        active={camouflageActive}
        onExit={() => setCamouflageActive(false)}
      />
    </div>
  );
}
