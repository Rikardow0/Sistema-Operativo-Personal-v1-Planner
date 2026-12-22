import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { getAnalytics, isSupported, logEvent, type Analytics } from 'firebase/analytics';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  initializeAuth,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  deleteDoc,
  disableNetwork,
  doc,
  enableNetwork,
  getDoc,
  getDocFromServer,
  getFirestore,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Firestore,
} from 'firebase/firestore';
import firebaseAppletConfig from '../../firebase-applet-config.json';
import type {
  DriveBridgeConfig,
  SopSnapshot,
  SyncConflictRecord,
} from '../types/sop';
import {
  buildSyncConflictRecord,
  detectSnapshotOverlapConflict,
} from './scheduledAutosave';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export interface CloudUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  emailVerified: boolean;
}

export interface CloudProfile {
  ownerId: string;
  displayName: string;
  email: string;
  photoURL: string;
  anioBase: number;
}

export interface AuthErrorClassification {
  code: string;
  message: string;
  suggestLocalMode: boolean;
  suggestRedirect: boolean;
}

export interface GoogleSignInResult {
  ok: boolean;
  user?: CloudUser;
  redirecting?: boolean;
  code?: string;
  error?: string;
  suggestLocalMode?: boolean;
  suggestRedirect?: boolean;
}

export type GoogleAuthMethod = 'popup' | 'redirect';
export type AuthPreference = 'local' | null;

export type HydrationDecision =
  | { source: 'cloud'; shouldCacheUidLocal: true; shouldSyncToCloud: false }
  | { source: 'uid_local'; shouldCacheUidLocal: false; shouldSyncToCloud: true }
  | { source: 'migrate_guest_local'; shouldCacheUidLocal: true; shouldSyncToCloud: true }
  | { source: 'empty_new_cloud'; shouldCacheUidLocal: false; shouldSyncToCloud: false };

const AUTH_PREF_KEY = 'sop_v6_auth_mode';
const REDIRECT_PENDING_KEY = 'sop_v6_google_redirect_pending';
const QUOTA_PAUSE_KEY = 'sop_v6_firestore_quota_pause_until';
const WRITE_METER_KEY = 'sop_v6_firestore_write_meter';
export const FIRESTORE_FREE_DAILY_WRITE_UNITS = 40_000;

export interface FirestoreWriteQuotaEstimate {
  dateKey: string;
  dailyLimitUnits: number;
  usedUnits: number;
  remainingUnits: number;
  savesToday: number;
  lastWriteKiB: number;
  estimatedRemainingSaves: number | null;
  quotaExhausted: boolean;
}

export interface SaveSnapshotResult {
  ok: boolean;
  skipped?: boolean;
  trimmedDrawings?: boolean;
  quotaExceeded?: boolean;
  transientTimeout?: boolean;
  bytesWritten?: number;
  unitsConsumed?: number;
  quotaEstimate?: FirestoreWriteQuotaEstimate;
  conflict?: SyncConflictRecord;
  error?: string;
}

interface FirebaseRuntime {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  projectId: string;
  databaseId: string;
}

let cachedRuntime: FirebaseRuntime | null = null;
let connectionTested = false;
let inFlightSignIn: Promise<GoogleSignInResult> | null = null;
let inFlightGeneration = 0;

// Cachés de sesión para evitar lecturas/escrituras redundantes en Firestore
const verifiedProfileUids = new Set<string>();
const existingSopStateUids = new Set<string>();
const lastSyncedContentKeyByUid = new Map<string, string>();
const lastKnownDocBytesByUid = new Map<string, number>();
const inFlightSaveByUid = new Map<string, Promise<SaveSnapshotResult>>();
let memoryQuotaPauseUntil = 0;
let networkDisabledForQuota = false;

interface StoredWriteMeter {
  dateKey: string;
  usedUnits: number;
  savesToday: number;
  lastWriteKiB: number;
}

let memoryWriteMeter: StoredWriteMeter | null = null;
const writeQuotaListeners = new Set<() => void>();

function notifyWriteQuotaListeners(): void {
  writeQuotaListeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // ignore listener errors
    }
  });
}

export function subscribeToWriteQuota(listener: () => void): () => void {
  writeQuotaListeners.add(listener);
  return () => {
    writeQuotaListeners.delete(listener);
  };
}

/** Devuelve la fecha actual YYYY-MM-DD en zona horaria del Pacífico (cuando reinicia la cuota de Firestore). */
export function getPacificDateKey(now: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Los_Angeles',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // fallback below
  }
  const shifted = new Date(now.getTime() - 8 * 60 * 60 * 1000);
  return shifted.toISOString().slice(0, 10);
}

/** Estima las unidades de escritura Enterprise (1 unidad por cada 1 KiB de max(docAnterior, docNuevo) + metadatos). */
export function estimateWriteUnitsForPayload(
  payloadBytes: number,
  previousDocBytes = 0
): number {
  const effectiveBytes = Math.max(0, payloadBytes, previousDocBytes);
  return Math.max(1, Math.ceil(effectiveBytes / 1024) + 2);
}

function loadWriteMeter(now: Date = new Date()): StoredWriteMeter {
  const todayKey = getPacificDateKey(now);
  if (memoryWriteMeter && memoryWriteMeter.dateKey === todayKey) {
    return memoryWriteMeter;
  }
  let stored: StoredWriteMeter | null = null;
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(WRITE_METER_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<StoredWriteMeter>;
        if (parsed && parsed.dateKey === todayKey) {
          stored = {
            dateKey: todayKey,
            usedUnits: Math.max(0, Math.trunc(Number(parsed.usedUnits) || 0)),
            savesToday: Math.max(0, Math.trunc(Number(parsed.savesToday) || 0)),
            lastWriteKiB: Math.max(0, Math.trunc(Number(parsed.lastWriteKiB) || 0)),
          };
        }
      }
    } catch {
      // ignore storage errors
    }
  }
  memoryWriteMeter = stored || {
    dateKey: todayKey,
    usedUnits: 0,
    savesToday: 0,
    lastWriteKiB: memoryWriteMeter?.lastWriteKiB || 0,
  };
  return memoryWriteMeter;
}

function saveWriteMeter(meter: StoredWriteMeter): void {
  memoryWriteMeter = meter;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(WRITE_METER_KEY, JSON.stringify(meter));
    } catch {
      // ignore storage errors
    }
  }
  notifyWriteQuotaListeners();
}

export function recordFirestoreWriteUsage(
  units: number,
  docKiB?: number,
  now: Date = new Date()
): FirestoreWriteQuotaEstimate {
  const cur = loadWriteMeter(now);
  const safeUnits = Math.max(1, Math.trunc(units));
  const next: StoredWriteMeter = {
    dateKey: cur.dateKey,
    usedUnits: Math.min(FIRESTORE_FREE_DAILY_WRITE_UNITS, cur.usedUnits + safeUnits),
    savesToday: cur.savesToday + 1,
    lastWriteKiB: docKiB && docKiB > 0 ? Math.trunc(docKiB) : cur.lastWriteKiB,
  };
  saveWriteMeter(next);
  return getFirestoreWriteQuotaEstimate(undefined, now);
}

export function markFirestoreWriteQuotaExhausted(now: Date = new Date()): FirestoreWriteQuotaEstimate {
  const cur = loadWriteMeter(now);
  saveWriteMeter({
    ...cur,
    usedUnits: FIRESTORE_FREE_DAILY_WRITE_UNITS,
  });
  return getFirestoreWriteQuotaEstimate(undefined, now);
}

export function resetFirestoreWriteMeterForTests(): void {
  memoryWriteMeter = null;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(WRITE_METER_KEY);
    } catch {
      // ignore
    }
  }
  notifyWriteQuotaListeners();
}

export function getFirestoreWriteQuotaEstimate(
  currentDocBytes?: number,
  now: Date = new Date()
): FirestoreWriteQuotaEstimate {
  const meter = loadWriteMeter(now);
  const paused = isCloudQuotaPaused(now.getTime());
  const usedUnits = paused
    ? Math.max(meter.usedUnits, FIRESTORE_FREE_DAILY_WRITE_UNITS)
    : meter.usedUnits;
  const remainingUnits = Math.max(0, FIRESTORE_FREE_DAILY_WRITE_UNITS - usedUnits);
  const inferredKiB =
    currentDocBytes && currentDocBytes > 0
      ? Math.max(1, Math.ceil(currentDocBytes / 1024))
      : meter.lastWriteKiB;
  const unitsPerSave = inferredKiB > 0 ? inferredKiB + 2 : 0;
  const estimatedRemainingSaves =
    unitsPerSave > 0 ? Math.floor(remainingUnits / unitsPerSave) : null;

  return {
    dateKey: meter.dateKey,
    dailyLimitUnits: FIRESTORE_FREE_DAILY_WRITE_UNITS,
    usedUnits,
    remainingUnits,
    savesToday: meter.savesToday,
    lastWriteKiB: inferredKiB,
    estimatedRemainingSaves,
    quotaExhausted: paused || remainingUnits === 0,
  };
}

