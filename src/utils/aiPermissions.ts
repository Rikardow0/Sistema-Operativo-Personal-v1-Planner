import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  getFirestoreDb,
  handleFirestoreError,
  OperationType,
  type CloudUser,
} from './cloudSync';

export const AI_ADMIN_EMAIL = 'ricardo.lab0n0@gmail.com';
const ALLOWLIST_EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;

export interface AiAllowlistRecord {
  emailKey: string;
  email: string;
  active: boolean;
  note: string;
  addedBy: string;
}

export type AiPermissionReason =
  | 'admin'
  | 'allowlisted'
  | 'not_signed_in'
  | 'unverified_email'
  | 'not_authorized'
  | 'firebase_unavailable';

export interface AiPermissionResult {
  allowed: boolean;
  isAdmin: boolean;
  reason: AiPermissionReason;
  email?: string;
  note?: string;
}

export function normalizeAllowlistEmail(raw: string): string {
  return raw.trim().toLowerCase().slice(0, 128);
}

/** Genera el mismo ID determinista validado en firestore.rules: email.lower().replace('[^a-z0-9]', '_') */
export function emailToAllowlistKey(email: string): string {
  return normalizeAllowlistEmail(email).replace(/[^a-z0-9]/g, '_');
}

export function isValidAllowlistEmail(raw: string): boolean {
  const clean = normalizeAllowlistEmail(raw);
  return clean.length >= 3 && clean.length <= 128 && ALLOWLIST_EMAIL_RE.test(clean);
}

export function isAiAdminUser(user: CloudUser | null): boolean {
  if (!user || !user.email || !user.emailVerified) return false;
  return normalizeAllowlistEmail(user.email) === AI_ADMIN_EMAIL;
}

/** Verifica en Firestore si la cuenta autenticada tiene permiso del administrador para usar la IA. */
export async function checkAiAccountPermission(
  user: CloudUser | null
): Promise<AiPermissionResult> {
  if (!user || !user.email) {
    return { allowed: false, isAdmin: false, reason: 'not_signed_in' };
  }
  const normalizedEmail = normalizeAllowlistEmail(user.email);
  if (!user.emailVerified) {
    return {
      allowed: false,
      isAdmin: false,
      reason: 'unverified_email',
      email: normalizedEmail,
    };
  }
  if (normalizedEmail === AI_ADMIN_EMAIL) {
    return {
      allowed: true,
      isAdmin: true,
      reason: 'admin',
      email: normalizedEmail,
    };
  }

  const db = getFirestoreDb();
  if (!db) {
    return {
      allowed: false,
      isAdmin: false,
      reason: 'firebase_unavailable',
      email: normalizedEmail,
    };
  }

  const emailKey = emailToAllowlistKey(normalizedEmail);
  const path = `ai_allowlist/${emailKey}`;
  try {
    const snap = await getDoc(doc(db, 'ai_allowlist', emailKey));
    if (!snap.exists()) {
      return {
        allowed: false,
        isAdmin: false,
        reason: 'not_authorized',
        email: normalizedEmail,
      };
    }
    const data = snap.data();
    const isActive = data?.active === true;
    return {
      allowed: isActive,
      isAdmin: false,
      reason: isActive ? 'allowlisted' : 'not_authorized',
      email: normalizedEmail,
      note: typeof data?.note === 'string' ? data.note : '',
    };
  } catch (error) {
    // Si las reglas rechazan la lectura por cualquier inconsistencia, no otorgamos permiso
    console.warn('Error verificando permiso de IA en Firestore:', error);
    return {
      allowed: false,
      isAdmin: false,
      reason: 'not_authorized',
      email: normalizedEmail,
    };
  }
}

/** Lista las cuentas con permiso (solo disponible para el administrador verificado). */
export async function listAiAllowlist(adminUser: CloudUser): Promise<AiAllowlistRecord[]> {
  if (!isAiAdminUser(adminUser)) {
    throw new Error('Solo el administrador puede consultar la lista de cuentas autorizadas.');
  }
  const db = getFirestoreDb();
  if (!db) return [];

  const path = 'ai_allowlist';
  try {
    const q = query(collection(db, 'ai_allowlist'), orderBy('email'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        emailKey: d.id,
        email: String(data.email || ''),
        active: data.active === true,
        note: String(data.note || ''),
        addedBy: String(data.addedBy || ''),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/** Agrega o reactiva una cuenta de Google en la lista autorizada (solo administrador). */
export async function upsertAiAllowlistAccount(
  adminUser: CloudUser,
  rawEmail: string,
  rawNote = ''
): Promise<AiAllowlistRecord> {
  if (!isAiAdminUser(adminUser)) {
    throw new Error('Solo el administrador puede otorgar permisos de IA.');
  }
  const email = normalizeAllowlistEmail(rawEmail);
  if (!isValidAllowlistEmail(email)) {
    throw new Error('Ingresa un correo de Google válido (ejemplo: nombre@gmail.com).');
  }
  if (email === AI_ADMIN_EMAIL) {
    throw new Error('Tu cuenta de administrador ya tiene acceso permanente.');
  }

  const db = getFirestoreDb();
  if (!db) {
    throw new Error('Firestore no está disponible en este momento.');
  }

  const emailKey = emailToAllowlistKey(email);
  const note = rawNote.trim().slice(0, 120);
  const path = `ai_allowlist/${emailKey}`;
  const ref = doc(db, 'ai_allowlist', emailKey);

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        active: true,
        note,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        email,
        emailKey,
        active: true,
        note,
        addedBy: adminUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return {
      emailKey,
      email,
      active: true,
      note,
      addedBy: adminUser.uid,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/** Pausa o reactiva el permiso de una cuenta sin eliminarla (solo administrador). */
export async function setAiAllowlistAccountActive(
  adminUser: CloudUser,
  entry: AiAllowlistRecord,
  active: boolean
): Promise<void> {
  if (!isAiAdminUser(adminUser)) {
    throw new Error('Solo el administrador puede modificar permisos de IA.');
  }
  const db = getFirestoreDb();
  if (!db) throw new Error('Firestore no está disponible en este momento.');

  const path = `ai_allowlist/${entry.emailKey}`;
  try {
    await updateDoc(doc(db, 'ai_allowlist', entry.emailKey), {
      active,
      note: entry.note.trim().slice(0, 120),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/** Revoca y elimina permanentemente una cuenta de la lista autorizada (solo administrador). */
export async function removeAiAllowlistAccount(
  adminUser: CloudUser,
  emailKey: string
): Promise<void> {
  if (!isAiAdminUser(adminUser)) {
    throw new Error('Solo el administrador puede eliminar permisos de IA.');
  }
  const db = getFirestoreDb();
  if (!db) throw new Error('Firestore no está disponible en este momento.');

  const path = `ai_allowlist/${emailKey}`;
  try {
    await deleteDoc(doc(db, 'ai_allowlist', emailKey));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
