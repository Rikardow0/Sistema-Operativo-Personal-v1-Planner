import { useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  BellRing,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  History,
  Laptop,
  Moon,
  Plus,
  Send,
  Smartphone,
  Sparkles,
  Trash2,
  Volume2,
  Vibrate,
  X,
} from 'lucide-react';
import { BTN, DIAS, INP, SEL } from '../constants/catalogs';
import type {
  DiaNombre,
  MainTab,
  NotificationScheduleKind,
  NotificationsConfig,
  ScheduledNotificationRule,
  SchedulesByDate,
  TaskItem,
} from '../types/sop';
import { formatIsoDate } from '../utils/dates';
import {
  buildIcsForNotificationRule,
  computeUpcomingNotifications,
  createNotificationRule,
  describeNotificationRule,
  type BrowserNotificationPermission,
  type NotificationHistoryItem,
  type SnoozedNotificationItem,
} from '../utils/notifications';
import { usePWAInstall } from '../utils/usePWAInstall';

interface NotificationCenterModalProps {
  config: NotificationsConfig;
  permission: BrowserNotificationPermission;
  schedulesByDate: SchedulesByDate;
  tasks: TaskItem[];
  compliancePct?: number;
  snoozedItems: SnoozedNotificationItem[];
  history: NotificationHistoryItem[];
  onUpdateConfig: (next: NotificationsConfig) => void;
  onRequestPermission: () => Promise<void>;
  onSendTestNotification: (rule?: ScheduledNotificationRule) => Promise<void>;
  onCancelSnooze: (id: string) => void;
  onClearHistory: () => void;
  onClose: () => void;
}

type ModalTab = 'reglas' | 'agenda' | 'proximas';

const TEMPLATE_CHIPS: Array<{ token: string; label: string }> = [
  { token: '{pendientes}', label: 'Tareas pendientes' },
  { token: '{siguiente_bloque}', label: 'Próximo bloque' },
  { token: '{cumplimiento}', label: '% Cumplimiento' },
  { token: '{hoy}', label: 'Fecha de hoy' },
];

const VIEW_LABELS: Record<MainTab, string> = {
  agenda: 'Agenda 24h',
  botmatrix: 'Bot Matrix / Tareas',
  diario: 'Diario',
  herramientas: 'Herramientas',
};

const EMPTY_DRAFT = (todayIso: string): Omit<ScheduledNotificationRule, 'id' | 'creadaEn'> => ({
  titulo: '',
  mensaje: '',
  tipoProgramacion: 'diaria',
  hora: '09:00',
  diasSemana: ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'],
  fechaIso: todayIso,
  intervaloMin: 60,
  desdeHora: '08:00',
  hastaHora: '20:00',
  minutosAntes: 0,
  sonido: true,
  vibrar: true,
  activa: true,
  vincularVista: 'agenda',
});

