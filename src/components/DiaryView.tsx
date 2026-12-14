import { useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Loader2,
  MessageCircle,
  Send,
  Settings2,
  Users,
  Webhook,
  X,
} from 'lucide-react';
import { BTN, CARD, COLORES_SUBRAYADO, INP } from '../constants/catalogs';
import type {
  Categoria,
  DailyClusterEntry,
  DailyClusters,
  DiaNombre,
  DiarioMatrix,
  DiaryEntry,
  FechaDiaInfo,
  SchedulesByDate,
  TaskItem,
} from '../types/sop';
import {
  buildWhatsAppShareUrl,
  clearWhatsAppDiaryConfig,
  formatDiaryEntryForWhatsApp,
  getDefaultWhatsAppDiaryConfig,
  isValidWhatsAppPhone,
  isWhatsAppDiaryConnected,
  loadWhatsAppDiaryConfig,
  loadWhatsAppWebhookToken,
  sanitizeWhatsAppPhone,
  saveWhatsAppDiaryConfig,
  saveWhatsAppWebhookToken,
  sendDiaryEntryViaWhatsAppWebhook,
  validateWhatsAppCommunityUrl,
  validateWhatsAppWebhookUrl,
  type WhatsAppDestinationMode,
  type WhatsAppDiaryConfig,
  type WhatsAppNotePayload,
} from '../utils/whatsappDiary';
import { CanvasDrawingBoard } from './CanvasDrawingBoard';
import { ClusterSkillPanel } from './ClusterSkillPanel';
import { GoogleKeepImportPanel } from './GoogleKeepImportPanel';

interface DiaryViewProps {
  fechaDiaActivo: FechaDiaInfo;
  hoyRealInfo?: { isoDate: string; etiquetaCorta: string };
  fechasSemanaActiva: Record<DiaNombre, FechaDiaInfo>;
  dpHoy: { diario: string; proyecto: string };
  diarioMatrix: DiarioMatrix;
  categorias: Record<string, Categoria>;
  diaryEntries: DiaryEntry[];
  tasks: TaskItem[];
  onSaveEntry: (entry: { texto: string; canon: string; color: string; img: string | null; notificar: boolean }) => void;
  onImportKeepNotes?: (newEntries: DiaryEntry[], extraTasks: TaskItem[], summaryMsg: string) => void;
  onToggleNotify: (id: string) => void;
  onDeleteEntry: (id: string) => void;
  // Cluster props
  clusterTargetIso: string;
  onChangeClusterTargetIso: (iso: string) => void;
  datosManana: {
    info: { isoDate: string; etiquetaCorta: string };
    clusterStats: {
      llenos: number;
      total: number;
      faltantes: string[];
      completo: boolean;
      dailyLlenos: number;
      dailyTotal: number;
      monthlyLlenos: number;
      monthlyTotal: number;
    };
  };
  dailyClusters: DailyClusters;
  schedulesByDate: SchedulesByDate;
  anioBase: number;
  onSetCampoCluster: (isoDate: string, key: keyof DailyClusterEntry, valor: string) => void;
  onNavigateToHour: (dateObj: Date, hora: number) => void;
  onSyncClusterWithDayFocus: (isoDate: string, text: string) => void;
  banner: React.ReactNode;
  showToast: (msg: string) => void;
}

