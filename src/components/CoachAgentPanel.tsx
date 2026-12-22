import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  Bot,
  CheckCircle2,
  Clock,
  Flame,
  Info,
  Loader2,
  RotateCcw,
  Send,
  ShieldAlert,
  Sparkles,
  Target,
  X,
} from 'lucide-react';
import { CARD, INP } from '../constants/catalogs';
import {
  checkCoachServerHealth,
  loadCoachChecksForDate,
  saveCoachChecksForDate,
  sendCoachAgentRequest,
  type CoachAgentMode,
  type CoachAlert,
  type CoachChatMessage,
  type CoachFollowUpStep,
  type CoachRecommendation,
  type CoachServerHealth,
  type CoachSnapshot,
  type CoachSuggestedView,
} from '../utils/coachAgent';

interface CoachAgentPanelProps {
  snapshot: CoachSnapshot;
  variant?: 'embedded' | 'modal';
  titleId?: string;
  onNavigateView?: (view: CoachSuggestedView) => void;
  onClose?: () => void;
}

const MISSIONS: Array<{
  mode: CoachAgentMode;
  label: string;
  subtitle: string;
  prompt: string;
  Icon: typeof Activity;
}> = [
  {
    mode: 'checkin',
    label: 'Seguimiento de hoy',
    subtitle: 'Diagnóstico integral + plan diario',
    prompt: 'Haz mi seguimiento diario completo de productividad y cumplimiento.',
    Icon: Activity,
  },
  {
    mode: 'auditoria_bloques',
    label: 'Auditar bloques',
    subtitle: 'Franjas de fricción y metas semanales',
    prompt: 'Audita mis bloques horarios y dime dónde pierdo cumplimiento esta semana.',
    Icon: Clock,
  },
  {
    mode: 'reflexion_diario',
    label: 'Cruzar Diario',
    subtitle: 'Conecta tus notas con tus métricas',
    prompt: 'Cruza mis notas recientes del Diario con mis métricas de cumplimiento.',
    Icon: BookOpen,
  },
  {
    mode: 'rescate_80',
    label: 'Plan rescate 80%',
    subtitle: 'Victorias rápidas hacia Zona Óptima',
    prompt: 'Dame un plan realista para llegar o sostenerme en la Zona Óptima del 80%.',
    Icon: Flame,
  },
];

function alertBadgeClasses(nivel: CoachAlert['nivel']): string {
  if (nivel === 'alta') {
    return 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800/80 text-rose-900 dark:text-rose-100';
  }
  if (nivel === 'media') {
    return 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800/80 text-amber-950 dark:text-amber-100';
  }
  return 'bg-sky-50 dark:bg-sky-950/40 border-sky-200 dark:border-sky-800/70 text-sky-950 dark:text-sky-100';
}

function alertIconColor(nivel: CoachAlert['nivel']): string {
  if (nivel === 'alta') return 'text-rose-600 dark:text-rose-400';
  if (nivel === 'media') return 'text-amber-600 dark:text-amber-400';
  return 'text-sky-600 dark:text-sky-400';
}

function viewButtonLabel(view: CoachSuggestedView): string {
  switch (view) {
    case 'agenda':
      return 'Ir a Agenda';
    case 'diario':
      return 'Abrir Diario';
    case 'tareas':
      return 'Ver Tareas';
    case 'botmatrix':
      return 'Abrir Bot Matrix';
  }
}

function statusPillInfo(estado: 'optimo' | 'atencion' | 'alerta') {
  if (estado === 'optimo') {
    return {
      label: 'Zona Óptima',
      cls: 'bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
    };
  }
  if (estado === 'alerta') {
    return {
      label: 'Atención Prioritaria',
      cls: 'bg-rose-100 dark:bg-rose-950/80 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800',
    };
  }
  return {
    label: 'En Ajuste',
    cls: 'bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800',
  };
}

