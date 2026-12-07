export const WHATSAPP_DIARY_CONFIG_KEY = 'sop_v6_whatsapp_diary_cfg';
export const WHATSAPP_WEBHOOK_TOKEN_SESSION_KEY = 'sop_v6_whatsapp_webhook_token';

export type WhatsAppDestinationMode = 'numero' | 'comunidad' | 'webhook';

export interface WhatsAppDiaryConfig {
  mode: WhatsAppDestinationMode;
  phone: string;
  communityName: string;
  communityUrl: string;
  webhookUrl: string;
  webhookTarget: string;
  sendOnSave: boolean;
  includeMetadata: boolean;
}

export interface WhatsAppNotePayload {
  fecha: string;
  diarioTipo: string;
  proyecto: string;
  canon: string;
  texto: string;
  tieneDibujo?: boolean;
}

export function getDefaultWhatsAppDiaryConfig(): WhatsAppDiaryConfig {
  return {
    mode: 'numero',
    phone: '',
    communityName: '',
    communityUrl: '',
    webhookUrl: '',
    webhookTarget: '',
    sendOnSave: true,
    includeMetadata: true,
  };
}

/** Limpia un número de WhatsApp dejando solo dígitos en formato internacional (7 a 15 dígitos). */
export function sanitizeWhatsAppPhone(raw: string): string {
  return raw.replace(/\D+/g, '').slice(0, 15);
}

export function isValidWhatsAppPhone(raw: string): boolean {
  const digits = sanitizeWhatsAppPhone(raw);
  return digits.length >= 7 && digits.length <= 15;
}

/** Valida que el enlace de comunidad/grupo pertenezca exclusivamente a https://chat.whatsapp.com/... */
export function validateWhatsAppCommunityUrl(raw: string): {
  ok: boolean;
  url?: string;
  error?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, url: '' };
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' || parsed.hostname.toLowerCase() !== 'chat.whatsapp.com') {
      return {
        ok: false,
        error: 'El enlace de comunidad debe comenzar con https://chat.whatsapp.com/...',
      };
    }
    if (parsed.pathname.length < 4) {
      return {
        ok: false,
        error: 'El enlace de invitación de la comunidad parece incompleto.',
      };
    }
    return { ok: true, url: parsed.toString() };
  } catch {
    return {
      ok: false,
      error: 'Formato de enlace inválido. Usa el enlace de invitación de WhatsApp (https://chat.whatsapp.com/...).',
    };
  }
}

/** Valida la URL del webhook externo (solo https:// o localhost para pruebas locales). */
export function validateWhatsAppWebhookUrl(raw: string): {
  ok: boolean;
  url?: string;
  error?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: 'Ingresa la URL POST de tu webhook/bot de WhatsApp.' };
  }
  try {
    const parsed = new URL(trimmed);
    const isHttps = parsed.protocol === 'https:';
    const isLocalHttp =
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
    if (!isHttps && !isLocalHttp) {
      return {
        ok: false,
        error: 'La URL del webhook debe usar https:// (o http://localhost en pruebas locales).',
      };
    }
    return { ok: true, url: parsed.toString() };
  } catch {
    return {
      ok: false,
      error: 'URL de webhook inválida (ejemplo: https://tu-servidor.com/webhook/whatsapp).',
    };
  }
}

export function loadWhatsAppDiaryConfig(): WhatsAppDiaryConfig {
  const defaults = getDefaultWhatsAppDiaryConfig();
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(WHATSAPP_DIARY_CONFIG_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<WhatsAppDiaryConfig>;
    const mode: WhatsAppDestinationMode =
      parsed.mode === 'comunidad' || parsed.mode === 'webhook' ? parsed.mode : 'numero';
    return {
      mode,
      phone: typeof parsed.phone === 'string' ? sanitizeWhatsAppPhone(parsed.phone) : '',
      communityName:
        typeof parsed.communityName === 'string' ? parsed.communityName.trim().slice(0, 80) : '',
      communityUrl:
        typeof parsed.communityUrl === 'string' ? parsed.communityUrl.trim().slice(0, 260) : '',
      webhookUrl:
        typeof parsed.webhookUrl === 'string' ? parsed.webhookUrl.trim().slice(0, 500) : '',
      webhookTarget:
        typeof parsed.webhookTarget === 'string' ? parsed.webhookTarget.trim().slice(0, 120) : '',
      sendOnSave: parsed.sendOnSave !== false,
      includeMetadata: parsed.includeMetadata !== false,
    };
  } catch {
    return defaults;
  }
}

export function saveWhatsAppDiaryConfig(cfg: WhatsAppDiaryConfig): void {
  if (typeof window === 'undefined') return;
  try {
    const clean: WhatsAppDiaryConfig = {
      mode: cfg.mode,
      phone: sanitizeWhatsAppPhone(cfg.phone),
      communityName: cfg.communityName.trim().slice(0, 80),
      communityUrl: cfg.communityUrl.trim().slice(0, 260),
      webhookUrl: cfg.webhookUrl.trim().slice(0, 500),
      webhookTarget: cfg.webhookTarget.trim().slice(0, 120),
      sendOnSave: Boolean(cfg.sendOnSave),
      includeMetadata: Boolean(cfg.includeMetadata),
    };
    window.localStorage.setItem(WHATSAPP_DIARY_CONFIG_KEY, JSON.stringify(clean));
  } catch {
    // ignore storage quota errors
  }
}

export function clearWhatsAppDiaryConfig(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(WHATSAPP_DIARY_CONFIG_KEY);
    window.sessionStorage.removeItem(WHATSAPP_WEBHOOK_TOKEN_SESSION_KEY);
  } catch {
    // ignore
  }
}

