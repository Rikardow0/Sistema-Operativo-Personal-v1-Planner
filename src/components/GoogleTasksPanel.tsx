import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpFromLine,
  CalendarDays,
  CheckCircle2,
  Circle,
  Edit3,
  ListTodo,
  Loader2,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { CARD, INP, SEL } from '../constants/catalogs';
import type { TaskItem } from '../types/sop';
import {
  clearGoogleCalendarAccessToken,
  trackAnalyticsEvent,
} from '../utils/cloudSync';
import {
  GoogleTasksApiError,
  createGoogleTask,
  deleteGoogleTask,
  formatDueDateForGoogleTasks,
  listGoogleTaskLists,
  listGoogleTasks,
  mergeGoogleTasksIntoSopTasks,
  parseDueDateFromGoogleTasks,
  planPushSopTasksToGoogleTasks,
  updateGoogleTask,
  type GoogleTaskItem,
  type GoogleTaskListItem,
  type MergeGoogleTasksResult,
  type PushTasksPlan,
} from '../utils/googleTasks';

interface GoogleTasksPanelProps {
  sopTasks: TaskItem[];
  defaultCategory: string;
  accessToken: string | null;
  connectingGoogle: boolean;
  connectError: string | null;
  onConnectGoogle: () => void;
  onReplaceSopTasks: (nextTasks: TaskItem[], toastMsg: string) => void;
  onNotify: (msg: string) => void;
}

type PendingTaskConfirmation =
  | {
      kind: 'create';
      listId: string;
      listTitle: string;
      title: string;
      notes: string;
      dueIso: string;
      alsoAddToSop: boolean;
    }
  | {
      kind: 'toggleStatus';
      listId: string;
      listTitle: string;
      task: GoogleTaskItem;
      nextStatus: 'needsAction' | 'completed';
    }
  | {
      kind: 'edit';
      listId: string;
      listTitle: string;
      task: GoogleTaskItem;
      nextTitle: string;
      nextNotes: string;
      nextDueIso: string;
    }
  | {
      kind: 'delete';
      listId: string;
      listTitle: string;
      task: GoogleTaskItem;
    }
  | {
      kind: 'pushSop';
      listId: string;
      listTitle: string;
      plan: PushTasksPlan;
    }
  | {
      kind: 'pullToSop';
      listId: string;
      listTitle: string;
      preview: MergeGoogleTasksResult;
    };