export function formatCompactWriteCount(units: number): string {
  const n = Math.max(0, Math.trunc(units));
  if (n >= 1000) {
    const k = n / 1000;
    return k >= 10 ? `${k.toFixed(1).replace(/\.0$/, '')}k` : `${k.toFixed(1)}k`;
  }
  return String(n);
}

export function hasPendingCloudChanges(
  uid: string | null | undefined,
  snapshot: SopSnapshot | Record<string, unknown>
): boolean {
  if (!uid) return false;
  const syncedKey = lastSyncedContentKeyByUid.get(uid);
  if (!syncedKey) return true;
  return computeSnapshotContentKey(snapshot) !== syncedKey;
}

// ============================================================================
// 1. DETECCIÓN DE ENTORNO Y PREFERENCIA LOCAL (NAVEGADOR)
// ============================================================================

/** Detecta si la app corre embebida en un iframe (donde redirect de Google está bloqueado por X-Frame-Options). */
export function isEmbeddedIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

/** Verifica si el host actual coincide con `authDomain` (requisito para que `signInWithRedirect` no falle por particionamiento de almacenamiento de terceros). */
export function isSameOriginAuthDomain(currentHost?: string): boolean {
  const cfg = resolveFirebaseConfig();
  if (!cfg?.authDomain) return false;
  const host =
    currentHost ??
    (typeof window !== 'undefined' && window.location?.hostname ? window.location.hostname : '');
  if (!host) return false;
  return host.toLowerCase() === cfg.authDomain.toLowerCase();
}

/**
 * Determina el método recomendado de Google Auth:
 * - Si corre en el mismo dominio que `authDomain` y NO está embebido en iframe: `redirect` (misma pestaña, sin ventanas).
 * - En iframe embebido o dominios externos (AI Studio, GitHub Pages, localhost): `popup` síncrono
 *   (evita bloqueos de cookies/almacenamiento de terceros de Chrome/Safari y usa el origen JS autorizado).
 */
export function getRecommendedGoogleAuthMethod(
  embedded = isEmbeddedIframe(),
  sameOriginAuthDomain = isSameOriginAuthDomain()
): GoogleAuthMethod {
  return !embedded && sameOriginAuthDomain ? 'redirect' : 'popup';
}

export function getSavedAuthPreference(): AuthPreference {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(AUTH_PREF_KEY) === 'local' ? 'local' : null;
  } catch {
    return null;
  }
}

export function setSavedAuthPreference(pref: AuthPreference): void {
  if (typeof window === 'undefined') return;
  try {
    if (pref === 'local') {
      window.localStorage.setItem(AUTH_PREF_KEY, 'local');
    } else {
      window.localStorage.removeItem(AUTH_PREF_KEY);
    }
  } catch {
    // Ignorar en navegadores con almacenamiento bloqueado
  }
}

function markRedirectPending(active: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (active) {
      window.sessionStorage.setItem(REDIRECT_PENDING_KEY, String(Date.now()));
    } else {
      window.sessionStorage.removeItem(REDIRECT_PENDING_KEY);
    }
  } catch {
    // ignore
  }
}

