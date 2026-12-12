import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_DAYS = new Set([
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
  'Domingo',
]);

interface TargetDayInput {
  dia: string;
  isoDate: string;
}

interface CategoryInput {
  key: string;
  nombre: string;
  meta: number;
  actuales?: number;
}

interface OccupiedSlotInput {
  dia: string;
  hora: number;
  categoria: string;
  actividad: string;
}

interface ChatMessageInput {
  role: 'user' | 'assistant';
  content: string;
}

interface SopContextInput {
  proyecto?: string;
  diario?: string;
  tipoSemana?: string;
  modoSemana?: string;
  objetivoSemana?: string;
  enfoques?: string[];
  tareasPendientes?: string[];
  rangosActivos?: string[];
  clusterDia?: string[];
}

interface ProposedSlot {
  dia: string;
  hora: number;
  categoria: string;
  actividad: string;
}

// Lightweight sliding-window rate limiter (25 requests / 60s per IP)
const rateBuckets = new Map<string, number[]>();
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 25;

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const prev = rateBuckets.get(ip) ?? [];
  const recent = prev.filter((ts) => now - ts < RATE_WINDOW_MS);
  if (recent.length >= RATE_MAX_REQUESTS) {
    rateBuckets.set(ip, recent);
    return true;
  }
  recent.push(now);
  rateBuckets.set(ip, recent);
  if (rateBuckets.size > 500) {
    for (const [k, list] of rateBuckets.entries()) {
      if (list.every((ts) => now - ts >= RATE_WINDOW_MS)) {
        rateBuckets.delete(k);
      }
    }
  }
  return false;
}

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function normalizeCategoryKey(raw: string, allowedKeys: string[]): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (allowedKeys.includes(trimmed)) return trimmed;
  const lower = trimmed.toLowerCase();
  const exactCi = allowedKeys.find((k) => k.toLowerCase() === lower);
  if (exactCi) return exactCi;
  const stripped = lower.replace(/^[^\p{L}\p{N}]+/u, '').trim();
  if (!stripped) return null;
  const partial = allowedKeys.find((k) => {
    const kStripped = k.toLowerCase().replace(/^[^\p{L}\p{N}]+/u, '').trim();
    return kStripped === stripped || kStripped.includes(stripped) || stripped.includes(kStripped);
  });
  return partial ?? null;
}

function sanitizeStringList(raw: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw.slice(0, maxItems)) {
    if (typeof item !== 'string') continue;
    const clean = item.trim().replace(/\s+/g, ' ').slice(0, maxLen);
    if (clean) out.push(clean);
  }
  return out;
}

