import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Firestore,
} from 'firebase/firestore';
import firebaseAppletConfig from '../../firebase-applet-config.json';
import type { DriveBridgeConfig, SopSnapshot } from '../types/sop';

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
}

export interface GoogleSignInResult {
  ok: boolean;
  user?: CloudUser;
  code?: string;
  error?: string;
  suggestLocalMode?: boolean;
}

export type AuthPreference = 'local' | null;

const AUTH_PREF_KEY = 'sop_v6_auth_mode';

interface FirebaseRuntime {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  projectId: string;
  databaseId: string;
}

let cachedRuntime: FirebaseRuntime | null = null;
let connectionTested = false;
let persistenceConfigured = false;
let inFlightSignIn: Promise<GoogleSignInResult> | null = null;

// ============================================================================
// 1. PREFERENCIA DE ACCESO LOCAL (NAVEGADOR) VS CUENTA DE GOOGLE
// ============================================================================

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

// ============================================================================
// 2. CONFIGURACIÓN E INICIALIZACIÓN DE FIREBASE
// ============================================================================

function resolveFirebaseConfig(): {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId?: string;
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
    return {
      apiKey: firebaseAppletConfig.apiKey,
      authDomain: firebaseAppletConfig.authDomain,
      projectId: firebaseAppletConfig.projectId,
      appId: firebaseAppletConfig.appId,
      firestoreDatabaseId: firebaseAppletConfig.firestoreDatabaseId,
    };
  }

  return null;
}