export function hasPendingRedirectAuth(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.sessionStorage.getItem(REDIRECT_PENDING_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    // Válido por 5 minutos para no dejar indicadores atascados
    if (!Number.isFinite(ts) || Date.now() - ts > 5 * 60 * 1000) {
      window.sessionStorage.removeItem(REDIRECT_PENDING_KEY);
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/** Decide de forma pura y determinista qué fuente de datos hidratar tras autenticar una cuenta de Google. */
export function selectHydrationSource(params: {
  hasValidCloudSnapshot: boolean;
  hasUidLocalCiclo: boolean;
  hasGuestLocalCiclo: boolean;
}): HydrationDecision {
  if (params.hasValidCloudSnapshot) {
    return { source: 'cloud', shouldCacheUidLocal: true, shouldSyncToCloud: false };
  }
  if (params.hasUidLocalCiclo) {
    return { source: 'uid_local', shouldCacheUidLocal: false, shouldSyncToCloud: true };
  }
  if (params.hasGuestLocalCiclo) {
    return { source: 'migrate_guest_local', shouldCacheUidLocal: true, shouldSyncToCloud: true };
  }
  return { source: 'empty_new_cloud', shouldCacheUidLocal: false, shouldSyncToCloud: false };
}

// ============================================================================
// 2. CONFIGURACIÓN E INICIALIZACIÓN DE FIREBASE (PERSISTENCIA + RESOLVER LISTOS)
// ============================================================================

const DEFAULT_MEASUREMENT_ID = 'G-GTSF0MDZX7';

let analyticsInstance: Analytics | null = null;
let analyticsInitPromise: Promise<Analytics | null> | null = null;

function initFirebaseAnalytics(app: FirebaseApp): Promise<Analytics | null> {
  if (analyticsInstance) return Promise.resolve(analyticsInstance);
  if (analyticsInitPromise) return analyticsInitPromise;
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(null);
  }

  analyticsInitPromise = isSupported()
    .then((supported) => {
      if (!supported) return null;
      try {
        analyticsInstance = getAnalytics(app);
        return analyticsInstance;
      } catch {
        return null;
      }
    })
    .catch(() => null);

  return analyticsInitPromise;
}

/**
 * Registra un evento en Google Analytics de Firebase de forma 100% segura.
 * Nunca lanza excepciones si el navegador bloquea anuncios o Analytics no es soportado.
 */
export function trackAnalyticsEvent(
  eventName: string,
  params?: Record<string, string | number | boolean>
): void {
  if (typeof window === 'undefined') return;
  const rt = getFirebaseRuntime();
  if (!rt) return;

  if (analyticsInstance) {
    try {
      logEvent(analyticsInstance, eventName, params);
    } catch {
      // Silencioso si el navegador bloquea telemetría
    }
    return;
  }

  void initFirebaseAnalytics(rt.app).then((instance) => {
    if (!instance) return;
    try {
      logEvent(instance, eventName, params);
    } catch {
      // Silencioso si el navegador bloquea telemetría
    }
  });
}

function resolveFirebaseConfig(): {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId?: string;
  measurementId?: string;
  firestoreDatabaseId?: string;
} | null {
  const envApiKey = import.meta.env?.VITE_FIREBASE_API_KEY;
  const envProjectId = import.meta.env?.VITE_FIREBASE_PROJECT_ID;
  const envAuthDomain = import.meta.env?.VITE_FIREBASE_AUTH_DOMAIN;

  if (envApiKey && envProjectId && envAuthDomain && envApiKey !== 'TU_API_KEY') {
    return {
      apiKey: String(envApiKey),
      authDomain: String(envAuthDomain),
      projectId: String(envProjectId),
      appId: import.meta.env?.VITE_FIREBASE_APP_ID ? String(import.meta.env.VITE_FIREBASE_APP_ID) : undefined,
      measurementId: import.meta.env?.VITE_FIREBASE_MEASUREMENT_ID
        ? String(import.meta.env.VITE_FIREBASE_MEASUREMENT_ID)
        : DEFAULT_MEASUREMENT_ID,
      firestoreDatabaseId: import.meta.env?.VITE_FIREBASE_DATABASE_ID
        ? String(import.meta.env.VITE_FIREBASE_DATABASE_ID)
        : undefined,
    };
  }

  if (
    firebaseAppletConfig &&
    firebaseAppletConfig.apiKey &&
    firebaseAppletConfig.projectId &&
    firebaseAppletConfig.projectId !== 'remixed-project-id'
  ) {
    const cfg = firebaseAppletConfig as typeof firebaseAppletConfig & {
      measurementId?: string;
      firestoreDatabaseId?: string;
    };
    return {
      apiKey: cfg.apiKey,
      authDomain: cfg.authDomain,
      projectId: cfg.projectId,
      appId: cfg.appId,
      measurementId: cfg.measurementId || DEFAULT_MEASUREMENT_ID,
      firestoreDatabaseId: cfg.firestoreDatabaseId,
    };
  }

  return null;
}

export function isFirebaseConfigured(): boolean {
  return resolveFirebaseConfig() !== null;
}

/** Devuelve la instancia activa de Firestore (reutilizando la inicialización oficial con databaseId). */
export function getFirestoreDb(): Firestore | null {
  return getFirebaseRuntime()?.db ?? null;
}

function mapFirebaseUser(user: User): CloudUser {
  return {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName,
    photoURL: user.photoURL,
    emailVerified: user.emailVerified,
  };
}

function initAuthWithPersistence(app: FirebaseApp): Auth {
  try {
    return initializeAuth(app, {
      persistence: [indexedDBLocalPersistence, browserLocalPersistence],
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  } catch {
    // Si Auth ya fue inicializado previamente (p. ej. hot-reload), reutilizamos la instancia
    return getAuth(app);
  }
}

function getFirebaseRuntime(): FirebaseRuntime | null {
  if (cachedRuntime) return cachedRuntime;
  const config = resolveFirebaseConfig();
  if (!config) return null;

  try {
    const app = getApps().length > 0 ? getApps()[0] : initializeApp(config);
    const auth = initAuthWithPersistence(app);
    const db = config.firestoreDatabaseId
      ? getFirestore(app, config.firestoreDatabaseId)
      : getFirestore(app);

    // Inicializa Google Analytics solo si isSupported() responde true (resistente a bloqueadores de anuncios)
    void initFirebaseAnalytics(app);

    cachedRuntime = {
      app,
      auth,
      db,
      projectId: config.projectId,
      databaseId: config.firestoreDatabaseId || '(default)',
    };

    if (!connectionTested) {
      connectionTested = true;
      void testConnection(db);
    }

    return cachedRuntime;
  } catch (err) {
    console.error('Firebase init fallback (modo local):', err);
    return null;
  }
}

export function getFirestoreUpgradeUrl(): string | null {
  const cfg = resolveFirebaseConfig();
  if (!cfg?.projectId) return null;
  const dbId = cfg.firestoreDatabaseId || '(default)';
  return `https://console.firebase.google.com/project/${encodeURIComponent(cfg.projectId)}/firestore/databases/${encodeURIComponent(dbId)}/data?openUpgradeDialog=true`;
}

export function isFirestoreQuotaError(error: unknown): boolean {
  const errObj =
    error && typeof error === 'object' ? (error as { code?: unknown; message?: unknown }) : null;
  const code = typeof errObj?.code === 'string' ? errObj.code.toLowerCase() : '';
  const msg = (
    error instanceof Error
      ? error.message
      : typeof errObj?.message === 'string'
        ? errObj.message
        : String(error || '')
  ).toLowerCase();
  return (
    code.includes('resource-exhausted') ||
    msg.includes('resource-exhausted') ||
    msg.includes('quota exceeded') ||
    msg.includes('quota limit') ||
    msg.includes('free daily write units') ||
    msg.includes('free daily read units')
  );
}

export function isFirestoreTimeoutError(error: unknown): boolean {
  const msg = (error instanceof Error ? error.message : String(error || '')).toLowerCase();
  return msg.includes('tiempo de espera agotado') || msg.includes('timeout');
}

function readStoredQuotaPauseUntil(): number {
  if (typeof window === 'undefined') return memoryQuotaPauseUntil;
  try {
    const raw = window.sessionStorage.getItem(QUOTA_PAUSE_KEY);
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed > memoryQuotaPauseUntil) {
      memoryQuotaPauseUntil = parsed;
    }
  } catch {
    // ignore storage restrictions
  }
  return memoryQuotaPauseUntil;
}

function writeStoredQuotaPauseUntil(untilMs: number): void {
  memoryQuotaPauseUntil = untilMs;
  if (typeof window === 'undefined') return;
  try {
    if (untilMs > 0) {
      window.sessionStorage.setItem(QUOTA_PAUSE_KEY, String(untilMs));
    } else {
      window.sessionStorage.removeItem(QUOTA_PAUSE_KEY);
    }
  } catch {
    // ignore
  }
}

export function getCloudQuotaPausedUntil(): number {
  return readStoredQuotaPauseUntil();
}

export function isCloudQuotaPaused(nowMs: number = Date.now()): boolean {
  return readStoredQuotaPauseUntil() > nowMs;
}

export function pauseCloudSyncForQuota(durationMs = 30 * 60 * 1000): number {
  const until = Date.now() + Math.max(60_000, durationMs);
  writeStoredQuotaPauseUntil(until);
  markFirestoreWriteQuotaExhausted();
  if (cachedRuntime && !networkDisabledForQuota) {
    networkDisabledForQuota = true;
    // Detiene los reintentos con backoff exponencial en segundo plano del SDK de Firestore
    void disableNetwork(cachedRuntime.db).catch(() => {});
  }
  return until;
}

export function pauseCloudSyncForTransientBackoff(durationMs = 2 * 60 * 1000): number {
  const until = Math.max(readStoredQuotaPauseUntil(), Date.now() + Math.max(15_000, durationMs));
  writeStoredQuotaPauseUntil(until);
  notifyWriteQuotaListeners();
  return until;
}

export async function clearCloudQuotaPause(): Promise<void> {
  writeStoredQuotaPauseUntil(0);
  if (cachedRuntime && networkDisabledForQuota) {
    networkDisabledForQuota = false;
    try {
      await enableNetwork(cachedRuntime.db);
    } catch {
      // ignore if runtime reconnecting
    }
  }
  notifyWriteQuotaListeners();
}

export function clearCloudSessionCaches(uid?: string): void {
  if (uid) {
    verifiedProfileUids.delete(uid);
    existingSopStateUids.delete(uid);
    lastSyncedContentKeyByUid.delete(uid);
    lastKnownDocBytesByUid.delete(uid);
  } else {
    verifiedProfileUids.clear();
    existingSopStateUids.clear();
    lastSyncedContentKeyByUid.clear();
    lastKnownDocBytesByUid.clear();
  }
}

async function testConnection(db: Firestore): Promise<void> {
  if (isCloudQuotaPaused()) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (isFirestoreQuotaError(error)) {
      pauseCloudSyncForQuota();
      return;
    }
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration (Firestore client is offline).');
    }
  }
}

async function withTimeout<T>(promise: Promise<T>, ms: number, timeoutMessage: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(timeoutMessage)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// ============================================================================
// 3. CLASIFICACIÓN DE ERRORES DE AUTH Y FIRESTORE (PUROS Y TESTEABLES)
// ============================================================================

export function classifyAuthError(err: unknown, currentHost?: string): AuthErrorClassification {
  const errObj = err && typeof err === 'object' ? (err as { code?: unknown; message?: unknown }) : null;
  const rawCode = typeof errObj?.code === 'string' ? errObj.code : '';
  const rawMsg =
    err instanceof Error
      ? err.message
      : typeof errObj?.message === 'string'
        ? errObj.message
        : String(err || '');
  const combined = `${rawCode} ${rawMsg}`;
  const host =
    currentHost ||
    (typeof window !== 'undefined' && window.location?.hostname ? window.location.hostname : 'este dominio');
  const embedded = isEmbeddedIframe();

  if (combined.includes('auth/popup-blocked')) {
    return {
      code: 'auth/popup-blocked',
      message: embedded
        ? 'Tu navegador bloqueó la ventana de Google. Permite las ventanas emergentes para este sitio o abre la app en una pestaña nueva para iniciar sesión en la misma pestaña.'
        : 'Tu navegador bloqueó la ventana emergente. Usa "Ingresar en esta misma pestaña (sin ventana emergente)" o continúa sin cuenta.',
      suggestLocalMode: true,
      suggestRedirect: !embedded,
    };
  }
  if (combined.includes('auth/popup-closed-by-user') || combined.includes('auth/cancelled-popup-request')) {
    return {
      code: 'auth/popup-closed-by-user',
      message:
        'Se cerró la ventana de Google antes de terminar la verificación. Puedes reintentar o continuar en modo local.',
      suggestLocalMode: false,
      suggestRedirect: !embedded,
    };
  }
  if (combined.includes('auth/unauthorized-domain')) {
    return {
      code: 'auth/unauthorized-domain',
      message: `El dominio "${host}" aún no está autorizado en Firebase Auth. Agrégalo en Firebase Console → Authentication → Settings → Authorized domains, o continúa sin cuenta mientras lo activas.`,
      suggestLocalMode: true,
      suggestRedirect: false,
    };
  }
  if (combined.includes('auth/missing-initial-state')) {
    return {
      code: 'auth/missing-initial-state',
      message:
        'Tu navegador bloqueó el almacenamiento de redirección (modo privado o cookies de terceros bloqueadas). Intenta con el acceso rápido por ventana o continúa en modo local.',
      suggestLocalMode: true,
      suggestRedirect: false,
    };
  }
  if (combined.includes('auth/network-request-failed')) {
    return {
      code: 'auth/network-request-failed',
      message:
        'No hubo conexión con los servidores de Google. Verifica tu internet e inténtalo de nuevo, o continúa en modo local.',
      suggestLocalMode: true,
      suggestRedirect: false,
    };
  }
  if (combined.includes('auth/operation-not-supported-in-this-environment')) {
    return {
      code: 'auth/operation-not-supported-in-this-environment',
      message:
        'Este navegador embebido restringe el inicio de sesión externo. Ábrelo en Chrome o Safari, o continúa sin cuenta en este navegador.',
      suggestLocalMode: true,
      suggestRedirect: false,
    };
  }
  if (combined.includes('auth/account-exists-with-different-credential')) {
    return {
      code: 'auth/account-exists-with-different-credential',
      message: 'Este correo ya existe con otro método de acceso. Intenta con otra cuenta de Google.',
      suggestLocalMode: false,
      suggestRedirect: false,
    };
  }
  if (combined.includes('auth/timeout')) {
    return {
      code: 'auth/timeout',
      message:
        'La verificación con Google tardó demasiado en responder. Reintenta el ingreso o continúa sin cuenta en este navegador.',
      suggestLocalMode: true,
      suggestRedirect: !embedded,
    };
  }
  return {
    code: rawCode || 'auth/unknown',
    message: rawMsg || 'No se pudo completar la verificación con Google. Inténtalo nuevamente.',
    suggestLocalMode: true,
    suggestRedirect: !embedded,
  };
}

export function formatCloudErrorForUi(err: unknown): string {
  if (isFirestoreQuotaError(err)) {
    return 'Cuota diaria de Firestore alcanzada (se reinicia a medianoche hora del Pacífico; tus datos siguen seguros en este navegador).';
  }
  const raw = err instanceof Error ? err.message : String(err || '');
  const lower = raw.toLowerCase();
  if (lower.includes('permission') || lower.includes('insufficient')) {
    return 'Permiso denegado en la nube (verifica que tu correo de Google esté verificado).';
  }
  if (lower.includes('offline') || lower.includes('timeout') || lower.includes('tiempo de espera')) {
    return 'Sin conexión rápida con la nube · trabajando con respaldo local.';
  }
  return 'Sincronización en pausa · respaldo local activo.';
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const auth = cachedRuntime?.auth;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid,
      email: auth?.currentUser?.email,
      emailVerified: auth?.currentUser?.emailVerified,
      isAnonymous: auth?.currentUser?.isAnonymous,
      tenantId: auth?.currentUser?.tenantId,
      providerInfo:
        auth?.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// ============================================================================
// 4. MÉTODOS DE AUTENTICACIÓN CON GOOGLE (SÍNCRONO POPUP + MISMA PESTAÑA REDIRECT)
// ============================================================================

export const GOOGLE_CALENDAR_SCOPES = [
  'https://www.googleapis.com/auth/calendar',
  'https://www.googleapis.com/auth/calendar.app.created',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
  'https://www.googleapis.com/auth/calendar.events',
] as const;

export const GOOGLE_TASKS_SCOPES = [
  'https://www.googleapis.com/auth/tasks',
] as const;

export const GOOGLE_WORKSPACE_SCOPES = [
  ...GOOGLE_CALENDAR_SCOPES,
  ...GOOGLE_TASKS_SCOPES,
] as const;

// Token de acceso OAuth para Google Workspace (Calendar + Tasks) almacenado EXCLUSIVAMENTE en memoria (nunca en localStorage/sessionStorage).
let cachedCalendarAccessToken: string | null = null;
let calendarTokenListeners = new Set<(token: string | null) => void>();

function setCachedCalendarAccessToken(token: string | null): void {
  const next = token && token.trim() ? token.trim() : null;
  if (cachedCalendarAccessToken === next) return;
  cachedCalendarAccessToken = next;
  calendarTokenListeners.forEach((fn) => {
    try {
      fn(cachedCalendarAccessToken);
    } catch {
      // ignore listener errors
    }
  });
}

export function getGoogleCalendarAccessToken(): string | null {
  return cachedCalendarAccessToken;
}

export function clearGoogleCalendarAccessToken(): void {
  setCachedCalendarAccessToken(null);
}

export function subscribeToGoogleCalendarToken(cb: (token: string | null) => void): () => void {
  calendarTokenListeners.add(cb);
  cb(cachedCalendarAccessToken);
  return () => {
    calendarTokenListeners.delete(cb);
  };
}

function createGoogleProvider(forceConsent = false): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  provider.addScope('email');
  provider.addScope('profile');
  for (const scope of GOOGLE_WORKSPACE_SCOPES) {
    provider.addScope(scope);
  }
  provider.setCustomParameters({
    prompt: forceConsent ? 'consent select_account' : 'select_account',
  });
  return provider;
}

/**
 * Resuelve el resultado si el usuario acaba de regresar de un inicio de sesión en la misma pestaña (`signInWithRedirect`).
 * Devuelve el usuario verificado o el error clasificado para mostrarlo claramente en la interfaz.
 */
export async function resolvePendingRedirectAuth(): Promise<GoogleSignInResult | null> {
  const rt = getFirebaseRuntime();
  if (!rt) {
    markRedirectPending(false);
    return null;
  }

  try {
    const cred = await withTimeout(
      getRedirectResult(rt.auth, browserPopupRedirectResolver),
      6000,
      'auth/timeout'
    );
    markRedirectPending(false);
    if (!cred?.user) return null;

    const user = mapFirebaseUser(cred.user);
    if (!user.uid || !user.email) {
      return {
        ok: false,
        code: 'auth/missing-profile',
        error: 'Google no devolvió un correo válido. Intenta con otra cuenta.',
        suggestLocalMode: true,
      };
    }
    const oauthCred = GoogleAuthProvider.credentialFromResult(cred);
    if (oauthCred?.accessToken) {
      setCachedCalendarAccessToken(oauthCred.accessToken);
    }
    setSavedAuthPreference(null);
    return { ok: true, user };
  } catch (err) {
    const wasPending = hasPendingRedirectAuth();
    markRedirectPending(false);
    if (!wasPending) return null;
    const classified = classifyAuthError(err);
    return {
      ok: false,
      code: classified.code,
      error: classified.message,
      suggestLocalMode: classified.suggestLocalMode,
      suggestRedirect: classified.suggestRedirect,
    };
  }
}

/** Suscribe el estado de sesión de Google con verificación inicial y límite de espera seguro. */
export function subscribeToCloudAuth(
  cb: (user: CloudUser | null, authReady: boolean) => void
): () => void {
  const rt = getFirebaseRuntime();
  if (!rt) {
    cb(null, true);
    return () => {};
  }

  let settled = false;
  const fallbackTimer = setTimeout(() => {
    if (!settled) {
      settled = true;
      const cur = rt.auth.currentUser;
      cb(cur ? mapFirebaseUser(cur) : null, true);
    }
  }, 4000);

  const unsub = onAuthStateChanged(
    rt.auth,
    (user: User | null) => {
      settled = true;
      clearTimeout(fallbackTimer);
      if (user) {
        // Si la sesión ya quedó confirmada en Firebase Auth, liberamos cualquier promesa de popup pendiente
        inFlightGeneration++;
        inFlightSignIn = null;
        markRedirectPending(false);
      } else {
        setCachedCalendarAccessToken(null);
      }
      cb(user ? mapFirebaseUser(user) : null, true);
    },
    (err) => {
      console.error('Firebase Auth state fallback:', err);
      settled = true;
      clearTimeout(fallbackTimer);
      cb(null, true);
    }
  );

  return () => {
    clearTimeout(fallbackTimer);
    unsub();
  };
}

/** Libera cualquier intento bloqueado de autenticación para permitir reintentar de inmediato. */
export function cancelInFlightGoogleSignIn(): void {
  inFlightGeneration++;
  inFlightSignIn = null;
  markRedirectPending(false);
}

/**
 * Inicia sesión con Google en la MISMA PESTAÑA (sin ventana emergente) mediante `signInWithRedirect`.
 * Solo funciona en pestaña principal (no embebida en iframe); en iframe redirige automáticamente al popup síncrono.
 */
export function signInCloudWithGoogleRedirect(): Promise<GoogleSignInResult> {
  const rt = getFirebaseRuntime();
  if (!rt) {
    return Promise.resolve({
      ok: false,
      code: 'auth/not-configured',
      error: 'Firebase no está configurado en este entorno. Puedes continuar en modo local.',
      suggestLocalMode: true,
    });
  }

  if (isEmbeddedIframe()) {
    return signInCloudWithGooglePopup();
  }

  markRedirectPending(true);
  const provider = createGoogleProvider();
  return signInWithRedirect(rt.auth, provider, browserPopupRedirectResolver)
    .then((): GoogleSignInResult => ({ ok: true, redirecting: true }))
    .catch((err): GoogleSignInResult => {
      markRedirectPending(false);
      const classified = classifyAuthError(err);
      return {
        ok: false,
        code: classified.code,
        error: classified.message,
        suggestLocalMode: classified.suggestLocalMode,
        suggestRedirect: false,
      };
    });
}

/**
 * Inicia sesión con Google mediante `signInWithPopup` invocado **SÍNCRONAMENTE** dentro del gesto de clic
 * (CERO `await` antes de `signInWithPopup` para que Chrome, Safari y móviles NO bloqueen la ventana).
 */
export function signInCloudWithGooglePopup(): Promise<GoogleSignInResult> {
  const rt = getFirebaseRuntime();
  if (!rt) {
    return Promise.resolve({
      ok: false,
      code: 'auth/not-configured',
      error: 'Firebase no está configurado en este entorno. Puedes continuar en modo local.',
      suggestLocalMode: true,
    });
  }

  if (inFlightSignIn) {
    return inFlightSignIn;
  }

  const gen = ++inFlightGeneration;
  const provider = createGoogleProvider();

  // CRÍTICO: signInWithPopup se ejecuta de forma SÍNCRONA antes de cualquier await
  const popupPromise = signInWithPopup(rt.auth, provider, browserPopupRedirectResolver);

  inFlightSignIn = withTimeout(popupPromise, 60000, 'auth/timeout')
    .then((cred): GoogleSignInResult => {
      const user = mapFirebaseUser(cred.user);
      if (!user.uid || !user.email) {
        return {
          ok: false,
          code: 'auth/missing-profile',
          error: 'Google no devolvió un correo válido para tu cuenta. Intenta con otra cuenta de Google.',
          suggestLocalMode: false,
        };
      }
      if (!user.emailVerified) {
        return {
          ok: false,
          code: 'auth/email-not-verified',
          error:
            'Tu cuenta de Google no tiene el correo verificado. Verifica tu correo en Google para sincronizar en la nube.',
          suggestLocalMode: true,
        };
      }
      const oauthCred = GoogleAuthProvider.credentialFromResult(cred);
      if (oauthCred?.accessToken) {
        setCachedCalendarAccessToken(oauthCred.accessToken);
      }
      setSavedAuthPreference(null);
      return { ok: true, user };
    })
    .catch((err): GoogleSignInResult => {
      const classified = classifyAuthError(err);
      return {
        ok: false,
        code: classified.code,
        error: classified.message,
        suggestLocalMode: classified.suggestLocalMode,
        suggestRedirect: classified.suggestRedirect,
      };
    })
    .finally(() => {
      if (inFlightGeneration === gen) {
        inFlightSignIn = null;
      }
    });

  return inFlightSignIn;
}

/** Punto de entrada unificado que elige el método indicado preservando el gesto síncrono de usuario. */
export function signInCloudWithGoogle(method: GoogleAuthMethod = 'popup'): Promise<GoogleSignInResult> {
  if (method === 'redirect' && !isEmbeddedIframe()) {
    return signInCloudWithGoogleRedirect();
  }
  return signInCloudWithGooglePopup();
}

export interface GoogleCalendarConnectResult {
  ok: boolean;
  user?: CloudUser;
  accessToken?: string;
  error?: string;
}

/**
 * Solicita/renueva explícitamente el permiso de Google Calendar mediante `signInWithPopup`
 * (invocado síncronamente desde un clic de usuario) y guarda el token únicamente en memoria.
 */
export function connectGoogleCalendarPopup(): Promise<GoogleCalendarConnectResult> {
  const rt = getFirebaseRuntime();
  if (!rt) {
    return Promise.resolve({
      ok: false,
      error: 'Firebase Auth no está configurado en este entorno.',
    });
  }

  const provider = createGoogleProvider(true);
  const popupPromise = signInWithPopup(rt.auth, provider, browserPopupRedirectResolver);

  return withTimeout(popupPromise, 60000, 'auth/timeout')
    .then((cred): GoogleCalendarConnectResult => {
      const oauthCred = GoogleAuthProvider.credentialFromResult(cred);
      const accessToken = oauthCred?.accessToken || null;
      if (!accessToken) {
        return {
          ok: false,
          error: 'Google no devolvió un permiso activo para Google Calendar. Intenta aceptar los permisos de calendario.',
        };
      }
      setCachedCalendarAccessToken(accessToken);
      setSavedAuthPreference(null);
      return { ok: true, user: mapFirebaseUser(cred.user), accessToken };
    })
    .catch((err): GoogleCalendarConnectResult => {
      const classified = classifyAuthError(err);
      return { ok: false, error: classified.message };
    });
}

export async function signOutCloud(): Promise<void> {
  cancelInFlightGoogleSignIn();
  setSavedAuthPreference(null);
  setCachedCalendarAccessToken(null);
  clearCloudSessionCaches();
  await clearCloudQuotaPause();
  const rt = getFirebaseRuntime();
  if (!rt) return;
  await signOut(rt.auth);
}

// ============================================================================
// 5. NORMALIZACIÓN DE DATOS Y SINCRONIZACIÓN CON FIRESTORE
// ============================================================================

function clampAnioBase(val: number): number {
  const n = Math.trunc(Number(val) || new Date().getFullYear());
  return Math.max(2020, Math.min(2100, n));
}

function sanitizeDisplayName(name: string | null | undefined, email: string | null | undefined): string {
  const clean = String(name || email?.split('@')[0] || 'Usuario S.O.P.').trim().slice(0, 120);
  return clean.length >= 1 ? clean : 'Usuario S.O.P.';
}

function sanitizePhotoUrl(url: string | null | undefined): string {
  const raw = String(url || '').trim().slice(0, 500);
  return raw.startsWith('https://') ? raw : '';
}

function sanitizeVersion(raw: string | undefined): string {
  const clean = String(raw || '').trim();
  return /^[0-9]+\.[0-9]+\.[0-9]+$/.test(clean) ? clean : '6.5.0';
}

/** Recursively strips undefined values so Firestore accepts native maps/lists cleanly. */
function stripUndefinedForFirestore(value: unknown): unknown {
  if (value === undefined) return null;
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map((item) => (item === undefined ? null : stripUndefinedForFirestore(item)));
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (v !== undefined) {
      out[k] = stripUndefinedForFirestore(v);
    }
  }
  return out;
}

function trimDiaryImagesInObject(
  obj: Record<string, unknown>,
  onlyLarge: boolean
): boolean {
  let trimmed = false;
  if (Array.isArray(obj.diaryEntries)) {
    obj.diaryEntries = obj.diaryEntries.map((entry) => {
      if (entry && typeof entry === 'object' && typeof (entry as Record<string, unknown>).img === 'string') {
        const img = String((entry as Record<string, unknown>).img);
        if (!onlyLarge || img.length > 40_000) {
          trimmed = true;
          return { ...(entry as Record<string, unknown>), img: null };
        }
      }
      return entry;
    });
  }
  return trimmed;
}

/** Prepares a snapshot as a native Firestore map under Firestore's 1MB document limit. */
export function buildCloudStateMap(snapshot: SopSnapshot): {
  stateMap: Record<string, unknown>;
  trimmedDrawings: boolean;
} {
  let trimmedDrawings = false;
  const clone = stripUndefinedForFirestore(snapshot) as Record<string, unknown>;
  if (clone.driveBridgeCfg && typeof clone.driveBridgeCfg === 'object') {
    clone.driveBridgeCfg = {
      ...(clone.driveBridgeCfg as Record<string, unknown>),
      token: '',
    };
  }

  // Never keep Drive secret tokens inside stored conflict snapshots either
  const sanitizeConflictVersionSnapshots = (stripImagesMode: 'none' | 'large' | 'all') => {
    if (!clone.syncConflict || typeof clone.syncConflict !== 'object') return;
    const conflictObj = clone.syncConflict as Record<string, unknown>;
    for (const key of ['existingVersion', 'incomingVersion'] as const) {
      const ver = conflictObj[key];
      if (!ver || typeof ver !== 'object') continue;
      const snap = (ver as Record<string, unknown>).snapshot;
      if (!snap || typeof snap !== 'object') continue;
      const snapMap = snap as Record<string, unknown>;
      delete snapMap.syncConflict;
      if (snapMap.driveBridgeCfg && typeof snapMap.driveBridgeCfg === 'object') {
        snapMap.driveBridgeCfg = {
          ...(snapMap.driveBridgeCfg as Record<string, unknown>),
          token: '',
        };
      }
      if (stripImagesMode === 'large' && trimDiaryImagesInObject(snapMap, true)) {
        trimmedDrawings = true;
      } else if (stripImagesMode === 'all' && trimDiaryImagesInObject(snapMap, false)) {
        trimmedDrawings = true;
      }
    }
  };

  sanitizeConflictVersionSnapshots('none');

  let approxBytes = new TextEncoder().encode(JSON.stringify(clone)).length;
  if (approxBytes > 820_000) {
    if (trimDiaryImagesInObject(clone, true)) trimmedDrawings = true;
    sanitizeConflictVersionSnapshots('large');
    approxBytes = new TextEncoder().encode(JSON.stringify(clone)).length;
  }

  if (approxBytes > 890_000) {
    if (trimDiaryImagesInObject(clone, false)) trimmedDrawings = true;
    sanitizeConflictVersionSnapshots('all');
  }

  return { stateMap: clone, trimmedDrawings };
}

function stableHashPair(input: string): string {
  let h1 = 2166136261 >>> 0;
  let h2 = 5381 >>> 0;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 16777619) >>> 0;
    h2 = ((h2 << 5) + h2 + ch) >>> 0;
  }
  return `${input.length}:${h1.toString(36)}:${h2.toString(36)}`;
}