function validateAgendaRequest(body: unknown):
  | {
      ok: true;
      data: {
        messages: ChatMessageInput[];
        scope: 'day' | 'week';
        onlyEmpty: boolean;
        forceProposal: boolean;
        weekLabel: string;
        targetDays: TargetDayInput[];
        categorias: CategoryInput[];
        existingOccupied: OccupiedSlotInput[];
        contextoSop: SopContextInput;
      };
    }
  | { ok: false; error: string } {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Solicitud JSON inválida.' };
  }
  const obj = body as Record<string, unknown>;

  // Soporta tanto conversación multi-turno (`messages`) como `prompt` directo
  const messages: ChatMessageInput[] = [];
  if (Array.isArray(obj.messages) && obj.messages.length > 0) {
    for (const m of obj.messages.slice(-16)) {
      if (!m || typeof m !== 'object') continue;
      const msg = m as Record<string, unknown>;
      const role = msg.role === 'assistant' ? 'assistant' : msg.role === 'user' ? 'user' : null;
      const content = typeof msg.content === 'string' ? msg.content.trim().slice(0, 1500) : '';
      if (role && content.length >= 1) {
        messages.push({ role, content });
      }
    }
  } else if (typeof obj.prompt === 'string' && obj.prompt.trim().length >= 3) {
    messages.push({ role: 'user', content: obj.prompt.trim().slice(0, 1500) });
  }

  const hasUserMsg = messages.some((m) => m.role === 'user' && m.content.length >= 2);
  if (!hasUserMsg) {
    return {
      ok: false,
      error: 'Escribe un mensaje con lo que estás trabajando o cómo quieres organizar tu agenda.',
    };
  }

  const scope = obj.scope === 'week' ? 'week' : obj.scope === 'day' ? 'day' : null;
  if (!scope) {
    return { ok: false, error: 'El alcance debe ser "day" o "week".' };
  }

  const onlyEmpty = obj.onlyEmpty !== false;
  const forceProposal = obj.forceProposal === true;
  const weekLabel =
    typeof obj.weekLabel === 'string' ? obj.weekLabel.trim().slice(0, 100) : 'Semana activa';

  if (!Array.isArray(obj.targetDays) || obj.targetDays.length < 1 || obj.targetDays.length > 7) {
    return { ok: false, error: 'Debes indicar entre 1 y 7 días objetivo válidos.' };
  }
  const targetDays: TargetDayInput[] = [];
  for (const entry of obj.targetDays) {
    if (!entry || typeof entry !== 'object') continue;
    const e = entry as Record<string, unknown>;
    const dia = typeof e.dia === 'string' ? e.dia.trim() : '';
    const isoDate = typeof e.isoDate === 'string' ? e.isoDate.trim().slice(0, 20) : '';
    if (ALLOWED_DAYS.has(dia)) {
      targetDays.push({ dia, isoDate });
    }
  }
  if (targetDays.length === 0) {
    return { ok: false, error: 'No se encontraron días válidos en la solicitud.' };
  }

  if (!Array.isArray(obj.categorias) || obj.categorias.length < 1 || obj.categorias.length > 30) {
    return { ok: false, error: 'Se requiere al menos una categoría activa de S.O.P.' };
  }
  const categorias: CategoryInput[] = [];
  for (const cat of obj.categorias) {
    if (!cat || typeof cat !== 'object') continue;
    const c = cat as Record<string, unknown>;
    const key = typeof c.key === 'string' ? c.key.trim().slice(0, 80) : '';
    const nombre = typeof c.nombre === 'string' ? c.nombre.trim().slice(0, 80) : key;
    const meta = Number.isFinite(Number(c.meta)) ? Math.max(0, Math.min(168, Number(c.meta))) : 0;
    const actuales = Number.isFinite(Number(c.actuales))
      ? Math.max(0, Math.min(168, Number(c.actuales)))
      : 0;
    if (key && key !== 'Sin Asignar') {
      categorias.push({ key, nombre, meta, actuales });
    }
  }
  if (categorias.length === 0) {
    return { ok: false, error: 'No hay categorías asignables disponibles.' };
  }

  const existingOccupied: OccupiedSlotInput[] = [];
  if (Array.isArray(obj.existingOccupied)) {
    for (const item of obj.existingOccupied.slice(0, 168)) {
      if (!item || typeof item !== 'object') continue;
      const it = item as Record<string, unknown>;
      const dia = typeof it.dia === 'string' ? it.dia.trim() : '';
      const hora = Number(it.hora);
      if (!ALLOWED_DAYS.has(dia) || !Number.isInteger(hora) || hora < 0 || hora > 23) continue;
      existingOccupied.push({
        dia,
        hora,
        categoria: typeof it.categoria === 'string' ? it.categoria.trim().slice(0, 80) : '',
        actividad: typeof it.actividad === 'string' ? it.actividad.trim().slice(0, 100) : '',
      });
    }
  }

  const rawCtx =
    obj.contextoSop && typeof obj.contextoSop === 'object'
      ? (obj.contextoSop as Record<string, unknown>)
      : {};
  const contextoSop: SopContextInput = {
    proyecto: typeof rawCtx.proyecto === 'string' ? rawCtx.proyecto.trim().slice(0, 120) : '',
    diario: typeof rawCtx.diario === 'string' ? rawCtx.diario.trim().slice(0, 120) : '',
    tipoSemana: typeof rawCtx.tipoSemana === 'string' ? rawCtx.tipoSemana.trim().slice(0, 80) : '',
    modoSemana: typeof rawCtx.modoSemana === 'string' ? rawCtx.modoSemana.trim().slice(0, 80) : '',
    objetivoSemana:
      typeof rawCtx.objetivoSemana === 'string' ? rawCtx.objetivoSemana.trim().slice(0, 200) : '',
    enfoques: sanitizeStringList(rawCtx.enfoques, 8, 160),
    tareasPendientes: sanitizeStringList(rawCtx.tareasPendientes, 15, 140),
    rangosActivos: sanitizeStringList(rawCtx.rangosActivos, 10, 140),
    clusterDia: sanitizeStringList(rawCtx.clusterDia, 9, 140),
  };

  return {
    ok: true,
    data: {
      messages,
      scope,
      onlyEmpty,
      forceProposal,
      weekLabel,
      targetDays,
      categorias,
      existingOccupied,
      contextoSop,
    },
  };
}

function classifyGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const upper = raw.toUpperCase();
  if (upper.includes('API_KEY_INVALID') || upper.includes('PERMISSION_DENIED') || upper.includes('403')) {
    return {
      status: 403,
      message:
        'La clave de Gemini API fue rechazada o no tiene permisos. Verifica la configuración en Settings > Secrets.',
    };
  }
  if (upper.includes('RESOURCE_EXHAUSTED') || upper.includes('429')) {
    return {
      status: 429,
      message:
        'Se alcanzó el límite de cuota de Gemini API en este momento. Intenta de nuevo en unos momentos o revisa tu plan en Settings > Secrets.',
    };
  }
  if (upper.includes('UNAVAILABLE') || upper.includes('HIGH DEMAND') || upper.includes('503')) {
    return {
      status: 503,
      message:
        'El servicio de IA está experimentando alta demanda temporal en este momento. Intenta nuevamente en unos segundos.',
    };
  }
  if (upper.includes('NOT_FOUND') || upper.includes('404')) {
    return {
      status: 502,
      message: 'El modelo de IA solicitado no estuvo disponible temporalmente. Intenta de nuevo.',
    };
  }
  return {
    status: 502,
    message: 'No se pudo generar la respuesta del asistente de IA en este momento. Intenta de nuevo.',
  };
}

