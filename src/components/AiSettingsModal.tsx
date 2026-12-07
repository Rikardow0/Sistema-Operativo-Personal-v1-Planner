import { useEffect, useState } from 'react';
import {
  Check,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Loader2,
  LogIn,
  Plus,
  RefreshCw,
  Settings,
  ShieldCheck,
  ShieldOff,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { CloudUser } from '../utils/cloudSync';
import {
  AI_ADMIN_EMAIL,
  isAiAdminUser,
  isValidAllowlistEmail,
  listAiAllowlist,
  removeAiAllowlistAccount,
  setAiAllowlistAccountActive,
  upsertAiAllowlistAccount,
  type AiAllowlistRecord,
  type AiPermissionResult,
} from '../utils/aiPermissions';
import {
  clearGeminiSessionConfig,
  GEMINI_FREE_MODELS,
  getDefaultGeminiSessionConfig,
  loadGeminiSessionConfig,
  saveGeminiSessionConfig,
  validateProxyUrl,
  type GeminiSessionConfig,
} from '../utils/geminiClient';

export type AiSettingsInitialTab = 'conexion' | 'permisos';

interface AiSettingsModalProps {
  cloudUser: CloudUser | null;
  permission: AiPermissionResult;
  initialTab?: AiSettingsInitialTab;
  onConfigSaved: (cfg: GeminiSessionConfig) => void;
  onPermissionChanged?: () => void;
  onOpenAuthGate: () => void;
  onClose: () => void;
}

export function AiSettingsModal({
  cloudUser,
  permission,
  initialTab = 'conexion',
  onConfigSaved,
  onPermissionChanged,
  onOpenAuthGate,
  onClose,
}: AiSettingsModalProps) {
  const isAdmin = isAiAdminUser(cloudUser);
  const [tab, setTab] = useState<AiSettingsInitialTab>(initialTab);

  // Estado de Configuración IA (sessionStorage)
  const [cfg, setCfg] = useState<GeminiSessionConfig>(() => loadGeminiSessionConfig());
  const [showKey, setShowKey] = useState(false);
  const [cfgError, setCfgError] = useState<string | null>(null);
  const [cfgSavedBanner, setCfgSavedBanner] = useState<string | null>(null);

  // Estado de Gestión de Permisos (solo Admin en Firestore /ai_allowlist)
  const [allowlist, setAllowlist] = useState<AiAllowlistRecord[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [newEmail, setNewEmail] = useState('');
  const [newNote, setNewNote] = useState('');
  const [savingAccount, setSavingAccount] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const refreshAllowlist = async () => {
    if (!isAdmin || !cloudUser) return;
    setLoadingList(true);
    setListError(null);
    try {
      const items = await listAiAllowlist(cloudUser);
      setAllowlist(items);
    } catch (err) {
      setListError(
        err instanceof Error ? err.message : 'No se pudo cargar la lista de cuentas autorizadas.'
      );
    } finally {
      setLoadingList(false);
    }
  };

  useEffect(() => {
    if (tab === 'permisos' && isAdmin && cloudUser) {
      void refreshAllowlist();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, isAdmin, cloudUser?.uid]);

  const handleSaveConfig = () => {
    setCfgError(null);
    setCfgSavedBanner(null);

    if (cfg.mode === 'proxy') {
      const check = validateProxyUrl(cfg.proxyUrl);
      if (!check.ok) {
        setCfgError(check.error || 'URL de proxy inválida.');
        return;
      }
    } else if (cfg.apiKey.trim().length > 0 && cfg.apiKey.trim().length < 10) {
      setCfgError('La API Key parece incompleta. Verifica la clave copiada desde Google AI Studio.');
      return;
    }

    saveGeminiSessionConfig(cfg);
    onConfigSaved(loadGeminiSessionConfig());
    setCfgSavedBanner('Configuración guardada en sessionStorage para esta pestaña.');
  };

  const handleClearConfig = () => {
    clearGeminiSessionConfig();
    const fresh = getDefaultGeminiSessionConfig();
    setCfg(fresh);
    setCfgError(null);
    setCfgSavedBanner('Configuración borrada de esta pestaña.');
    onConfigSaved(fresh);
  };

  const handleAddAccount = async () => {
    if (!isAdmin || !cloudUser) return;
    setListError(null);
    if (!isValidAllowlistEmail(newEmail)) {
      setListError('Escribe un correo válido de Google (ejemplo: persona@gmail.com).');
      return;
    }
    setSavingAccount(true);
    try {
      await upsertAiAllowlistAccount(cloudUser, newEmail, newNote);
      setNewEmail('');
      setNewNote('');
      await refreshAllowlist();
      onPermissionChanged?.();
    } catch (err) {
      setListError(err instanceof Error ? err.message : 'No se pudo agregar la cuenta.');
    } finally {
      setSavingAccount(false);
    }
  };

  const handleToggleAccount = async (item: AiAllowlistRecord) => {
    if (!isAdmin || !cloudUser) return;
    setBusyKey(item.emailKey);
    setListError(null);
    try {
      await setAiAllowlistAccountActive(cloudUser, item, !item.active);
      setAllowlist((prev) =>
        prev.map((row) => (row.emailKey === item.emailKey ? { ...row, active: !item.active } : row))
      );
      onPermissionChanged?.();
    } catch (err) {
      setListError(err instanceof Error ? err.message : 'No se pudo actualizar el permiso.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteAccount = async (item: AiAllowlistRecord) => {
    if (!isAdmin || !cloudUser) return;
    setBusyKey(item.emailKey);
    setListError(null);
    try {
      await removeAiAllowlistAccount(cloudUser, item.emailKey);
      setAllowlist((prev) => prev.filter((row) => row.emailKey !== item.emailKey));
      onPermissionChanged?.();
    } catch (err) {
      setListError(err instanceof Error ? err.message : 'No se pudo revocar la cuenta.');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-settings-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Encabezado */}
        <div className="bg-slate-900 text-white px-5 py-3.5 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center shrink-0">
              <Settings className="w-4 h-4 text-indigo-300" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="ai-settings-title" className="text-sm font-bold text-white truncate">
                Configuración IA · Google Gemini
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                Compatible con GitHub Pages · Guardado solo en sessionStorage
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Cerrar configuración de IA"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Pestañas: Conexión IA / Cuentas con permiso */}
        <div className="bg-slate-50 border-b border-slate-200 px-5 pt-2.5 flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setTab('conexion')}
            className={`px-3 py-2 text-xs font-bold border-b-2 transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
              tab === 'conexion'
                ? 'border-indigo-600 text-indigo-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Conexión Gemini</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('permisos')}
            className={`px-3 py-2 text-xs font-bold border-b-2 transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
              tab === 'permisos'
                ? 'border-indigo-600 text-indigo-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Users className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Cuentas con permiso</span>
          </button>
        </div>

        {/* Contenido */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {tab === 'conexion' ? (
            <>
              {/* Selector Modo Proxy / Modo Directo */}
              <div className="space-y-1.5">
                <span className="text-xs font-bold text-slate-700 block">Modo de conexión</span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setCfg((prev) => ({ ...prev, mode: 'proxy' }));
                      setCfgError(null);
                    }}
                    className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                      cfg.mode === 'proxy'
                        ? 'bg-indigo-50 border-indigo-400 text-indigo-950'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold">
                      <Globe className="w-3.5 h-3.5 text-indigo-600" aria-hidden="true" />
                      <span>Modo Proxy (Recomendado público)</span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                      Envía POST a tu endpoint externo para nunca exponer la API Key en el navegador.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setCfg((prev) => ({ ...prev, mode: 'direct' }));
                      setCfgError(null);
                    }}
                    className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                      cfg.mode === 'direct'
                        ? 'bg-indigo-50 border-indigo-400 text-indigo-950'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold">
                      <KeyRound className="w-3.5 h-3.5 text-indigo-600" aria-hidden="true" />
                      <span>Modo Directo (Uso personal)</span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                      Usa tu API Key de Google AI Studio directamente desde esta pestaña.
                    </p>
                  </button>
                </div>
              </div>

              {/* Campo según modo elegido */}
              {cfg.mode === 'proxy' ? (
                <div className="space-y-1.5">
                  <label htmlFor="ai-proxy-url" className="text-xs font-bold text-slate-700 block">
                    URL del Endpoint Proxy (POST)
                  </label>
                  <input
                    id="ai-proxy-url"
                    type="url"
                    value={cfg.proxyUrl}
                    onChange={(e) => setCfg((prev) => ({ ...prev, proxyUrl: e.target.value }))}
                    placeholder="https://tu-proxy.workers.dev/gemini"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500"
                  />
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    El cliente enviará un POST JSON con <code>model</code>, <code>system_instruction</code> y <code>contents</code> (roles <code>user</code>/<code>model</code>).
                  </p>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <label htmlFor="ai-direct-key" className="text-xs font-bold text-slate-700 block">
                    API Key de Google AI Studio
                  </label>
                  <div className="relative">
                    <input
                      id="ai-direct-key"
                      type={showKey ? 'text' : 'password'}
                      autoComplete="off"
                      spellCheck={false}
                      value={cfg.apiKey}
                      onChange={(e) => setCfg((prev) => ({ ...prev, apiKey: e.target.value }))}
                      placeholder="Pega aquí tu clave de Google AI Studio…"
                      className="w-full rounded-xl border border-slate-300 bg-white pl-3.5 pr-10 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 font-mono"
                    />
                    <button
                      type="button"
                      aria-label={showKey ? 'Ocultar API Key' : 'Mostrar API Key'}
                      onClick={() => setShowKey((s) => !s)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
                    >
                      {showKey ? (
                        <EyeOff className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Eye className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    Se envía por header <code>x-goog-api-key</code> al endpoint oficial <code>v1beta/models/{'{modelo}'}:generateContent</code>. No se guarda en el código ni en disco permanente.
                  </p>
                </div>
              )}

              {/* Selector de modelo compatible con nivel gratuito */}
              <div className="space-y-1.5">
                <label htmlFor="ai-model-select" className="text-xs font-bold text-slate-700 block">
                  Modelo de Google Gemini (Nivel gratuito)
                </label>
                <select
                  id="ai-model-select"
                  value={cfg.model}
                  onChange={(e) => setCfg((prev) => ({ ...prev, model: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-indigo-500"
                >
                  {GEMINI_FREE_MODELS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label} — {m.hint}
                    </option>
                  ))}
                </select>
              </div>

              {/* Instrucciones del sistema opcionales */}
              <div className="space-y-1.5">
                <label htmlFor="ai-system-instruction" className="text-xs font-bold text-slate-700 block">
                  Instrucciones del sistema (<code>system_instruction</code> · opcional)
                </label>
                <textarea
                  id="ai-system-instruction"
                  rows={3}
                  maxLength={2000}
                  value={cfg.systemInstruction}
                  onChange={(e) =>
                    setCfg((prev) => ({ ...prev, systemInstruction: e.target.value }))
                  }
                  placeholder="Ejemplo: Trabajo en horario flexible de 9 a 18h, prioriza bloques de enfoque profundo en la mañana y sugiere pausas breves…"
                  className="w-full resize-none rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 leading-relaxed"
                />
                <p className="text-[11px] text-slate-500">
                  Se suma automáticamente al contexto vivo de tu agenda, proyecto activo y tareas de S.O.P. V6.
                </p>
              </div>

              {/* Aviso sessionStorage */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-[11px] text-slate-600 leading-relaxed">
                <strong className="text-slate-800">Privacidad de sesión:</strong> esta configuración se guarda exclusivamente en <code>sessionStorage</code> y se elimina automáticamente al cerrar la pestaña.
              </div>

              {cfgError && (
                <div role="alert" className="bg-rose-50 border border-rose-200 text-rose-800 text-xs rounded-xl p-3">
                  {cfgError}
                </div>
              )}

              {cfgSavedBanner && (
                <div role="status" className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs rounded-xl p-3 flex items-center gap-2">
                  <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{cfgSavedBanner}</span>
                </div>
              )}
            </>
          ) : (
            /* Pestaña: Cuentas con permiso */
            <div className="space-y-4">
              {/* Estado de la sesión actual */}
              {!cloudUser ? (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-3">
                  <div className="flex items-start gap-2.5">
                    <ShieldOff className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="text-xs text-amber-900 leading-relaxed">
                      <p className="font-bold">Acceso exclusivo para cuentas autorizadas</p>
                      <p className="mt-1">
                        Para usar el asistente de IA o gestionar permisos debes iniciar sesión con una cuenta de Google autorizada.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenAuthGate();
                    }}
                    className="bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs px-3.5 py-2 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Iniciar sesión con Google</span>
                  </button>
                </div>
              ) : (
                <div
                  className={`rounded-xl p-3.5 border flex items-center justify-between gap-3 ${
                    permission.allowed
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-rose-50 border-rose-200 text-rose-900'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {permission.allowed ? (
                      <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                    ) : (
                      <ShieldOff className="w-4 h-4 text-rose-600 shrink-0" aria-hidden="true" />
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-bold truncate">{cloudUser.email}</div>
                      <div className="text-[11px] opacity-85">
                        {permission.isAdmin
                          ? 'Administrador · Acceso permanente y control de permisos'
                          : permission.allowed
                            ? 'Cuenta autorizada para usar el asistente de IA'
                            : `Sin permiso todavía · Solicita acceso a ${AI_ADMIN_EMAIL}`}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Panel exclusivo del Administrador para autorizar / pausar / revocar cuentas */}
              {isAdmin && cloudUser && (
                <div className="space-y-3">
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2.5">
                    <div className="text-xs font-bold text-slate-800">
                      Autorizar una nueva cuenta de Google
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="email"
                        value={newEmail}
                        onChange={(e) => setNewEmail(e.target.value)}
                        placeholder="correo@gmail.com"
                        aria-label="Correo de Google a autorizar"
                        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500"
                      />
                      <input
                        type="text"
                        maxLength={120}
                        value={newNote}
                        onChange={(e) => setNewNote(e.target.value)}
                        placeholder="Etiqueta opcional (ej. Equipo)"
                        aria-label="Etiqueta o nota opcional"
                        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={savingAccount || !newEmail.trim()}
                      onClick={() => void handleAddAccount()}
                      className="bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs px-3.5 py-2 rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {savingAccount ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>Dar permiso</span>
                    </button>
                  </div>

                  {listError && (
                    <div role="alert" className="bg-rose-50 border border-rose-200 text-rose-800 text-xs rounded-xl p-3">
                      {listError}
                    </div>
                  )}

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-700">
                        Cuentas con permiso ({allowlist.length})
                      </span>
                      <button
                        type="button"
                        disabled={loadingList}
                        onClick={() => void refreshAllowlist()}
                        className="text-[11px] font-semibold text-indigo-600 hover:underline inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`w-3 h-3 ${loadingList ? 'animate-spin' : ''}`}
                          aria-hidden="true"
                        />
                        <span>Actualizar</span>
                      </button>
                    </div>

                    {loadingList ? (
                      <div className="py-6 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                        <Loader2 className="w-4 h-4 animate-spin text-indigo-600" aria-hidden="true" />
                        <span>Cargando lista autorizada…</span>
                      </div>
                    ) : allowlist.length === 0 ? (
                      <div className="bg-slate-50 border border-dashed border-slate-300 rounded-xl p-4 text-xs text-slate-500 text-center">
                        Aún no has autorizado cuentas adicionales. Solo tu cuenta de administrador tiene acceso en este momento.
                      </div>
                    ) : (
                      <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 overflow-hidden">
                        {allowlist.map((item) => {
                          const isRowBusy = busyKey === item.emailKey;
                          return (
                            <div
                              key={item.emailKey}
                              className="px-3.5 py-2.5 bg-white flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-slate-800 truncate flex items-center gap-1.5">
                                  <span>{item.email}</span>
                                  <span
                                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                      item.active
                                        ? 'bg-emerald-100 text-emerald-800'
                                        : 'bg-slate-200 text-slate-600'
                                    }`}
                                  >
                                    {item.active ? 'Activa' : 'Pausada'}
                                  </span>
                                </div>
                                {item.note && (
                                  <div className="text-[11px] text-slate-500 truncate">{item.note}</div>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  disabled={isRowBusy}
                                  onClick={() => void handleToggleAccount(item)}
                                  className="text-[11px] font-semibold px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 cursor-pointer disabled:opacity-50"
                                >
                                  {item.active ? 'Pausar' : 'Activar'}
                                </button>
                                <button
                                  type="button"
                                  disabled={isRowBusy}
                                  aria-label={`Revocar permiso de ${item.email}`}
                                  onClick={() => void handleDeleteAccount(item)}
                                  className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer disabled:opacity-50"
                                >
                                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Pie */}
        <div className="bg-slate-50 border-t border-slate-200 px-5 py-3 flex flex-wrap items-center justify-between gap-2 shrink-0">
          {tab === 'conexion' ? (
            <>
              <button
                type="button"
                onClick={handleClearConfig}
                className="text-xs font-semibold text-rose-600 hover:text-rose-700 hover:underline cursor-pointer"
              >
                Borrar de esta sesión
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="text-xs font-semibold text-slate-600 hover:text-slate-800 px-3 py-2 rounded-lg cursor-pointer"
                >
                  Cerrar
                </button>
                <button
                  type="button"
                  onClick={handleSaveConfig}
                  className="bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs px-4 py-2 rounded-lg inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Guardar en sesión</span>
                </button>
              </div>
            </>
          ) : (
            <div className="w-full flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs px-4 py-2 rounded-lg cursor-pointer"
              >
                Listo
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