export function CoachAgentPanel({
  snapshot,
  variant = 'embedded',
  titleId,
  onNavigateView,
  onClose,
}: CoachAgentPanelProps) {
  const generatedTitleId = useId();
  const headingId = titleId ?? generatedTitleId;
  const [health, setHealth] = useState<CoachServerHealth | null>(null);
  const [messages, setMessages] = useState<CoachChatMessage[]>([]);
  const [interactionId, setInteractionId] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkedSteps, setCheckedSteps] = useState<Record<string, boolean>>(() =>
    loadCoachChecksForDate(snapshot.fechaActivaIso)
  );

  const abortRef = useRef<AbortController | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    setCheckedSteps(loadCoachChecksForDate(snapshot.fechaActivaIso));
  }, [snapshot.fechaActivaIso]);

  useEffect(() => {
    const controller = new AbortController();
    void checkCoachServerHealth(controller.signal).then((res) => {
      if (!controller.signal.aborted) setHealth(res);
    });
    return () => {
      controller.abort();
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (messages.length > 0 || busy) {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages, busy]);

  const latestStructured = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].structured) return messages[i].structured!;
    }
    return null;
  }, [messages]);

  const toggleFollowUpStep = (stepId: string) => {
    setCheckedSteps((prev) => {
      const next = { ...prev, [stepId]: !prev[stepId] };
      saveCoachChecksForDate(snapshot.fechaActivaIso, next);
      return next;
    });
  };

  const runCoachTurn = async (mode: CoachAgentMode, userText: string) => {
    if (busy) return;
    const clean = userText.trim();
    if (!clean) return;

    setError(null);
    setBusy(true);

    const userMsg: CoachChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: clean,
      mode,
      createdAt: new Date().toISOString(),
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const res = await sendCoachAgentRequest({
      mode,
      messages: nextHistory.map((m) => ({ role: m.role, content: m.content })),
      previousInteractionId: interactionId,
      snapshot,
      signal: controller.signal,
    });

    if (controller.signal.aborted) return;
    setBusy(false);

    if (!res.ok || !res.resumenEjecutivo) {
      setError(res.error || 'No se pudo obtener respuesta del Agente Coach.');
      return;
    }

    if (res.interactionId) {
      setInteractionId(res.interactionId);
    }

    const structured = {
      resumenEjecutivo: res.resumenEjecutivo,
      estadoGeneral: res.estadoGeneral ?? 'atencion',
      puntuacionEnfoque: res.puntuacionEnfoque ?? snapshot.cumplimiento.pctGlobalSemana,
      alertas: res.alertas ?? [],
      recomendaciones: res.recomendaciones ?? [],
      planSeguimientoHoy: res.planSeguimientoHoy ?? [],
      preguntasSeguimiento: res.preguntasSeguimiento ?? [],
      interactionId: res.interactionId,
    };

    const assistantMsg: CoachChatMessage = {
      id: `a_${Date.now()}`,
      role: 'assistant',
      content: structured.resumenEjecutivo,
      mode,
      createdAt: new Date().toISOString(),
      structured,
    };

    setMessages((prev) => [...prev, assistantMsg]);
    setTimeout(() => inputRef.current?.focus(), 60);
  };

  const handleSendInput = () => {
    const trimmed = input.trim();
    if (!trimmed || busy) return;
    setInput('');
    void runCoachTurn('chat', trimmed);
  };

  const handleReset = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setBusy(false);
    setError(null);
    setMessages([]);
    setInteractionId(null);
    setInput('');
  };

  const comp = snapshot.cumplimiento;
  const weakestBlock = useMemo(() => {
    const withLoad = snapshot.bloquesRendimiento.filter((b) => b.asignadas > 0);
    if (withLoad.length === 0) return null;
    return [...withLoad].sort((a, b) => a.pct - b.pct || b.pendientes - a.pendientes)[0];
  }, [snapshot.bloquesRendimiento]);

  const activeAlerts: CoachAlert[] = latestStructured?.alertas.length
    ? latestStructured.alertas
    : snapshot.alertasLocales;

  const isModal = variant === 'modal';

  return (
    <div
      className={
        isModal
          ? 'bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl w-full max-w-4xl h-[90vh] max-h-[820px] flex flex-col overflow-hidden'
          : 'space-y-4 animate-fade-in'
      }
    >
      {/* Encabezado principal del Agente Coach */}
      <div
        className={
          isModal
            ? 'bg-slate-900 text-white px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 shrink-0'
            : 'bg-slate-900 dark:bg-slate-950 text-white rounded-2xl border border-slate-800 px-4 sm:px-5 py-4 flex flex-wrap items-center justify-between gap-3 shadow-sm'
        }
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500 to-indigo-600 flex items-center justify-center shrink-0 shadow-sm">
            <Bot className="w-5 h-5 text-white" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id={headingId}
                className="text-sm sm:text-base font-bold text-white truncate"
              >
                Agente Coach de Productividad y Cumplimiento
              </h2>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                  health?.reachable && health?.aiConfigured
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
                    : health === null
                      ? 'bg-slate-700 text-slate-300 border-slate-600'
                      : 'bg-amber-500/20 text-amber-200 border-amber-400/40'
                }`}
              >
                {health === null
                  ? 'Verificando servidor…'
                  : health.reachable && health.aiConfigured
                    ? 'Gemini Backend Activo'
                    : health.reachable
                      ? 'Falta GEMINI_API_KEY'
                      : 'Modo Diagnóstico Local'}
              </span>
            </div>
            <p className="text-[11px] text-slate-300 truncate">
              {snapshot.diaActivo} ({snapshot.fechaActivaIso}) · {snapshot.weekLabel}
              {snapshot.proyecto ? ` · Proyecto: ${snapshot.proyecto}` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleReset}
              title="Reiniciar sesión de coaching"
              className="text-xs font-semibold text-slate-200 hover:text-white bg-slate-800 hover:bg-slate-700 px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1 cursor-pointer transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Nueva sesión</span>
            </button>
          )}
          {isModal && onClose && (
            <button
              type="button"
              aria-label="Cerrar Agente Coach"
              onClick={() => {
                abortRef.current?.abort();
                onClose();
              }}
              className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-slate-800 cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Cuerpo scrollable en modal o flujo normal en Bot Matrix */}
      <div
        className={
          isModal
            ? 'flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-4 bg-slate-50/60 dark:bg-slate-950/40'
            : 'space-y-4'
        }
      >
        {/* Aviso si el backend Express o la clave de IA no están listos */}
        {health && (!health.reachable || !health.aiConfigured) && (
          <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/80 rounded-xl p-3 text-xs text-amber-950 dark:text-amber-100 flex items-start gap-2.5">
            <AlertTriangle
              className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="space-y-0.5 leading-relaxed">
              <div className="font-bold">
                {!health.reachable
                  ? 'Servidor del Agente Coach no disponible en esta vista'
                  : 'Servicio de IA pendiente de activación'}
              </div>
              <p className="text-[11px] opacity-90">
                {!health.reachable
                  ? 'Tus alertas locales siguen activas en tiempo real. Abre la aplicación desde el servidor activo para conversar con el Agente Coach IA.'
                  : 'Verifica la clave configurada en Settings > Secrets para activar el coaching conversacional con Gemini.'}
              </p>
            </div>
          </div>
        )}

        {/* Telemetría instantánea (Pulso S.O.P.) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className={`${CARD} !p-3 space-y-1`}>
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              <span>Cumplimiento Global</span>
              <Target className="w-3.5 h-3.5 text-indigo-500" aria-hidden="true" />
            </div>
            <div className="flex items-baseline gap-2">
              <span
                className={`text-xl font-bold font-mono-num ${
                  comp.enZonaOptima80
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : comp.pctGlobalSemana >= 55
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {comp.pctGlobalSemana}%
              </span>
              <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                Meta ≥ 80%
              </span>
            </div>
          </div>

          <div className={`${CARD} !p-3 space-y-1`}>
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              <span>Bloques 24h</span>
              <Clock className="w-3.5 h-3.5 text-cyan-500" aria-hidden="true" />
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-xl font-bold font-mono-num text-slate-900 dark:text-slate-100">
                {comp.pct24hSemana}%
              </span>
              <span className="text-[10px] font-mono-num text-slate-500 dark:text-slate-400">
                {comp.totalHorasCumplidasSem}/{comp.totalHorasAsignadasSem}h
              </span>
            </div>
          </div>

          <div className={`${CARD} !p-3 space-y-1`}>
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              <span>Objetivos Franklin</span>
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-xl font-bold font-mono-num text-slate-900 dark:text-slate-100">
                {comp.pctObjetivosSemana}%
              </span>
              <span className="text-[10px] font-mono-num text-slate-500 dark:text-slate-400">
                {comp.totalObjCumplidosSem}/{comp.totalObjPosiblesSem}
              </span>
            </div>
          </div>

          <div className={`${CARD} !p-3 space-y-1`}>
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              <span>Diario y Fricción</span>
              <BookOpen className="w-3.5 h-3.5 text-violet-500" aria-hidden="true" />
            </div>
            <div className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
              {weakestBlock
                ? `${weakestBlock.nombre}: ${weakestBlock.pct}%`
                : 'Sin bloques cargados'}
            </div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
              {snapshot.notasDiarioRecientes.length} nota(s) recientes · {snapshot.tareasPendientes.length} pendientes
            </div>
          </div>
        </div>

        {/* Acciones rápidas del Coach (Misiones) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          {MISSIONS.map(({ mode, label, subtitle, prompt, Icon }) => (
            <button
              key={mode}
              type="button"
              disabled={busy}
              onClick={() => void runCoachTurn(mode, prompt)}
              className="text-left bg-white dark:bg-slate-900 hover:bg-indigo-50/70 dark:hover:bg-indigo-950/40 border border-slate-200 dark:border-slate-700 hover:border-indigo-300 dark:hover:border-indigo-700 rounded-xl p-3 transition-all cursor-pointer disabled:opacity-50 group"
            >
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-slate-100 group-hover:text-indigo-700 dark:group-hover:text-indigo-300">
                <Icon className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" aria-hidden="true" />
                <span>{label}</span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-snug">
                {subtitle}
              </p>
            </button>
          ))}
        </div>

        {/* Panel de Alertas (en vivo desde telemetría local o refinadas por el Coach IA) */}
        <div className={`${CARD} space-y-2.5`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              <span>
                {latestStructured ? 'Alertas priorizadas por el Agente Coach' : 'Radar instantáneo de alertas'}
              </span>
            </h3>
            {latestStructured && (
              <div className="flex items-center gap-2">
                <span
                  className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${
                    statusPillInfo(latestStructured.estadoGeneral).cls
                  }`}
                >
                  {statusPillInfo(latestStructured.estadoGeneral).label}
                </span>
                <span className="text-[11px] font-mono-num font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 px-2 py-0.5 rounded-full">
                  Enfoque {latestStructured.puntuacionEnfoque}/100
                </span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {activeAlerts.map((alerta, idx) => (
              <div
                key={`${alerta.area}-${idx}`}
                className={`rounded-xl border p-2.5 text-xs flex items-start gap-2 ${alertBadgeClasses(
                  alerta.nivel
                )}`}
              >
                {alerta.nivel === 'info' ? (
                  <Info
                    className={`w-4 h-4 shrink-0 mt-0.5 ${alertIconColor(alerta.nivel)}`}
                    aria-hidden="true"
                  />
                ) : (
                  <AlertTriangle
                    className={`w-4 h-4 shrink-0 mt-0.5 ${alertIconColor(alerta.nivel)}`}
                    aria-hidden="true"
                  />
                )}
                <div className="min-w-0 space-y-0.5">
                  <div className="font-bold leading-snug">{alerta.titulo}</div>
                  <p className="text-[11px] opacity-90 leading-relaxed">{alerta.detalle}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Seguimiento diario interactivo y Recomendaciones del último análisis IA */}
        {latestStructured &&
          (latestStructured.planSeguimientoHoy.length > 0 ||
            latestStructured.recomendaciones.length > 0) && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Plan de seguimiento de hoy */}
              {latestStructured.planSeguimientoHoy.length > 0 && (
                <div className={`${CARD} space-y-2.5`}>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                      <CheckCircle2
                        className="w-4 h-4 text-emerald-600 dark:text-emerald-400"
                        aria-hidden="true"
                      />
                      <span>Seguimiento de hoy ({snapshot.diaActivo})</span>
                    </h3>
                    <span className="text-[11px] font-mono-num font-semibold text-slate-500 dark:text-slate-400">
                      {
                        latestStructured.planSeguimientoHoy.filter((s) => checkedSteps[s.id])
                          .length
                      }
                      /{latestStructured.planSeguimientoHoy.length}
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {latestStructured.planSeguimientoHoy.map((step: CoachFollowUpStep) => {
                      const done = Boolean(checkedSteps[step.id]);
                      return (
                        <label
                          key={step.id}
                          className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                            done
                              ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/70'
                              : 'bg-slate-50/80 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-800'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={done}
                            onChange={() => toggleFollowUpStep(step.id)}
                            className="mt-0.5 rounded border-slate-300 shrink-0"
                          />
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <span
                              className={`block font-medium leading-snug ${
                                done
                                  ? 'line-through text-slate-500 dark:text-slate-400'
                                  : 'text-slate-800 dark:text-slate-100'
                              }`}
                            >
                              {step.texto}
                            </span>
                            {step.bloqueSugerido && (
                              <span className="inline-block text-[10px] font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 px-1.5 py-0.5 rounded">
                                Bloque: {step.bloqueSugerido}
                              </span>
                            )}
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Recomendaciones priorizadas */}
              {latestStructured.recomendaciones.length > 0 && (
                <div className={`${CARD} space-y-2.5`}>
                  <h3 className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                    <span>Recomendaciones priorizadas</span>
                  </h3>
                  <div className="space-y-2">
                    {latestStructured.recomendaciones.map((rec: CoachRecommendation, idx: number) => (
                      <div
                        key={idx}
                        className="bg-slate-50/80 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 space-y-1.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                            {rec.titulo}
                          </span>
                          <div className="flex items-center gap-1">
                            <span
                              className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                rec.impacto === 'alto'
                                  ? 'bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300'
                                  : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              Impacto {rec.impacto}
                            </span>
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                              {rec.horizonte}
                            </span>
                          </div>
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                          {rec.accion}
                        </p>
                        {rec.vistaSugerida && onNavigateView && (
                          <button
                            type="button"
                            onClick={() => onNavigateView(rec.vistaSugerida!)}
                            className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 hover:underline inline-flex items-center gap-1 cursor-pointer"
                          >
                            <span>{viewButtonLabel(rec.vistaSugerida)}</span>
                            <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

        {/* Hilo conversacional del Coach */}
        <div className={`${CARD} space-y-3`}>
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
              <Bot className="w-4 h-4 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
              <span>Sesión de Coaching</span>
            </h3>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Basado en tus métricas reales, bloques y Diario
            </span>
          </div>

          {messages.length === 0 && !busy ? (
            <div className="bg-slate-50 dark:bg-slate-800/50 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-4 text-xs text-slate-600 dark:text-slate-300 space-y-2">
              <p className="font-semibold text-slate-800 dark:text-slate-100">
                Elige una misión arriba o pregúntame directamente sobre tu semana.
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                Analizo tu cumplimiento 24h ({comp.pct24hSemana}%), tus objetivos Franklin ({comp.pctObjetivosSemana}%), el rendimiento de cada bloque horario, tus tareas pendientes y las notas recientes de tu Diario.
              </p>
            </div>
          ) : (
            <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
              {messages.map((msg, idx) => {
                const isUser = msg.role === 'user';
                const isLatestAssistant = !isUser && idx === messages.length - 1;
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[92%] sm:max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm leading-relaxed ${
                        isUser
                          ? 'bg-indigo-600 text-white rounded-br-sm'
                          : 'bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded-bl-sm'
                      }`}
                    >
                      <p className="whitespace-pre-line">{msg.content}</p>
                    </div>

                    {isLatestAssistant &&
                      !busy &&
                      msg.structured &&
                      msg.structured.preguntasSeguimiento.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mt-2">
                          {msg.structured.preguntasSeguimiento.map((q, qIdx) => (
                            <button
                              key={qIdx}
                              type="button"
                              onClick={() => void runCoachTurn('chat', q)}
                              className="text-[11px] font-medium text-indigo-800 dark:text-indigo-200 bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/70 border border-indigo-200 dark:border-indigo-800 rounded-xl px-2.5 py-1.5 text-left transition-colors cursor-pointer"
                            >
                              {q}
                            </button>
                          ))}
                        </div>
                      )}
                  </div>
                );
              })}

              {busy && (
                <div className="flex items-start">
                  <div
                    role="status"
                    aria-live="polite"
                    className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl rounded-bl-sm px-3.5 py-2.5 text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2"
                  >
                    <Loader2 className="w-4 h-4 animate-spin text-indigo-600 shrink-0" aria-hidden="true" />
                    <span>Analizando tus métricas, bloques y diario…</span>
                    <button
                      type="button"
                      onClick={() => {
                        abortRef.current?.abort();
                        setBusy(false);
                      }}
                      className="ml-2 text-rose-600 dark:text-rose-400 hover:underline font-semibold cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              )}

              <div ref={scrollEndRef} />
            </div>
          )}

          {error && !busy && (
            <div
              role="alert"
              className="bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs rounded-xl p-3 leading-relaxed"
            >
              {error}
            </div>
          )}

          {/* Compositor de preguntas */}
          <div className="flex items-end gap-2 pt-1">
            <textarea
              ref={inputRef}
              rows={2}
              disabled={busy}
              aria-label="Escribe una pregunta al Agente Coach"
              placeholder="Ej: ¿Por qué me cuesta cumplir el bloque de la tarde? o Hazme un seguimiento de mis hábitos..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSendInput();
                }
              }}
              className={`${INP} flex-1 resize-none text-xs sm:text-sm`}
            />
            <button
              type="button"
              disabled={busy || input.trim().length < 2}
              onClick={handleSendInput}
              className="bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs px-3.5 py-2.5 rounded-xl inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 transition-colors"
            >
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Enviar</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface CoachAgentModalProps {
  snapshot: CoachSnapshot;
  onNavigateView?: (view: CoachSuggestedView) => void;
  onClose: () => void;
}

export function CoachAgentModal({
  snapshot,
  onNavigateView,
  onClose,
}: CoachAgentModalProps) {
  const modalTitleId = useId();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-2.5 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={modalTitleId}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <CoachAgentPanel
        snapshot={snapshot}
        variant="modal"
        titleId={modalTitleId}
        onNavigateView={(view) => {
          onClose();
          onNavigateView?.(view);
        }}
        onClose={onClose}
      />
    </div>
  );
}
