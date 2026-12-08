import {
  sanitizeAgendaAiSlots,
  type AgendaAiRequestPayload,
  type AgendaAiResponse,
} from './agendaAi';

export const GEMINI_SESSION_STORAGE_KEY = 'sop_v6_gemini_session_cfg';

export type GeminiConnectionMode = 'direct' | 'proxy';

export interface GeminiModelOption {
  id: string;
  label: string;
  hint: string;
}

export const GEMINI_FREE_MODELS: GeminiModelOption[] = [
  {
    id: 'gemini-2.5-flash',
    label: 'gemini-2.5-flash',
    hint: 'Por defecto · Equilibrado y compatible con nivel gratuito',
  },
  {
    id: 'gemini-2.5-flash-lite',
    label: 'gemini-2.5-flash-lite',
    hint: 'Ultra rápido · Mayor cuota en nivel gratuito',
  },
  {
    id: 'gemini-3.1-flash-lite',
    label: 'gemini-3.1-flash-lite',
    hint: 'Flash Lite 3.1 · Respuestas ágiles',
  },
  {
    id: 'gemini-4-hydrogen',
    label: 'gemini-4-hydrogen',
    hint: 'Gemini 4 Flash · Razonamiento conversacional',
  },
];

export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';

export interface GeminiSessionConfig {
  mode: GeminiConnectionMode;
  proxyUrl: string;
  apiKey: string;
  model: string;
  systemInstruction: string;
}

export interface GeminiRestPart {
  text: string;
}

export interface GeminiRestMessage {
  role: 'user' | 'model';
  parts: GeminiRestPart[];
}

export function getDefaultGeminiSessionConfig(): GeminiSessionConfig {
  return {
    mode: 'direct',
    proxyUrl: '',
    apiKey: '',
    model: DEFAULT_GEMINI_MODEL,
    systemInstruction: '',
  };
}

/** Lee la configuración de IA exclusivamente desde sessionStorage (se borra al cerrar la pestaña). */
export function loadGeminiSessionConfig(): GeminiSessionConfig {
  const defaults = getDefaultGeminiSessionConfig();
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.sessionStorage.getItem(GEMINI_SESSION_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<GeminiSessionConfig>;
    const allowedModels = new Set(GEMINI_FREE_MODELS.map((m) => m.id));
    const model =
      typeof parsed.model === 'string' && allowedModels.has(parsed.model)
        ? parsed.model
        : DEFAULT_GEMINI_MODEL;
    return {
      mode: parsed.mode === 'proxy' ? 'proxy' : 'direct',
      proxyUrl: typeof parsed.proxyUrl === 'string' ? parsed.proxyUrl.trim().slice(0, 500) : '',
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey.trim().slice(0, 256) : '',
      model,
      systemInstruction:
        typeof parsed.systemInstruction === 'string'
          ? parsed.systemInstruction.slice(0, 2000)
          : '',
    };
  } catch {
    return defaults;
  }
}

/** Guarda la configuración únicamente en sessionStorage (nunca localStorage ni código fuente). */
export function saveGeminiSessionConfig(cfg: GeminiSessionConfig): void {
  if (typeof window === 'undefined') return;
  try {
    const clean: GeminiSessionConfig = {
      mode: cfg.mode === 'proxy' ? 'proxy' : 'direct',
      proxyUrl: cfg.proxyUrl.trim().slice(0, 500),
      apiKey: cfg.apiKey.trim().slice(0, 256),
      model: cfg.model || DEFAULT_GEMINI_MODEL,
      systemInstruction: cfg.systemInstruction.trim().slice(0, 2000),
    };
    window.sessionStorage.setItem(GEMINI_SESSION_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Ignorar si sessionStorage está restringido
  }
}

export function clearGeminiSessionConfig(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(GEMINI_SESSION_STORAGE_KEY);
  } catch {
    // ignore
  }
}

/** Valida que la URL del Modo Proxy use https:// (o http:// solo en localhost/127.0.0.1). */
export function validateProxyUrl(raw: string): { ok: boolean; url?: string; error?: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: 'Ingresa la URL de tu endpoint Proxy (POST).' };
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
        error: 'La URL del proxy debe comenzar con https:// (o http://localhost para pruebas locales).',
      };
    }
    return { ok: true, url: parsed.toString() };
  } catch {
    return {
      ok: false,
      error: 'La URL del proxy no tiene un formato válido (ejemplo: https://tu-worker.workers.dev/gemini).',
    };
  }
}

