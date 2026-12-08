import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Loader2,
  Lock,
  LogIn,
  RotateCcw,
  Send,
  Settings,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import { DIAS } from '../constants/catalogs';
import type {
  Categoria,
  DiaNombre,
  FechaDiaInfo,
  PeriodoId,
  SchedulesByDate,
} from '../types/sop';
import {
  buildAgendaAiPayload,
  clampHorizonAmount,
  resolveAgendaHorizon,
  type AgendaAiChatMessage,
  type AgendaAiSlot,
  type AgendaAiSopContext,
  type AgendaHorizonConfig,
  type AgendaHorizonUnit,
  type ResolvedAgendaHorizon,
} from '../utils/agendaAi';
import {
  AI_ADMIN_EMAIL,
  checkAiAccountPermission,
  type AiPermissionResult,
} from '../utils/aiPermissions';
import type { CloudUser } from '../utils/cloudSync';
import {
  isGeminiConfigReady,
  sendGeminiChatRequest,
  type GeminiSessionConfig,
} from '../utils/geminiClient';
import type { AiSettingsInitialTab } from './AiSettingsModal';

interface AgendaAiModalProps {
  selectedDia: DiaNombre;
  selectedPeriodo: PeriodoId;
  aniosDelPeriodoActivo: string[];
  weekLabel: string;
  fechasSemanaActiva: Record<DiaNombre, FechaDiaInfo>;
  categorias: Record<string, Categoria>;
  currentHoursByCat: Record<string, number>;
  schedulesByDate: SchedulesByDate;
  contextoSop: AgendaAiSopContext;
  cloudUser: CloudUser | null;
  permission: AiPermissionResult;
  permissionLoading: boolean;
  geminiConfig: GeminiSessionConfig;
  onOpenAiSettings: (tab?: AiSettingsInitialTab) => void;
  onOpenAuthGate: () => void;
  onApplySlots: (slots: AgendaAiSlot[], horizon: ResolvedAgendaHorizon, onlyEmpty: boolean) => void;
  onClose: () => void;
}

function buildInitialGreeting(params: {
  selectedDia: DiaNombre;
  dayShortLabel: string;
  freeHoursDay: number;
  contextoSop: AgendaAiSopContext;
}): AgendaAiChatMessage {
  const { selectedDia, dayShortLabel, freeHoursDay, contextoSop } = params;
  const highlights: string[] = [];
  if (contextoSop.proyecto) highlights.push(`tu proyecto activo "${contextoSop.proyecto}"`);
  if (contextoSop.objetivoSemana) highlights.push(`tu objetivo semanal ("${contextoSop.objetivoSemana}")`);
  if (contextoSop.tareasPendientes && contextoSop.tareasPendientes.length > 0) {
    highlights.push(`${contextoSop.tareasPendientes.length} tareas pendientes`);
  }
  if (contextoSop.rangosActivos && contextoSop.rangosActivos.length > 0) {
    highlights.push(`${contextoSop.rangosActivos.length} rangos/sprints activos`);
  }

  const contextLine =
    highlights.length > 0
      ? `Ya tengo en cuenta ${highlights.join(', ')} y veo ${freeHoursDay}h libres en ${selectedDia} (${dayShortLabel}).`
      : `Veo ${freeHoursDay}h libres en ${selectedDia} (${dayShortLabel}).`;

  return {
    id: 'greeting',
    role: 'assistant',
    content: `Hola, soy tu copiloto conversacional de S.O.P. V6.\n\n${contextLine}\n\nCuéntame en qué estás trabajando hoy (tus horarios fijos, nivel de energía o prioridades) y armamos tu agenda juntos paso a paso.`,
    preguntasRapidas: [
      'Te cuento en qué proyecto estoy trabajando hoy',
      'Quiero organizar mi jornada laboral, estudio y descanso',
      'Propón ya un borrador equilibrado para mis horas libres',
    ],
  };
}

