import type { Prioridad, TaskItem } from '../types/sop';

export interface GoogleTaskListItem {
  id: string;
  title: string;
  updated?: string;
}

export interface GoogleTaskItem {
  id: string;
  title: string;
  notes?: string;
  status: 'needsAction' | 'completed';
  due?: string;
  completed?: string;
  updated?: string;
  deleted?: boolean;
  hidden?: boolean;
  position?: string;
}

export interface GoogleTaskDraft {
  title: string;
  notes?: string;
  due?: string; // RFC 3339 UTC timestamp (e.g. 2026-12-15T00:00:00.000Z)
  status?: 'needsAction' | 'completed';
}

export class GoogleTasksApiError extends Error {
  status: number;
  isAuthError: boolean;
  isScopeError: boolean;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'GoogleTasksApiError';
    this.status = status;
    this.isAuthError = status === 401;
    this.isScopeError = status === 403;
  }
}

const TASKS_API_BASE = 'https://tasks.googleapis.com/tasks/v1';

async function gtasksFetch<T>(
  path: string,
  accessToken: string,
  init?: RequestInit
): Promise<T> {
  const res = await fetch(`${TASKS_API_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });

  if (!res.ok) {
    let msg = `Error de Google Tasks (${res.status})`;
    try {
      const errJson = (await res.json()) as { error?: { message?: string } };
      if (errJson?.error?.message) {
        msg = errJson.error.message;
      }
    } catch {
      // ignore non-json error body
    }
    if (res.status === 401) {
      msg = 'Tu sesión de Google Tasks expiró. Vuelve a conectar Google para continuar.';
    } else if (res.status === 403) {
      msg =
        'Falta permiso activo para Google Tasks. Haz clic en "Reconectar Google" para aceptar el permiso de tareas.';
    }
    throw new GoogleTasksApiError(msg, res.status);
  }

  if (res.status === 204) {
    return undefined as T;
  }
  return (await res.json()) as T;
}

export async function listGoogleTaskLists(
  accessToken: string
): Promise<GoogleTaskListItem[]> {
  const data = await gtasksFetch<{ items?: GoogleTaskListItem[] }>(
    '/users/@me/lists?maxResults=50',
    accessToken
  );
  return Array.isArray(data.items) ? data.items : [];
}

export async function listGoogleTasks(
  accessToken: string,
  taskListId: string
): Promise<GoogleTaskItem[]> {
  const params = new URLSearchParams({
    showCompleted: 'true',
    showHidden: 'true',
    showDeleted: 'false',
    maxResults: '100',
  });
  const data = await gtasksFetch<{ items?: GoogleTaskItem[] }>(
    `/lists/${encodeURIComponent(taskListId)}/tasks?${params.toString()}`,
    accessToken
  );
  return (Array.isArray(data.items) ? data.items : []).filter(
    (t) => !t.deleted && Boolean((t.title || '').trim())
  );
}

export async function createGoogleTask(
  accessToken: string,
  taskListId: string,
  draft: GoogleTaskDraft
): Promise<GoogleTaskItem> {
  const body: Record<string, unknown> = {
    title: draft.title.trim(),
  };
  if (draft.notes !== undefined && draft.notes.trim()) {
    body.notes = draft.notes.trim();
  }
  if (draft.due) {
    body.due = draft.due;
  }
  if (draft.status) {
    body.status = draft.status;
  }

  return gtasksFetch<GoogleTaskItem>(
    `/lists/${encodeURIComponent(taskListId)}/tasks`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify(body),
    }
  );
}

export async function updateGoogleTask(
  accessToken: string,
  taskListId: string,
  taskId: string,
  patch: Partial<{
    title: string;
    notes: string;
    due: string | null;
    status: 'needsAction' | 'completed';
  }>
): Promise<GoogleTaskItem> {
  const body: Record<string, unknown> = {};
  if (patch.title !== undefined) body.title = patch.title.trim();
  if (patch.notes !== undefined) body.notes = patch.notes;
  if (patch.due !== undefined) body.due = patch.due;
  if (patch.status !== undefined) {
    body.status = patch.status;
    if (patch.status === 'needsAction') {
      body.completed = null;
    }
  }

  return gtasksFetch<GoogleTaskItem>(
    `/lists/${encodeURIComponent(taskListId)}/tasks/${encodeURIComponent(taskId)}`,
    accessToken,
    {
      method: 'PATCH',
      body: JSON.stringify(body),
    }
  );
}

export async function deleteGoogleTask(
  accessToken: string,
  taskListId: string,
  taskId: string
): Promise<void> {
  await gtasksFetch<void>(
    `/lists/${encodeURIComponent(taskListId)}/tasks/${encodeURIComponent(taskId)}`,
    accessToken,
    { method: 'DELETE' }
  );
}

// ============================================================================
// UTILIDADES DE FECHAS Y SINCRONIZACIÓN BIDIRECCIONAL (S.O.P. <-> GOOGLE TASKS)
// ============================================================================

/** Convierte `YYYY-MM-DD` al formato RFC 3339 requerido por Google Tasks (`YYYY-MM-DDT00:00:00.000Z`). */
export function formatDueDateForGoogleTasks(isoDate: string | null | undefined): string | undefined {
  const clean = String(isoDate || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return undefined;
  return `${clean}T00:00:00.000Z`;
}

/** Extrae `YYYY-MM-DD` legible desde el timestamp `due` de Google Tasks. */
export function parseDueDateFromGoogleTasks(rfc3339: string | null | undefined): string {
  const clean = String(rfc3339 || '').trim();
  const match = clean.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : '';
}

function normalizeTaskTitle(title: string | null | undefined): string {
  return String(title || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildSopTaskNotes(task: TaskItem): string {
  const parts: string[] = [];
  if (task.gtaskNotes && task.gtaskNotes.trim()) {
    parts.push(task.gtaskNotes.trim());
  }
  const metaLine = `S.O.P. · Prioridad: ${task.prioridad} · Canon: ${task.categoria}${
    task.asignada ? ` · Asignada: ${task.asignada}` : ''
  }`;
  if (!parts.some((p) => p.includes('S.O.P. · Prioridad:'))) {
    parts.push(metaLine);
  }
  return parts.join('\n');
}

export interface PushTaskPlanItem {
  action: 'create' | 'update';
  sopTaskId: string;
  existingGtaskId?: string;
  draft: GoogleTaskDraft;
}

export interface PushTasksPlan {
  items: PushTaskPlanItem[];
  alreadySyncedCount: number;
}

export function planPushSopTasksToGoogleTasks(params: {
  sopTasks: TaskItem[];
  existingRemoteTasks: GoogleTaskItem[];
}): PushTasksPlan {
  const { sopTasks, existingRemoteTasks } = params;
  const byId = new Map<string, GoogleTaskItem>();
  const byTitle = new Map<string, GoogleTaskItem>();

  for (const rt of existingRemoteTasks) {
    byId.set(rt.id, rt);
    const key = normalizeTaskTitle(rt.title);
    if (key && !byTitle.has(key)) byTitle.set(key, rt);
  }

  const items: PushTaskPlanItem[] = [];
  let alreadySyncedCount = 0;

  for (const st of sopTasks) {
    const cleanTitle = (st.titulo || '').trim();
    if (!cleanTitle) continue;

    const matched =
      (st.gtaskId ? byId.get(st.gtaskId) : undefined) ||
      byTitle.get(normalizeTaskTitle(cleanTitle));

    const desiredNotes = buildSopTaskNotes(st);
    const desiredDue = formatDueDateForGoogleTasks(st.gtaskDue);
    const desiredStatus: 'needsAction' | 'completed' = st.gtaskStatus || 'needsAction';

    if (matched) {
      const sameTitle = (matched.title || '').trim() === cleanTitle;
      const sameStatus = matched.status === desiredStatus;
      const sameNotes =
        !st.gtaskNotes || (matched.notes || '').trim() === desiredNotes.trim();
      if (sameTitle && sameStatus && sameNotes) {
        alreadySyncedCount++;
        continue;
      }
      items.push({
        action: 'update',
        sopTaskId: st.id,
        existingGtaskId: matched.id,
        draft: {
          title: cleanTitle,
          notes: desiredNotes,
          due: desiredDue,
          status: desiredStatus,
        },
      });
    } else {
      items.push({
        action: 'create',
        sopTaskId: st.id,
        draft: {
          title: cleanTitle,
          notes: desiredNotes,
          due: desiredDue,
          status: desiredStatus,
        },
      });
    }
  }

  return { items, alreadySyncedCount };
}

export interface MergeGoogleTasksResult {
  nextTasks: TaskItem[];
  importedCount: number;
  updatedCount: number;
  skippedCompletedCount: number;
}

export function mergeGoogleTasksIntoSopTasks(params: {
  sopTasks: TaskItem[];
  remoteTasks: GoogleTaskItem[];
  taskListId: string;
  defaultCategory: string;
  includeCompleted?: boolean;
}): MergeGoogleTasksResult {
  const {
    sopTasks,
    remoteTasks,
    taskListId,
    defaultCategory,
    includeCompleted = false,
  } = params;

  const nowIso = new Date().toISOString();
  const nextTasks = sopTasks.map((t) => ({ ...t }));
  const indexByGtaskId = new Map<string, number>();
  const indexByNormTitle = new Map<string, number>();

  nextTasks.forEach((t, idx) => {
    if (t.gtaskId) indexByGtaskId.set(t.gtaskId, idx);
    const norm = normalizeTaskTitle(t.titulo);
    if (norm && !indexByNormTitle.has(norm)) indexByNormTitle.set(norm, idx);
  });

  let importedCount = 0;
  let updatedCount = 0;
  let skippedCompletedCount = 0;

  for (const rt of remoteTasks) {
    const cleanTitle = (rt.title || '').trim();
    if (!cleanTitle) continue;

    const matchedIdx =
      indexByGtaskId.get(rt.id) ?? indexByNormTitle.get(normalizeTaskTitle(cleanTitle));

    const dueIso = parseDueDateFromGoogleTasks(rt.due) || undefined;

    if (matchedIdx !== undefined) {
      const existing = nextTasks[matchedIdx];
      nextTasks[matchedIdx] = {
        ...existing,
        titulo: cleanTitle,
        gtaskId: rt.id,
        gtaskListId: taskListId,
        gtaskStatus: rt.status,
        gtaskDue: dueIso,
        gtaskNotes: rt.notes || existing.gtaskNotes,
        gtaskLastSync: nowIso,
      };
      indexByGtaskId.set(rt.id, matchedIdx);
      updatedCount++;
      continue;
    }

    if (rt.status === 'completed' && !includeCompleted) {
      skippedCompletedCount++;
      continue;
    }

    const newItem: TaskItem = {
      id: `gtask_${rt.id}`,
      titulo: cleanTitle,
      prioridad: 'Media' as Prioridad,
      categoria: defaultCategory,
      asignada: null,
      gtaskId: rt.id,
      gtaskListId: taskListId,
      gtaskStatus: rt.status,
      gtaskDue: dueIso,
      gtaskNotes: rt.notes || undefined,
      gtaskLastSync: nowIso,
    };
    const newIdx = nextTasks.length;
    nextTasks.push(newItem);
    indexByGtaskId.set(rt.id, newIdx);
    indexByNormTitle.set(normalizeTaskTitle(cleanTitle), newIdx);
    importedCount++;
  }

  return {
    nextTasks,
    importedCount,
    updatedCount,
    skippedCompletedCount,
  };
}
