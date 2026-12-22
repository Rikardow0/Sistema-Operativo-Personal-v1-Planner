/**
 * Motor de Guardado Interno Rápido (Write-Behind Buffer + Cola Coalescente).
 *
 * Objetivo:
 * - Agilizar todos los guardados en S.O.P. V6 persistiendo cambios al instante en IndexedDB
 *   mediante un buffer write-behind con debounce corto (350 ms) y escritura serializada
 *   sin bloquear el hilo principal ni consumir cuota de Firestore en cada pulsación.
 * - Hacer que el botón "Guardar" (y Ctrl+S) confirme el guardado local en milisegundos
 *   mientras encola la sincronización remota (Firestore / Drive) en segundo plano coalesciendo
 *   múltiples clics rápidos en una sola escritura remota.
 */

export type InternalSavePhase =
  | 'idle'
  | 'buffering'
  | 'saving_internal'
  | 'saved_internal'
  | 'syncing_remote'
  | 'error';

export interface InternalSaveMetrics {
  phase: InternalSavePhase;
  lastInternalSaveAt: string | null;
  lastDurationMs: number;
  fastSavesCount: number;
  pendingRemoteSync: boolean;
  lastContentKey: string | null;
  errorMessage: string | null;
}

export interface InternalSaveEngineOptions<T> {
  debounceMs?: number;
  computeKey: (payload: T) => string;
  persistLocal: (payload: T, contentKey: string) => Promise<{ ok: boolean; error?: string }>;
  onMetricsChange?: (metrics: InternalSaveMetrics) => void;
}

export interface InternalSaveEngine<T> {
  /** Programa un guardado interno rápido coalescido (write-behind). */
  scheduleLocalSave: (getPayload: () => T | null) => void;
  /** Fuerza el volcado inmediato al almacenamiento interno (para Ctrl+S / botón Guardar / cambio de pestaña). */
  flushLocalNow: (
    getPayload?: () => T | null
  ) => Promise<{ ok: boolean; contentKey: string | null; skipped?: boolean; error?: string }>;
  /** Encola una tarea remota (nube / Drive) en segundo plano coalesciendo llamadas repetidas. */
  enqueueRemoteSync: (task: () => Promise<void>) => Promise<void>;
  /** Establece la huella base actual (por ejemplo tras hidratar o resolver un conflicto). */
  setBaselineKey: (contentKey: string | null) => void;
  /** Lee las métricas actuales del motor interno. */
  getMetrics: () => InternalSaveMetrics;
  /** Cancela temporizadores pendientes al desmontar. */
  dispose: () => void;
}