export function isGeminiConfigReady(cfg: GeminiSessionConfig): boolean {
  if (cfg.mode === 'proxy') {
    return validateProxyUrl(cfg.proxyUrl).ok;
  }
  return cfg.apiKey.trim().length >= 10;
}

/** Convierte el historial en memoria al arreglo de turnos con roles oficiales "user" y "model". */
export function buildGeminiContents(
  messages: Array<{ role: 'user' | 'assistant' | 'model'; content: string }>,
  forceProposal = false
): GeminiRestMessage[] {
  const contents: GeminiRestMessage[] = [];

  for (const msg of messages.slice(-18)) {
    const text = msg.content.trim().slice(0, 1800);
    if (!text) continue;
    const role: 'user' | 'model' = msg.role === 'user' ? 'user' : 'model';
    // Gemini REST exige que el historial comience con un mensaje de rol "user"
    if (contents.length === 0 && role === 'model') continue;

    const last = contents[contents.length - 1];
    if (last && last.role === role) {
      last.parts[0].text += `\n\n${text}`;
    } else {
      contents.push({ role, parts: [{ text }] });
    }
  }

  if (forceProposal && contents.length > 0) {
    const last = contents[contents.length - 1];
    const directive =
      '[Genera ahora una propuesta concreta de bloques horarios basada en lo que hemos conversado.]';
    if (last.role === 'user') {
      last.parts[0].text += `\n\n${directive}`;
    } else {
      contents.push({ role: 'user', parts: [{ text: directive }] });
    }
  }

  return contents;
}

/** Construye system_instruction combinando el contexto vivo de S.O.P. V6 + instrucciones personalizadas del usuario. */
export function buildSopSystemInstruction(
  payload: AgendaAiRequestPayload,
  customSystemInstruction = ''
): string {
  const daysSummary = payload.targetDays.map((d) => `${d.dia} (${d.isoDate})`).join(', ');
  const catsSummary = payload.categorias
    .map(
      (c) =>
        `- "${c.key}" (asignadas esta semana: ${(c.actuales ?? 0).toFixed(1)}h / meta semanal: ${c.meta}h)`
    )
    .join('\n');

  const occupiedSummary =
    payload.existingOccupied.length > 0
      ? payload.existingOccupied
          .map(
            (o) =>
              `${o.dia} ${String(o.hora).padStart(2, '0')}:00 -> ${o.categoria}${o.actividad ? ` (${o.actividad})` : ''}`
          )
          .join('\n')
      : 'Ninguna hora ocupada todavía en este alcance.';

  const ctx = payload.contextoSop ?? {};
  const ctxLines: string[] = [];
  if (ctx.proyecto) ctxLines.push(`- Proyecto activo: ${ctx.proyecto}`);
  if (ctx.diario) ctxLines.push(`- Diario activo: ${ctx.diario}`);
  if (ctx.tipoSemana || ctx.modoSemana) {
    ctxLines.push(
      `- Ritmo de la semana: ${[ctx.tipoSemana, ctx.modoSemana].filter(Boolean).join(' · ')}`
    );
  }
  if (ctx.objetivoSemana) ctxLines.push(`- Objetivo de la semana: ${ctx.objetivoSemana}`);
  if (ctx.enfoques && ctx.enfoques.length > 0) {
    ctxLines.push(`- Enfoques estratégicos:\n  * ${ctx.enfoques.join('\n  * ')}`);
  }
  if (ctx.tareasPendientes && ctx.tareasPendientes.length > 0) {
    ctxLines.push(`- Tareas pendientes registradas:\n  * ${ctx.tareasPendientes.join('\n  * ')}`);
  }
  if (ctx.rangosActivos && ctx.rangosActivos.length > 0) {
    ctxLines.push(`- Sprints/rangos activos:\n  * ${ctx.rangosActivos.join('\n  * ')}`);
  }
  if (ctx.clusterDia && ctx.clusterDia.length > 0) {
    ctxLines.push(`- Clúster de habilidad del día:\n  * ${ctx.clusterDia.join('\n  * ')}`);
  }

  const parts = [
    'Eres el copiloto conversacional de planificación de S.O.P. V6 (Sistema Operativo Personal 24h).',
    'Tu objetivo es entender con profundidad qué está haciendo el usuario, sus compromisos, energía y metas antes y durante el diseño de su agenda.',
    '',
    'Estilo conversacional:',
    '- Responde en español natural, claro, cercano y estratégico.',
    '- Conecta tu respuesta con su proyecto activo, tareas pendientes, rangos y metas semanales.',
    '- Si el usuario apenas cuenta en qué está trabajando o faltan datos clave (horarios fijos, prioridad principal, descansos), haz 1 o 2 preguntas concretas y devuelve `bloques: []` y `listoParaAplicar: false` (salvo que pida la propuesta ya).',
    '- Cuando entregues o ajustes una propuesta de agenda, explica brevemente tu estrategia en `mensaje`, llena `bloques`, pon `listoParaAplicar: true` y sugiere 2 o 3 `preguntasRapidas` cortas (máx. 55 caracteres).',
    '',
    'Reglas estrictas para `bloques`:',
    '1. Usa ÚNICAMENTE valores exactos de "dia" y "categoria" de las listas permitidas.',
    '2. Cada "hora" debe ser entero entre 0 y 23.',
    payload.onlyEmpty
      ? '3. NO sobrescribas pares (dia, hora) que ya figuran como ocupados.'
      : '3. Puedes reorganizar horas ya ocupadas si la conversación lo pide.',
    '4. Cada "actividad" debe ser específica al proyecto/contexto del usuario (máx. 75 caracteres).',
    payload.forceProposal
      ? '5. PRIORIDAD: El usuario pidió generar ahora una propuesta concreta de bloques horarios. Devuelve `bloques` útiles y `listoParaAplicar: true`.'
      : '5. Decide inteligentemente si profundizar con preguntas o entregar/refinar bloques.',
    '',
    '=== CONTEXTO ACTUAL DE S.O.P. V6 ===',
    `Alcance elegido: ${payload.horizonLabel || (payload.scope === 'day' ? 'Un solo día' : 'Semana completa')} (${payload.weekLabel}).`,
    ...(payload.horizonTotalDays && payload.horizonTotalDays > 7
      ? [
          `IMPORTANTE (Horizonte extendido de ${payload.horizonTotalDays} días): Diseña una plantilla maestra semanal equilibrada y sostenible usando los días permitidos (${daysSummary}). Al aprobarse, S.O.P. V6 replicará automáticamente ese patrón en los ${payload.horizonTotalDays} días del horizonte elegido respetando huecos ocupados.`,
        ]
      : []),
    `Días objetivo permitidos: ${daysSummary}`,
    '',
    ctxLines.length > 0 ? ctxLines.join('\n') : '- Sin contexto adicional cargado aún.',
    '',
    'Categorías permitidas (usa la clave exacta entre comillas) y avance semanal:',
    catsSummary,
    '',
    'Horas actualmente ocupadas en el alcance:',
    occupiedSummary,
  ];

  const extra = customSystemInstruction.trim();
  if (extra) {
    parts.push('', '=== INSTRUCCIONES PERSONALIZADAS DEL USUARIO ===', extra);
  }

  return parts.join('\n');
}