/** El token opcional de webhook se guarda únicamente en sessionStorage (nunca localStorage ni nube). */
export function loadWhatsAppWebhookToken(): string {
  if (typeof window === 'undefined') return '';
  try {
    return (window.sessionStorage.getItem(WHATSAPP_WEBHOOK_TOKEN_SESSION_KEY) || '').slice(0, 256);
  } catch {
    return '';
  }
}

export function saveWhatsAppWebhookToken(token: string): void {
  if (typeof window === 'undefined') return;
  try {
    const clean = token.trim().slice(0, 256);
    if (clean) {
      window.sessionStorage.setItem(WHATSAPP_WEBHOOK_TOKEN_SESSION_KEY, clean);
    } else {
      window.sessionStorage.removeItem(WHATSAPP_WEBHOOK_TOKEN_SESSION_KEY);
    }
  } catch {
    // ignore
  }
}

export function isWhatsAppDiaryConnected(cfg: WhatsAppDiaryConfig): boolean {
  if (cfg.mode === 'numero') return isValidWhatsAppPhone(cfg.phone);
  if (cfg.mode === 'comunidad') {
    return (
      cfg.communityName.trim().length >= 2 ||
      validateWhatsAppCommunityUrl(cfg.communityUrl).url !== '' ||
      isValidWhatsAppPhone(cfg.phone)
    );
  }
  return validateWhatsAppWebhookUrl(cfg.webhookUrl).ok;
}

/** Da formato limpio y legible a una nota del Diario para enviarla por WhatsApp. */
export function formatDiaryEntryForWhatsApp(
  entry: WhatsAppNotePayload,
  cfg: WhatsAppDiaryConfig
): string {
  const lines: string[] = [];

  if (cfg.includeMetadata) {
    const header = cfg.communityName.trim()
      ? `*Diario S.O.P. V6 · ${cfg.communityName.trim()}*`
      : '*Diario S.O.P. V6*';
    lines.push(header);
    const meta: string[] = [];
    if (entry.fecha) meta.push(`Fecha: ${entry.fecha}`);
    if (entry.diarioTipo) meta.push(`Diario: ${entry.diarioTipo}`);
    if (entry.proyecto) meta.push(`Proyecto: ${entry.proyecto}`);
    if (entry.canon && entry.canon !== 'Sin Asignar') meta.push(`Canon: ${entry.canon}`);
    if (meta.length > 0) lines.push(meta.join(' · '));
    lines.push('');
  }

  const body = entry.texto.trim();
  if (body) {
    lines.push(body);
  } else if (entry.tieneDibujo) {
    lines.push('(Nota con dibujo guardado en S.O.P. V6)');
  }

  return lines.join('\n').trim().slice(0, 3500);
}

/**
 * Construye el enlace oficial de WhatsApp:
 * - Modo "numero": https://wa.me/{telefono}?text=... (abre directo el chat con ese número).
 * - Modo "comunidad": https://api.whatsapp.com/send?text=... (abre el selector de WhatsApp para elegir tu Comunidad/Grupo y enviar en 1 toque).
 */
export function buildWhatsAppShareUrl(
  entry: WhatsAppNotePayload,
  cfg: WhatsAppDiaryConfig
): string {
  const message = formatDiaryEntryForWhatsApp(entry, cfg);
  const encoded = encodeURIComponent(message);

  if (cfg.mode === 'numero' && isValidWhatsAppPhone(cfg.phone)) {
    const digits = sanitizeWhatsAppPhone(cfg.phone);
    return `https://wa.me/${digits}?text=${encoded}`;
  }

  return `https://api.whatsapp.com/send?text=${encoded}`;
}

/** Envía una nota automáticamente mediante POST a un webhook/bot externo de WhatsApp (ej. Evolution API, Make, n8n, UltraMsg). */
export async function sendDiaryEntryViaWhatsAppWebhook(params: {
  entry: WhatsAppNotePayload;
  cfg: WhatsAppDiaryConfig;
  token?: string;
}): Promise<{ ok: boolean; message: string }> {
  const check = validateWhatsAppWebhookUrl(params.cfg.webhookUrl);
  if (!check.ok || !check.url) {
    return { ok: false, message: check.error || 'Configura una URL válida de webhook.' };
  }

  const text = formatDiaryEntryForWhatsApp(params.entry, params.cfg);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const cleanToken = (params.token || '').trim();
  if (cleanToken) {
    headers['Authorization'] = `Bearer ${cleanToken}`;
  }

  try {
    const res = await fetch(check.url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        source: 'SOP_V6_DIARY',
        target: params.cfg.webhookTarget.trim() || sanitizeWhatsAppPhone(params.cfg.phone) || undefined,
        communityName: params.cfg.communityName.trim() || undefined,
        message: text,
        entry: {
          fecha: params.entry.fecha,
          diarioTipo: params.entry.diarioTipo,
          proyecto: params.entry.proyecto,
          canon: params.entry.canon,
          texto: params.entry.texto,
        },
      }),
    });

    if (!res.ok) {
      return {
        ok: false,
        message: `El webhook de WhatsApp respondió HTTP ${res.status}. Revisa tu URL o token.`,
      };
    }

    return {
      ok: true,
      message: 'Nota enviada automáticamente a tu webhook de WhatsApp.',
    };
  } catch {
    return {
      ok: false,
      message:
        'No se pudo conectar con el webhook de WhatsApp. Verifica tu conexión y que el servidor permita CORS.',
    };
  }
}