export function isFirebaseConfigured(): boolean {
  return resolveFirebaseConfig() !== null;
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

function getFirebaseRuntime(): FirebaseRuntime | null {
  if (cachedRuntime) return cachedRuntime;
  const config = resolveFirebaseConfig();
  if (!config) return null;

  try {
    const app = getApps().length > 0 ? getApps()[0] : initializeApp(config);
    const auth = getAuth(app);
    const db = config.firestoreDatabaseId
      ? getFirestore(app, config.firestoreDatabaseId)
      : getFirestore(app);

    cachedRuntime = {
      app,
      auth,
      db,
      projectId: config.projectId,
      databaseId: config.firestoreDatabaseId || '(default)',
    };

    if (!persistenceConfigured) {
      persistenceConfigured = true;
      void setPersistence(auth, browserLocalPersistence).catch(() => {
        // Fallback silencioso a persistencia por defecto del navegador
      });
    }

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

async function testConnection(db: Firestore): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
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

  if (combined.includes('auth/popup-blocked')) {
    return {
      code: 'auth/popup-blocked',
      message:
        'Tu navegador bloqueó la ventana emergente de Google. Permite las ventanas emergentes para este sitio y vuelve a intentar, o continúa sin cuenta.',
      suggestLocalMode: true,
    };
  }
  if (combined.includes('auth/popup-closed-by-user') || combined.includes('auth/cancelled-popup-request')) {
    return {
      code: 'auth/popup-closed-by-user',
      message:
        'Cerraste la ventana emergente de Google antes de terminar la verificación. Haz clic de nuevo para reintentar.',
      suggestLocalMode: false,
    };
  }
  if (combined.includes('auth/unauthorized-domain')) {
    return {
      code: 'auth/unauthorized-domain',
      message: `El dominio "${host}" no está autorizado en Firebase Auth. Agrégalo en Firebase Console → Authentication → Settings → Authorized domains, o continúa sin cuenta mientras lo activas.`,
      suggestLocalMode: true,
    };
  }
  if (combined.includes('auth/network-request-failed')) {
    return {
      code: 'auth/network-request-failed',
      message:
        'No hubo conexión con los servidores de Google. Verifica tu internet e inténtalo de nuevo, o continúa en modo local.',
      suggestLocalMode: true,
    };
  }
  if (combined.includes('auth/operation-not-supported-in-this-environment')) {
    return {
      code: 'auth/operation-not-supported-in-this-environment',
      message:
        'Este navegador embebido no soporta ventanas emergentes de Google. Ábrelo en Chrome/Safari o continúa sin cuenta en este navegador.',
      suggestLocalMode: true,
    };
  }
  if (combined.includes('auth/account-exists-with-different-credential')) {
    return {
      code: 'auth/account-exists-with-different-credential',
      message: 'Este correo ya existe con otro método de acceso. Intenta con otra cuenta de Google.',
      suggestLocalMode: false,
    };
  }
  return {
    code: rawCode || 'auth/unknown',
    message: rawMsg || 'No se pudo completar la verificación con Google. Inténtalo nuevamente.',
    suggestLocalMode: true,
  };
}

export function formatCloudErrorForUi(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || '');
  const lower = raw.toLowerCase();
  if (lower.includes('quota exceeded')) {
    return 'Cuota diaria de Firestore alcanzada (tus datos siguen guardados en este navegador).';
  }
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
// 4. MÉTODOS DE AUTENTICACIÓN CON GOOGLE (SUSCRIPCIÓN, POPUP, VERIFICACIÓN, SALIDA)
// ============================================================================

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

  // Recoge cualquier resultado pendiente de redirección si existiera, sin bloquear onAuthStateChanged
  void getRedirectResult(rt.auth).catch(() => {
    // Sin redirección pendiente o entorno sin redirección
  });

  const unsub = onAuthStateChanged(
    rt.auth,
    (user: User | null) => {
      settled = true;
      clearTimeout(fallbackTimer);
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

/**
 * Inicia sesión con Google mediante ventana emergente (`signInWithPopup`),
 * evita aperturas duplicadas concurrentes, verifica los datos del usuario y
 * clasifica cualquier error en español claro.
 */
export async function signInCloudWithGoogle(): Promise<GoogleSignInResult> {
  const rt = getFirebaseRuntime();
  if (!rt) {
    return {
      ok: false,
      code: 'auth/not-configured',
      error: 'Firebase no está configurado en este entorno. Puedes continuar en modo local.',
      suggestLocalMode: true,
    };
  }

  if (inFlightSignIn) {
    return inFlightSignIn;
  }

  inFlightSignIn = (async (): Promise<GoogleSignInResult> => {
    try {
      await setPersistence(rt.auth, browserLocalPersistence).catch(() => {});
      const provider = new GoogleAuthProvider();
      provider.addScope('email');
      provider.addScope('profile');
      provider.setCustomParameters({ prompt: 'select_account' });

      const cred = await signInWithPopup(rt.auth, provider);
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

      // Al autenticarse con Google, desactivamos la preferencia de modo solo-navegador
      setSavedAuthPreference(null);
      return { ok: true, user };
    } catch (err) {
      const classified = classifyAuthError(err);
      return {
        ok: false,
        code: classified.code,
        error: classified.message,
        suggestLocalMode: classified.suggestLocalMode,
      };
    } finally {
      inFlightSignIn = null;
    }
  })();

  return inFlightSignIn;
}

export async function signOutCloud(): Promise<void> {
  setSavedAuthPreference(null);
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

/** Prepares a snapshot as a native Firestore map under Firestore's 1MB document limit. */
export function buildCloudStateMap(snapshot: SopSnapshot): {
  stateMap: Record<string, unknown>;
  trimmedDrawings: boolean;
} {
  let trimmedDrawings = false;
  const clone = stripUndefinedForFirestore(snapshot) as Record<string, unknown>;
  // Never store webhook secret token in Firestore cloud snapshot
  if (clone.driveBridgeCfg && typeof clone.driveBridgeCfg === 'object') {
    clone.driveBridgeCfg = {
      ...(clone.driveBridgeCfg as Record<string, unknown>),
      token: '',
    };
  }

  let approxBytes = new TextEncoder().encode(JSON.stringify(clone)).length;
  if (approxBytes > 850_000 && Array.isArray(clone.diaryEntries)) {
    clone.diaryEntries = clone.diaryEntries.map((entry) => {
      if (entry && typeof entry === 'object' && typeof (entry as Record<string, unknown>).img === 'string') {
        const img = String((entry as Record<string, unknown>).img);
        if (img.length > 40_000) {
          trimmedDrawings = true;
          return { ...(entry as Record<string, unknown>), img: null };
        }
      }
      return entry;
    });
    approxBytes = new TextEncoder().encode(JSON.stringify(clone)).length;
  }

  if (approxBytes > 920_000) {
    trimmedDrawings = true;
    if (Array.isArray(clone.diaryEntries)) {
      clone.diaryEntries = clone.diaryEntries.map((entry) =>
        entry && typeof entry === 'object' ? { ...(entry as Record<string, unknown>), img: null } : entry
      );
    }
  }

  return { stateMap: clone, trimmedDrawings };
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

    return {
      ownerId: user.uid,
      displayName: safeName,
      email: safeEmail,
      photoURL: safePhoto,
      anioBase: safeAnio,
    };
  } catch (error) {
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

    return {
      ok: true,
      profile: {
        ...current,
        displayName: nextDisplayName,
        anioBase: nextAnio,
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/** Saves the structured S.O.P. snapshot as a native Firestore map under `users/{uid}/sop/estado`. */
export async function saveSnapshotToFirestore(
  user: CloudUser,
  snapshot: SopSnapshot
): Promise<{ ok: boolean; trimmedDrawings?: boolean; error?: string }> {
  const rt = getFirebaseRuntime();
  if (!rt || !user.uid) return { ok: false, error: 'Sin sesión autenticada en Firebase' };

  const anioBase = clampAnioBase(snapshot.cicloConfig?.anioBase || new Date().getFullYear());
  const profile = await ensureUserProfile(user, anioBase);
  if (!profile) {
    return { ok: false, error: 'No se pudo verificar tu perfil en la nube (correo faltante).' };
  }

  const path = `users/${user.uid}/sop/estado`;
  const ref = doc(rt.db, 'users', user.uid, 'sop', 'estado');
  const { stateMap, trimmedDrawings } = buildCloudStateMap(snapshot);
  const version = sanitizeVersion('6.5.0');

  try {
    const existingSnap = await withTimeout(
      getDoc(ref),
      10000,
      'Tiempo de espera agotado leyendo el estado remoto'
    );
    if (existingSnap.exists()) {
      await withTimeout(
        updateDoc(ref, {
          version,
          anioBase,
          state: stateMap,
          updatedAt: serverTimestamp(),
        }),
        12000,
        'Tiempo de espera agotado guardando en la nube'
      );
    } else {
      await withTimeout(
        setDoc(ref, {
          ownerId: user.uid,
          version,
          anioBase,
          state: stateMap,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
        12000,
        'Tiempo de espera agotado creando respaldo en la nube'
      );
    }
    return { ok: true, trimmedDrawings };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.toLowerCase().includes('quota exceeded')) {
      return {
        ok: false,
        error: 'Cuota diaria de Firestore alcanzada (se reinicia mañana; tus cambios locales siguen guardados).',
      };
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadSnapshotFromFirestore(
  user: CloudUser
): Promise<{ ok: boolean; raw?: unknown; profile?: CloudProfile | null; error?: string }> {
  const rt = getFirebaseRuntime();
  if (!rt || !user.uid) return { ok: false, error: 'Sin sesión autenticada en Firebase' };

  const profile = await ensureUserProfile(user);
  if (!profile) {
    return {
      ok: false,
      profile: null,
      error: 'No se pudo verificar el perfil de usuario en la nube.',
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
    if (!snap.exists()) return { ok: true, raw: null, profile };
    const data = snap.data();
    return { ok: true, raw: data?.state ?? null, profile };
  } catch (error) {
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