const GEMINI_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    mensaje: {
      type: 'STRING',
      description:
        'Respuesta conversacional clara y reflexiva en español que demuestra comprensión del contexto del usuario.',
    },
    preguntasRapidas: {
      type: 'ARRAY',
      description: '2 o 3 respuestas cortas sugeridas (máx. 55 caracteres cada una).',
      items: { type: 'STRING' },
    },
    listoParaAplicar: {
      type: 'BOOLEAN',
      description:
        'true si incluye bloques concretos listos para aplicar; false si primero hace preguntas.',
    },
    bloques: {
      type: 'ARRAY',
      description: 'Bloques horarios propuestos (vacío [] mientras conversa para entender mejor).',
      items: {
        type: 'OBJECT',
        properties: {
          dia: { type: 'STRING' },
          hora: { type: 'INTEGER' },
          categoria: { type: 'STRING' },
          actividad: { type: 'STRING' },
        },
        required: ['dia', 'hora', 'categoria', 'actividad'],
      },
    },
  },
  required: ['mensaje', 'preguntasRapidas', 'listoParaAplicar', 'bloques'],
};

function normalizeCategoryFromAllowed(raw: string, allowedKeys: string[]): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (allowedKeys.includes(trimmed)) return trimmed;
  const lower = trimmed.toLowerCase();
  const exact = allowedKeys.find((k) => k.toLowerCase() === lower);
  if (exact) return exact;
  const stripped = lower.replace(/^[^\p{L}\p{N}]+/u, '').trim();
  if (!stripped) return null;
  return (
    allowedKeys.find((k) => {
      const ks = k.toLowerCase().replace(/^[^\p{L}\p{N}]+/u, '').trim();
      return ks === stripped || ks.includes(stripped) || stripped.includes(ks);
    }) ?? null
  );
}