export function NotificationCenterModal({
  config,
  permission,
  schedulesByDate,
  tasks,
  compliancePct,
  snoozedItems,
  history,
  onUpdateConfig,
  onRequestPermission,
  onSendTestNotification,
  onCancelSnooze,
  onClearHistory,
  onClose,
}: NotificationCenterModalProps) {
  const todayIso = useMemo(() => formatIsoDate(new Date()), []);
  const [tab, setTab] = useState<ModalTab>('reglas');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [draft, setDraft] = useState<Omit<ScheduledNotificationRule, 'id' | 'creadaEn'>>(() =>
    EMPTY_DRAFT(todayIso)
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);

  const { isInstallable, isInstalled, isIOS, isAndroid, isEmbedded, install } = usePWAInstall();

  const upcoming = useMemo(
    () =>
      computeUpcomingNotifications({
        now: new Date(),
        config,
        schedulesByDate,
        tasks,
        snoozedItems,
        compliancePct,
        limit: 12,
      }),
    [config, schedulesByDate, tasks, snoozedItems, compliancePct]
  );

  const activeRulesCount = useMemo(
    () => config.rules.filter((r) => r.activa).length,
    [config.rules]
  );

  const openNewForm = () => {
    setEditingId(null);
    setDraft(EMPTY_DRAFT(todayIso));
    setFormError(null);
    setShowForm(true);
  };

  const openEditForm = (rule: ScheduledNotificationRule) => {
    setEditingId(rule.id);
    setDraft({
      titulo: rule.titulo,
      mensaje: rule.mensaje,
      tipoProgramacion: rule.tipoProgramacion,
      hora: rule.hora,
      diasSemana: rule.diasSemana?.length ? [...rule.diasSemana] : [...DIAS],
      fechaIso: rule.fechaIso || todayIso,
      intervaloMin: rule.intervaloMin || 60,
      desdeHora: rule.desdeHora || '08:00',
      hastaHora: rule.hastaHora || '20:00',
      minutosAntes: rule.minutosAntes || 0,
      sonido: rule.sonido,
      vibrar: rule.vibrar,
      activa: rule.activa,
      vincularVista: rule.vincularVista || 'agenda',
    });
    setFormError(null);
    setShowForm(true);
  };

  const toggleDraftDay = (day: DiaNombre) => {
    setDraft((prev) => {
      const exists = prev.diasSemana.includes(day);
      const next = exists
        ? prev.diasSemana.filter((d) => d !== day)
        : [...prev.diasSemana, day];
      return { ...prev, diasSemana: next };
    });
  };

  const handleSaveRule = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = draft.titulo.trim();
    if (!cleanTitle) {
      setFormError('Escribe un título para tu notificación programada.');
      return;
    }
    if (
      (draft.tipoProgramacion === 'semanal' || draft.tipoProgramacion === 'intervalo') &&
      draft.diasSemana.length === 0
    ) {
      setFormError('Selecciona al menos un día de la semana.');
      return;
    }
    if (draft.tipoProgramacion === 'fechaExacta' && !draft.fechaIso) {
      setFormError('Selecciona la fecha exacta en la que debe saltar la alerta.');
      return;
    }

    const built = createNotificationRule({
      ...draft,
      id: editingId || undefined,
      titulo: cleanTitle,
      tipoProgramacion: draft.tipoProgramacion,
    });

    const nextRules = editingId
      ? config.rules.map((r) => (r.id === editingId ? built : r))
      : [built, ...config.rules];

    onUpdateConfig({ ...config, enabled: true, rules: nextRules });
    setShowForm(false);
    setEditingId(null);
    setFormError(null);
  };

  const handleToggleRule = (id: string) => {
    onUpdateConfig({
      ...config,
      rules: config.rules.map((r) => (r.id === id ? { ...r, activa: !r.activa } : r)),
    });
  };

  const handleDeleteRule = (id: string) => {
    onUpdateConfig({
      ...config,
      rules: config.rules.filter((r) => r.id !== id),
    });
    if (editingId === id) {
      setShowForm(false);
      setEditingId(null);
    }
  };

  const handleDownloadIcs = (rule: ScheduledNotificationRule) => {
    const ics = buildIcsForNotificationRule(rule, new Date());
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeName = rule.titulo
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 40);
    a.download = `alerta_sop_${safeName || 'recordatorio'}.ics`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const triggerTest = async (rule?: ScheduledNotificationRule) => {
    const key = rule?.id || 'global';
    setTestingId(key);
    try {
      await onSendTestNotification(rule);
    } finally {
      setTestingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Centro de Notificaciones Programables"
        className="w-full max-w-3xl max-h-[92vh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden animate-zoom-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabecera */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50/80 dark:bg-slate-950/60">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                config.enabled && permission === 'granted'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {config.enabled ? (
                <BellRing className="w-4 h-4" aria-hidden="true" />
              ) : (
                <BellOff className="w-4 h-4" aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                Notificaciones Programables (PC y Celular)
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Llegan directo como notificación del dispositivo (sin ventanas emergentes dentro de la página)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onUpdateConfig({ ...config, enabled: !config.enabled })}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                config.enabled
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-950/60 dark:border-emerald-800 dark:text-emerald-300'
                  : 'bg-slate-100 border-slate-200 text-slate-600 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-400'
              }`}
            >
              {config.enabled ? 'Activas' : 'Pausadas'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar centro de notificaciones"
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Estado del dispositivo + activación PC / Celular */}
        <div className="px-4 sm:px-5 py-3 border-b border-slate-200 dark:border-slate-800 bg-indigo-50/50 dark:bg-indigo-950/25 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs min-w-0">
              {permission === 'granted' ? (
                <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  Permiso activo en este dispositivo
                </span>
              ) : permission === 'denied' ? (
                <span className="inline-flex items-center gap-1.5 font-semibold text-rose-700 dark:text-rose-300">
                  <BellOff className="w-4 h-4 shrink-0" aria-hidden="true" />
                  Bloqueadas en el navegador (habilítalas en el candado junto a la URL)
                </span>
              ) : permission === 'unsupported' ? (
                <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-300">
                  <Smartphone className="w-4 h-4 shrink-0" aria-hidden="true" />
                  {isIOS && !isInstalled
                    ? 'En iPhone/iPad: agrega la app a tu Pantalla de Inicio primero para recibir alertas del sistema'
                    : 'Abre la app en una pestaña propia del navegador o instálala como app para recibir alertas del dispositivo'}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 font-semibold text-indigo-800 dark:text-indigo-200">
                  <Bell className="w-4 h-4 shrink-0" aria-hidden="true" />
                  Autoriza este dispositivo para que salten avisos del sistema
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {permission === 'default' && (
                <button
                  type="button"
                  onClick={() => void onRequestPermission()}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <BellRing className="w-3.5 h-3.5" aria-hidden="true" />
                  Activar en este dispositivo
                </button>
              )}

              <button
                type="button"
                disabled={testingId === 'global'}
                onClick={() => void triggerTest()}
                className="bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 text-xs font-semibold px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Send className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                {testingId === 'global' ? 'Enviando…' : 'Probar ahora'}
              </button>

              {isInstallable && !isInstalled && (
                <button
                  type="button"
                  onClick={() => void install()}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  Instalar App
                </button>
              )}
            </div>
          </div>

          {/* Guía compacta PC + Celular */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-slate-600 dark:text-slate-300">
            <div className="flex items-start gap-2 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 px-2.5 py-2">
              <Laptop className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 mt-0.5 shrink-0" />
              <div>
                <strong className="text-slate-800 dark:text-slate-100">En tu PC:</strong>{' '}
                {isEmbedded
                  ? 'Abre la URL de tu app en una pestaña propia y pulsa "Activar en este dispositivo" para que salten en Windows/Mac.'
                  : 'Con el permiso activo (o instalada como app), las alertas saltan en Windows, macOS y Linux.'}
              </div>
            </div>
            <div className="flex items-start gap-2 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 px-2.5 py-2">
              <Smartphone className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
              <div>
                <strong className="text-slate-800 dark:text-slate-100">En tu Celular:</strong>{' '}
                {isIOS && !isInstalled
                  ? 'En Safari toca Compartir → Agregar a pantalla de inicio, ábrela desde ahí y pulsa Activar.'
                  : isAndroid && !isInstalled
                    ? 'Instala la app (menú ⋮ → Instalar app) y activa permisos. También puedes exportar .ics al calendario.'
                    : 'Abre la app en tu teléfono con tu misma cuenta Google e instálala en inicio; usa .ics si quieres alarmas con la app cerrada.'}
              </div>
            </div>
          </div>
        </div>

        {/* Pestañas */}
        <div className="px-4 sm:px-5 pt-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1.5 overflow-x-auto">
          {(
            [
              ['reglas', `Programar (${activeRulesCount}/${config.rules.length})`, Clock],
              ['agenda', 'Agenda 24h y Silencio', Moon],
              ['proximas', `Próximas (${upcoming.length})`, History],
            ] as Array<[ModalTab, string, typeof Clock]>
          ).map(([id, label, Icon]) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`px-3 py-2 text-xs font-semibold border-b-2 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                  active
                    ? 'border-indigo-600 text-indigo-700 dark:text-indigo-300'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                {label}
              </button>
            );
          })}
        </div>

        {/* Cuerpo */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {tab === 'reglas' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Alertas y recordatorios programados
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Programa avisos diarios, por días de la semana, en fecha exacta o cada X minutos.
                  </p>
                </div>
                {!showForm && (
                  <button
                    type="button"
                    onClick={openNewForm}
                    className={`${BTN} inline-flex items-center gap-1.5`}
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    Programar notificación
                  </button>
                )}
              </div>

              {showForm && (
                <form
                  onSubmit={handleSaveRule}
                  className="rounded-2xl border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/40 dark:bg-indigo-950/20 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-bold text-indigo-900 dark:text-indigo-200">
                      {editingId ? 'Editar notificación programada' : 'Nueva notificación programada'}
                    </h4>
                    <button
                      type="button"
                      onClick={() => {
                        setShowForm(false);
                        setEditingId(null);
                        setFormError(null);
                      }}
                      className="text-xs text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>

                  {formError && (
                    <div className="rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs text-rose-700 dark:text-rose-200">
                      {formError}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                      Título de la notificación
                      <input
                        type="text"
                        maxLength={110}
                        placeholder="Ej. Revisar tareas prioritarias"
                        value={draft.titulo}
                        onChange={(e) => setDraft((p) => ({ ...p, titulo: e.target.value }))}
                        className={`${INP} mt-1`}
                      />
                    </label>

                    <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                      Tipo de programación
                      <select
                        value={draft.tipoProgramacion}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            tipoProgramacion: e.target.value as NotificationScheduleKind,
                          }))
                        }
                        className={`${SEL} w-full mt-1`}
                      >
                        <option value="diaria">Todos los días (hora fija)</option>
                        <option value="semanal">Días específicos de la semana</option>
                        <option value="fechaExacta">Una sola vez (fecha y hora exacta)</option>
                        <option value="intervalo">Repetitiva (cada X minutos)</option>
                      </select>
                    </label>
                  </div>

                  {/* Controles específicos según tipo */}
                  {draft.tipoProgramacion === 'fechaExacta' && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                        Fecha
                        <input
                          type="date"
                          value={draft.fechaIso || todayIso}
                          onChange={(e) => setDraft((p) => ({ ...p, fechaIso: e.target.value }))}
                          className={`${INP} mt-1`}
                        />
                      </label>
                      <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                        Hora
                        <input
                          type="time"
                          value={draft.hora}
                          onChange={(e) => setDraft((p) => ({ ...p, hora: e.target.value }))}
                          className={`${INP} mt-1`}
                        />
                      </label>
                      <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                        Avisar antes
                        <select
                          value={draft.minutosAntes}
                          onChange={(e) =>
                            setDraft((p) => ({ ...p, minutosAntes: Number(e.target.value) }))
                          }
                          className={`${SEL} w-full mt-1`}
                        >
                          <option value={0}>A la hora exacta</option>
                          <option value={5}>5 minutos antes</option>
                          <option value={10}>10 minutos antes</option>
                          <option value={15}>15 minutos antes</option>
                          <option value={30}>30 minutos antes</option>
                          <option value={60}>1 hora antes</option>
                        </select>
                      </label>
                    </div>
                  )}

                  {(draft.tipoProgramacion === 'diaria' || draft.tipoProgramacion === 'semanal') && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                        Hora del aviso
                        <input
                          type="time"
                          value={draft.hora}
                          onChange={(e) => setDraft((p) => ({ ...p, hora: e.target.value }))}
                          className={`${INP} mt-1`}
                        />
                      </label>
                      <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                        Anticipación
                        <select
                          value={draft.minutosAntes}
                          onChange={(e) =>
                            setDraft((p) => ({ ...p, minutosAntes: Number(e.target.value) }))
                          }
                          className={`${SEL} w-full mt-1`}
                        >
                          <option value={0}>A la hora exacta</option>
                          <option value={5}>5 minutos antes</option>
                          <option value={10}>10 minutos antes</option>
                          <option value={15}>15 minutos antes</option>
                          <option value={30}>30 minutos antes</option>
                        </select>
                      </label>
                    </div>
                  )}

                  {draft.tipoProgramacion === 'intervalo' && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                        Repetir cada
                        <select
                          value={draft.intervaloMin || 60}
                          onChange={(e) =>
                            setDraft((p) => ({ ...p, intervaloMin: Number(e.target.value) }))
                          }
                          className={`${SEL} w-full mt-1`}
                        >
                          <option value={15}>15 minutos</option>
                          <option value={30}>30 minutos</option>
                          <option value={45}>45 minutos</option>
                          <option value={60}>1 hora (60 min)</option>
                          <option value={90}>1 hora y media (90 min)</option>
                          <option value={120}>2 horas (120 min)</option>
                          <option value={180}>3 horas (180 min)</option>
                        </select>
                      </label>
                      <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                        Desde las
                        <input
                          type="time"
                          value={draft.desdeHora || '08:00'}
                          onChange={(e) => setDraft((p) => ({ ...p, desdeHora: e.target.value }))}
                          className={`${INP} mt-1`}
                        />
                      </label>
                      <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                        Hasta las
                        <input
                          type="time"
                          value={draft.hastaHora || '20:00'}
                          onChange={(e) => setDraft((p) => ({ ...p, hastaHora: e.target.value }))}
                          className={`${INP} mt-1`}
                        />
                      </label>
                    </div>
                  )}

                  {(draft.tipoProgramacion === 'semanal' || draft.tipoProgramacion === 'intervalo') && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                          Días activos
                        </span>
                        <div className="flex items-center gap-2 text-[11px]">
                          <button
                            type="button"
                            onClick={() =>
                              setDraft((p) => ({
                                ...p,
                                diasSemana: ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'],
                              }))
                            }
                            className="text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                          >
                            Lun–Vie
                          </button>
                          <button
                            type="button"
                            onClick={() => setDraft((p) => ({ ...p, diasSemana: [...DIAS] }))}
                            className="text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                          >
                            Todos
                          </button>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {DIAS.map((dia) => {
                          const selected = draft.diasSemana.includes(dia);
                          return (
                            <button
                              key={dia}
                              type="button"
                              onClick={() => toggleDraftDay(dia)}
                              className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                                selected
                                  ? 'bg-indigo-600 border-indigo-600 text-white'
                                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-indigo-300'
                              }`}
                            >
                              {dia.slice(0, 3)}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Mensaje y variables dinámicas */}
                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                      Mensaje (opcional · puedes insertar datos en vivo de tu S.O.P.)
                      <textarea
                        rows={2}
                        maxLength={280}
                        placeholder="Ej. Siguiente bloque: {siguiente_bloque}. Tienes {pendientes} tareas pendientes."
                        value={draft.mensaje}
                        onChange={(e) => setDraft((p) => ({ ...p, mensaje: e.target.value }))}
                        className={`${INP} mt-1 resize-none`}
                      />
                    </label>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                        <Sparkles className="w-3 h-3 text-indigo-500" />
                        Insertar variable:
                      </span>
                      {TEMPLATE_CHIPS.map((chip) => (
                        <button
                          key={chip.token}
                          type="button"
                          onClick={() =>
                            setDraft((p) => ({
                              ...p,
                              mensaje: p.mensaje ? `${p.mensaje} ${chip.token}` : chip.token,
                            }))
                          }
                          className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-indigo-400 text-[10px] font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
                        >
                          + {chip.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Vista destino + opciones */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center pt-1">
                    <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                      Al tocar la notificación abrir
                      <select
                        value={draft.vincularVista}
                        onChange={(e) =>
                          setDraft((p) => ({ ...p, vincularVista: e.target.value as MainTab }))
                        }
                        className={`${SEL} w-full mt-1`}
                      >
                        {Object.entries(VIEW_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </label>

                    <div className="flex flex-wrap items-center gap-4 pt-3 sm:pt-4 text-xs text-slate-700 dark:text-slate-300">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={draft.sonido}
                          onChange={(e) => setDraft((p) => ({ ...p, sonido: e.target.checked }))}
                          className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                        />
                        <Volume2 className="w-3.5 h-3.5 text-slate-500" />
                        Sonido
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={draft.vibrar}
                          onChange={(e) => setDraft((p) => ({ ...p, vibrar: e.target.checked }))}
                          className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                        />
                        <Vibrate className="w-3.5 h-3.5 text-slate-500" />
                        Vibrar
                      </label>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-indigo-200/70 dark:border-indigo-800/60">
                    <button
                      type="button"
                      onClick={() => {
                        setShowForm(false);
                        setEditingId(null);
                      }}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button type="submit" className={BTN}>
                      {editingId ? 'Guardar cambios' : 'Guardar alerta programada'}
                    </button>
                  </div>
                </form>
              )}

              {/* Lista de reglas */}
              {config.rules.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center space-y-2">
                  <Bell className="w-7 h-7 text-slate-400 mx-auto" />
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Aún no tienes notificaciones personalizadas programadas.
                  </p>
                  <button
                    type="button"
                    onClick={openNewForm}
                    className={`${BTN} inline-flex items-center gap-1.5`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Crear primera alerta
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {config.rules.map((rule) => (
                    <div
                      key={rule.id}
                      className={`rounded-xl border p-3.5 transition-colors ${
                        rule.activa
                          ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                          : 'bg-slate-50/70 dark:bg-slate-950/40 border-slate-200/70 dark:border-slate-800/60 opacity-70'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              role="switch"
                              aria-checked={rule.activa}
                              onClick={() => handleToggleRule(rule.id)}
                              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                                rule.activa ? 'bg-indigo-600' : 'bg-slate-300 dark:bg-slate-700'
                              }`}
                              title={rule.activa ? 'Desactivar alerta' : 'Activar alerta'}
                            >
                              <span
                                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                                  rule.activa ? 'translate-x-4.5' : 'translate-x-1'
                                }`}
                              />
                            </button>
                            <h4 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                              {rule.titulo}
                            </h4>
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                              {VIEW_LABELS[rule.vincularVista] || 'Agenda'}
                            </span>
                          </div>
                          <p className="mt-1 text-xs font-medium text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5 shrink-0" />
                            <span>{describeNotificationRule(rule)}</span>
                          </p>
                          {rule.mensaje && (
                            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                              {rule.mensaje}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={testingId === rule.id}
                            onClick={() => void triggerTest(rule)}
                            title="Probar esta alerta ahora"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 dark:text-slate-400 dark:hover:text-indigo-300 dark:hover:bg-indigo-950/60 cursor-pointer"
                          >
                            <Send className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadIcs(rule)}
                            title="Descargar alarma (.ics) para el calendario nativo del celular/PC"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-600 hover:bg-emerald-50 dark:text-slate-400 dark:hover:text-emerald-300 dark:hover:bg-emerald-950/60 cursor-pointer"
                          >
                            <CalendarPlus className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditForm(rule)}
                            title="Editar programación"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteRule(rule.id)}
                            title="Eliminar alerta"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:text-slate-400 dark:hover:text-rose-300 dark:hover:bg-rose-950/60 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {tab === 'agenda' && (
            <div className="space-y-4">
              {/* Alertas automáticas de la Agenda 24h */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      Alertas automáticas de tu Agenda 24h
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Te avisa automáticamente antes de que inicie cada bloque programado en tu semana.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={config.agendaAlertsEnabled}
                    onChange={(e) =>
                      onUpdateConfig({ ...config, agendaAlertsEnabled: e.target.checked })
                    }
                    className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                  />
                </div>

                {config.agendaAlertsEnabled && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                      ¿Con cuántos minutos de anticipación avisar?
                      <select
                        value={config.agendaMinutesBefore}
                        onChange={(e) =>
                          onUpdateConfig({
                            ...config,
                            agendaMinutesBefore: Number(e.target.value),
                          })
                        }
                        className={`${SEL} w-full mt-1`}
                      >
                        <option value={0}>Exactamente al iniciar la hora</option>
                        <option value={5}>5 minutos antes</option>
                        <option value={10}>10 minutos antes (Recomendado)</option>
                        <option value={15}>15 minutos antes</option>
                        <option value={30}>30 minutos antes</option>
                        <option value={60}>60 minutos antes</option>
                      </select>
                    </label>

                    <div className="space-y-2 text-xs text-slate-700 dark:text-slate-300 pt-1">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={config.agendaOnlyAssigned}
                          onChange={(e) =>
                            onUpdateConfig({ ...config, agendaOnlyAssigned: e.target.checked })
                          }
                          className="rounded border-slate-300 text-indigo-600"
                        />
                        Ignorar horas vacías ("Sin Asignar")
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={config.agendaOnlyPending}
                          onChange={(e) =>
                            onUpdateConfig({ ...config, agendaOnlyPending: e.target.checked })
                          }
                          className="rounded border-slate-300 text-indigo-600"
                        />
                        Solo bloques pendientes (omitir Cumplidos)
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={config.agendaOnlyHighPriority}
                          onChange={(e) =>
                            onUpdateConfig({ ...config, agendaOnlyHighPriority: e.target.checked })
                          }
                          className="rounded border-slate-300 text-indigo-600"
                        />
                        Solo bloques de Prioridad Alta
                      </label>
                    </div>
                  </div>
                )}

                <label className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <span>Avisar al iniciar sub-bloques de minutos (dentro de cada hora)</span>
                  <input
                    type="checkbox"
                    checked={config.minuteSubBlocksEnabled}
                    onChange={(e) =>
                      onUpdateConfig({ ...config, minuteSubBlocksEnabled: e.target.checked })
                    }
                    className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                  />
                </label>
              </div>

              {/* Sonido, vibración y modo silencio */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  Sonido, vibración y horario silencioso
                </h3>

                <div className="flex flex-wrap gap-5 text-xs text-slate-700 dark:text-slate-300">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.soundEnabled}
                      onChange={(e) =>
                        onUpdateConfig({ ...config, soundEnabled: e.target.checked })
                      }
                      className="rounded border-slate-300 text-indigo-600"
                    />
                    <Volume2 className="w-3.5 h-3.5 text-indigo-500" />
                    Campana de sonido al saltar
                  </label>

                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.vibrateEnabled}
                      onChange={(e) =>
                        onUpdateConfig({ ...config, vibrateEnabled: e.target.checked })
                      }
                      className="rounded border-slate-300 text-indigo-600"
                    />
                    <Vibrate className="w-3.5 h-3.5 text-emerald-500" />
                    Vibración en celular
                  </label>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                  <label className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                    <span className="inline-flex items-center gap-1.5">
                      <Moon className="w-3.5 h-3.5 text-indigo-500" />
                      Horario silencioso (No Molestar)
                    </span>
                    <input
                      type="checkbox"
                      checked={config.quietHoursEnabled}
                      onChange={(e) =>
                        onUpdateConfig({ ...config, quietHoursEnabled: e.target.checked })
                      }
                      className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                    />
                  </label>

                  {config.quietHoursEnabled && (
                    <div className="grid grid-cols-2 gap-3">
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                        Silenciar desde
                        <input
                          type="time"
                          value={config.quietStart}
                          onChange={(e) =>
                            onUpdateConfig({ ...config, quietStart: e.target.value })
                          }
                          className={`${INP} mt-1`}
                        />
                      </label>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                        Reanudar a las
                        <input
                          type="time"
                          value={config.quietEnd}
                          onChange={(e) =>
                            onUpdateConfig({ ...config, quietEnd: e.target.value })
                          }
                          className={`${INP} mt-1`}
                        />
                      </label>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === 'proximas' && (
            <div className="space-y-4">
              {/* Próximas programadas */}
              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Próximas alertas en cola
                </h3>
                {upcoming.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-4 text-center">
                    No hay alertas pendientes en los próximos 7 días con la configuración actual.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {upcoming.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300">
                              {item.source === 'agenda'
                                ? 'Agenda 24h'
                                : item.source === 'pospuesta'
                                  ? 'Pospuesta'
                                  : 'Programada'}
                            </span>
                            <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                              {item.titulo}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                            {item.mensaje}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-xs font-mono-num font-bold text-indigo-700 dark:text-indigo-300">
                            {item.timeLabel}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400">
                            {item.countdownLabel}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Pospuestas */}
              {snoozedItems.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Alertas pospuestas
                  </h3>
                  <div className="space-y-1.5">
                    {snoozedItems.map((sn) => (
                      <div
                        key={sn.id}
                        className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/50 dark:bg-amber-950/30 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-amber-900 dark:text-amber-200 truncate">
                            {sn.titulo}
                          </div>
                          <div className="text-[11px] text-amber-700 dark:text-amber-300">
                            Sonará a las{' '}
                            {new Date(sn.triggerAtMs).toLocaleTimeString('es-CO', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onCancelSnooze(sn.id)}
                          className="text-xs font-semibold text-rose-600 hover:underline shrink-0 cursor-pointer"
                        >
                          Cancelar
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Historial */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Historial reciente (este dispositivo)
                  </h3>
                  {history.length > 0 && (
                    <button
                      type="button"
                      onClick={onClearHistory}
                      className="text-[11px] text-slate-500 hover:text-rose-600 cursor-pointer"
                    >
                      Limpiar historial
                    </button>
                  )}
                </div>
                {history.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 rounded-xl border border-slate-200 dark:border-slate-800 p-4 text-center">
                    Todavía no se ha disparado ninguna notificación en este dispositivo. Usa "Probar ahora" arriba para verificarla.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {history.slice(0, 15).map((item) => (
                      <div
                        key={item.id}
                        className="rounded-xl border border-slate-200/80 dark:border-slate-800 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                            {item.titulo}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {item.mensaje}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-[10px] font-mono-num text-slate-500 dark:text-slate-400">
                            {new Date(item.firedAtIso).toLocaleTimeString('es-CO', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </div>
                          <div
                            className={`text-[10px] font-semibold ${
                              item.deliveredVia === 'blocked' || item.deliveredVia === 'in-app-only'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            {item.deliveredVia === 'service-worker'
                              ? 'Dispositivo (Sistema)'
                              : item.deliveredVia === 'window'
                                ? 'Dispositivo (Escritorio)'
                                : 'Sin permiso del dispositivo'}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