export function GoogleTasksPanel({
  sopTasks,
  defaultCategory,
  accessToken,
  connectingGoogle,
  connectError,
  onConnectGoogle,
  onReplaceSopTasks,
  onNotify,
}: GoogleTasksPanelProps) {
  const [taskLists, setTaskLists] = useState<GoogleTaskListItem[]>([]);
  const [selectedListId, setSelectedListId] = useState<string>('');
  const [loadingLists, setLoadingLists] = useState(false);

  const [remoteTasks, setRemoteTasks] = useState<GoogleTaskItem[]>([]);
  const [loadingTasks, setLoadingTasks] = useState(false);
  const [filterMode, setFilterMode] = useState<'pending' | 'all'>('pending');

  const [apiError, setApiError] = useState<string | null>(null);
  const [needsScopeReconnect, setNeedsScopeReconnect] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);

  // New Google Task draft
  const [newTitle, setNewTitle] = useState('');
  const [newDueIso, setNewDueIso] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [alsoAddToSop, setAlsoAddToSop] = useState(true);

  // Inline edit state
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDueIso, setEditDueIso] = useState('');
  const [editNotes, setEditNotes] = useState('');

  // Mandatory confirmation modal state
  const [pendingConfirm, setPendingConfirm] = useState<PendingTaskConfirmation | null>(null);

  const selectedList = useMemo(
    () => taskLists.find((l) => l.id === selectedListId) || null,
    [taskLists, selectedListId]
  );

  const handleApiError = useCallback((err: unknown) => {
    if (err instanceof GoogleTasksApiError) {
      if (err.isAuthError) {
        clearGoogleCalendarAccessToken();
      }
      if (err.isScopeError) {
        setNeedsScopeReconnect(true);
      }
      setApiError(err.message);
      return;
    }
    setApiError(
      err instanceof Error
        ? err.message
        : 'Error inesperado al comunicar con Google Tasks.'
    );
  }, []);

  const loadTasksForList = useCallback(
    async (token: string, listId: string) => {
      if (!token || !listId) return;
      setLoadingTasks(true);
      setApiError(null);
      try {
        const items = await listGoogleTasks(token, listId);
        setRemoteTasks(items);
        setNeedsScopeReconnect(false);
      } catch (err) {
        handleApiError(err);
      } finally {
        setLoadingTasks(false);
      }
    },
    [handleApiError]
  );

  // Load task lists when token becomes available
  useEffect(() => {
    if (!accessToken) {
      setTaskLists([]);
      setSelectedListId('');
      setRemoteTasks([]);
      setNeedsScopeReconnect(false);
      return;
    }
    let active = true;
    setLoadingLists(true);
    setApiError(null);
    setNeedsScopeReconnect(false);

    listGoogleTaskLists(accessToken)
      .then((lists) => {
        if (!active) return;
        setTaskLists(lists);
        setSelectedListId((prev) =>
          prev && lists.some((l) => l.id === prev) ? prev : lists[0]?.id || ''
        );
      })
      .catch((err) => {
        if (!active) return;
        handleApiError(err);
      })
      .finally(() => {
        if (active) setLoadingLists(false);
      });

    return () => {
      active = false;
    };
  }, [accessToken, handleApiError]);

  // Load tasks when list selection changes
  useEffect(() => {
    if (!accessToken || !selectedListId) return;
    void loadTasksForList(accessToken, selectedListId);
  }, [accessToken, selectedListId, loadTasksForList]);

  const stats = useMemo(() => {
    const pending = remoteTasks.filter((t) => t.status !== 'completed').length;
    const completed = remoteTasks.length - pending;
    return { pending, completed, total: remoteTasks.length };
  }, [remoteTasks]);

  const visibleTasks = useMemo(() => {
    if (filterMode === 'all') return remoteTasks;
    return remoteTasks.filter((t) => t.status !== 'completed');
  }, [remoteTasks, filterMode]);

  const linkedGtaskIds = useMemo(
    () => new Set(sopTasks.map((t) => t.gtaskId).filter(Boolean) as string[]),
    [sopTasks]
  );

  const handlePreparePushSop = () => {
    if (!selectedList) return;
    const plan = planPushSopTasksToGoogleTasks({
      sopTasks,
      existingRemoteTasks: remoteTasks,
    });
    if (plan.items.length === 0) {
      onNotify(
        plan.alreadySyncedCount > 0
          ? `Todas las tareas de tu cola (${plan.alreadySyncedCount}) ya están sincronizadas con "${selectedList.title}".`
          : 'No hay tareas en tu cola S.O.P. para enviar.'
      );
      return;
    }
    setPendingConfirm({
      kind: 'pushSop',
      listId: selectedList.id,
      listTitle: selectedList.title,
      plan,
    });
  };

  const handlePreparePullToSop = () => {
    if (!selectedList) return;
    const preview = mergeGoogleTasksIntoSopTasks({
      sopTasks,
      remoteTasks,
      taskListId: selectedList.id,
      defaultCategory,
      includeCompleted: false,
    });
    if (preview.importedCount === 0 && preview.updatedCount === 0) {
      onNotify('No hay tareas pendientes nuevas para importar desde Google Tasks.');
      return;
    }
    setPendingConfirm({
      kind: 'pullToSop',
      listId: selectedList.id,
      listTitle: selectedList.title,
      preview,
    });
  };

  const handlePrepareCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedList || !newTitle.trim()) return;
    setPendingConfirm({
      kind: 'create',
      listId: selectedList.id,
      listTitle: selectedList.title,
      title: newTitle.trim(),
      notes: newNotes.trim(),
      dueIso: newDueIso,
      alsoAddToSop,
    });
  };

  const startEditTask = (task: GoogleTaskItem) => {
    setEditingTaskId(task.id);
    setEditTitle(task.title || '');
    setEditNotes(task.notes || '');
    setEditDueIso(parseDueDateFromGoogleTasks(task.due));
  };

  const executeConfirmedAction = async () => {
    if (!pendingConfirm) return;
    const current = pendingConfirm;

    if (current.kind === 'pullToSop') {
      setPendingConfirm(null);
      onReplaceSopTasks(
        current.preview.nextTasks,
        `Google Tasks → S.O.P.: ${current.preview.importedCount} importadas, ${current.preview.updatedCount} actualizadas`
      );
      trackAnalyticsEvent('google_tasks_importadas', {
        importadas: current.preview.importedCount,
        actualizadas: current.preview.updatedCount,
      });
      return;
    }

    if (!accessToken) {
      setPendingConfirm(null);
      setApiError('Tu sesión de Google Tasks expiró. Conéctate nuevamente.');
      return;
    }

    setActionBusy(true);
    setApiError(null);

    try {
      if (current.kind === 'create') {
        const created = await createGoogleTask(accessToken, current.listId, {
          title: current.title,
          notes: current.notes || undefined,
          due: formatDueDateForGoogleTasks(current.dueIso),
        });

        if (current.alsoAddToSop) {
          const nextTasks: TaskItem[] = [
            ...sopTasks,
            {
              id: `gtask_${created.id}`,
              titulo: created.title,
              prioridad: 'Media',
              categoria: defaultCategory,
              asignada: null,
              gtaskId: created.id,
              gtaskListId: current.listId,
              gtaskStatus: created.status,
              gtaskDue: parseDueDateFromGoogleTasks(created.due) || undefined,
              gtaskNotes: created.notes || undefined,
              gtaskLastSync: new Date().toISOString(),
            },
          ];
          onReplaceSopTasks(
            nextTasks,
            `Tarea creada en "${current.listTitle}" y añadida a tu cola S.O.P.`
          );
        } else {
          onNotify(`Tarea creada en Google Tasks ("${current.listTitle}")`);
        }

        trackAnalyticsEvent('google_task_creada', {
          sincronizada_sop: current.alsoAddToSop,
        });
        setNewTitle('');
        setNewDueIso('');
        setNewNotes('');
        setPendingConfirm(null);
        await loadTasksForList(accessToken, current.listId);
      } else if (current.kind === 'toggleStatus') {
        const updated = await updateGoogleTask(
          accessToken,
          current.listId,
          current.task.id,
          { status: current.nextStatus }
        );
        // Update linked S.O.P. task status if present
        if (sopTasks.some((t) => t.gtaskId === updated.id)) {
          const nextTasks = sopTasks.map((t) =>
            t.gtaskId === updated.id
              ? {
                  ...t,
                  gtaskStatus: updated.status,
                  gtaskLastSync: new Date().toISOString(),
                }
              : t
          );
          onReplaceSopTasks(
            nextTasks,
            current.nextStatus === 'completed'
              ? 'Tarea marcada como completada en Google Tasks'
              : 'Tarea reabierta en Google Tasks'
          );
        } else {
          onNotify(
            current.nextStatus === 'completed'
              ? 'Tarea marcada como completada en Google Tasks'
              : 'Tarea reabierta en Google Tasks'
          );
        }
        trackAnalyticsEvent('google_task_modificada', {
          estado: current.nextStatus,
        });
        setPendingConfirm(null);
        await loadTasksForList(accessToken, current.listId);
      } else if (current.kind === 'edit') {
        const updated = await updateGoogleTask(
          accessToken,
          current.listId,
          current.task.id,
          {
            title: current.nextTitle,
            notes: current.nextNotes,
            due: current.nextDueIso ? formatDueDateForGoogleTasks(current.nextDueIso) : null,
          }
        );
        if (sopTasks.some((t) => t.gtaskId === updated.id)) {
          const nextTasks = sopTasks.map((t) =>
            t.gtaskId === updated.id
              ? {
                  ...t,
                  titulo: updated.title,
                  gtaskNotes: updated.notes || undefined,
                  gtaskDue: parseDueDateFromGoogleTasks(updated.due) || undefined,
                  gtaskLastSync: new Date().toISOString(),
                }
              : t
          );
          onReplaceSopTasks(nextTasks, 'Tarea actualizada en Google Tasks y S.O.P.');
        } else {
          onNotify('Tarea actualizada en Google Tasks');
        }
        trackAnalyticsEvent('google_task_modificada', { accion: 'editar' });
        setEditingTaskId(null);
        setPendingConfirm(null);
        await loadTasksForList(accessToken, current.listId);
      } else if (current.kind === 'delete') {
        await deleteGoogleTask(accessToken, current.listId, current.task.id);
        trackAnalyticsEvent('google_task_eliminada');
        setPendingConfirm(null);
        onNotify('Tarea eliminada de Google Tasks');
        await loadTasksForList(accessToken, current.listId);
      } else if (current.kind === 'pushSop') {
        let createdCount = 0;
        let updatedCount = 0;
        const nowIso = new Date().toISOString();
        const linkedMap = new Map<string, GoogleTaskItem>();

        for (const item of current.plan.items) {
          let remoteRes: GoogleTaskItem;
          if (item.action === 'update' && item.existingGtaskId) {
            remoteRes = await updateGoogleTask(
              accessToken,
              current.listId,
              item.existingGtaskId,
              {
                title: item.draft.title,
                notes: item.draft.notes,
                due: item.draft.due,
                status: item.draft.status,
              }
            );
            updatedCount++;
          } else {
            remoteRes = await createGoogleTask(accessToken, current.listId, item.draft);
            createdCount++;
          }
          linkedMap.set(item.sopTaskId, remoteRes);
        }

        const nextTasks = sopTasks.map((st) => {
          const synced = linkedMap.get(st.id);
          if (!synced) return st;
          return {
            ...st,
            gtaskId: synced.id,
            gtaskListId: current.listId,
            gtaskStatus: synced.status,
            gtaskDue: parseDueDateFromGoogleTasks(synced.due) || st.gtaskDue,
            gtaskLastSync: nowIso,
          };
        });

        setPendingConfirm(null);
        onReplaceSopTasks(
          nextTasks,
          `S.O.P. → Google Tasks: ${createdCount} creadas, ${updatedCount} actualizadas`
        );
        trackAnalyticsEvent('google_tasks_enviadas', {
          creadas: createdCount,
          actualizadas: updatedCount,
        });
        await loadTasksForList(accessToken, current.listId);
      }
    } catch (err) {
      setPendingConfirm(null);
      handleApiError(err);
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div className={`${CARD} space-y-4 border-emerald-200/80 dark:border-emerald-900/60`}>
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-emerald-600/10 dark:bg-emerald-500/15 border border-emerald-500/20 flex items-center justify-center shrink-0">
            <ListTodo className="w-4 h-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Google Tasks · Sincronización Bidireccional
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Gestiona tus listas de Google Tasks y sincronízalas con la cola de tareas del S.O.P.
            </p>
          </div>
        </div>

        {accessToken && !needsScopeReconnect && (
          <div className="flex flex-wrap items-center gap-1.5">
            {loadingLists ? (
              <span className="text-xs text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Listas…
              </span>
            ) : (
              <>
                <select
                  aria-label="Lista de Google Tasks"
                  className={`${SEL} !py-1 !px-2 text-xs max-w-[200px]`}
                  value={selectedListId}
                  onChange={(e) => setSelectedListId(e.target.value)}
                >
                  {taskLists.map((list) => (
                    <option key={list.id} value={list.id}>
                      {list.title}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={loadingTasks || !selectedListId}
                  onClick={() => {
                    if (selectedListId) void loadTasksForList(accessToken, selectedListId);
                  }}
                  title="Actualizar tareas desde Google Tasks"
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${loadingTasks ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {/* Error banner */}
      {(apiError || connectError) && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/50 px-3.5 py-2.5 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
          <div className="flex-1">{apiError || connectError}</div>
          <button
            type="button"
            onClick={() => setApiError(null)}
            className="font-bold text-rose-600 dark:text-rose-300 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* Disconnected or Missing Tasks Scope Sign-In Box */}
      {(!accessToken || needsScopeReconnect) && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 p-5 text-center space-y-3">
          <p className="text-xs text-slate-600 dark:text-slate-400 max-w-md mx-auto">
            {needsScopeReconnect
              ? 'Tu sesión anterior no incluía el permiso de Google Tasks. Reconecta tu cuenta de Google para activar la sincronización de tareas.'
              : 'Conecta tu cuenta de Google para ver, crear, completar y sincronizar tus listas de Google Tasks directamente desde este apartado.'}
          </p>
          <div className="flex justify-center">
            <button
              type="button"
              disabled={connectingGoogle}
              onClick={onConnectGoogle}
              className="inline-flex items-center gap-3 px-5 py-2 rounded-full bg-white hover:bg-slate-50 active:bg-slate-100 text-[#1f1f1f] border border-[#747775] font-medium text-xs sm:text-sm shadow-xs transition-colors cursor-pointer disabled:opacity-60"
            >
              {connectingGoogle ? (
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
                {connectingGoogle
                  ? 'Conectando con Google…'
                  : needsScopeReconnect
                    ? 'Reconectar Google · Tasks'
                    : 'Sign in with Google · Tasks'}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Connected Google Tasks Workspace */}
      {accessToken && !needsScopeReconnect && (
        <div className="space-y-3">
          {/* Bidirectional Sync Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50/80 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-xl p-2.5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                disabled={!selectedListId || loadingTasks || actionBusy || remoteTasks.length === 0}
                onClick={handlePreparePullToSop}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
              >
                <ArrowDownToLine className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Traer a cola S.O.P.</span>
              </button>
              <button
                type="button"
                disabled={!selectedListId || loadingTasks || actionBusy || sopTasks.length === 0}
                onClick={handlePreparePushSop}
                className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
              >
                <ArrowUpFromLine className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Enviar cola S.O.P. ({sopTasks.length})</span>
              </button>
            </div>

            <div className="flex items-center gap-2 text-[11px]">
              <span className="font-mono-num text-slate-600 dark:text-slate-400">
                Pendientes: <strong>{stats.pending}</strong> · Hechas: <strong>{stats.completed}</strong>
              </span>
              <div className="flex bg-slate-200/70 dark:bg-slate-800 p-0.5 rounded-lg font-semibold">
                <button
                  type="button"
                  onClick={() => setFilterMode('pending')}
                  className={`px-2 py-0.5 rounded-md cursor-pointer ${
                    filterMode === 'pending'
                      ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Pendientes
                </button>
                <button
                  type="button"
                  onClick={() => setFilterMode('all')}
                  className={`px-2 py-0.5 rounded-md cursor-pointer ${
                    filterMode === 'all'
                      ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Todas
                </button>
              </div>
            </div>
          </div>

          {/* Create New Google Task Form */}
          <form
            onSubmit={handlePrepareCreate}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-3 space-y-2"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                aria-label="Nueva tarea en Google Tasks"
                className={`${INP} sm:col-span-2`}
                placeholder={`Crear tarea en "${selectedList?.title || 'Google Tasks'}"…`}
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
              />
              <input
                type="date"
                aria-label="Fecha límite Google Task"
                className={INP}
                value={newDueIso}
                onChange={(e) => setNewDueIso(e.target.value)}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <input
                type="text"
                aria-label="Notas opcionales de la tarea"
                className={`${INP} flex-1 min-w-[200px] !py-1.5 text-xs`}
                placeholder="Notas o detalles (opcional)…"
                value={newNotes}
                onChange={(e) => setNewNotes(e.target.value)}
              />
              <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={alsoAddToSop}
                  onChange={(e) => setAlsoAddToSop(e.target.checked)}
                />
                También en cola S.O.P.
              </label>
              <button
                type="submit"
                disabled={!newTitle.trim() || !selectedListId || actionBusy}
                className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 dark:hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Añadir a Google Tasks</span>
              </button>
            </div>
          </form>

          {/* Task List */}
          {loadingTasks ? (
            <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              Cargando tareas de Google Tasks…
            </div>
          ) : visibleTasks.length === 0 ? (
            <div className="py-5 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
              {filterMode === 'pending'
                ? 'No hay tareas pendientes en esta lista de Google Tasks.'
                : 'Esta lista de Google Tasks está vacía.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              {visibleTasks.map((task) => {
                const isDone = task.status === 'completed';
                const dueDate = parseDueDateFromGoogleTasks(task.due);
                const isLinked = linkedGtaskIds.has(task.id);
                const isEditing = editingTaskId === task.id;

                return (
                  <div
                    key={task.id}
                    className="p-3 bg-white dark:bg-slate-900 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    {isEditing && selectedList ? (
                      <div className="space-y-2">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <input
                            type="text"
                            aria-label="Editar título de tarea"
                            className={`${INP} sm:col-span-2`}
                            value={editTitle}
                            onChange={(e) => setEditTitle(e.target.value)}
                          />
                          <input
                            type="date"
                            aria-label="Editar fecha límite"
                            className={INP}
                            value={editDueIso}
                            onChange={(e) => setEditDueIso(e.target.value)}
                          />
                        </div>
                        <input
                          type="text"
                          aria-label="Editar notas"
                          className={`${INP} text-xs`}
                          placeholder="Notas…"
                          value={editNotes}
                          onChange={(e) => setEditNotes(e.target.value)}
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingTaskId(null)}
                            className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            disabled={!editTitle.trim()}
                            onClick={() =>
                              setPendingConfirm({
                                kind: 'edit',
                                listId: selectedList.id,
                                listTitle: selectedList.title,
                                task,
                                nextTitle: editTitle.trim(),
                                nextNotes: editNotes.trim(),
                                nextDueIso: editDueIso,
                              })
                            }
                            className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                          >
                            Guardar cambios
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          <button
                            type="button"
                            aria-label={
                              isDone
                                ? `Reabrir tarea ${task.title}`
                                : `Completar tarea ${task.title}`
                            }
                            onClick={() => {
                              if (!selectedList) return;
                              setPendingConfirm({
                                kind: 'toggleStatus',
                                listId: selectedList.id,
                                listTitle: selectedList.title,
                                task,
                                nextStatus: isDone ? 'needsAction' : 'completed',
                              });
                            }}
                            className="mt-0.5 shrink-0 text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 cursor-pointer"
                          >
                            {isDone ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                            ) : (
                              <Circle className="w-4 h-4" />
                            )}
                          </button>
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                data-spy-sensitive="true"
                                className={`text-xs font-bold break-words ${
                                  isDone
                                    ? 'line-through text-slate-400 dark:text-slate-500'
                                    : 'text-slate-900 dark:text-slate-100'
                                }`}
                              >
                                {task.title}
                              </span>
                              {isLinked && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/70">
                                  En S.O.P.
                                </span>
                              )}
                              {dueDate && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-mono-num text-slate-500 dark:text-slate-400">
                                  <CalendarDays className="w-3 h-3" />
                                  {dueDate}
                                </span>
                              )}
                            </div>
                            {task.notes && (
                              <p
                                data-spy-sensitive="true"
                                className="text-[11px] text-slate-500 dark:text-slate-400 whitespace-pre-line line-clamp-2"
                              >
                                {task.notes}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            aria-label={`Editar ${task.title}`}
                            onClick={() => startEditTask(task)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Eliminar ${task.title} de Google Tasks`}
                            onClick={() => {
                              if (!selectedList) return;
                              setPendingConfirm({
                                kind: 'delete',
                                listId: selectedList.id,
                                listTitle: selectedList.title,
                                task,
                              });
                            }}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* MANDATORY EXPLICIT CONFIRMATION DIALOG FOR ALL GOOGLE TASKS MUTATIONS */}
      {pendingConfirm && (
        <div
          className="fixed inset-0 z-[60] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
          role="alertdialog"
          aria-modal="true"
          aria-label="Confirmar operación en Google Tasks"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-950/80 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-5 h-5 text-amber-600 dark:text-amber-400" />
              </div>
              <div className="space-y-0.5 min-w-0">
                <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {pendingConfirm.kind === 'create' && 'Confirmar creación en Google Tasks'}
                  {pendingConfirm.kind === 'toggleStatus' &&
                    (pendingConfirm.nextStatus === 'completed'
                      ? 'Confirmar tarea completada'
                      : 'Confirmar reapertura de tarea')}
                  {pendingConfirm.kind === 'edit' && 'Confirmar edición en Google Tasks'}
                  {pendingConfirm.kind === 'delete' && 'Confirmar eliminación en Google Tasks'}
                  {pendingConfirm.kind === 'pushSop' && 'Confirmar envío a Google Tasks'}
                  {pendingConfirm.kind === 'pullToSop' && 'Confirmar importación hacia S.O.P.'}
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Lista: <strong>"{pendingConfirm.listTitle}"</strong>
                </p>
              </div>
            </div>

            {pendingConfirm.kind === 'create' && (
              <div className="rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-1">
                <div data-spy-sensitive="true" className="font-bold text-slate-900 dark:text-slate-100">
                  {pendingConfirm.title}
                </div>
                {pendingConfirm.dueIso && (
                  <div className="font-mono-num text-slate-500 dark:text-slate-400">
                    Fecha límite: {pendingConfirm.dueIso}
                  </div>
                )}
                {pendingConfirm.notes && (
                  <p data-spy-sensitive="true" className="text-[11px] text-slate-600 dark:text-slate-400">
                    {pendingConfirm.notes}
                  </p>
                )}
              </div>
            )}

            {pendingConfirm.kind === 'toggleStatus' && (
              <div className="rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-1">
                <div data-spy-sensitive="true" className="font-bold text-slate-900 dark:text-slate-100">
                  {pendingConfirm.task.title}
                </div>
                <div className="text-slate-600 dark:text-slate-400">
                  Nuevo estado:{' '}
                  <strong>
                    {pendingConfirm.nextStatus === 'completed' ? 'Completada' : 'Pendiente'}
                  </strong>
                </div>
              </div>
            )}

            {pendingConfirm.kind === 'edit' && (
              <div className="rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-1">
                <div data-spy-sensitive="true" className="font-bold text-slate-900 dark:text-slate-100">
                  {pendingConfirm.nextTitle}
                </div>
                {pendingConfirm.nextDueIso && (
                  <div className="font-mono-num text-slate-500 dark:text-slate-400">
                    Fecha límite: {pendingConfirm.nextDueIso}
                  </div>
                )}
                {pendingConfirm.nextNotes && (
                  <p data-spy-sensitive="true" className="text-[11px] text-slate-600 dark:text-slate-400">
                    {pendingConfirm.nextNotes}
                  </p>
                )}
              </div>
            )}

            {pendingConfirm.kind === 'delete' && (
              <div className="rounded-xl bg-rose-50/70 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/70 p-3 text-xs space-y-1">
                <div data-spy-sensitive="true" className="font-bold text-rose-900 dark:text-rose-200">
                  {pendingConfirm.task.title}
                </div>
                <p className="text-[11px] text-rose-700 dark:text-rose-300">
                  Esta acción eliminará la tarea de forma permanente en Google Tasks.
                </p>
              </div>
            )}

            {pendingConfirm.kind === 'pushSop' && (
              <div className="rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-1.5 max-h-48 overflow-y-auto">
                <div className="font-semibold text-slate-800 dark:text-slate-200">
                  Se enviarán {pendingConfirm.plan.items.length} tarea(s) ({pendingConfirm.plan.items.filter((i) => i.action === 'create').length} nuevas, {pendingConfirm.plan.items.filter((i) => i.action === 'update').length} actualizadas):
                </div>
                {pendingConfirm.plan.items.map((item) => (
                  <div
                    key={item.sopTaskId}
                    data-spy-sensitive="true"
                    className="text-[11px] text-slate-700 dark:text-slate-300 truncate border-t border-slate-200/60 dark:border-slate-800 pt-1"
                  >
                    {item.action === 'create' ? '+ ' : '↻ '}
                    {item.draft.title}
                  </div>
                ))}
              </div>
            )}

            {pendingConfirm.kind === 'pullToSop' && (
              <div className="rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-1">
                <div>Nuevas tareas a importar en tu cola S.O.P.: <strong>{pendingConfirm.preview.importedCount}</strong></div>
                <div>Tareas ya vinculadas a actualizar: <strong>{pendingConfirm.preview.updatedCount}</strong></div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2">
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
                <span>{pendingConfirm.kind === 'delete' ? 'Sí, eliminar' : 'Confirmar'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