function classifyHttpError(status: number, rawMessage: string, mode: GeminiConnectionMode): string {
  const upper = rawMessage.toUpperCase();
  if (status === 429 || upper.includes('RESOURCE_EXHAUSTED') || upper.includes('QUOTA')) {
    return 'Se alcanzó el límite de cuota gratuita (HTTP 429). Espera unos momentos o prueba cambiar al modelo gemini-2.5-flash-lite en Configuración IA.';
  }
  if (
    status === 401 ||
    status === 403 ||
    upper.includes('API_KEY_INVALID') ||
    upper.includes('API KEY NOT VALID') ||
    upper.includes('PERMISSION_DENIED')
  ) {
    return mode === 'direct'
      ? 'Tu API Key de Google AI Studio fue rechazada o es inválida. Revisa la clave en Configuración IA.'
      : 'El endpoint Proxy rechazó la solicitud por permisos o autenticación (HTTP 401/403).';
  }
  if (status === 404 || upper.includes('NOT_FOUND')) {
    return mode === 'direct'
      ? 'El modelo seleccionado no estuvo disponible. Prueba elegir gemini-2.5-flash en Configuración IA.'
      : 'No se encontró la URL del Proxy configurada (HTTP 404). Verifica la ruta en Configuración IA.';
  }
  if (status === 503 || upper.includes('UNAVAILABLE') || upper.includes('HIGH DEMAND')) {
    return 'Google Gemini está experimentando alta demanda temporal (HTTP 503). Pulsa Reintentar en unos segundos.';
  }
  if (status === 400) {
    return rawMessage
      ? `Solicitud rechazada por Gemini (HTTP 400): ${rawMessage.slice(0, 180)}`
      : 'Solicitud inválida (HTTP 400). Revisa la configuración o la API Key en Configuración IA.';
  }
  return `No se pudo obtener respuesta de la IA (HTTP ${status}). Intenta nuevamente.`;
}

function extractTextFromGeminiJson(data: Record<string, unknown>): string | null {
  const candidates = data.candidates;
  if (Array.isArray(candidates) && candidates.length > 0) {
    const first = candidates[0] as { content?: { parts?: Array<{ text?: unknown }> } };
    const parts = first?.content?.parts;
    if (Array.isArray(parts)) {
      const joined = parts
        .map((p) => (typeof p?.text === 'string' ? p.text : ''))
        .join('')
        .trim();
      if (joined) return joined;
    }
  }
  if (typeof data.text === 'string' && data.text.trim()) return data.text.trim();
  if (typeof data.reply === 'string' && data.reply.trim()) return data.reply.trim();
  return null;
}

/**
 * Envía el historial conversacional directamente desde el navegador (100% compatible con GitHub Pages):
 * - Modo Directo: POST https://generativelanguage.googleapis.com/v1beta/models/{modelo}:generateContent con header x-goog-api-key.
 * - Modo Proxy: POST a la URL externa configurada por el usuario.
 */