export function DiaryView({
  fechaDiaActivo,
  hoyRealInfo,
  fechasSemanaActiva,
  dpHoy,
  diarioMatrix,
  categorias,
  diaryEntries,
  tasks,
  onSaveEntry,
  onImportKeepNotes,
  onToggleNotify,
  onDeleteEntry,
  clusterTargetIso,
  onChangeClusterTargetIso,
  datosManana,
  dailyClusters,
  schedulesByDate,
  anioBase,
  onSetCampoCluster,
  onNavigateToHour,
  onSyncClusterWithDayFocus,
  banner,
  showToast,
}: DiaryViewProps) {
  const [nota, setNota] = useState('');
  const [canon, setCanon] = useState('Sin Asignar');
  const [color, setColor] = useState('amarillo');
  const [img, setImg] = useState<string | null>(null);
  const [notificar, setNotificar] = useState(true);

  const [q, setQ] = useState('');
  const [filtroDiario, setFiltroDiario] = useState('');
  const [filtroProyecto, setFiltroProyecto] = useState('');
  const [filtroCanon, setFiltroCanon] = useState('');
  const [filtroColor, setFiltroColor] = useState('');

  // Configuración y estado de conexión WhatsApp del Diario
  const [waCfg, setWaCfg] = useState<WhatsAppDiaryConfig>(() => loadWhatsAppDiaryConfig());
  const [waDraft, setWaDraft] = useState<WhatsAppDiaryConfig>(() => loadWhatsAppDiaryConfig());
  const [waToken, setWaToken] = useState<string>(() => loadWhatsAppWebhookToken());
  const [showWaPanel, setShowWaPanel] = useState(false);
  const [waCfgError, setWaCfgError] = useState<string | null>(null);
  const [pendingWaNote, setPendingWaNote] = useState<WhatsAppNotePayload | null>(null);
  const [sendingWebhookId, setSendingWebhookId] = useState<string | null>(null);
  const [webhookStatus, setWebhookStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const waConnected = isWhatsAppDiaryConnected(waCfg);
  const validCommunityUrl = validateWhatsAppCommunityUrl(waCfg.communityUrl).url || '';

  const bgSubrayado = (id: string) => COLORES_SUBRAYADO.find((c) => c.id === id)?.bg;

  const lista = diaryEntries.filter(
    (n) =>
      (!q || (n.texto || '').toLowerCase().includes(q.toLowerCase())) &&
      (!filtroCanon || n.canon === filtroCanon) &&
      (!filtroColor || n.color === filtroColor) &&
      (!filtroDiario || n.diarioTipo === filtroDiario) &&
      (!filtroProyecto || n.proyecto === filtroProyecto)
  );

  const copyFormattedToClipboard = async (entry: WhatsAppNotePayload) => {
    const text = formatDiaryEntryForWhatsApp(entry, waCfg);
    try {
      await navigator.clipboard.writeText(text);
      showToast('Nota formateada copiada para pegar en tu comunidad de WhatsApp');
    } catch {
      showToast('No se pudo copiar automáticamente; usa el botón de WhatsApp');
    }
  };

  const handleSaveWaConfig = () => {
    setWaCfgError(null);
    if (waDraft.mode === 'numero') {
      if (!isValidWhatsAppPhone(waDraft.phone)) {
        setWaCfgError(
          'Ingresa tu número de WhatsApp con código de país (solo dígitos, entre 7 y 15 números. Ej: 573001234567).'
        );
        return;
      }
    } else if (waDraft.mode === 'comunidad') {
      const linkCheck = validateWhatsAppCommunityUrl(waDraft.communityUrl);
      if (!linkCheck.ok) {
        setWaCfgError(linkCheck.error || 'Enlace de comunidad inválido.');
        return;
      }
      if (!waDraft.communityName.trim() && !linkCheck.url) {
        setWaCfgError('Escribe el nombre de tu comunidad o pega su enlace de invitación.');
        return;
      }
    } else if (waDraft.mode === 'webhook') {
      const whCheck = validateWhatsAppWebhookUrl(waDraft.webhookUrl);
      if (!whCheck.ok) {
        setWaCfgError(whCheck.error || 'URL de webhook inválida.');
        return;
      }
    }

    const cleaned: WhatsAppDiaryConfig = {
      ...waDraft,
      phone: sanitizeWhatsAppPhone(waDraft.phone),
      communityName: waDraft.communityName.trim(),
      communityUrl: waDraft.communityUrl.trim(),
      webhookUrl: waDraft.webhookUrl.trim(),
      webhookTarget: waDraft.webhookTarget.trim(),
    };
    saveWhatsAppDiaryConfig(cleaned);
    saveWhatsAppWebhookToken(waToken);
    setWaCfg(cleaned);
    setWaDraft(cleaned);
    setShowWaPanel(false);
    showToast('Conexión de WhatsApp guardada para el Diario');
  };

  const handleDisconnectWa = () => {
    clearWhatsAppDiaryConfig();
    const fresh = getDefaultWhatsAppDiaryConfig();
    setWaCfg(fresh);
    setWaDraft(fresh);
    setWaToken('');
    setWaCfgError(null);
    setPendingWaNote(null);
    setWebhookStatus(null);
    showToast('Conexión de WhatsApp desconectada');
  };

  const triggerWebhookSend = async (entry: WhatsAppNotePayload, id: string) => {
    setSendingWebhookId(id);
    setWebhookStatus(null);
    const res = await sendDiaryEntryViaWhatsAppWebhook({
      entry,
      cfg: waCfg,
      token: waToken,
    });
    setSendingWebhookId(null);
    setWebhookStatus({ ok: res.ok, text: res.message });
    showToast(res.message);
  };

  const handleSave = () => {
    if (!nota.trim() && !img) {
      showToast('Escribe una nota o adjunta un dibujo antes de guardar');
      return;
    }
    const cleanText = nota.trim();
    const savedPayload: WhatsAppNotePayload = {
      fecha: fechaDiaActivo.etiquetaCompleta,
      diarioTipo: dpHoy.diario,
      proyecto: dpHoy.proyecto,
      canon,
      texto: cleanText,
      tieneDibujo: Boolean(img),
    };

    onSaveEntry({ texto: cleanText, canon, color, img, notificar });
    setNota('');
    setImg(null);
    setWebhookStatus(null);

    if (waConnected && waCfg.sendOnSave) {
      if (waCfg.mode === 'webhook') {
        void triggerWebhookSend(savedPayload, 'latest');
      } else {
        setPendingWaNote(savedPayload);
      }
    }
  };

  const waSummaryLabel = !waConnected
    ? 'Sin conectar · Configura tu número o comunidad de WhatsApp'
    : waCfg.mode === 'numero'
      ? `Conectado a +${waCfg.phone}`
      : waCfg.mode === 'comunidad'
        ? `Comunidad: ${waCfg.communityName || 'Selector de WhatsApp'}`
        : `Webhook automático activo${waCfg.webhookTarget ? ` · ${waCfg.webhookTarget}` : ''}`;

  return (
    <div className="space-y-4 animate-fade-in">
      {banner}
      <ClusterSkillPanel
        targetIso={clusterTargetIso}
        onChangeTargetIso={onChangeClusterTargetIso}
        fechaDiaActivo={fechaDiaActivo}
        hoyRealInfo={hoyRealInfo}
        fechasSemanaActiva={fechasSemanaActiva}
        datosManana={datosManana}
        dailyClusters={dailyClusters}
        schedulesByDate={schedulesByDate}
        anioBase={anioBase}
        onSetCampoCluster={onSetCampoCluster}
        onNavigateToHour={onNavigateToHour}
        onSyncWithDayFocus={onSyncClusterWithDayFocus}
      />

      {onImportKeepNotes && (
        <GoogleKeepImportPanel
          defaultIsoDate={fechaDiaActivo.isoDate}
          dpHoy={dpHoy}
          diarioMatrix={diarioMatrix}
          categorias={categorias}
          diaryEntries={diaryEntries}
          existingTasks={tasks}
          onImportNotes={onImportKeepNotes}
          showToast={showToast}
        />
      )}

      {/* Panel discreto de conexión WhatsApp para el Diario */}
      <div className={`${CARD} space-y-3 border-emerald-200/80 dark:border-emerald-900/60`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                waConnected
                  ? 'bg-emerald-600 text-white'
                  : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70'
              }`}
            >
              <MessageCircle className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <span>WhatsApp del Diario</span>
                {waConnected && (
                  <span className="text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 px-1.5 py-0.5 rounded">
                    Conectado
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{waSummaryLabel}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setWaDraft(waCfg);
              setWaCfgError(null);
              setShowWaPanel((v) => !v);
            }}
            className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <Settings2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{showWaPanel ? 'Ocultar' : waConnected ? 'Configurar WhatsApp' : 'Conectar WhatsApp'}</span>
          </button>
        </div>

        {showWaPanel && (
          <div className="border-t border-slate-100 dark:border-slate-800 pt-3 space-y-3">
            {/* Selector de destino: Número / Comunidad / Webhook */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(
                [
                  {
                    id: 'numero',
                    title: 'Número conectado',
                    desc: 'Envía directo al chat del número configurado (wa.me).',
                    icon: MessageCircle,
                  },
                  {
                    id: 'comunidad',
                    title: 'Comunidad / Grupo',
                    desc: 'Elige tu comunidad en WhatsApp o copia y abre tu enlace.',
                    icon: Users,
                  },
                  {
                    id: 'webhook',
                    title: 'Automático (Bot/API)',
                    desc: 'POST automático a tu webhook (Evolution, Make, n8n).',
                    icon: Webhook,
                  },
                ] as Array<{
                  id: WhatsAppDestinationMode;
                  title: string;
                  desc: string;
                  icon: typeof MessageCircle;
                }>
              ).map((opt) => {
                const Icon = opt.icon;
                const active = waDraft.mode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setWaDraft((prev) => ({ ...prev, mode: opt.id }));
                      setWaCfgError(null);
                    }}
                    className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-400 dark:border-emerald-700 text-emerald-950 dark:text-emerald-100'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <div className="text-xs font-bold flex items-center gap-1.5">
                      <Icon className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                      <span>{opt.title}</span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-snug">{opt.desc}</p>
                  </button>
                );
              })}
            </div>

            {waDraft.mode === 'numero' && (
              <div className="space-y-1.5">
                <label htmlFor="wa-phone-input" className="text-xs font-bold text-slate-700 dark:text-slate-300 block">
                  Número de WhatsApp (con código de país, sin espacios ni +)
                </label>
                <input
                  id="wa-phone-input"
                  type="tel"
                  inputMode="numeric"
                  className={INP}
                  placeholder="Ejemplo: 573001234567 (Colombia) o 5215512345678 (México)"
                  value={waDraft.phone}
                  onChange={(e) =>
                    setWaDraft((prev) => ({ ...prev, phone: sanitizeWhatsAppPhone(e.target.value) }))
                  }
                />
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Al guardar o pulsar WhatsApp en cualquier nota, se abrirá el chat directo con{' '}
                  <strong>{waDraft.phone ? `+${waDraft.phone}` : 'tu número conectado'}</strong> con el texto listo para enviar.
                </p>
              </div>
            )}

            {waDraft.mode === 'comunidad' && (
              <div className="space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="wa-community-name" className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                      Nombre de tu Comunidad / Grupo
                    </label>
                    <input
                      id="wa-community-name"
                      type="text"
                      maxLength={80}
                      className={INP}
                      placeholder="Ej. Comunidad S.O.P. Enfoque"
                      value={waDraft.communityName}
                      onChange={(e) =>
                        setWaDraft((prev) => ({ ...prev, communityName: e.target.value }))
                      }
                    />
                  </div>
                  <div>
                    <label htmlFor="wa-community-url" className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                      Enlace de invitación de la comunidad (opcional)
                    </label>
                    <input
                      id="wa-community-url"
                      type="url"
                      className={INP}
                      placeholder="https://chat.whatsapp.com/..."
                      value={waDraft.communityUrl}
                      onChange={(e) =>
                        setWaDraft((prev) => ({ ...prev, communityUrl: e.target.value }))
                      }
                    />
                  </div>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  WhatsApp no permite preseleccionar un grupo/comunidad por URL pública; con este modo podrás{' '}
                  <strong>elegir tu comunidad directo en el selector de WhatsApp</strong> en 1 toque o{' '}
                  <strong>copiar la nota y abrir tu enlace de comunidad</strong> al instante. Si buscas envío 100% automático sin abrir WhatsApp, usa la pestaña <strong>Automático (Bot/API)</strong>.
                </p>
              </div>
            )}

            {waDraft.mode === 'webhook' && (
              <div className="space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="wa-webhook-url" className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                      URL del Webhook / Bot (POST HTTPS)
                    </label>
                    <input
                      id="wa-webhook-url"
                      type="url"
                      className={INP}
                      placeholder="https://tu-bot.com/webhook/whatsapp"
                      value={waDraft.webhookUrl}
                      onChange={(e) =>
                        setWaDraft((prev) => ({ ...prev, webhookUrl: e.target.value }))
                      }
                    />
                  </div>
                  <div>
                    <label htmlFor="wa-webhook-target" className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                      Número o ID de Comunidad/Grupo (opcional)
                    </label>
                    <input
                      id="wa-webhook-target"
                      type="text"
                      maxLength={120}
                      className={INP}
                      placeholder="Ej. 573001234567 o 120363...@g.us"
                      value={waDraft.webhookTarget}
                      onChange={(e) =>
                        setWaDraft((prev) => ({ ...prev, webhookTarget: e.target.value }))
                      }
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="wa-webhook-token" className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    Token Bearer opcional (solo en esta sesión)
                  </label>
                  <input
                    id="wa-webhook-token"
                    type="password"
                    autoComplete="off"
                    className={INP}
                    placeholder="Opcional: se envía como Authorization: Bearer ..."
                    value={waToken}
                    onChange={(e) => setWaToken(e.target.value)}
                  />
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-4 text-xs text-slate-700 dark:text-slate-300">
              <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={waDraft.sendOnSave}
                  onChange={(e) =>
                    setWaDraft((prev) => ({ ...prev, sendOnSave: e.target.checked }))
                  }
                />
                <span>
                  {waDraft.mode === 'webhook'
                    ? 'Enviar automáticamente al guardar nota'
                    : 'Preparar envío a WhatsApp al guardar nota'}
                </span>
              </label>
              <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={waDraft.includeMetadata}
                  onChange={(e) =>
                    setWaDraft((prev) => ({ ...prev, includeMetadata: e.target.checked }))
                  }
                />
                <span>Incluir fecha, proyecto y categoría</span>
              </label>
            </div>

            {waCfgError && (
              <div role="alert" className="bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs rounded-xl p-2.5">
                {waCfgError}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              {waConnected ? (
                <button
                  type="button"
                  onClick={handleDisconnectWa}
                  className="text-xs font-semibold text-rose-600 hover:underline cursor-pointer"
                >
                  Desconectar WhatsApp
                </button>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={handleSaveWaConfig}
                className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs px-4 py-2 rounded-xl inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Guardar conexión</span>
              </button>
            </div>
          </div>
        )}
      </div>

      <div className={`${CARD} space-y-3`}>
        <div
          data-spy-sensitive="true"
          className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl p-2.5"
        >
          <span>
            {fechaDiaActivo.etiquetaCompleta} · Guardando en{' '}
            <strong className="text-slate-900 dark:text-slate-100">{dpHoy.diario}</strong>
          </span>
          <span>
            Proyecto: <strong className="text-slate-900 dark:text-slate-100">{dpHoy.proyecto}</strong>
          </span>
        </div>

        <textarea
          aria-label="Texto de la nota del diario"
          className={`${INP} ${bgSubrayado(color) ? 'dark:text-slate-900 dark:placeholder:text-slate-600' : ''}`}
          rows={3}
          placeholder="Escribe una reflexión, aprendizaje o nota del día..."
          value={nota}
          onChange={(e) => setNota(e.target.value)}
          style={bgSubrayado(color) ? { backgroundColor: bgSubrayado(color) } : undefined}
        />

        <div className="grid grid-cols-2 gap-2">
          <select aria-label="Canon de la nota" className={INP} value={canon} onChange={(e) => setCanon(e.target.value)}>
            {Object.keys(categorias).map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
          <select aria-label="Color de subrayado" className={INP} value={color} onChange={(e) => setColor(e.target.value)}>
            {COLORES_SUBRAYADO.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
        </div>

        <CanvasDrawingBoard
          onSaveDrawing={(dataUrl) => {
            setImg(dataUrl);
            showToast('Dibujo adjuntado');
          }}
        />

        {img && (
          <div className="flex items-center gap-3">
            <img
              data-spy-sensitive="true"
              src={img}
              alt="Vista previa del dibujo adjunto"
              className="h-20 rounded-lg border border-slate-200 dark:border-slate-700"
            />
            <button
              type="button"
              onClick={() => setImg(null)}
              className="text-xs font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
            >
              Quitar dibujo
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-2">
            <input type="checkbox" checked={notificar} onChange={(e) => setNotificar(e.target.checked)} />
            Incluir en la Barra de Noticias
          </label>
          <button type="button" className={BTN} onClick={handleSave}>
            {waConnected && waCfg.sendOnSave && waCfg.mode === 'webhook'
              ? 'Guardar y enviar a WhatsApp'
              : 'Guardar nota'}
          </button>
        </div>

        {/* Estado de envío automático (Modo Webhook) */}
        {sendingWebhookId === 'latest' && (
          <div role="status" className="bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 text-xs rounded-xl p-3 flex items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-emerald-600 shrink-0" aria-hidden="true" />
            <span>Enviando nota automáticamente a WhatsApp…</span>
          </div>
        )}
        {webhookStatus && sendingWebhookId !== 'latest' && (
          <div
            role="status"
            className={`text-xs rounded-xl p-3 border ${
              webhookStatus.ok
                ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                : 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
            }`}
          >
            {webhookStatus.text}
          </div>
        )}

        {/* Acción directa lista para enviar tras guardar (Modo Número o Comunidad) */}
        {pendingWaNote && waConnected && waCfg.mode !== 'webhook' && (
          <div className="bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-emerald-950 dark:text-emerald-200 font-semibold">
              Nota guardada y lista para enviar a WhatsApp:
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <a
                href={buildWhatsAppShareUrl(pendingWaNote, waCfg)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setPendingWaNote(null)}
                className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 shadow-xs"
              >
                <Send className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {waCfg.mode === 'numero'
                    ? `Enviar a +${waCfg.phone}`
                    : 'Elegir comunidad y enviar'}
                </span>
              </a>

              {waCfg.mode === 'comunidad' && validCommunityUrl && (
                <a
                  href={validCommunityUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => {
                    void copyFormattedToClipboard(pendingWaNote);
                    setPendingWaNote(null);
                  }}
                  className="bg-white hover:bg-emerald-100 text-emerald-800 border border-emerald-300 font-semibold text-xs px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copiar y abrir {waCfg.communityName || 'Comunidad'}</span>
                </a>
              )}

              <button
                type="button"
                onClick={() => void copyFormattedToClipboard(pendingWaNote)}
                className="bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 font-semibold text-xs px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Copiar</span>
              </button>

              <button
                type="button"
                aria-label="Cerrar aviso de WhatsApp"
                onClick={() => setPendingWaNote(null)}
                className="text-slate-500 hover:text-slate-800 p-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </div>

      <div className={`${CARD} grid grid-cols-1 md:grid-cols-5 gap-2`}>
        <input
          aria-label="Buscar en el diario"
          className={INP}
          placeholder="Buscar texto..."
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select aria-label="Filtrar por diario" className={INP} value={filtroDiario} onChange={(e) => setFiltroDiario(e.target.value)}>
          <option value="">Todos los Diarios</option>
          {diarioMatrix.catalogoDiarios.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
        <select aria-label="Filtrar por proyecto" className={INP} value={filtroProyecto} onChange={(e) => setFiltroProyecto(e.target.value)}>
          <option value="">Todos los Proyectos</option>
          {diarioMatrix.catalogoProyectos.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <select aria-label="Filtrar por canon" className={INP} value={filtroCanon} onChange={(e) => setFiltroCanon(e.target.value)}>
          <option value="">Todos los cánones</option>
          {Object.keys(categorias).map((k) => (
            <option key={k} value={k}>
              {k}
            </option>
          ))}
        </select>
        <select aria-label="Filtrar por color" className={INP} value={filtroColor} onChange={(e) => setFiltroColor(e.target.value)}>
          <option value="">Todos los colores</option>
          {COLORES_SUBRAYADO.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nombre}
            </option>
          ))}
        </select>
      </div>

      {lista.length === 0 ? (
        <div className="bg-slate-50 dark:bg-slate-900/60 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-6 text-center text-xs text-slate-500 dark:text-slate-400">
          No hay notas que coincidan con el filtro actual.
        </div>
      ) : (
        lista.map((n) => {
          const entryPayload: WhatsAppNotePayload = {
            fecha: n.fecha,
            diarioTipo: n.diarioTipo,
            proyecto: n.proyecto,
            canon: n.canon,
            texto: n.texto || '',
            tieneDibujo: Boolean(n.img),
          };
          const shareHref = buildWhatsAppShareUrl(entryPayload, waCfg);
          return (
            <article key={n.id} className={CARD}>
              <div className="flex flex-wrap justify-between items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span data-spy-sensitive="true">
                  {n.fecha} · {n.diarioTipo} · {n.proyecto} · {n.canon}
                </span>
                <div className="flex flex-wrap items-center gap-2.5">
                  {waCfg.mode === 'webhook' && waConnected ? (
                    <button
                      type="button"
                      disabled={sendingWebhookId === n.id}
                      onClick={() => void triggerWebhookSend(entryPayload, n.id)}
                      className="text-emerald-700 dark:text-emerald-300 hover:text-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-200 dark:border-emerald-800/70 font-semibold px-2 py-0.5 rounded-lg inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      {sendingWebhookId === n.id ? (
                        <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                      ) : (
                        <MessageCircle className="w-3 h-3" aria-hidden="true" />
                      )}
                      <span>WhatsApp</span>
                    </button>
                  ) : (
                    <a
                      href={shareHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={
                        waCfg.mode === 'numero' && waConnected
                          ? `Enviar esta nota a +${waCfg.phone} por WhatsApp`
                          : 'Compartir esta nota en WhatsApp (elige tu comunidad o contacto)'
                      }
                      className="text-emerald-700 dark:text-emerald-300 hover:text-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-200 dark:border-emerald-800/70 font-semibold px-2 py-0.5 rounded-lg inline-flex items-center gap-1"
                    >
                      <MessageCircle className="w-3 h-3" aria-hidden="true" />
                      <span>WhatsApp</span>
                    </a>
                  )}

                  {waCfg.mode === 'comunidad' && validCommunityUrl && (
                    <a
                      href={validCommunityUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => void copyFormattedToClipboard(entryPayload)}
                      title={`Copiar nota y abrir ${waCfg.communityName || 'tu comunidad'}`}
                      className="text-slate-700 dark:text-slate-300 hover:text-emerald-800 dark:hover:text-emerald-300 hover:underline font-semibold inline-flex items-center gap-1"
                    >
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      <span>Comunidad</span>
                    </a>
                  )}

                  <label className="flex items-center gap-1 cursor-pointer text-indigo-700 dark:text-indigo-300 font-semibold">
                    <input
                      type="checkbox"
                      checked={n.notificar !== false}
                      onChange={() => onToggleNotify(n.id)}
                    />
                    Noticias
                  </label>
                  <button
                    type="button"
                    onClick={() => onDeleteEntry(n.id)}
                    className="text-rose-600 dark:text-rose-400 font-semibold hover:underline cursor-pointer"
                  >
                    Eliminar
                  </button>
                </div>
              </div>
              {n.texto && (
                <p
                  data-spy-sensitive="true"
                  className={`text-sm font-medium mt-2 px-2 py-1 rounded ${
                    bgSubrayado(n.color)
                      ? 'text-slate-900'
                      : 'text-slate-900 dark:text-slate-100'
                  }`}
                  style={bgSubrayado(n.color) ? { backgroundColor: bgSubrayado(n.color) } : undefined}
                >
                  {n.texto}
                </p>
              )}
              {n.img && (
                <img
                  data-spy-sensitive="true"
                  src={n.img}
                  alt="Dibujo adjunto a la nota"
                  className="mt-2 h-28 rounded-lg border border-slate-200 dark:border-slate-700"
                />
              )}
            </article>
          );
        })
      )}
    </div>
  );
}