export function AgendaAiModal({
  selectedDia,
  selectedPeriodo,
  aniosDelPeriodoActivo,
  weekLabel,
  fechasSemanaActiva,
  categorias,
  currentHoursByCat,
  schedulesByDate,
  contextoSop,
  cloudUser,
  permission,
  permissionLoading,
  geminiConfig,
  onOpenAiSettings,
  onOpenAuthGate,
  onApplySlots,
  onClose,
}: AgendaAiModalProps) {
  const [horizonCfg, setHorizonCfg] = useState<AgendaHorizonConfig>({ unit: 'days', amount: 1 });
  const [onlyEmpty, setOnlyEmpty] = useState(true);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastForceProposal, setLastForceProposal] = useState(false);

  const activeDayInfo = fechasSemanaActiva[selectedDia];

  const resolvedHorizon = useMemo(
    () =>
      resolveAgendaHorizon({
        horizon: horizonCfg,
        startIso: activeDayInfo.isoDate,
        selectedPeriodo,
        aniosDelPeriodoActivo,
      }),
    [horizonCfg, activeDayInfo.isoDate, selectedPeriodo, aniosDelPeriodoActivo]
  );

  const periodYearRange = useMemo(() => {
    const nums = aniosDelPeriodoActivo.map(Number).filter((y) => Number.isFinite(y));
    if (nums.length === 0) return '4 años';
    return `${Math.min(...nums)}–${Math.max(...nums)}`;
  }, [aniosDelPeriodoActivo]);

  const freeHoursInScope = useMemo(() => {
    let count = 0;
    for (const { isoDate } of resolvedHorizon.templateDays) {
      const sched = schedulesByDate[isoDate];
      for (let h = 0; h < 24; h++) {
        const cell = sched?.[h];
        if (!cell || !cell.categoria || cell.categoria === 'Sin Asignar') count++;
      }
    }
    return count;
  }, [resolvedHorizon.templateDays, schedulesByDate]);

  const initialFreeDay = useMemo(() => {
    const iso = activeDayInfo.isoDate;
    const sched = schedulesByDate[iso];
    let c = 0;
    for (let h = 0; h < 24; h++) {
      const cell = sched?.[h];
      if (!cell || !cell.categoria || cell.categoria === 'Sin Asignar') c++;
    }
    return c;
  }, [activeDayInfo.isoDate, schedulesByDate]);

  // Arreglo en memoria con el historial de mensajes (se mapea a roles "user" y "model" para Gemini)
  const [messages, setMessages] = useState<AgendaAiChatMessage[]>(() => [
    buildInitialGreeting({
      selectedDia,
      dayShortLabel: activeDayInfo.etiquetaCorta,
      freeHoursDay: initialFreeDay,
      contextoSop,
    }),
  ]);

  const [selectedByMsg, setSelectedByMsg] = useState<Record<string, Set<string>>>({});
  const [collapsedByMsg, setCollapsedByMsg] = useState<Record<string, boolean>>({});

  const abortRef = useRef<AbortController | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const configReady = isGeminiConfigReady(geminiConfig);
  const canChat = !permissionLoading && permission.allowed && configReady;

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, busy]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        abortRef.current?.abort();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      abortRef.current?.abort();
    };
  }, [onClose]);

  const hasUserMessages = messages.some((m) => m.role === 'user');
  const latestProposalMsg = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].bloques && messages[i].bloques!.length > 0) return messages[i];
    }
    return null;
  }, [messages]);

  const runHistoryRequest = async (history: AgendaAiChatMessage[], forceProposal: boolean) => {
    setError(null);
    setBusy(true);
    setLastForceProposal(forceProposal);

    // Revalidación en tiempo real de permiso antes de llamar a Gemini
    const freshPermission = await checkAiAccountPermission(cloudUser);
    if (!freshPermission.allowed) {
      setBusy(false);
      setError(
        freshPermission.reason === 'not_signed_in'
          ? 'Debes iniciar sesión con una cuenta de Google autorizada para usar la IA.'
          : 'Tu cuenta no cuenta con permiso activo para usar el asistente de IA.'
      );
      return;
    }

    if (!isGeminiConfigReady(geminiConfig)) {
      setBusy(false);
      setError('Configura tu API Key (Modo Directo) o URL de Proxy en Configuración IA.');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const payload = buildAgendaAiPayload({
      messages: history.map((m) => ({ role: m.role, content: m.content })),
      scope: resolvedHorizon.totalDays === 1 ? 'day' : 'week',
      horizon: resolvedHorizon,
      onlyEmpty,
      forceProposal,
      selectedDia,
      weekLabel,
      fechasSemanaActiva,
      categorias,
      currentHoursByCat,
      schedulesByDate,
      contextoSop,
    });

    const res = await sendGeminiChatRequest({
      config: geminiConfig,
      payload,
      signal: controller.signal,
    });
    if (controller.signal.aborted) return;

    setBusy(false);
    if (!res.ok) {
      setError(res.error || 'No se pudo obtener respuesta de Google Gemini.');
      return;
    }

    const bloques = res.bloques ?? [];
    const assistantId = `a_${Date.now()}`;
    const assistantMsg: AgendaAiChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: res.mensaje || res.resumen || 'Listo, revisa la propuesta.',
      preguntasRapidas: res.preguntasRapidas,
      bloques,
      listoParaAplicar: res.listoParaAplicar,
    };

    setMessages((prev) => [...prev, assistantMsg]);
    if (bloques.length > 0) {
      setSelectedByMsg((prev) => ({
        ...prev,
        [assistantId]: new Set(bloques.map((b) => `${b.dia}|${b.hora}`)),
      }));
    }
    setTimeout(() => inputRef.current?.focus(), 60);
  };

  const sendMessage = async (textOverride?: string, forceProposal = false) => {
    if (busy || !canChat) return;
    const trimmed = (textOverride ?? input).trim();
    if (!forceProposal && trimmed.length < 2) return;

    const userText =
      trimmed ||
      `Con todo lo que hemos conversado, propón ya los bloques concretos para ${resolvedHorizon.label}.`;

    const userMsg: AgendaAiChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: userText,
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    if (!textOverride) setInput('');
    await runHistoryRequest(nextHistory, forceProposal);
  };

  const handleResetChat = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setBusy(false);
    setError(null);
    setInput('');
    setSelectedByMsg({});
    setCollapsedByMsg({});
    setMessages([
      buildInitialGreeting({
        selectedDia,
        dayShortLabel: activeDayInfo.etiquetaCorta,
        freeHoursDay: initialFreeDay,
        contextoSop,
      }),
    ]);
  };

  const toggleSlotSelection = (msgId: string, slotKey: string) => {
    setSelectedByMsg((prev) => {
      const current = new Set(prev[msgId] ?? []);
      if (current.has(slotKey)) current.delete(slotKey);
      else current.add(slotKey);
      return { ...prev, [msgId]: current };
    });
  };

  const setAllSlotsSelection = (msgId: string, slots: AgendaAiSlot[], selectAll: boolean) => {
    setSelectedByMsg((prev) => ({
      ...prev,
      [msgId]: selectAll ? new Set(slots.map((s) => `${s.dia}|${s.hora}`)) : new Set(),
    }));
  };

  const renderProposalBlock = (msg: AgendaAiChatMessage) => {
    const slots = msg.bloques ?? [];
    if (slots.length === 0) return null;

    const selectedSet = selectedByMsg[msg.id] ?? new Set<string>();
    const collapsed = Boolean(collapsedByMsg[msg.id]);

    const byDay = new Map<DiaNombre, AgendaAiSlot[]>();
    for (const s of slots) {
      const list = byDay.get(s.dia) ?? [];
      list.push(s);
      byDay.set(s.dia, list);
    }
    const groups = DIAS.filter((d) => byDay.has(d)).map((d) => ({
      dia: d,
      info: fechasSemanaActiva[d],
      slots: byDay.get(d)!,
    }));

    return (
      <div className="mt-3 bg-white border border-indigo-200 rounded-xl overflow-hidden shadow-xs">
        <div className="bg-indigo-50/90 px-3 py-2 flex flex-wrap items-center justify-between gap-2 border-b border-indigo-100">
          <button
            type="button"
            onClick={() => setCollapsedByMsg((prev) => ({ ...prev, [msg.id]: !collapsed }))}
            className="text-xs font-bold text-indigo-950 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Calendar className="w-3.5 h-3.5 text-indigo-600" aria-hidden="true" />
            <span>
              Propuesta de agenda ({selectedSet.size}/{slots.length} bloques)
            </span>
            {collapsed ? (
              <ChevronDown className="w-3.5 h-3.5 text-indigo-600" aria-hidden="true" />
            ) : (
              <ChevronUp className="w-3.5 h-3.5 text-indigo-600" aria-hidden="true" />
            )}
          </button>
          <div className="flex items-center gap-2 text-[11px]">
            <button
              type="button"
              onClick={() => setAllSlotsSelection(msg.id, slots, true)}
              className="text-indigo-700 hover:underline font-semibold cursor-pointer"
            >
              Todos
            </button>
            <span className="text-indigo-200">|</span>
            <button
              type="button"
              onClick={() => setAllSlotsSelection(msg.id, slots, false)}
              className="text-slate-600 hover:underline font-semibold cursor-pointer"
            >
              Ninguno
            </button>
          </div>
        </div>

        {!collapsed && (
          <div className="max-h-60 overflow-y-auto divide-y divide-slate-100">
            {groups.map((group) => (
              <div key={group.dia}>
                <div className="bg-slate-50 px-3 py-1.5 text-[11px] font-bold text-slate-700 flex items-center justify-between">
                  <span>
                    {group.dia} · {group.info.etiquetaCorta}
                  </span>
                  <span className="font-mono-num text-slate-500">{group.slots.length}h</span>
                </div>
                <div className="divide-y divide-slate-100">
                  {group.slots.map((slot) => {
                    const key = `${slot.dia}|${slot.hora}`;
                    const checked = selectedSet.has(key);
                    const catCfg = categorias[slot.categoria];
                    return (
                      <label
                        key={key}
                        className={`flex items-center gap-2.5 px-3 py-1.5 text-xs cursor-pointer transition-colors ${
                          checked ? 'bg-white hover:bg-slate-50' : 'bg-slate-50/70 opacity-55'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSlotSelection(msg.id, key)}
                          className="rounded border-slate-300 shrink-0"
                        />
                        <span className="font-mono-num font-bold text-slate-700 w-11 shrink-0">
                          {String(slot.hora).padStart(2, '0')}:00
                        </span>
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: catCfg?.color || '#4f46e5' }}
                          aria-hidden="true"
                        />
                        <span className="font-semibold text-slate-800 shrink-0 max-w-[125px] truncate">
                          {slot.categoria}
                        </span>
                        <span className="text-slate-600 truncate flex-1">{slot.actividad}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="bg-slate-50 px-3 py-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-slate-500">
            {resolvedHorizon.isMultiWeekReplication
              ? `Se replicará en ${resolvedHorizon.totalDays} días (${resolvedHorizon.startIso} → ${resolvedHorizon.endIso}).`
              : '¿Quieres mover algo? Escríbelo abajo antes de aplicar.'}
          </span>
          <button
            type="button"
            disabled={selectedSet.size === 0}
            onClick={() => {
              const chosen = slots.filter((s) => selectedSet.has(`${s.dia}|${s.hora}`));
              if (chosen.length > 0) onApplySlots(chosen, resolvedHorizon, onlyEmpty);
            }}
            className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs px-3.5 py-1.5 rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-xs"
          >
            <Check className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {resolvedHorizon.isMultiWeekReplication
                ? `Aplicar (${selectedSet.size} bloques/sem) a ${resolvedHorizon.totalDays} días`
                : `Aplicar ${selectedSet.size} bloques (${resolvedHorizon.shortLabel})`}
            </span>
          </button>
        </div>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-2.5 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="agenda-ai-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          abortRef.current?.abort();
          onClose();
        }
      }}
    >
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl h-[88vh] max-h-[760px] flex flex-col overflow-hidden">
        {/* Encabezado oscuro coherente con S.O.P. V6 */}
        <div className="bg-slate-900 text-white px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 text-white" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="agenda-ai-title" className="text-sm font-bold text-white truncate">
                Copiloto IA de Agenda · S.O.P. V6
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                {configReady
                  ? `${geminiConfig.model} · ${geminiConfig.mode === 'proxy' ? 'Modo Proxy' : 'Modo Directo (sesión)'}`
                  : 'Conversa sobre lo que estás haciendo para diseñar tu horario'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onOpenAiSettings('conexion')}
              title="Configuración IA (Modo Proxy / Directo, modelo y permisos)"
              className="text-xs font-semibold text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1 cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Configuración IA</span>
            </button>
            <button
              type="button"
              onClick={handleResetChat}
              title="Limpiar historial del chat"
              className="text-xs font-semibold text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Limpiar</span>
            </button>
            <button
              type="button"
              aria-label="Cerrar asistente de IA"
              onClick={() => {
                abortRef.current?.abort();
                onClose();
              }}
              className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Barra compacta de alcance y contexto S.O.P. */}
        <div className="bg-slate-50 border-b border-slate-200 px-4 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            {horizonCfg.unit !== 'period' && (
              <input
                type="number"
                min={1}
                max={
                  horizonCfg.unit === 'days'
                    ? 365
                    : horizonCfg.unit === 'weeks'
                      ? 52
                      : horizonCfg.unit === 'months'
                        ? 48
                        : 4
                }
                disabled={busy}
                aria-label="Cantidad de tiempo hacia adelante"
                value={horizonCfg.amount}
                onChange={(e) => {
                  const nextVal = clampHorizonAmount(horizonCfg.unit, Number(e.target.value));
                  setHorizonCfg((prev) => ({ ...prev, amount: nextVal }));
                }}
                className="w-16 px-2 py-1 rounded-lg bg-white border border-slate-300 text-slate-800 font-mono-num font-bold text-center focus:outline-none focus:border-indigo-500 disabled:opacity-60"
              />
            )}
            <select
              disabled={busy}
              aria-label="Alcance temporal para rellenar agenda"
              value={horizonCfg.unit}
              onChange={(e) => {
                const nextUnit = e.target.value as AgendaHorizonUnit;
                setHorizonCfg((prev) => ({
                  unit: nextUnit,
                  amount: clampHorizonAmount(nextUnit, nextUnit === 'period' ? 1 : prev.amount),
                }));
              }}
              className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white font-semibold border border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-300 cursor-pointer disabled:opacity-60"
            >
              <option value="days" className="bg-white text-slate-900">
                {horizonCfg.amount === 1 ? `Día (${selectedDia})` : 'Días hacia adelante'}
              </option>
              <option value="weeks" className="bg-white text-slate-900">
                {horizonCfg.amount === 1 ? 'Semana hacia adelante' : 'Semanas hacia adelante'}
              </option>
              <option value="months" className="bg-white text-slate-900">
                {horizonCfg.amount === 1 ? 'Mes hacia adelante' : 'Meses hacia adelante'}
              </option>
              <option value="years" className="bg-white text-slate-900">
                {horizonCfg.amount === 1 ? 'Año hacia adelante' : 'Años hacia adelante'}
              </option>
              <option value="period" className="bg-white text-slate-900">
                Todo el Periodo {selectedPeriodo} ({periodYearRange})
              </option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={onlyEmpty}
                disabled={busy}
                onChange={(e) => setOnlyEmpty(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>Solo huecos vacíos</span>
            </label>
            <span
              className="text-[11px] font-mono-num text-slate-500"
              title={`${resolvedHorizon.startIso} → ${resolvedHorizon.endIso}`}
            >
              {resolvedHorizon.totalDays === 1
                ? `${freeHoursInScope}h libres`
                : `${resolvedHorizon.totalDays} días · ${resolvedHorizon.startIso} → ${resolvedHorizon.endIso}`}
            </span>
          </div>
        </div>

        {/* Área principal: Control de permisos -> Configuración -> Hilo conversacional */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-3.5 bg-white">
          {permissionLoading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-5 h-5 animate-spin text-indigo-600" aria-hidden="true" />
              <span>Verificando permiso de tu cuenta…</span>
            </div>
          ) : !permission.allowed ? (
            <div className="my-6 bg-slate-50 border border-slate-200 rounded-2xl p-5 space-y-3.5 text-center max-w-md mx-auto">
              <div className="w-11 h-11 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
                <Lock className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-slate-900">
                  {permission.reason === 'not_signed_in'
                    ? 'Acceso exclusivo para cuentas autorizadas'
                    : 'Tu cuenta aún no tiene permiso de IA'}
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {permission.reason === 'not_signed_in'
                    ? 'El asistente de IA solo funciona con cuentas de Google aprobadas por el administrador. Inicia sesión con una cuenta con permiso para continuar.'
                    : permission.reason === 'unverified_email'
                      ? `Tu correo (${permission.email}) necesita estar verificado en Google para validar tu permiso.`
                      : `La cuenta "${permission.email}" no está activa en la lista autorizada. Solicita permiso al administrador (${AI_ADMIN_EMAIL}).`}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAuthGate();
                  }}
                  className="bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs px-4 py-2 rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {permission.reason === 'not_signed_in'
                      ? 'Iniciar sesión con Google'
                      : 'Cambiar de cuenta'}
                  </span>
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Aviso si falta configurar API Key o Proxy en sessionStorage */}
              {!configReady && (
                <div className="bg-indigo-50 border border-indigo-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-0.5 flex-1 min-w-[200px]">
                    <div className="text-xs font-bold text-indigo-950">
                      Configura tu conexión con Google Gemini
                    </div>
                    <p className="text-[11px] text-indigo-800 leading-relaxed">
                      Elige <strong>Modo Proxy</strong> (URL externa) o <strong>Modo Directo</strong> (tu API Key en <code>sessionStorage</code>) para comenzar a chatear.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenAiSettings('conexion')}
                    className="bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs px-3.5 py-2 rounded-xl inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Settings className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Configuración IA</span>
                  </button>
                </div>
              )}

              {messages.map((msg, idx) => {
                const isUser = msg.role === 'user';
                const isLatestAssistant = !isUser && idx === messages.length - 1;
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[92%] sm:max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                        isUser
                          ? 'bg-indigo-600 text-white rounded-br-sm'
                          : 'bg-slate-50 border border-slate-200 text-slate-800 rounded-bl-sm w-full'
                      }`}
                    >
                      <p className="whitespace-pre-line">{msg.content}</p>
                      {!isUser && renderProposalBlock(msg)}
                    </div>

                    {isLatestAssistant &&
                      !busy &&
                      canChat &&
                      msg.preguntasRapidas &&
                      msg.preguntasRapidas.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mt-2 max-w-[95%]">
                          {msg.preguntasRapidas.map((chip, cIdx) => (
                            <button
                              key={cIdx}
                              type="button"
                              onClick={() => void sendMessage(chip)}
                              className="text-xs font-medium text-indigo-800 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-xl px-3 py-1.5 text-left transition-colors cursor-pointer"
                            >
                              {chip}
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
                    className="bg-slate-50 border border-slate-200 rounded-2xl rounded-bl-sm px-4 py-3 text-xs text-slate-600 flex items-center gap-2.5"
                  >
                    <Loader2 className="w-4 h-4 animate-spin text-indigo-600 shrink-0" aria-hidden="true" />
                    <span>Pensando...</span>
                    <button
                      type="button"
                      onClick={() => {
                        abortRef.current?.abort();
                        setBusy(false);
                      }}
                      className="ml-2 text-rose-600 hover:underline font-semibold cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              )}

              {error && !busy && (
                <div
                  role="alert"
                  className="bg-rose-50 border border-rose-200 text-rose-800 text-xs rounded-xl p-3 leading-relaxed flex flex-wrap items-center justify-between gap-2"
                >
                  <span className="flex-1 min-w-[200px]">{error}</span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onOpenAiSettings('conexion')}
                      className="bg-white border border-rose-200 hover:bg-rose-100 text-rose-800 font-semibold text-[11px] px-2.5 py-1 rounded-lg cursor-pointer"
                    >
                      Configuración IA
                    </button>
                    {hasUserMessages && (
                      <button
                        type="button"
                        onClick={() => void runHistoryRequest(messages, lastForceProposal)}
                        className="bg-rose-700 hover:bg-rose-600 text-white font-semibold text-[11px] px-2.5 py-1 rounded-lg cursor-pointer"
                      >
                        Reintentar
                      </button>
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          <div ref={scrollEndRef} />
        </div>

        {/* Compositor inferior */}
        <div className="bg-slate-50 border-t border-slate-200 px-4 sm:px-5 py-3 space-y-2 shrink-0">
          {canChat && hasUserMessages && !latestProposalMsg && !busy && (
            <div className="flex items-center justify-between gap-2 bg-indigo-50/80 border border-indigo-200/80 rounded-xl px-3 py-1.5">
              <span className="text-[11px] text-indigo-900">
                ¿Ya compartiste lo necesario? Puedo armar el borrador de horarios ahora.
              </span>
              <button
                type="button"
                onClick={() => void sendMessage(undefined, true)}
                className="text-[11px] font-bold bg-indigo-600 hover:bg-indigo-500 text-white px-2.5 py-1 rounded-lg inline-flex items-center gap-1 whitespace-nowrap cursor-pointer shrink-0"
              >
                <Wand2 className="w-3 h-3" aria-hidden="true" />
                <span>Proponer horarios ya</span>
              </button>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            className="flex items-end gap-2"
          >
            <textarea
              ref={inputRef}
              rows={2}
              maxLength={1500}
              disabled={busy || !canChat}
              aria-label="Escribe a tu copiloto de agenda"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void sendMessage();
                }
              }}
              placeholder={
                !permission.allowed
                  ? 'Inicia sesión con una cuenta autorizada para chatear con la IA…'
                  : !configReady
                    ? 'Abre Configuración IA (engranaje arriba) para conectar Gemini…'
                    : 'Cuéntame qué estás haciendo, qué compromisos fijos tienes o pide ajustes…'
              }
              className="flex-1 resize-none rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 disabled:bg-slate-100"
            />
            <button
              type="submit"
              disabled={busy || !canChat || input.trim().length < 2}
              aria-label="Enviar mensaje"
              className="bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs px-4 py-3 rounded-xl inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 shadow-xs"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
              <span className="hidden sm:inline">Enviar</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