export async function sendGeminiChatRequest(params: {
  config: GeminiSessionConfig;
  payload: AgendaAiRequestPayload;
  signal?: AbortSignal;
}): Promise<AgendaAiResponse> {
  const { config, payload, signal } = params;

  let endpointUrl = '';
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (config.mode === 'proxy') {
    const check = validateProxyUrl(config.proxyUrl);
    if (!check.ok || !check.url) {
      return { ok: false, error: check.error || 'Configura una URL válida en Configuración IA.' };
    }
    endpointUrl = check.url;
  } else {
    const key = config.apiKey.trim();
    if (key.length < 10) {
      return {
        ok: false,
        error: 'Pega tu API Key de Google AI Studio (o cambia a Modo Proxy) en Configuración IA.',
      };
    }
    const modelId = encodeURIComponent(config.model || DEFAULT_GEMINI_MODEL);
    endpointUrl = `https://generativelanguage.googleapis.com/v1beta/models/${modelId}:generateContent`;
    headers['x-goog-api-key'] = key;
  }

  const contents = buildGeminiContents(payload.messages, payload.forceProposal);
  if (contents.length === 0) {
    return { ok: false, error: 'Escribe un mensaje para comenzar la conversación.' };
  }

  const systemText = buildSopSystemInstruction(payload, config.systemInstruction);
  const requestBody: Record<string, unknown> = {
    system_instruction: {
      parts: [{ text: systemText }],
    },
    contents,
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: GEMINI_RESPONSE_SCHEMA,
    },
  };

  if (config.mode === 'proxy') {
    requestBody.model = config.model || DEFAULT_GEMINI_MODEL;
  }

  try {
    const res = await fetch(endpointUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(requestBody),
      signal,
    });

    const rawText = await res.text();
    let jsonData: Record<string, unknown> | null = null;
    try {
      jsonData = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : null;
    } catch {
      jsonData = null;
    }

    if (!res.ok) {
      const apiErrObj =
        jsonData && typeof jsonData.error === 'object' && jsonData.error !== null
          ? (jsonData.error as { message?: unknown })
          : null;
      const errDetail =
        typeof apiErrObj?.message === 'string'
          ? apiErrObj.message
          : typeof jsonData?.error === 'string'
            ? jsonData.error
            : rawText.slice(0, 200);
      return {
        ok: false,
        error: classifyHttpError(res.status, errDetail, config.mode),
      };
    }

    if (!jsonData) {
      return {
        ok: false,
        error: 'La respuesta recibida no es JSON válido. Revisa la configuración del endpoint.',
      };
    }

    // Soporta tanto respuesta directa de Proxy estructurada ({ mensaje, bloques }) como formato oficial Gemini REST
    let parsedStructured: Record<string, unknown> | null = null;
    if (typeof jsonData.mensaje === 'string' || Array.isArray(jsonData.bloques)) {
      parsedStructured = jsonData;
    } else {
      const modelText = extractTextFromGeminiJson(jsonData);
      if (!modelText) {
        return {
          ok: false,
          error: 'Gemini devolvió una respuesta vacía. Intenta reformular tu mensaje.',
        };
      }
      try {
        const maybeObj = JSON.parse(modelText) as unknown;
        if (maybeObj && typeof maybeObj === 'object' && !Array.isArray(maybeObj)) {
          parsedStructured = maybeObj as Record<string, unknown>;
        } else {
          parsedStructured = { mensaje: modelText, bloques: [], preguntasRapidas: [] };
        }
      } catch {
        // Si el proxy devolvió texto conversacional libre sin JSON estructurado, lo mostramos íntegro
        parsedStructured = { mensaje: modelText, bloques: [], preguntasRapidas: [] };
      }
    }

    const allowedCatKeys = payload.categorias.map((c) => c.key);
    const normalizedRawBlocks = Array.isArray(parsedStructured.bloques)
      ? parsedStructured.bloques.map((item) => {
          if (!item || typeof item !== 'object') return item;
          const b = item as Record<string, unknown>;
          const mappedCat =
            typeof b.categoria === 'string'
              ? normalizeCategoryFromAllowed(b.categoria, allowedCatKeys)
              : null;
          return mappedCat ? { ...b, categoria: mappedCat } : b;
        })
      : [];

    const occupiedKeys = new Set(payload.existingOccupied.map((o) => `${o.dia}|${o.hora}`));
    const cleanSlots = sanitizeAgendaAiSlots(normalizedRawBlocks, {
      allowedDays: payload.targetDays.map((d) => d.dia),
      allowedCategories: allowedCatKeys,
      occupiedKeys,
      onlyEmpty: payload.onlyEmpty,
    });

    const mensaje =
      typeof parsedStructured.mensaje === 'string' && parsedStructured.mensaje.trim()
        ? parsedStructured.mensaje.trim().slice(0, 2000)
        : 'Listo, revisa la propuesta.';

    const preguntasRapidas = Array.isArray(parsedStructured.preguntasRapidas)
      ? parsedStructured.preguntasRapidas
          .filter((q): q is string => typeof q === 'string' && q.trim().length > 0)
          .map((q) => q.trim().slice(0, 65))
          .slice(0, 3)
      : [];

    return {
      ok: true,
      mensaje,
      resumen: mensaje,
      preguntasRapidas,
      listoParaAplicar: Boolean(parsedStructured.listoParaAplicar) && cleanSlots.length > 0,
      bloques: cleanSlots,
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { ok: false, error: 'Solicitud cancelada.' };
    }
    return {
      ok: false,
      error:
        config.mode === 'proxy'
          ? 'No se pudo conectar con la URL del Proxy. Verifica tu conexión y que el servidor proxy permita CORS desde este dominio.'
          : 'No se pudo conectar con la API de Google Gemini. Verifica tu conexión a internet e inténtalo de nuevo.',
    };
  }
}
