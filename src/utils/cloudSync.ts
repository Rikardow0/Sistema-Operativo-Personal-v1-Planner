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
  getFirestore,
  setDoc,
  type Firestore,
} from 'firebase/firestore';
import type { DriveBridgeConfig, SopSnapshot } from '../types/sop';

export interface CloudUser {
  uid: string;
  email: string | null;
  displayName: string | null;
}

interface FirebaseRuntime {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
}

let cachedRuntime: FirebaseRuntime | null = null;

export function isFirebaseConfigured(): boolean {
  const apiKey = import.meta.env.VITE_FIREBASE_API_KEY;
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID;
  const authDomain = import.meta.env.VITE_FIREBASE_AUTH_DOMAIN;
  return Boolean(
    apiKey &&
      projectId &&
      authDomain &&
      apiKey !== 'TU_API_KEY' &&
      String(apiKey).trim().length > 5
  );
}

function getFirebaseRuntime(): FirebaseRuntime | null {
  if (!isFirebaseConfigured()) return null;
  if (cachedRuntime) return cachedRuntime;

  const config = {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID || undefined,
  };

  const app = getApps().length > 0 ? getApps()[0] : initializeApp(config);
  cachedRuntime = {
    app,
    auth: getAuth(app),
    db: getFirestore(app),
  };
  return cachedRuntime;
}

export function subscribeToCloudAuth(cb: (user: CloudUser | null) => void): () => void {
  const rt = getFirebaseRuntime();
  if (!rt) {
    cb(null);
    return () => {};
  }
  return onAuthStateChanged(rt.auth, (user: User | null) => {
    if (!user) {
      cb(null);
      return;
    }
    cb({
      uid: user.uid,
      email: user.email,
      displayName: user.displayName,
    });
  });
}

export async function signInCloudWithGoogle(): Promise<{ ok: boolean; user?: CloudUser; error?: string }> {
  const rt = getFirebaseRuntime();
  if (!rt) {
    return {
      ok: false,
      error: 'Firebase no está configurado. Define las variables VITE_FIREBASE_* en .env.local.',
    };
  }
  try {
    const provider = new GoogleAuthProvider();
    const cred = await signInWithPopup(rt.auth, provider);
    return {
      ok: true,
      user: {
        uid: cred.user.uid,
        email: cred.user.email,
        displayName: cred.user.displayName,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'No se pudo iniciar sesión en Firebase',
    };
  }
}

export async function signOutCloud(): Promise<void> {
  const rt = getFirebaseRuntime();
  if (!rt) return;
  await signOut(rt.auth);
}

/** Guarda el snapshot estrictamente bajo `users/{uid}/sop/estado` (requiere usuario autenticado). */
export async function saveSnapshotToFirestore(
  uid: string,
  snapshot: SopSnapshot
): Promise<{ ok: boolean; error?: string }> {
  const rt = getFirebaseRuntime();
  if (!rt || !uid) return { ok: false, error: 'Sin sesión autenticada en Firebase' };
  try {
    const ref = doc(rt.db, 'users', uid, 'sop', 'estado');
    await setDoc(ref, {
      json: JSON.stringify(snapshot),
      actualizado: Date.now(),
      version: snapshot.version,
    });
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Error al sincronizar con Firestore',
    };
  }
}

export async function loadSnapshotFromFirestore(
  uid: string
): Promise<{ ok: boolean; raw?: unknown; error?: string }> {
  const rt = getFirebaseRuntime();
  if (!rt || !uid) return { ok: false, error: 'Sin sesión autenticada en Firebase' };
  try {
    const ref = doc(rt.db, 'users', uid, 'sop', 'estado');
    const snap = await getDoc(ref);
    if (!snap.exists()) return { ok: true, raw: null };
    const data = snap.data();
    return { ok: true, raw: data?.json ? JSON.parse(String(data.json)) : null };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Error al leer desde Firestore',
    };
  }
}

export async function deleteSnapshotFromFirestore(uid: string): Promise<void> {
  const rt = getFirebaseRuntime();
  if (!rt || !uid) return;
  try {
    const ref = doc(rt.db, 'users', uid, 'sop', 'estado');
    await deleteDoc(ref);
  } catch {
    // ignore cleanup errors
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