export function createInternalSaveEngine<T>(
  options: InternalSaveEngineOptions<T>
): InternalSaveEngine<T> {
  const debounceMs = Math.max(40, options.debounceMs ?? 350);

  let timer: ReturnType<typeof setTimeout> | null = null;
  let latestGetter: (() => T | null) | null = null;
  let localInFlight: Promise<{
    ok: boolean;
    contentKey: string | null;
    skipped?: boolean;
    error?: string;
  }> | null = null;
  let trailingRequested = false;

  let remoteInFlight: Promise<void> | null = null;
  let pendingRemoteTask: (() => Promise<void>) | null = null;

  let metrics: InternalSaveMetrics = {
    phase: 'idle',
    lastInternalSaveAt: null,
    lastDurationMs: 0,
    fastSavesCount: 0,
    pendingRemoteSync: false,
    lastContentKey: null,
    errorMessage: null,
  };

  const emit = (patch: Partial<InternalSaveMetrics>) => {
    metrics = { ...metrics, ...patch };
    options.onMetricsChange?.(metrics);
  };

  const clearTimer = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const executeLocalWrite = async (): Promise<{
    ok: boolean;
    contentKey: string | null;
    skipped?: boolean;
    error?: string;
  }> => {
    const getter = latestGetter;
    latestGetter = null;
    if (!getter) {
      return { ok: true, contentKey: metrics.lastContentKey, skipped: true };
    }

    const payload = getter();
    if (!payload) {
      return { ok: true, contentKey: metrics.lastContentKey, skipped: true };
    }

    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const contentKey = options.computeKey(payload);

    if (metrics.lastContentKey && contentKey === metrics.lastContentKey) {
      if (metrics.phase === 'buffering') {
        emit({ phase: metrics.pendingRemoteSync ? 'syncing_remote' : 'saved_internal' });
      }
      return { ok: true, contentKey, skipped: true };
    }

    emit({ phase: 'saving_internal', errorMessage: null });
    try {
      const res = await options.persistLocal(payload, contentKey);
      const elapsed = Math.max(
        1,
        Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0)
      );

      if (!res.ok) {
        emit({
          phase: 'error',
          errorMessage: res.error || 'Error en guardado interno',
          lastDurationMs: elapsed,
        });
        return { ok: false, contentKey, error: res.error };
      }

      emit({
        phase: metrics.pendingRemoteSync ? 'syncing_remote' : 'saved_internal',
        lastInternalSaveAt: new Date().toISOString(),
        lastDurationMs: elapsed,
        fastSavesCount: metrics.fastSavesCount + 1,
        lastContentKey: contentKey,
        errorMessage: null,
      });
      return { ok: true, contentKey };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Fallo inesperado en motor de guardado';
      emit({ phase: 'error', errorMessage: msg });
      return { ok: false, contentKey, error: msg };
    }
  };

  const drainLocalLoop = async (): Promise<{
    ok: boolean;
    contentKey: string | null;
    skipped?: boolean;
    error?: string;
  }> => {
    if (localInFlight) {
      trailingRequested = true;
      await localInFlight;
      if (!latestGetter) {
        return { ok: true, contentKey: metrics.lastContentKey };
      }
    }

    const run = async () => {
      let result = await executeLocalWrite();
      while (trailingRequested && latestGetter) {
        trailingRequested = false;
        result = await executeLocalWrite();
      }
      trailingRequested = false;
      return result;
    };

    localInFlight = run();
    try {
      return await localInFlight;
    } finally {
      localInFlight = null;
    }
  };

  const scheduleLocalSave = (getPayload: () => T | null) => {
    latestGetter = getPayload;
    clearTimer();
    if (metrics.phase !== 'syncing_remote' && metrics.phase !== 'saving_internal') {
      emit({ phase: 'buffering' });
    }
    timer = setTimeout(() => {
      timer = null;
      void drainLocalLoop();
    }, debounceMs);
  };

  const flushLocalNow = async (getPayload?: () => T | null) => {
    clearTimer();
    if (getPayload) {
      latestGetter = getPayload;
    }
    return drainLocalLoop();
  };

  const enqueueRemoteSync = async (task: () => Promise<void>): Promise<void> => {
    pendingRemoteTask = task;
    emit({ pendingRemoteSync: true, phase: 'syncing_remote' });

    if (remoteInFlight) {
      return remoteInFlight;
    }

    const drainRemote = async () => {
      while (pendingRemoteTask) {
        const current = pendingRemoteTask;
        pendingRemoteTask = null;
        try {
          await current();
        } catch {
          // Los errores remotos individuales ya son gestionados por el llamador sin tumbar la cola
        }
      }
      emit({
        pendingRemoteSync: false,
        phase: metrics.errorMessage ? 'error' : 'saved_internal',
      });
    };

    remoteInFlight = drainRemote();
    try {
      await remoteInFlight;
    } finally {
      remoteInFlight = null;
    }
  };

  const setBaselineKey = (contentKey: string | null) => {
    clearTimer();
    latestGetter = null;
    trailingRequested = false;
    emit({
      lastContentKey: contentKey,
      phase: contentKey ? 'saved_internal' : 'idle',
      errorMessage: null,
    });
  };

  const dispose = () => {
    clearTimer();
    latestGetter = null;
    pendingRemoteTask = null;
  };

  return {
    scheduleLocalSave,
    flushLocalNow,
    enqueueRemoteSync,
    setBaselineKey,
    getMetrics: () => metrics,
    dispose,
  };
}
