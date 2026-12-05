import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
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

interface FirebaseRuntime {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  projectId: string;
  databaseId: string;
}

let cachedRuntime: FirebaseRuntime | null = null;
let connectionTested = false;

function resolveFirebaseConfig(): {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId?: string;
  firestoreDatabaseId?: string;
} | null {
  const envApiKey = import.meta.env.VITE_FIREBASE_API_KEY;
  const envProjectId = import.meta.env.VITE_FIREBASE_PROJECT_ID;
  const envAuthDomain = import.meta.env.VITE_FIREBASE_AUTH_DOMAIN;

  if (envApiKey && envProjectId && envAuthDomain && envApiKey !== 'TU_API_KEY') {
    return {
      apiKey: String(envApiKey),
      authDomain: String(envAuthDomain),
      projectId: String(envProjectId),
      appId: import.meta.env.VITE_FIREBASE_APP_ID ? String(import.meta.env.VITE_FIREBASE_APP_ID) : undefined,
      firestoreDatabaseId: import.meta.env.VITE_FIREBASE_DATABASE_ID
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
function buildCloudStateMap(snapshot: SopSnapshot): {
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
      cb(
        cur
          ? {
              uid: cur.uid,
              email: cur.email,
              displayName: cur.displayName,
              photoURL: cur.photoURL,
              emailVerified: cur.emailVerified,
            }
          : null,
        true
      );
    }
  }, 4000);

  const unsub = onAuthStateChanged(
    rt.auth,
    (user: User | null) => {
      settled = true;
      clearTimeout(fallbackTimer);
      if (!user) {
        cb(null, true);
        return;
      }
      cb(
        {
          uid: user.uid,
          email: user.email,
          displayName: user.displayName,
          photoURL: user.photoURL,
          emailVerified: user.emailVerified,
        },
        true
      );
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

export async function signInCloudWithGoogle(): Promise<{ ok: boolean; user?: CloudUser; error?: string }> {
  const rt = getFirebaseRuntime();
  if (!rt) {
    return {
      ok: false,
      error: 'Firebase no está configurado en este entorno.',
    };
  }
  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const cred = await signInWithPopup(rt.auth, provider);
    return {
      ok: true,
      user: {
        uid: cred.user.uid,
        email: cred.user.email,
        displayName: cred.user.displayName,
        photoURL: cred.user.photoURL,
        emailVerified: cred.user.emailVerified,
      },
    };
  } catch (err) {
    const raw = err instanceof Error ? err.message : 'No se pudo iniciar sesión con Google';
    let friendly = raw;
    if (raw.includes('auth/popup-blocked')) {
      friendly =
        'Tu navegador bloqueó la ventana emergente de Google. Permite las ventanas emergentes para este sitio e inténtalo de nuevo.';
    } else if (raw.includes('auth/popup-closed-by-user') || raw.includes('auth/cancelled-popup-request')) {
      friendly = 'Se cerró la ventana de inicio de sesión antes de completar el ingreso.';
    } else if (raw.includes('auth/unauthorized-domain')) {
      const host = typeof window !== 'undefined' ? window.location.hostname : 'este dominio';
      friendly = `El dominio "${host}" aún no está autorizado en Firebase Auth. Agrégalo en Firebase Console → Authentication → Settings → Authorized domains (o continúa sin cuenta mientras lo activas).`;
    }
    return {
      ok: false,
      error: friendly,
    };
  }
}

export async function signOutCloud(): Promise<void> {
  const rt = getFirebaseRuntime();
  if (!rt) return;
  await signOut(rt.auth);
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
    const existingSnap = await getDoc(ref);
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

    await setDoc(ref, {
      ownerId: user.uid,
      displayName: safeName,
      email: safeEmail,
      photoURL: safePhoto,
      anioBase: safeAnio,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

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

    await updateDoc(ref, {
      displayName: nextDisplayName,
      email: user.email.trim().slice(0, 254),
      photoURL: sanitizePhotoUrl(user.photoURL),
      anioBase: nextAnio,
      updatedAt: serverTimestamp(),
    });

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
  await ensureUserProfile(user, anioBase);

  const path = `users/${user.uid}/sop/estado`;
  const ref = doc(rt.db, 'users', user.uid, 'sop', 'estado');
  const { stateMap, trimmedDrawings } = buildCloudStateMap(snapshot);
  const version = sanitizeVersion('6.5.0');

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        version,
        anioBase,
        state: stateMap,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: user.uid,
        version,
        anioBase,
        state: stateMap,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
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
  const path = `users/${user.uid}/sop/estado`;
  const ref = doc(rt.db, 'users', user.uid, 'sop', 'estado');

  try {
    const snap = await getDoc(ref);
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
    await deleteDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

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