/**
 * Calcula una huella estable del contenido útil del snapshot (excluyendo campos volátiles como `exportado`,
 * metadatos de sincronización o conflictos pendientes) para detectar cambios reales y solapamientos.
 */
export function computeSnapshotContentKey(snapshot: SopSnapshot | Record<string, unknown>): string {
  const hasHeavyDiaryImages =
    snapshot &&
    typeof snapshot === 'object' &&
    Array.isArray((snapshot as Partial<SopSnapshot>).diaryEntries) &&
    ((snapshot as Partial<SopSnapshot>).diaryEntries || []).some(
      (e) => typeof e?.img === 'string' && e.img.length > 30_000
    );
  const rawObj =
    hasHeavyDiaryImages && 'cicloConfig' in snapshot
      ? buildCloudStateMap(snapshot as SopSnapshot).stateMap
      : (stripUndefinedForFirestore(snapshot) as Record<string, unknown>);
  const normalized: Record<string, unknown> = { ...rawObj };
  delete normalized.exportado;
  delete normalized.syncMeta;
  delete normalized.syncConflict;
  if (normalized.driveBridgeCfg && typeof normalized.driveBridgeCfg === 'object') {
    const cfg = { ...(normalized.driveBridgeCfg as Record<string, unknown>) };
    delete cfg.lastSync;
    delete cfg.lastStatus;
    delete cfg.lastError;
    delete cfg.token;
    normalized.driveBridgeCfg = cfg;
  }
  if (normalized.weeklyCalendarSync && typeof normalized.weeklyCalendarSync === 'object') {
    const wCfg = { ...(normalized.weeklyCalendarSync as Record<string, unknown>) };
    delete wCfg.lastError;
    delete wCfg.dismissedWeekKey;
    delete wCfg.updatedAt;
    normalized.weeklyCalendarSync = wCfg;
  }
  if (normalized.dailyCalendarSync && typeof normalized.dailyCalendarSync === 'object') {
    const dCfg = { ...(normalized.dailyCalendarSync as Record<string, unknown>) };
    delete dCfg.lastError;
    delete dCfg.lastSyncedAt;
    delete dCfg.lastSyncedDateIso;
    delete dCfg.lastPushCount;
    delete dCfg.lastPullCount;
    delete dCfg.updatedAt;
    normalized.dailyCalendarSync = dCfg;
  }
  return stableHashPair(JSON.stringify(normalized));
}