async function generateWithRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const raw = err instanceof Error ? err.message : String(err ?? '');
      const upper = raw.toUpperCase();
      if (
        upper.includes('API_KEY_INVALID') ||
        upper.includes('PERMISSION_DENIED') ||
        upper.includes('RESOURCE_EXHAUSTED') ||
        upper.includes('400') ||
        upper.includes('403') ||
        upper.includes('429')
      ) {
        throw err;
      }
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 600 * attempt));
      }
    }
  }
  throw lastErr;
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '150kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      aiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    });
  });

  app.post('/api/agenda-ai', async (req: Request, res: Response) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (isRateLimited(clientIp)) {
      res.status(429).json({
        ok: false,
        error: 'Demasiadas solicitudes al asistente de IA. Espera un minuto e intenta de nuevo.',
      });
      return;
    }

    const validated = validateAgendaRequest(req.body);
    if (!validated.ok) {
      res.status(400).json({ ok: false, error: validated.error });
      return;
    }

    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        ok: false,
        error:
          'El asistente de IA requiere una clave configurada en el servidor (Settings > Secrets).',
      });
      return;
    }

    const {
      messages,
      scope,
      onlyEmpty,
      forceProposal,
      weekLabel,
      targetDays,
      categorias,
      existingOccupied,
      contextoSop,
    } = validated.data;

    const allowedDaysSet = new Set(targetDays.map((d) => d.dia));
    const allowedCatKeys = categorias.map((c) => c.key);
    const occupiedSet = new Set(existingOccupied.map((o) => `${o.dia}|${o.hora}`));

    const daysSummary = targetDays.map((d) => `${d.dia} (${d.isoDate})`).join(', ');
    const catsSummary = categorias
      .map(
        (c) =>
          `- "${c.key}" (asignadas esta semana: ${(c.actuales ?? 0).toFixed(1)}h / meta semanal: ${c.meta}h)`
      )
      .join('\n');
    const occupiedSummary =
      existingOccupied.length > 0
        ? existingOccupied
            .map(
              (o) =>
                `${o.dia} ${String(o.hora).padStart(2, '0')}:00 -> ${o.categoria}${o.actividad ? ` (${o.actividad})` : ''}`
            )
            .join('\n')
        : 'Ninguna hora ocupada todavía en este alcance.';

    const sopContextLines: string[] = [];
    if (contextoSop.proyecto) sopContextLines.push(`- Proyecto activo: ${contextoSop.proyecto}`);
    if (contextoSop.diario) sopContextLines.push(`- Diario activo: ${contextoSop.diario}`);
    if (contextoSop.tipoSemana || contextoSop.modoSemana) {
      sopContextLines.push(
        `- Ritmo de la semana: ${[contextoSop.tipoSemana, contextoSop.modoSemana].filter(Boolean).join(' · ')}`
      );
    }
    if (contextoSop.objetivoSemana) {
      sopContextLines.push(`- Objetivo de la semana: ${contextoSop.objetivoSemana}`);
    }
    if (contextoSop.enfoques && contextoSop.enfoques.length > 0) {
      sopContextLines.push(`- Enfoques estratégicos:\n  * ${contextoSop.enfoques.join('\n  * ')}`);
    }
    if (contextoSop.tareasPendientes && contextoSop.tareasPendientes.length > 0) {
      sopContextLines.push(
        `- Tareas pendientes registradas:\n  * ${contextoSop.tareasPendientes.join('\n  * ')}`
      );
    }
    if (contextoSop.rangosActivos && contextoSop.rangosActivos.length > 0) {
      sopContextLines.push(
        `- Sprints/rangos activos en estos días:\n  * ${contextoSop.rangosActivos.join('\n  * ')}`
      );
    }
    if (contextoSop.clusterDia && contextoSop.clusterDia.length > 0) {
      sopContextLines.push(
        `- Clúster de habilidad del día:\n  * ${contextoSop.clusterDia.join('\n  * ')}`
      );
    }

    const systemInstruction = [
      'Eres el estratega y copiloto conversacional de planificación de S.O.P. V6 (Sistema Operativo Personal 24h).',
      'Tu objetivo es ENTENDER CON PROFUNDIDAD qué está haciendo el usuario, cuál es su contexto real, sus niveles de energía, restricciones y metas semanales, antes y durante el diseño de su agenda.',
      '',
      'Estilo conversacional:',
      '- Habla en español natural, cercano, reflexivo y estratégico (como un buen mentor de productividad personal, sin respuestas robóticas ni genéricas).',
      '- Demuestra que comprendiste lo que está haciendo conectando su mensaje con su proyecto activo, tareas pendientes, rangos y metas semanales de categorías.',
      '- Si el usuario apenas te cuenta en qué está trabajando o faltan datos clave (como hora de despertar/dormir, compromisos fijos o prioridad principal), hazle 1 o 2 preguntas concretas y profundas antes de llenar todo, devolviendo `bloques: []` y `listoParaAplicar: false` (salvo que el usuario pida explícitamente la propuesta ya o `forceProposal` esté activo).',
      '- Cuando ya tengas suficiente claridad —o cuando el usuario te pida proponer/ajustar la agenda— explica brevemente el porqué estratégico de tu distribución en `mensaje`, genera los `bloques` concretos, marca `listoParaAplicar: true`, e invítalo a pedir ajustes si quiere mover algo.',
      '- Incluye siempre 2 o 3 `preguntasRapidas` breves (máx. 55 caracteres cada una) que le faciliten responder o refinar en un toque.',
      '',
      'Reglas técnicas estrictas para `bloques`:',
      '1. Usa ÚNICAMENTE los valores exactos de "dia" y "categoria" de las listas permitidas.',
      '2. Cada "hora" debe ser un entero entre 0 y 23 (formato 24 horas).',
      onlyEmpty
        ? '3. NO propongas ni sobrescribas pares (dia, hora) que ya figuran en las horas ocupadas.'
        : '3. Puedes reorganizar horas ya ocupadas si la conversación así lo pide.',
      '4. Cada "actividad" debe ser específica al proyecto/contexto del usuario (máx. 75 caracteres), nunca genérica.',
      forceProposal
        ? '5. PRIORIDAD EN ESTE TURNO: El usuario pidió generar ya una propuesta concreta de horarios con la información disponible. Devuelve `bloques` útiles y `listoParaAplicar: true`.'
        : '5. Decide de forma inteligente si este turno debe profundizar con preguntas (sin bloques aún) o entregar/refinar una propuesta concreta de bloques.',
      '',
      `=== CONTEXTO ACTUAL DE S.O.P. V6 ===`,
      `Alcance elegido: ${scope === 'day' ? 'Un solo día' : 'Semana completa'} (${weekLabel}).`,
      `Días objetivo permitidos: ${daysSummary}`,
      '',
      sopContextLines.length > 0 ? sopContextLines.join('\n') : '- Sin contexto adicional cargado aún.',
      '',
      'Categorías permitidas (usa la clave exacta entre comillas) y avance semanal:',
      catsSummary,
      '',
      'Horas actualmente ocupadas en el alcance:',
      occupiedSummary,
    ].join('\n');

    // Construimos historial multi-turno real para Gemini (roles 'user' y 'model')
    const contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];
    for (const msg of messages) {
      const geminiRole: 'user' | 'model' = msg.role === 'assistant' ? 'model' : 'user';
      // Gemini requiere que la conversación inicie con 'user'; si el primero es 'model' (saludo inicial), lo omitimos del array porque ya está implícito
      if (contents.length === 0 && geminiRole === 'model') continue;
      const last = contents[contents.length - 1];
      if (last && last.role === geminiRole) {
        last.parts[0].text += `\n\n${msg.content}`;
      } else {
        contents.push({ role: geminiRole, parts: [{ text: msg.content }] });
      }
    }

    if (forceProposal && contents.length > 0) {
      const last = contents[contents.length - 1];
      if (last.role === 'user') {
        last.parts[0].text +=
          '\n\n[Por favor genera ahora una propuesta concreta de bloques horarios basada en nuestra conversación.]';
      } else {
        contents.push({
          role: 'user',
          parts: [
            {
              text: 'Con lo que hemos conversado hasta ahora, propón ya los bloques concretos para mi agenda.',
            },
          ],
        });
      }
    }

    const responseSchema = {
      type: Type.OBJECT,
      properties: {
        mensaje: {
          type: Type.STRING,
          description:
            'Respuesta conversacional profunda y clara en español. Conecta con lo que el usuario está haciendo, razona sobre prioridades/energía y pregunta o explica la propuesta.',
        },
        preguntasRapidas: {
          type: Type.ARRAY,
          description:
            '2 o 3 opciones cortas (máx. 55 caracteres cada una) que el usuario puede pulsar para responder o pedir un ajuste rápido.',
          items: { type: Type.STRING },
        },
        listoParaAplicar: {
          type: Type.BOOLEAN,
          description:
            'true si estás entregando una propuesta concreta de bloques lista para revisar/aplicar; false si primero estás conversando para entender mejor.',
        },
        bloques: {
          type: Type.ARRAY,
          description:
            'Lista de bloques horarios propuestos (vacía [] si primero estás haciendo preguntas para entender mejor).',
          items: {
            type: Type.OBJECT,
            properties: {
              dia: {
                type: Type.STRING,
                description: 'Nombre exacto del día objetivo en español.',
              },
              hora: {
                type: Type.INTEGER,
                description: 'Hora entera entre 0 y 23.',
              },
              categoria: {
                type: Type.STRING,
                description: 'Clave exacta de una categoría permitida.',
              },
              actividad: {
                type: Type.STRING,
                description: 'Descripción concreta y específica de la actividad (máx. 75 caracteres).',
              },
            },
            required: ['dia', 'hora', 'categoria', 'actividad'],
          },
        },
      },
      required: ['mensaje', 'preguntasRapidas', 'listoParaAplicar', 'bloques'],
    };

    try {
      const response = await generateWithRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents,
          config: {
            systemInstruction,
            thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
            responseMimeType: 'application/json',
            responseSchema,
          },
        })
      ).catch(async (primaryErr) => {
        const msg = (
          primaryErr instanceof Error ? primaryErr.message : String(primaryErr ?? '')
        ).toUpperCase();
        if (
          msg.includes('503') ||
          msg.includes('UNAVAILABLE') ||
          msg.includes('HIGH DEMAND') ||
          msg.includes('429') ||
          msg.includes('RESOURCE_EXHAUSTED')
        ) {
          return ai.models.generateContent({
            model: 'gemini-3.1-flash-lite',
            contents,
            config: {
              systemInstruction,
              responseMimeType: 'application/json',
              responseSchema,
            },
          });
        }
        throw primaryErr;
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({
          ok: false,
          error: 'El asistente devolvió una respuesta vacía. Intenta escribir de nuevo.',
        });
        return;
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        res.status(502).json({
          ok: false,
          error: 'No se pudo interpretar la respuesta estructurada de la IA. Intenta de nuevo.',
        });
        return;
      }

      const parsedObj = parsed as {
        mensaje?: unknown;
        resumen?: unknown;
        preguntasRapidas?: unknown;
        listoParaAplicar?: unknown;
        bloques?: unknown;
      };

      const mensaje =
        typeof parsedObj.mensaje === 'string' && parsedObj.mensaje.trim()
          ? parsedObj.mensaje.trim().slice(0, 1400)
          : typeof parsedObj.resumen === 'string' && parsedObj.resumen.trim()
            ? parsedObj.resumen.trim().slice(0, 1400)
            : 'Cuéntame un poco más sobre tus prioridades de hoy para diseñar tu agenda a medida.';

      const preguntasRapidas = sanitizeStringList(parsedObj.preguntasRapidas, 3, 65);

      const rawBlocks = Array.isArray(parsedObj.bloques) ? parsedObj.bloques : [];
      const dedup = new Map<string, ProposedSlot>();

      for (const item of rawBlocks) {
        if (!item || typeof item !== 'object') continue;
        const b = item as Record<string, unknown>;
        const dia = typeof b.dia === 'string' ? b.dia.trim() : '';
        const hora = Number(b.hora);
        if (!allowedDaysSet.has(dia) || !Number.isInteger(hora) || hora < 0 || hora > 23) continue;
        const slotKey = `${dia}|${hora}`;
        if (onlyEmpty && occupiedSet.has(slotKey)) continue;

        const categoria =
          typeof b.categoria === 'string' ? normalizeCategoryKey(b.categoria, allowedCatKeys) : null;
        if (!categoria) continue;

        const actividad =
          typeof b.actividad === 'string' ? b.actividad.trim().replace(/\s+/g, ' ').slice(0, 120) : '';
        if (!actividad) continue;

        dedup.set(slotKey, { dia, hora, categoria, actividad });
      }

      const bloques = Array.from(dedup.values());
      const listoParaAplicar = Boolean(parsedObj.listoParaAplicar) && bloques.length > 0;

      res.json({
        ok: true,
        mensaje,
        resumen: mensaje,
        preguntasRapidas,
        listoParaAplicar,
        bloques,
      });
    } catch (err) {
      console.error('Gemini agenda route error:', err);
      const mapped = classifyGeminiError(err);
      res.status(mapped.status).json({ ok: false, error: mapped.message });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    // Vite 8 still calls transport.connect() inside /@vite/client even when hmr/ws are false,
    // which fails behind single-port preview proxies ("WebSocket closed without opened").
    // Serve the transformed client with HMR WebSocket auto-connect neutralized while preserving
    // updateStyle, removeStyle, createHotContext, injectQuery, and ErrorOverlay exports.
    app.get('/@vite/client', async (_req: Request, res: Response, next: NextFunction) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result?.code) {
          return next();
        }
        const patchedCode = result.code
          .replace(
            /transport\.connect\(createHMRHandler\(handleMessage\)\);?/g,
            '/* HMR WebSocket disabled in middleware mode */ void 0;'
          )
          .replace(
            /setupForwardConsoleHandler\(transport,\s*forwardConsole\);?/g,
            '/* Forward console disabled without HMR WebSocket */ void 0;'
          )
          .replace(
            /else\s+throw\s+new\s+SendBeforeConnectError\([^)]*\);?/g,
            'else return;'
          );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.status(200).send(patchedCode);
      } catch {
        next();
      }
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const indexHtml = path.join(distDir, 'index.html');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build not found. Run npm run build first.');
      }
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`S.O.P. V6 server listening on http://0.0.0.0:${port}`);
  });
}

void startServer();