export function markSnapshotSyncedInCloud(
  uid: string,
  snapshot: SopSnapshot | Record<string, unknown>
): void {
  if (!uid) return;
  try {
    lastSyncedContentKeyByUid.set(uid, computeSnapshotContentKey(snapshot));
  } catch {
    // ignore serialization issues
  }
}

/** Ensures the parent profile doc `/users/{uid}` exists before reading/writing subcollections. */
export async function ensureUserProfile(
  user: CloudUser,
  anioBase?: number
): Promise<CloudProfile | null> {
  const rt = getFirebaseRuntime();
  if (!rt || !user.uid || !user.email) return null;

  const path = `users/${user.uid}`;
  const ref = doc(rt.db, 'users', user.uid);
  const safeAnio = clampAnioBase(anioBase || new Date().getFullYear());
  const safeName = sanitizeDisplayName(user.displayName, user.email);
  const safeEmail = user.email.trim().slice(0, 254);
  const safePhoto = sanitizePhotoUrl(user.photoURL);

  try {
    const existingSnap = await withTimeout(
      getDoc(ref),
      10000,
      'Tiempo de espera agotado verificando tu perfil en la nube'
    );
    if (existingSnap.exists()) {
      verifiedProfileUids.add(user.uid);
      const data = existingSnap.data();
      return {
        ownerId: String(data.ownerId || user.uid),
        displayName: String(data.displayName || safeName),
        email: String(data.email || safeEmail),
        photoURL: String(data.photoURL || safePhoto),
        anioBase: clampAnioBase(Number(data.anioBase) || safeAnio),
      };
    }

    await withTimeout(
      setDoc(ref, {
        ownerId: user.uid,
        displayName: safeName,
        email: safeEmail,
        photoURL: safePhoto,
        anioBase: safeAnio,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
      10000,
      'Tiempo de espera agotado creando tu perfil en la nube'
    );
    verifiedProfileUids.add(user.uid);
    recordFirestoreWriteUsage(2, 1);

    return {
      ownerId: user.uid,
      displayName: safeName,
      email: safeEmail,
      photoURL: safePhoto,
      anioBase: safeAnio,
    };
  } catch (error) {
    if (isFirestoreQuotaError(error)) {
      pauseCloudSyncForQuota();
      return null;
    }
    if (isFirestoreTimeoutError(error)) {
      pauseCloudSyncForTransientBackoff();
      return null;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserProfile(
  user: CloudUser,
  patch: { displayName?: string; anioBase?: number }
): Promise<{ ok: boolean; profile?: CloudProfile; error?: string }> {
  const rt = getFirebaseRuntime();
  if (!rt || !user.uid || !user.email) {
    return { ok: false, error: 'Sin sesión autenticada en Firebase' };
  }
  if (isCloudQuotaPaused()) {
    return {
      ok: false,
      error: 'Cuota diaria de Firestore alcanzada; tus cambios siguen guardados en local.',
    };
  }

  const path = `users/${user.uid}`;
  const ref = doc(rt.db, 'users', user.uid);
  try {
    const current = await ensureUserProfile(user, patch.anioBase);
    if (!current) return { ok: false, error: 'No se pudo cargar el perfil' };

    const nextDisplayName =
      patch.displayName !== undefined
        ? sanitizeDisplayName(patch.displayName, user.email)
        : current.displayName;
    const nextAnio =
      patch.anioBase !== undefined ? clampAnioBase(patch.anioBase) : current.anioBase;

    await withTimeout(
      updateDoc(ref, {
        displayName: nextDisplayName,
        email: user.email.trim().slice(0, 254),
        photoURL: sanitizePhotoUrl(user.photoURL),
        anioBase: nextAnio,
        updatedAt: serverTimestamp(),
      }),
      10000,
      'Tiempo de espera agotado actualizando el perfil'
    );
    recordFirestoreWriteUsage(2, 1);

    return {
      ok: true,
      profile: {
        ...current,
        displayName: nextDisplayName,
        anioBase: nextAnio,
      },
    };
  } catch (error) {
    if (isFirestoreQuotaError(error)) {
      pauseCloudSyncForQuota();
      return {
        ok: false,
        error: 'Cuota diaria de Firestore alcanzada (se reinicia a medianoche hora del Pacífico).',
      };
    }
    if (isFirestoreTimeoutError(error)) {
      pauseCloudSyncForTransientBackoff();
      return {
        ok: false,
        error: 'La nube tardó demasiado en responder; intenta más tarde.',
      };
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/** Saves the structured S.O.P. snapshot as a native Firestore map under `users/{uid}/sop/estado`. */
export async function saveSnapshotToFirestore(
  user: CloudUser,
  snapshot: SopSnapshot,
  options?: {
    force?: boolean;
    checkOverlap?: {
      baseContentKey: string | null;
      slotLabel: string;
      deviceId: string;
      deviceLabel: string;
    };
  }
): Promise<SaveSnapshotResult> {
  const rt = getFirebaseRuntime();
  if (!rt || !user.uid) return { ok: false, error: 'Sin sesión autenticada en Firebase' };

  const force = Boolean(options?.force);
  const checkOverlap = options?.checkOverlap;

  // Evita saturar Firestore cuando la cuota diaria o un backoff temporal está activo
  if (!force && isCloudQuotaPaused()) {
    return {
      ok: false,
      quotaExceeded: true,
      error:
        'Cuota diaria de Firestore alcanzada (se reinicia a medianoche hora del Pacífico; tus cambios siguen guardados localmente).',
    };
  }

  const { stateMap, trimmedDrawings } = buildCloudStateMap(snapshot);
  const contentKey = computeSnapshotContentKey(stateMap);

  // Omite escrituras sin cambios reales (ahorra unidades de escritura diarias), salvo cuando hay conflicto explícito o checkOverlap
  if (
    !force &&
    !checkOverlap &&
    !snapshot.syncConflict &&
    lastSyncedContentKeyByUid.get(user.uid) === contentKey
  ) {
    return { ok: true, skipped: true, trimmedDrawings };
  }

  // Evita escrituras concurrentes apiladas en el mismo documento
  const activeSave = inFlightSaveByUid.get(user.uid);
  if (activeSave) {
    return activeSave;
  }

  const runSave = (async (): Promise<SaveSnapshotResult> => {
    if (force && (isCloudQuotaPaused() || networkDisabledForQuota)) {
      await clearCloudQuotaPause();
    }

    const anioBase = clampAnioBase(snapshot.cicloConfig?.anioBase || new Date().getFullYear());
    if (!verifiedProfileUids.has(user.uid)) {
      const profile = await ensureUserProfile(user, anioBase);
      if (!profile) {
        return {
          ok: false,
          quotaExceeded: isCloudQuotaPaused(),
          error: isCloudQuotaPaused()
            ? 'Cuota diaria de Firestore alcanzada (tus datos siguen guardados en local).'
            : 'No se pudo verificar tu perfil en la nube (correo faltante o sin conexión).',
        };
      }
    }

    const path = `users/${user.uid}/sop/estado`;
    const ref = doc(rt.db, 'users', user.uid, 'sop', 'estado');
    const version = sanitizeVersion('6.5.0');

    const writeCreate = async (payloadMap: Record<string, unknown> = stateMap) => {
      await withTimeout(
        setDoc(ref, {
          ownerId: user.uid,
          version,
          anioBase,
          state: payloadMap,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
        15000,
        'Tiempo de espera agotado creando respaldo en la nube'
      );
      existingSopStateUids.add(user.uid);
    };

    const writeUpdate = async (payloadMap: Record<string, unknown> = stateMap) => {
      await withTimeout(
        updateDoc(ref, {
          version,
          anioBase,
          state: payloadMap,
          updatedAt: serverTimestamp(),
        }),
        15000,
        'Tiempo de espera agotado guardando en la nube'
      );
      existingSopStateUids.add(user.uid);
    };

    try {
      // Verificación de sobreposición entre dispositivos antes de sobrescribir la nube
      if (checkOverlap) {
        const remoteSnap = await withTimeout(
          getDoc(ref),
          10000,
          'Tiempo de espera agotado verificando cambios en otros dispositivos'
        );
        if (remoteSnap.exists()) {
          existingSopStateUids.add(user.uid);
          const remoteData = remoteSnap.data();
          const remoteState =
            remoteData?.state && typeof remoteData.state === 'object'
              ? (remoteData.state as SopSnapshot)
              : null;

          if (remoteState) {
            if (remoteState.syncConflict && typeof remoteState.syncConflict === 'object') {
              return {
                ok: true,
                conflict: remoteState.syncConflict,
                trimmedDrawings,
              };
            }

            const remoteKey = computeSnapshotContentKey(remoteState);
            const hasOverlap = detectSnapshotOverlapConflict({
              baseContentKey: checkOverlap.baseContentKey,
              existingContentKey: remoteKey,
              incomingContentKey: contentKey,
            });

            if (hasOverlap) {
              const conflict = buildSyncConflictRecord({
                slotLabel: checkOverlap.slotLabel,
                existingSnapshot: remoteState,
                existingContentKey: remoteKey,
                existingMeta: remoteState.syncMeta || null,
                incomingSnapshot: snapshot,
                incomingContentKey: contentKey,
                incomingMeta: snapshot.syncMeta || {
                  deviceId: checkOverlap.deviceId,
                  deviceLabel: checkOverlap.deviceLabel,
                  savedAt: new Date().toISOString(),
                  contentKey,
                  trigger: 'scheduled',
                  slotLabel: checkOverlap.slotLabel,
                },
              });

              const snapshotWithConflict: SopSnapshot = {
                ...remoteState,
                syncConflict: conflict,
              };
              const { stateMap: conflictStateMap, trimmedDrawings: conflictTrimmed } =
                buildCloudStateMap(snapshotWithConflict);

              await writeUpdate(conflictStateMap);
              const payloadBytes = new TextEncoder().encode(JSON.stringify(conflictStateMap)).length;
              const prevBytes = lastKnownDocBytesByUid.get(user.uid) || 0;
              const unitsConsumed = estimateWriteUnitsForPayload(payloadBytes, prevBytes);
              lastKnownDocBytesByUid.set(user.uid, payloadBytes);
              const quotaEstimate = recordFirestoreWriteUsage(
                unitsConsumed,
                Math.max(1, Math.ceil(payloadBytes / 1024))
              );
              return {
                ok: true,
                conflict,
                trimmedDrawings: conflictTrimmed,
                bytesWritten: payloadBytes,
                unitsConsumed,
                quotaEstimate,
              };
            }
          }
        }
      }

      if (existingSopStateUids.has(user.uid)) {
        try {
          await writeUpdate();
        } catch (updateErr) {
          const code =
            updateErr && typeof updateErr === 'object' && 'code' in updateErr
              ? String((updateErr as { code?: unknown }).code || '').toLowerCase()
              : '';
          if (code.includes('not-found') || code.includes('permission-denied')) {
            existingSopStateUids.delete(user.uid);
            verifiedProfileUids.delete(user.uid);
            const verifiedProfile = await ensureUserProfile(user, anioBase);
            if (!verifiedProfile) throw updateErr;
            const serverSnap = await withTimeout(
              getDocFromServer(ref),
              10000,
              'Tiempo de espera agotado verificando el estado remoto'
            );
            if (!serverSnap.exists()) {
              await writeCreate();
            } else {
              await writeUpdate();
            }
          } else {
            throw updateErr;
          }
        }
      } else {
        const existingSnap = await withTimeout(
          getDoc(ref),
          10000,
          'Tiempo de espera agotado leyendo el estado remoto'
        );
        if (existingSnap.exists()) {
          await writeUpdate();
        } else {
          await writeCreate();
        }
      }

      lastSyncedContentKeyByUid.set(user.uid, contentKey);
      const payloadBytes = new TextEncoder().encode(JSON.stringify(stateMap)).length;
      const prevBytes = lastKnownDocBytesByUid.get(user.uid) || 0;
      const unitsConsumed = estimateWriteUnitsForPayload(payloadBytes, prevBytes);
      lastKnownDocBytesByUid.set(user.uid, payloadBytes);
      const quotaEstimate = recordFirestoreWriteUsage(
        unitsConsumed,
        Math.max(1, Math.ceil(payloadBytes / 1024))
      );
      return { ok: true, trimmedDrawings, bytesWritten: payloadBytes, unitsConsumed, quotaEstimate };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      const low = msg.toLowerCase();
      if (isFirestoreQuotaError(error)) {
        pauseCloudSyncForQuota();
        return {
          ok: false,
          quotaExceeded: true,
          error:
            'Cuota diaria de Firestore alcanzada (se reinicia a medianoche hora del Pacífico; tus cambios locales siguen guardados).',
        };
      }
      if (isFirestoreTimeoutError(error)) {
        // Cuando Firestore aplica backoff por cuota, el timeout local llega antes que el rechazo del SDK:
        // pausamos la sincronización automática y evitamos apilar más escrituras.
        pauseCloudSyncForQuota(15 * 60 * 1000);
        return {
          ok: false,
          transientTimeout: true,
          quotaExceeded: true,
          error:
            'Sincronización en la nube pausada (cuota diaria o respuesta lenta de Firestore). Tus cambios están a salvo en local.',
        };
      }
      if (low.includes('exceeds the maximum allowed size') || low.includes('longer than 1048487')) {
        return {
          ok: false,
          error:
            'Tu agenda multi-año supera el límite de 1 MB de Firestore; todos los días quedaron guardados localmente en este navegador.',
        };
      }
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  })();

  inFlightSaveByUid.set(user.uid, runSave);
  try {
    return await runSave;
  } finally {
    if (inFlightSaveByUid.get(user.uid) === runSave) {
      inFlightSaveByUid.delete(user.uid);
    }
  }
}

export async function loadSnapshotFromFirestore(
  user: CloudUser,
  options?: { force?: boolean }
): Promise<{
  ok: boolean;
  raw?: unknown;
  profile?: CloudProfile | null;
  quotaExceeded?: boolean;
  error?: string;
}> {
  const rt = getFirebaseRuntime();
  if (!rt || !user.uid) return { ok: false, error: 'Sin sesión autenticada en Firebase' };

  const force = Boolean(options?.force);
  if (!force && isCloudQuotaPaused()) {
    return {
      ok: false,
      quotaExceeded: true,
      error:
        'Cuota diaria de Firestore alcanzada (se reinicia a medianoche hora del Pacífico; trabajando con respaldo local).',
    };
  }
  if (force && (isCloudQuotaPaused() || networkDisabledForQuota)) {
    await clearCloudQuotaPause();
  }

  const profile = await ensureUserProfile(user);
  if (!profile) {
    return {
      ok: false,
      profile: null,
      quotaExceeded: isCloudQuotaPaused(),
      error: isCloudQuotaPaused()
        ? 'Cuota diaria de Firestore alcanzada · trabajando con respaldo local.'
        : 'No se pudo verificar el perfil de usuario en la nube.',
    };
  }

  const path = `users/${user.uid}/sop/estado`;
  const ref = doc(rt.db, 'users', user.uid, 'sop', 'estado');

  try {
    const snap = await withTimeout(
      getDoc(ref),
      10000,
      'Tiempo de espera agotado cargando tus datos desde la nube'
    );
    if (!snap.exists()) {
      existingSopStateUids.delete(user.uid);
      return { ok: true, raw: null, profile };
    }
    existingSopStateUids.add(user.uid);
    const data = snap.data();
    if (data?.state && typeof data.state === 'object') {
      markSnapshotSyncedInCloud(user.uid, data.state as Record<string, unknown>);
      try {
        const bytes = new TextEncoder().encode(JSON.stringify(data.state)).length;
        lastKnownDocBytesByUid.set(user.uid, bytes);
        const curMeter = loadWriteMeter();
        const kib = Math.max(1, Math.ceil(bytes / 1024));
        if (curMeter.lastWriteKiB !== kib) {
          saveWriteMeter({ ...curMeter, lastWriteKiB: kib });
        }
      } catch {
        // ignore size estimate error
      }
    }
    return { ok: true, raw: data?.state ?? null, profile };
  } catch (error) {
    if (isFirestoreQuotaError(error)) {
      pauseCloudSyncForQuota();
      return {
        ok: false,
        profile,
        quotaExceeded: true,
        error:
          'Cuota diaria de Firestore alcanzada (se reinicia a medianoche hora del Pacífico; trabajando con respaldo local).',
      };
    }
    if (isFirestoreTimeoutError(error)) {
      pauseCloudSyncForTransientBackoff();
      return {
        ok: false,
        profile,
        error: 'La nube tardó demasiado en responder · trabajando con respaldo local.',
      };
    }
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export interface FirestoreExtractionPayload {
  extractedAt: string;
  projectId: string;
  databaseId: string;
  documentPath: string;
  profile: CloudProfile;
  metadata: {
    version: string | null;
    anioBase: number | null;
    hasCloudState: boolean;
  };
  state: Record<string, unknown> | null;
}

/** Construye un paquete JSON limpio con los datos extraídos de Firestore sin secretos ni campos indefinidos. */
export function buildFirestoreExtractionPayload(params: {
  projectId: string;
  databaseId: string;
  uid: string;
  profile: CloudProfile;
  rawDoc?: Record<string, unknown> | null;
  now?: Date;
}): FirestoreExtractionPayload {
  const docData = params.rawDoc && typeof params.rawDoc === 'object' ? params.rawDoc : null;
  const rawState =
    docData?.state && typeof docData.state === 'object' && !Array.isArray(docData.state)
      ? (stripUndefinedForFirestore(docData.state) as Record<string, unknown>)
      : null;

  return {
    extractedAt: (params.now ?? new Date()).toISOString(),
    projectId: params.projectId,
    databaseId: params.databaseId,
    documentPath: `users/${params.uid}/sop/estado`,
    profile: { ...params.profile },
    metadata: {
      version: typeof docData?.version === 'string' ? docData.version : null,
      anioBase:
        typeof docData?.anioBase === 'number' && Number.isFinite(docData.anioBase)
          ? docData.anioBase
          : null,
      hasCloudState: rawState !== null,
    },
    state: rawState,
  };
}

/**
 * Extrae directamente desde Firestore (con la sesión autenticada del usuario) el perfil
 * y el documento `/users/{uid}/sop/estado` sin sobrescribir los datos locales del navegador.
 */
export async function extractFirestoreCloudData(user: CloudUser): Promise<{
  ok: boolean;
  payload?: FirestoreExtractionPayload;
  quotaExceeded?: boolean;
  error?: string;
}> {
  const rt = getFirebaseRuntime();
  if (!rt || !user.uid) {
    return { ok: false, error: 'Inicia sesión con tu cuenta de Google para extraer tus datos de Firestore.' };
  }

  if (isCloudQuotaPaused() || networkDisabledForQuota) {
    await clearCloudQuotaPause();
  }

  const profile = await ensureUserProfile(user);
  if (!profile) {
    return {
      ok: false,
      quotaExceeded: isCloudQuotaPaused(),
      error: isCloudQuotaPaused()
        ? 'Cuota diaria de Firestore alcanzada (se reinicia a medianoche hora del Pacífico).'
        : 'No se pudo verificar tu perfil autenticado en Firestore.',
    };
  }

  const path = `users/${user.uid}/sop/estado`;
  const ref = doc(rt.db, 'users', user.uid, 'sop', 'estado');

  try {
    let snap;
    try {
      snap = await withTimeout(
        getDocFromServer(ref),
        12000,
        'Tiempo de espera agotado extrayendo tus datos desde Firestore'
      );
    } catch (serverErr) {
      const msg = serverErr instanceof Error ? serverErr.message.toLowerCase() : '';
      if (msg.includes('offline') || msg.includes('unavailable')) {
        snap = await withTimeout(
          getDoc(ref),
          10000,
          'Tiempo de espera agotado leyendo el caché de Firestore'
        );
      } else {
        throw serverErr;
      }
    }

    const rawDoc = snap.exists() ? (snap.data() as Record<string, unknown>) : null;
    const payload = buildFirestoreExtractionPayload({
      projectId: rt.projectId,
      databaseId: rt.databaseId,
      uid: user.uid,
      profile,
      rawDoc,
    });
    return { ok: true, payload };
  } catch (error) {
    if (isFirestoreQuotaError(error)) {
      pauseCloudSyncForQuota();
      return {
        ok: false,
        quotaExceeded: true,
        error: 'Cuota diaria de Firestore alcanzada (se reinicia a medianoche hora del Pacífico).',
      };
    }
    if (isFirestoreTimeoutError(error)) {
      pauseCloudSyncForTransientBackoff();
      return {
        ok: false,
        error: 'Firestore tardó demasiado en responder; intenta de nuevo en unos segundos.',
      };
    }
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function deleteSnapshotFromFirestore(uid: string): Promise<void> {
  const rt = getFirebaseRuntime();
  if (!rt || !uid) return;
  const path = `users/${uid}/sop/estado`;
  try {
    const ref = doc(rt.db, 'users', uid, 'sop', 'estado');
    await withTimeout(deleteDoc(ref), 10000, 'Tiempo de espera agotado eliminando datos en la nube');
    existingSopStateUids.delete(uid);
    lastSyncedContentKeyByUid.delete(uid);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ============================================================================
// 6. PUENTE OPCIONAL CON GOOGLE APPS SCRIPT (GOOGLE SHEETS)
// ============================================================================

/** Envía el respaldo al Web App de Google Apps Script con token secreto y validación de respuesta. */
export async function syncSnapshotToDriveWebhook(
  cfg: DriveBridgeConfig,
  snapshot: SopSnapshot
): Promise<{ ok: boolean; message: string }> {
  const url = (cfg.webhookUrl || '').trim();
  const token = (cfg.token || '').trim();

  if (!url.startsWith('https://script.google.com/macros/')) {
    return {
      ok: false,
      message: 'La URL debe ser una Web App válida de Google Apps Script (https://script.google.com/macros/...).',
    };
  }
  if (token.length < 12) {
    return {
      ok: false,
      message: 'Define un Token Secreto de al menos 12 caracteres (debe coincidir con SOP_WEBHOOK_TOKEN en Apps Script).',
    };
  }

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ token, snapshot }),
    });
    if (!res.ok) {
      return { ok: false, message: `El servidor respondió HTTP ${res.status}. Revisa el despliegue de Apps Script.` };
    }
    const text = await res.text();
    try {
      const parsed = JSON.parse(text);
      if (parsed && parsed.ok === false) {
        return { ok: false, message: `Rechazado por Apps Script: ${parsed.error || 'Token inválido'}` };
      }
      return { ok: true, message: 'Respaldo verificado y guardado en Google Sheets.' };
    } catch {
      return { ok: true, message: 'Solicitud completada por Google Apps Script.' };
    }
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? `No se pudo confirmar la respuesta del webhook (${err.message}). Verifica tu conexión y la URL de Apps Script.`
          : 'Error de red al conectar con Google Apps Script.',
    };
  }
}
