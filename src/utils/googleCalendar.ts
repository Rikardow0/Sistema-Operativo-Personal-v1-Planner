import { DIAS, HORAS } from '../constants/catalogs';
import type {
  AlcanceFijo,
  CeldaHora,
  CeldaMinuto,
  DiaNombre,
  EstadoCelda,
  FechaDiaInfo,
  MinutesByDateHour,
  Prioridad,
  SchedulesByDate,
  TaskItem,
  TipoBloqueNota,
} from '../types/sop';
import { compactarDia, crearCeldaHoraDefault, formatIsoDate } from './dates';

export type SpecialistTagKey =
  | 'INFORME'
  | 'EDUCATIVO'
  | 'NOTICIA'
  | 'FRAMEWORK'
  | 'REDES'
  | 'ANALISIS'
  | 'MERCADO'
  | 'REPUTACION';

export interface SpecialistTagSpec {
  key: SpecialistTagKey;
  bracketTag: string;
  aliases: string[];
  role: string;
  purpose: string;
  tokenLimit: number;
  structureSummary: string;
  descriptionHint: string;
  example: string;
  recommendedCategory: string;
  accentColor: string;
}

export const INFORME_CALENDAR_NAME = 'Informe';
export const SCRIPT_CYCLE_TOKEN_LIMIT = 7000;
export const SCRIPT_MIN_SPACING_MINUTES = 15;
export const SCRIPT_WINDOW_MINUTES = 75; // 1 hora atrás + 15 minutos adelante

export const SPECIALIST_TAGS: SpecialistTagSpec[] = [
  {
    key: 'INFORME',
    bracketTag: '[INFORME]',
    aliases: ['INFORME'],
    role: 'Panel multidisciplinario (Datos, Riesgos KRI, Talento Humano e Ing. Industrial)',
    purpose: 'Fundamentación ejecutiva y operativa 360° en 12 dimensiones',
    tokenLimit: 2500,
    structureSummary: '12 dimensiones: resumen ejecutivo, impacto, stakeholders, riesgos y plan.',
    descriptionHint:
      'Describe alcance, criterios de evaluación o pega insumos clave. Usa #NombreDoc para adjuntar un Google Doc de Drive.',
    example: '[INFORME] Automatización de reportes de mantenimiento inmobiliario',
    recommendedCategory: '⚡ Productividad',
    accentColor: '#4f46e5',
  },
  {
    key: 'EDUCATIVO',
    bracketTag: '[EDUCATIVO]',
    aliases: ['EDUCATIVO'],
    role: 'Tutor Privado (Diseñador Instruccional y Facilitador Pedagógico)',
    purpose: 'Aprendizaje acelerado y manual didáctico estructurado en 12 fases',
    tokenLimit: 3000,
    structureSummary: '12 fases didácticas: fundamentos, desglose técnico, ejemplos y plan de acción.',
    descriptionHint:
      'Indica tu nivel actual, qué necesitas dominar y qué ejemplos prácticos quieres ver. Usa #Apuntes para cruzar notas.',
    example: '[EDUCATIVO] Fundamentos de bases de datos NoSQL con Firestore',
    recommendedCategory: '📖 Costumbre de Erudición',
    accentColor: '#0284c7',
  },
  {
    key: 'NOTICIA',
    bracketTag: '[NOTICIA]',
    aliases: ['NOTICIA'],
    role: 'Editor de Noticias, Investigador Principal y Analista de Fuentes',
    purpose: 'Síntesis periodística de hechos recientes e impacto a corto plazo',
    tokenLimit: 2000,
    structureSummary: 'Marca temporal, taxonomía, titular analítico, cifras duras y proyección.',
    descriptionHint:
      'Recomendado: pega aquí el titular, resumen o notas base del hecho reciente para análisis preciso.',
    example: '[NOTICIA] Nuevas regulaciones de inteligencia artificial en Latinoamérica',
    recommendedCategory: '📖 Costumbre de Erudición',
    accentColor: '#d97706',
  },
  {
    key: 'FRAMEWORK',
    bracketTag: '[FRAMEWORK]',
    aliases: ['FRAMEWORK'],
    role: 'Arquitecto de Software y Experto en Frameworks UI Modulares',
    purpose: 'Selección de stack UI, bloques de código listos y explicación simple',
    tokenLimit: 3000,
    structureSummary: '4 fases: stack sugerido, código listo (HTML/CSS/JS), explicación y acoplamiento.',
    descriptionHint:
      'Especifica componentes, interacciones, restricciones de rendimiento o stack actual. Usa #Arquitectura si aplica.',
    example: '[FRAMEWORK] Dashboard responsivo con filtros dinámicos para tareas',
    recommendedCategory: '⚡ Productividad',
    accentColor: '#7c3aed',
  },
  {
    key: 'REDES',
    bracketTag: '[REDES]',
    aliases: ['REDES'],
    role: 'Experto en Social Listening y Sociólogo Detector de Patrones',
    purpose: 'Pulso de comunidades (Reddit, X, YouTube), opiniones dominantes y debates',
    tokenLimit: 2500,
    structureSummary: 'Balance general, consensos vs. posturas individuales, controversias y tendencias.',
    descriptionHint:
      'Recomendado: pega citas, preguntas o hilos clave de comunidades para evitar vacíos de contexto.',
    example: '[REDES] Percepción sobre herramientas de IA para desarrollo web local',
    recommendedCategory: '💼 Prácticas',
    accentColor: '#ec4899',
  },
  {
    key: 'ANALISIS',
    bracketTag: '[ANALISIS]',
    aliases: ['ANALISIS', 'ANÁLISIS'],
    role: 'Analista de Inteligencia Estratégica ("El Traductor de Realidad")',
    purpose: 'Claridad rápida en máx. 5 secciones 🧭 para tomar decisiones en <5 min',
    tokenLimit: 2000,
    structureSummary: 'Máx. 5 secciones 🧭: qué ocurre, aceleradores, impacto, riesgo y siguiente paso.',
    descriptionHint:
      'Describe el dilema estratégico o técnico y las opciones que estás evaluando.',
    example: '[ANALISIS] Conviene migrar un proyecto local en HTML a un framework moderno',
    recommendedCategory: '⚡ Productividad',
    accentColor: '#0d9488',
  },
  {
    key: 'MERCADO',
    bracketTag: '[MERCADO]',
    aliases: ['MERCADO', 'ESTUDIO DE MERCADO'],
    role: 'Analista de Mercado y Comportamiento del Consumidor ("El Analista de Terreno")',
    purpose: 'Estudio de mercado en 12 secciones basado en dolores y detonantes de compra',
    tokenLimit: 2500,
    structureSummary: '12 secciones: audiencia, mapa de dolores, tracción, vacíos y plan táctico.',
    descriptionHint:
      'Recomendado: define Objetivo comercial y Público específico (ej. Objetivo: validar suscripción. Público: pymes).',
    example: '[MERCADO] Servicios de automatización administrativa para pymes',
    recommendedCategory: '💼 Prácticas',
    accentColor: '#059669',
  },
  {
    key: 'REPUTACION',
    bracketTag: '[REPUTACION]',
    aliases: ['REPUTACION', 'REPUTACIÓN'],
    role: 'Auditor de Reputación Digital y Sentimiento ("El Juez de Fuentes")',
    purpose: 'Auditoría imparcial en 6 criterios (base 60) con semáforo 🟢🟡🔴',
    tokenLimit: 1500,
    structureSummary: '6 criterios (1–10), puntaje base 60, promedio base 10, semáforo y dictamen.',
    descriptionHint:
      'Recomendado: adjunta el autor, dominio, afirmaciones, URLs o extractos clave a auditar.',
    example: '[REPUTACION] Auditoría del blog y autor del curso X',
    recommendedCategory: '📖 Costumbre de Erudición',
    accentColor: '#dc2626',
  },
];

export type ScriptEventStatus = 'pendiente' | 'procesado' | 'error' | 'normal';

export interface ParsedSpecialistEvent {
  status: ScriptEventStatus;
  statusPrefix: string | null;
  tagSpec: SpecialistTagSpec | null;
  rawTag: string | null;
  cleanTitle: string;
  driveTags: string[];
  docUrl: string | null;
}

export interface GoogleCalendarListItem {
  id: string;
  summary: string;
  description?: string;
  primary?: boolean;
  accessRole?: string;
  backgroundColor?: string;
  timeZone?: string;
}

export interface GoogleCalendarEventItem {
  id: string;
  summary: string;
  description?: string;
  htmlLink?: string;
  status?: string;
  start: { dateTime?: string; date?: string; timeZone?: string };
  end: { dateTime?: string; date?: string; timeZone?: string };
  updated?: string;
  extendedProperties?: {
    private?: Record<string, string>;
  };
}

export interface CalendarEventDraft {
  summary: string;
  description: string;
  startDateTime: string; // ISO string with timezone offset
  endDateTime: string; // ISO string with timezone offset
  timeZone?: string;
  sopSlotKey?: string;
}

export class GoogleCalendarApiError extends Error {
  status: number;
  reason?: string;
  isAuthError: boolean;
  isRateLimit: boolean;
  isPermissionError: boolean;

  constructor(
    message: string,
    status: number,
    options?: {
      reason?: string;
      isRateLimit?: boolean;
      isPermissionError?: boolean;
    }
  ) {
    super(message);
    this.name = 'GoogleCalendarApiError';
    this.status = status;
    this.reason = options?.reason;
    this.isAuthError = status === 401;
    this.isRateLimit = Boolean(options?.isRateLimit || status === 429);
    this.isPermissionError = Boolean(
      options?.isPermissionError ?? (status === 403 && !options?.isRateLimit)
    );
  }
}

function normalizeAccentUpper(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();
}

export function getSpecialistTagSpec(tagKeyOrRaw: string | null | undefined): SpecialistTagSpec | null {
  if (!tagKeyOrRaw) return null;
  const clean = normalizeAccentUpper(tagKeyOrRaw.replace(/^\[|\]$/g, ''));
  return (
    SPECIALIST_TAGS.find((spec) =>
      spec.aliases.some((alias) => normalizeAccentUpper(alias) === clean)
    ) || null
  );
}

/** Extrae todas las referencias #Documento sin espacios presentes en la descripción. */
export function extractDriveTags(description: string | null | undefined): string[] {
  if (!description) return [];
  const matches = description.match(/(?:^|\s)(#[A-Za-zÀ-ÿ0-9_-]{2,80})/g);
  if (!matches) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const m of matches) {
    const tag = m.trim();
    const key = tag.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(tag);
    }
  }
  return out;
}

/** Formatea un nombre de archivo de Drive al formato válido `#Nombre_Sin_Espacios`. */
export function formatDriveTag(rawName: string): string {
  const cleaned = String(rawName || '')
    .trim()
    .replace(/^#+/, '')
    .replace(/\s+/g, '_')
    .replace(/[^A-Za-zÀ-ÿ0-9_-]/g, '')
    .slice(0, 80);
  return cleaned ? `#${cleaned}` : '';
}

export function appendDriveTagToDescription(description: string, rawDocName: string): string {
  const formatted = formatDriveTag(rawDocName);
  if (!formatted) return description;
  const existing = extractDriveTags(description);
  if (existing.some((t) => t.toLowerCase() === formatted.toLowerCase())) {
    return description;
  }
  const base = description.trim();
  return base ? `${base}\n${formatted}` : formatted;
}

/** Extrae el primer enlace seguro de Google Docs o Google Drive generado por el script. */
export function extractGoogleDocUrl(description: string | null | undefined): string | null {
  if (!description) return null;
  const match = description.match(/https:\/\/(?:docs|drive)\.google\.com\/[^\s<>"')]+/i);
  if (!match) return null;
  return match[0].replace(/[.,;]+$/, '');
}

/** Analiza título y descripción de un evento según las reglas exactas de la Guía del Gabinete. */
export function parseCalendarEventSpecialistInfo(
  summary: string | null | undefined,
  description?: string | null
): ParsedSpecialistEvent {
  let rest = String(summary || '').trim();
  let statusPrefix: string | null = null;
  let status: ScriptEventStatus = 'normal';

  const statusMatch = rest.match(/^\[(PROCESADO|HECHO|ERROR)\]\s*/i);
  if (statusMatch) {
    statusPrefix = `[${statusMatch[1].toUpperCase()}]`;
    const upper = statusMatch[1].toUpperCase();
    status = upper === 'ERROR' ? 'error' : 'procesado';
    rest = rest.slice(statusMatch[0].length).trim();
  }

  let tagSpec: SpecialistTagSpec | null = null;
  let rawTag: string | null = null;

  const tagMatch = rest.match(/^\[([^\]]+)\]\s*/);
  if (tagMatch) {
    const candidate = getSpecialistTagSpec(tagMatch[1]);
    if (candidate) {
      tagSpec = candidate;
      rawTag = `[${tagMatch[1].trim()}]`;
      rest = rest.slice(tagMatch[0].length).trim();
    }
  }

  if (status === 'normal' && tagSpec) {
    status = 'pendiente';
  }

  return {
    status,
    statusPrefix,
    tagSpec,
    rawTag,
    cleanTitle: rest,
    driveTags: extractDriveTags(description),
    docUrl: extractGoogleDocUrl(description),
  };
}

/** Construye un título válido `[ETIQUETA] Título conciso`, reemplazando cualquier etiqueta previa. */
export function buildSpecialistEventTitle(
  tagKey: SpecialistTagKey | null,
  rawTitle: string
): string {
  const parsed = parseCalendarEventSpecialistInfo(rawTitle);
  const cleanTitle = parsed.cleanTitle || String(rawTitle || '').trim();
  if (!tagKey) return cleanTitle;
  const spec = getSpecialistTagSpec(tagKey);
  if (!spec) return cleanTitle;
  return cleanTitle ? `${spec.bracketTag} ${cleanTitle}` : spec.bracketTag;
}

/** Remueve el prefijo `[ERROR]` del título para reintentar automáticamente en la siguiente corrida del script. */
export function stripErrorPrefixForRetry(summary: string): string {
  return String(summary || '')
    .trim()
    .replace(/^\[ERROR\]\s*/i, '')
    .trim();
}

export interface SpacingWarning {
  kind: 'spacing' | 'tokens';
  message: string;
}

export interface BatchValidationResult {
  valid: boolean;
  totalTokensInWindow: number;
  warnings: SpacingWarning[];
}

/**
 * Valida la regla operativa del script:
 * - Ventana activa de 1h atrás a 15m adelante (75 min) con tope de 7.000 tokens por ciclo.
 * - Separación recomendada de 15 a 30 minutos entre eventos consecutivos de investigación.
 */
export function validateSpecialistBatchSpacing(
  events: Array<{ startMs: number; summary: string }>
): BatchValidationResult {
  const pending = events
    .map((ev) => ({
      startMs: ev.startMs,
      summary: ev.summary,
      parsed: parseCalendarEventSpecialistInfo(ev.summary),
    }))
    .filter((ev) => ev.parsed.status === 'pendiente' && ev.parsed.tagSpec !== null)
    .sort((a, b) => a.startMs - b.startMs);

  const warnings: SpacingWarning[] = [];
  let maxWindowTokens = 0;

  for (let i = 0; i < pending.length; i++) {
    const cur = pending[i];
    if (i > 0) {
      const prev = pending[i - 1];
      const diffMin = Math.round((cur.startMs - prev.startMs) / 60_000);
      if (diffMin < SCRIPT_MIN_SPACING_MINUTES) {
        warnings.push({
          kind: 'spacing',
          message: `"${prev.summary}" y "${cur.summary}" están a ${diffMin} min. Sepáralos al menos 15–30 min.`,
        });
      }
    }

    let windowTokens = 0;
    for (let j = i; j < pending.length; j++) {
      const spanMin = (pending[j].startMs - cur.startMs) / 60_000;
      if (spanMin <= SCRIPT_WINDOW_MINUTES) {
        windowTokens += pending[j].parsed.tagSpec?.tokenLimit || 0;
      } else {
        break;
      }
    }
    if (windowTokens > maxWindowTokens) maxWindowTokens = windowTokens;
  }

  if (maxWindowTokens > SCRIPT_CYCLE_TOKEN_LIMIT) {
    warnings.push({
      kind: 'tokens',
      message: `Se acumulan ${maxWindowTokens.toLocaleString('es-CO')} tokens en una misma ventana (límite: 7.000 tokens por ciclo). Espacia los eventos 15–30 min o en bloques distintos.`,
    });
  }

  return {
    valid: warnings.length === 0,
    totalTokensInWindow: maxWindowTokens,
    warnings,
  };
}

/** Convierte una fecha `YYYY-MM-DD`, hora (0..23) y minuto (0..59) a ISO local con offset de zona horaria. */
export function buildLocalIsoDateTime(
  isoDate: string,
  hour: number,
  minute = 0
): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1, hour, minute, 0, 0);
  const tzOffsetMin = -dt.getTimezoneOffset();
  const sign = tzOffsetMin >= 0 ? '+' : '-';
  const absOffset = Math.abs(tzOffsetMin);
  const offH = String(Math.floor(absOffset / 60)).padStart(2, '0');
  const offM = String(absOffset % 60).padStart(2, '0');
  const pad2 = (n: number) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}T${pad2(dt.getHours())}:${pad2(dt.getMinutes())}:00${sign}${offH}:${offM}`;
}

export function addMinutesToLocalDateTime(
  isoDate: string,
  hour: number,
  minute: number,
  durationMinutes: number
): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1, hour, minute + durationMinutes, 0, 0);
  const tzOffsetMin = -dt.getTimezoneOffset();
  const sign = tzOffsetMin >= 0 ? '+' : '-';
  const absOffset = Math.abs(tzOffsetMin);
  const offH = String(Math.floor(absOffset / 60)).padStart(2, '0');
  const offM = String(absOffset % 60).padStart(2, '0');
  const pad2 = (n: number) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}T${pad2(dt.getHours())}:${pad2(dt.getMinutes())}:00${sign}${offH}:${offM}`;
}

export function getBrowserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export const SOP_DEDICATED_CALENDAR_NAME = 'S.O.P. Planificador';

export function findCalendarByName(
  calendars: GoogleCalendarListItem[],
  targetName: string
): GoogleCalendarListItem | null {
  const cleanTarget = normalizeAccentUpper(targetName);
  if (!cleanTarget) return null;
  return (
    calendars.find((c) => !c.primary && normalizeAccentUpper(c.summary) === cleanTarget) || null
  );
}

export function findInformeCalendar(
  calendars: GoogleCalendarListItem[]
): GoogleCalendarListItem | null {
  const exact = calendars.find(
    (c) => normalizeAccentUpper(c.summary) === normalizeAccentUpper(INFORME_CALENDAR_NAME)
  );
  if (exact) return exact;
  return (
    calendars.find((c) =>
      normalizeAccentUpper(c.summary).includes(normalizeAccentUpper(INFORME_CALENDAR_NAME))
    ) || null
  );
}

// ============================================================================
// CLIENTE REST DE GOOGLE CALENDAR (SOLO CLIENTE CON BEARER TOKEN EN MEMORIA)
// ============================================================================

const CALENDAR_API_BASE = 'https://www.googleapis.com/calendar/v3';
const MAX_GCAL_SUMMARY_LEN = 200;
const MAX_GCAL_DESCRIPTION_LEN = 7500;
const ISO_DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;
const IANA_TIMEZONE_RE = /^([A-Za-z_]+\/[A-Za-z0-9_+-]+(\/[A-Za-z0-9_+-]+)?|UTC|Etc\/UTC|Etc\/GMT([+-]\d{1,2})?)$/;

function stripControlChars(raw: string): string {
  // Conserva saltos de línea (\n) y tabuladores (\t), elimina caracteres de control inválidos para JSON/API
  return raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
}

export function isValidIanaTimeZone(tz: string | null | undefined): boolean {
  if (!tz || typeof tz !== 'string') return false;
  const trimmed = tz.trim();
  if (!trimmed || trimmed === 'Etc/Unknown') return false;
  if (!IANA_TIMEZONE_RE.test(trimmed)) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: trimmed });
    return true;
  } catch {
    return false;
  }
}

/** Normaliza fechas `YYYY-MM-DD` a RFC3339 con offset local para que Google Calendar nunca responda 400 Invalid format. */
export function normalizeCalendarRangeIso(rawIso: string, boundary: 'start' | 'end'): string {
  const clean = String(rawIso || '').trim();
  if (ISO_DATE_ONLY_RE.test(clean)) {
    return boundary === 'start'
      ? buildLocalIsoDateTime(clean, 0, 0)
      : addMinutesToLocalDateTime(clean, 23, 59, 1);
  }
  return clean;
}

/** Sanitiza título, descripción, zona horaria y claves privadas antes de enviar un evento a Google Calendar. */
export function sanitizeCalendarEventPayload(draft: CalendarEventDraft): {
  summary: string;
  description: string;
  startDateTime: string;
  endDateTime: string;
  timeZone?: string;
  sopSlotKey?: string;
} {
  const cleanSummary =
    stripControlChars(String(draft.summary || '')).trim().slice(0, MAX_GCAL_SUMMARY_LEN) ||
    'Bloque S.O.P.';
  let cleanDesc = stripControlChars(String(draft.description || '')).trim();
  if (cleanDesc.length > MAX_GCAL_DESCRIPTION_LEN) {
    cleanDesc = `${cleanDesc.slice(0, MAX_GCAL_DESCRIPTION_LEN - 1)}…`;
  }

  const startDateTime = String(draft.startDateTime || '').trim();
  let endDateTime = String(draft.endDateTime || '').trim();
  const startMs = Date.parse(startDateTime);
  const endMs = Date.parse(endDateTime);
  if (Number.isFinite(startMs) && (!Number.isFinite(endMs) || endMs <= startMs)) {
    const fallbackEnd = new Date(startMs + 60 * 60 * 1000);
    endDateTime = fallbackEnd.toISOString();
  }

  const candidateTz = (draft.timeZone || getBrowserTimeZone()).trim();
  const timeZone = isValidIanaTimeZone(candidateTz) ? candidateTz : undefined;
  const sopSlotKey = draft.sopSlotKey
    ? stripControlChars(String(draft.sopSlotKey)).trim().slice(0, 120)
    : undefined;

  return {
    summary: cleanSummary,
    description: cleanDesc,
    startDateTime,
    endDateTime,
    timeZone,
    sopSlotKey,
  };
}

function isRateLimitErrorPayload(status: number, reason: string | undefined, message: string): boolean {
  if (status === 429) return true;
  if (
    reason === 'rateLimitExceeded' ||
    reason === 'userRateLimitExceeded' ||
    reason === 'calendarUsageLimitsExceeded'
  ) {
    return true;
  }
  if (status === 403 && /rate\s*limit|too\s*many\s*requests|usage\s*limits/i.test(message)) {
    return true;
  }
  return false;
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function gcalFetch<T>(
  path: string,
  accessToken: string,
  init?: RequestInit
): Promise<T> {
  const maxAttempts = 4;
  let lastError: unknown = null;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    let res: Response;
    try {
      res = await fetch(`${CALENDAR_API_BASE}${path}`, {
        ...init,
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          ...(init?.headers || {}),
        },
      });
    } catch (networkErr) {
      lastError = networkErr;
      if (attempt < maxAttempts - 1) {
        await sleepMs(600 * Math.pow(2, attempt));
        continue;
      }
      throw new GoogleCalendarApiError(
        'Sin conexión con Google Calendar. Verifica tu internet e intenta de nuevo.',
        0
      );
    }

    if (res.ok) {
      if (res.status === 204) {
        return undefined as T;
      }
      return (await res.json()) as T;
    }

    let rawMsg = `Error de Google Calendar (${res.status})`;
    let reason: string | undefined;
    try {
      const errJson = (await res.json()) as {
        error?: {
          message?: string;
          status?: string;
          errors?: Array<{ reason?: string; message?: string }>;
        };
      };
      if (errJson?.error?.errors?.[0]?.reason) {
        reason = errJson.error.errors[0].reason;
      }
      if (errJson?.error?.message) {
        rawMsg = errJson.error.message;
      } else if (errJson?.error?.errors?.[0]?.message) {
        rawMsg = errJson.error.errors[0].message;
      }
    } catch {
      // ignore non-json error body
    }

    const rateLimit = isRateLimitErrorPayload(res.status, reason, rawMsg);
    const transientServer = res.status === 500 || res.status === 502 || res.status === 503 || res.status === 504;

    if ((rateLimit || transientServer) && attempt < maxAttempts - 1) {
      const retryAfterHeader = res.headers.get('Retry-After');
      const retryAfterSec = retryAfterHeader ? Number(retryAfterHeader) : NaN;
      const delay =
        Number.isFinite(retryAfterSec) && retryAfterSec > 0 && retryAfterSec <= 10
          ? retryAfterSec * 1000
          : 650 * Math.pow(2, attempt);
      await sleepMs(delay);
      continue;
    }

    let userMsg = rawMsg;
    if (res.status === 401) {
      userMsg = 'La sesión de Google Calendar expiró. Pulsa "Reconectar Google Calendar" para continuar.';
    } else if (rateLimit) {
      userMsg = `Google Calendar limitó temporalmente la velocidad de subida (${rawMsg}). Espera unos segundos e intenta de nuevo.`;
    } else if (res.status === 403) {
      if (reason === 'accessNotConfigured' || /has not been used|not enabled/i.test(rawMsg)) {
        userMsg = `La API de Google Calendar no está habilitada en el proyecto (${rawMsg}).`;
      } else {
        userMsg = `Permiso insuficiente en Google Calendar (${reason || '403'}: ${rawMsg}). Reconecta Google Calendar aceptando los permisos solicitados.`;
      }
    } else if (res.status === 400) {
      userMsg = `Google Calendar rechazó los datos enviados (${rawMsg}).`;
    } else if (res.status === 404 || res.status === 410) {
      userMsg = `El calendario o evento ya no existe en Google Calendar (${rawMsg}).`;
    }

    throw new GoogleCalendarApiError(userMsg, res.status, {
      reason,
      isRateLimit: rateLimit,
      isPermissionError: res.status === 403 && !rateLimit,
    });
  }

  throw lastError instanceof Error
    ? lastError
    : new GoogleCalendarApiError('No se pudo completar la operación en Google Calendar.', 0);
}

export async function listUserCalendars(
  accessToken: string
): Promise<GoogleCalendarListItem[]> {
  const data = await gcalFetch<{ items?: GoogleCalendarListItem[] }>(
    '/users/me/calendarList?minAccessRole=writer',
    accessToken
  );
  return Array.isArray(data.items) ? data.items : [];
}

export const PRIMARY_FALLBACK_CALENDAR: GoogleCalendarListItem = {
  id: 'primary',
  summary: 'Calendario principal',
  primary: true,
  accessRole: 'owner',
};

/**
 * Obtiene los calendarios con permiso de escritura y, si el usuario solo concedió
 * el permiso `calendar.events` (403 al listar `calendarList`) o la lista viene vacía,
 * usa el calendario `primary` para no bloquear la subida de eventos.
 */
export async function listUserCalendarsWithFallback(accessToken: string): Promise<{
  calendars: GoogleCalendarListItem[];
  usedPrimaryFallback: boolean;
}> {
  try {
    const list = await listUserCalendars(accessToken);
    if (list.length > 0) {
      return { calendars: list, usedPrimaryFallback: false };
    }
    return { calendars: [PRIMARY_FALLBACK_CALENDAR], usedPrimaryFallback: true };
  } catch (err) {
    if (err instanceof GoogleCalendarApiError && err.isPermissionError) {
      return { calendars: [PRIMARY_FALLBACK_CALENDAR], usedPrimaryFallback: true };
    }
    throw err;
  }
}

/**
 * Crea un nuevo calendario secundario dedicado en la cuenta de Google del usuario
 * para modificar y empatar bloques de S.O.P. sin alterar su calendario personal principal.
 */
export async function createSecondaryCalendar(
  accessToken: string,
  summary: string,
  description = 'Calendario dedicado de S.O.P. V6 para empatar automáticamente tus bloques diarios sin modificar tu calendario principal.'
): Promise<GoogleCalendarListItem> {
  const cleanSummary = stripControlChars(summary).trim().slice(0, 120) || SOP_DEDICATED_CALENDAR_NAME;
  const tz = getBrowserTimeZone();
  const payload: Record<string, unknown> = {
    summary: cleanSummary,
    description: stripControlChars(description).trim().slice(0, 500),
  };
  if (isValidIanaTimeZone(tz)) {
    payload.timeZone = tz;
  }
  const created = await gcalFetch<{ id: string; summary: string; description?: string; timeZone?: string }>(
    '/calendars',
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
  return {
    id: created.id,
    summary: created.summary || cleanSummary,
    description: created.description,
    primary: false,
    accessRole: 'owner',
    timeZone: created.timeZone || tz,
  };
}

export async function listCalendarEventsForRange(
  accessToken: string,
  calendarId: string,
  timeMinIso: string,
  timeMaxIso: string
): Promise<GoogleCalendarEventItem[]> {
  const safeMin = normalizeCalendarRangeIso(timeMinIso, 'start');
  const safeMax = normalizeCalendarRangeIso(timeMaxIso, 'end');
  const allItems: GoogleCalendarEventItem[] = [];
  let pageToken: string | undefined;

  for (let page = 0; page < 10; page++) {
    const params = new URLSearchParams({
      singleEvents: 'true',
      orderBy: 'startTime',
      timeMin: safeMin,
      timeMax: safeMax,
      maxResults: '250',
    });
    if (pageToken) params.set('pageToken', pageToken);

    const data = await gcalFetch<{ items?: GoogleCalendarEventItem[]; nextPageToken?: string }>(
      `/calendars/${encodeURIComponent(calendarId)}/events?${params.toString()}`,
      accessToken
    );
    if (Array.isArray(data.items)) {
      for (const ev of data.items) {
        if (ev.status !== 'cancelled') allItems.push(ev);
      }
    }
    if (!data.nextPageToken) break;
    pageToken = data.nextPageToken;
  }

  return allItems;
}

export async function createCalendarEvent(
  accessToken: string,
  calendarId: string,
  draft: CalendarEventDraft
): Promise<GoogleCalendarEventItem> {
  const safe = sanitizeCalendarEventPayload(draft);
  const startObj: Record<string, string> = { dateTime: safe.startDateTime };
  const endObj: Record<string, string> = { dateTime: safe.endDateTime };
  if (safe.timeZone) {
    startObj.timeZone = safe.timeZone;
    endObj.timeZone = safe.timeZone;
  }

  const body: Record<string, unknown> = {
    summary: safe.summary,
    description: safe.description,
    start: startObj,
    end: endObj,
  };
  if (safe.sopSlotKey) {
    body.extendedProperties = {
      private: {
        sopSlotKey: safe.sopSlotKey,
        sopSource: 'sop-planificador',
      },
    };
  }
  return gcalFetch<GoogleCalendarEventItem>(
    `/calendars/${encodeURIComponent(calendarId)}/events`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify(body),
    }
  );
}

export async function updateCalendarEvent(
  accessToken: string,
  calendarId: string,
  eventId: string,
  patch: Partial<{
    summary: string;
    description: string;
    startDateTime: string;
    endDateTime: string;
    timeZone: string;
    sopSlotKey: string;
  }>
): Promise<GoogleCalendarEventItem> {
  const body: Record<string, unknown> = {};
  const candidateTz = (patch.timeZone || getBrowserTimeZone()).trim();
  const tz = isValidIanaTimeZone(candidateTz) ? candidateTz : undefined;

  if (patch.summary !== undefined) {
    body.summary =
      stripControlChars(String(patch.summary)).trim().slice(0, MAX_GCAL_SUMMARY_LEN) ||
      'Bloque S.O.P.';
  }
  if (patch.description !== undefined) {
    let cleanDesc = stripControlChars(String(patch.description)).trim();
    if (cleanDesc.length > MAX_GCAL_DESCRIPTION_LEN) {
      cleanDesc = `${cleanDesc.slice(0, MAX_GCAL_DESCRIPTION_LEN - 1)}…`;
    }
    body.description = cleanDesc;
  }
  if (patch.startDateTime !== undefined) {
    const cleanStart = String(patch.startDateTime).trim();
    body.start = tz ? { dateTime: cleanStart, timeZone: tz } : { dateTime: cleanStart };
  }
  if (patch.endDateTime !== undefined) {
    let cleanEnd = String(patch.endDateTime).trim();
    if (patch.startDateTime !== undefined) {
      const startMs = Date.parse(String(patch.startDateTime));
      const endMs = Date.parse(cleanEnd);
      if (Number.isFinite(startMs) && (!Number.isFinite(endMs) || endMs <= startMs)) {
        cleanEnd = new Date(startMs + 60 * 60 * 1000).toISOString();
      }
    }
    body.end = tz ? { dateTime: cleanEnd, timeZone: tz } : { dateTime: cleanEnd };
  }
  if (patch.sopSlotKey) {
    body.extendedProperties = {
      private: {
        sopSlotKey: stripControlChars(String(patch.sopSlotKey)).trim().slice(0, 120),
        sopSource: 'sop-planificador',
      },
    };
  }
  return gcalFetch<GoogleCalendarEventItem>(
    `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
    accessToken,
    {
      method: 'PATCH',
      body: JSON.stringify(body),
    }
  );
}

export async function deleteCalendarEvent(
  accessToken: string,
  calendarId: string,
  eventId: string
): Promise<void> {
  await gcalFetch<void>(
    `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
    accessToken,
    { method: 'DELETE' }
  );
}

// ============================================================================
// MOTOR DE SINCRONIZACIÓN BIDIRECCIONAL (S.O.P. <-> GOOGLE CALENDAR)
// ============================================================================

const SOP_DETAILS_MARKER = '--- Detalles S.O.P. ---';

const ALCANCE_FIJO_LABELS: Record<AlcanceFijo, string> = {
  semana: 'Semana',
  mes: 'Mes',
  trimestre: 'Trimestre',
  semestre: 'Semestre',
  anio: 'Año',
  periodo: 'Periodo',
};

const TIPO_NOTA_LABELS: Record<TipoBloqueNota, string> = {
  recordatorio: 'Recordatorio',
  pendiente: 'Pendiente',
  tarea: 'Tarea',
};

export interface CompactMinuteRange {
  startMinute: number;
  endMinute: number;
  startLabel: string;
  endLabel: string;
  categoria: string;
  actividad: string;
  descripcion: string;
  estado: EstadoCelda;
}

function pad2(n: number): string {
  return String(Math.max(0, Math.trunc(n))).padStart(2, '0');
}

function formatMinuteClock(hora: number, minute: number): string {
  const safeMin = Math.max(0, Math.min(60, Math.trunc(minute)));
  if (safeMin === 60) {
    return `${pad2((hora + 1) % 24)}:00`;
  }
  return `${pad2(hora)}:${pad2(safeMin)}`;
}

/** Elimina una sección previa generada por S.O.P. para evitar duplicaciones en ciclos push/pull. */
export function stripGeneratedSopDetailsBlock(rawDescription?: string | null): string {
  const raw = String(rawDescription || '');
  const idx = raw.indexOf(SOP_DETAILS_MARKER);
  if (idx === -1) return raw.trim();
  return raw.slice(0, idx).trim();
}

/** Agrupa minutos consecutivos con los mismos datos en rangos limpios HH:MM–HH:MM. */
export function compactMinuteCellsToRanges(
  hora: number,
  minuteCells?: Record<number, CeldaMinuto> | null
): CompactMinuteRange[] {
  if (!minuteCells) return [];
  const sortedMinutes = Object.keys(minuteCells)
    .map((k) => Number(k))
    .filter((m) => Number.isInteger(m) && m >= 0 && m <= 59)
    .sort((a, b) => a - b);

  const ranges: CompactMinuteRange[] = [];
  for (const m of sortedMinutes) {
    const entry = minuteCells[m];
    if (!entry) continue;
    const cat = (entry.categoria || '').trim();
    const act = (entry.actividad || '').trim();
    const desc = (entry.descripcion || '').trim();
    const hasMeaningfulContent =
      (cat && cat !== 'Sin Asignar') || Boolean(act) || Boolean(desc) || entry.estado === 'Cumplido';
    if (!hasMeaningfulContent) continue;

    const estado: EstadoCelda = entry.estado === 'Cumplido' ? 'Cumplido' : 'Pendiente';
    const prev = ranges[ranges.length - 1];
    if (
      prev &&
      prev.endMinute + 1 === m &&
      prev.categoria === cat &&
      prev.actividad === act &&
      prev.descripcion === desc &&
      prev.estado === estado
    ) {
      prev.endMinute = m;
      prev.endLabel = formatMinuteClock(hora, m + 1);
    } else {
      ranges.push({
        startMinute: m,
        endMinute: m,
        startLabel: formatMinuteClock(hora, m),
        endLabel: formatMinuteClock(hora, m + 1),
        categoria: cat,
        actividad: act,
        descripcion: desc,
        estado,
      });
    }
  }

  return ranges;
}

/** Determina si una hora contiene algún dato o detalle (categoría, actividad, nota, recordatorio, costumbres, sub-bloques o minutos). */
export function hasHourCalendarDetails(
  cell?: CeldaHora | null,
  minuteCells?: Record<number, CeldaMinuto> | null,
  assignedTasks?: TaskItem[]
): boolean {
  if (assignedTasks && assignedTasks.length > 0) return true;
  if (compactMinuteCellsToRanges(0, minuteCells).length > 0) return true;
  if (!cell) return false;
  if (cell.categoria && cell.categoria !== 'Sin Asignar') return true;
  if ((cell.actividad || '').trim()) return true;
  if (stripGeneratedSopDetailsBlock(cell.descripcion)) return true;
  if (cell.tipoNota || (cell.categoriaRecordatorio || '').trim() || cell.recordatorioSemanal) return true;
  if (Array.isArray(cell.costumbresActivas) && cell.costumbresActivas.length > 0) return true;
  if (Array.isArray(cell.seleccionesAcompanantes) && cell.seleccionesAcompanantes.length > 0) return true;
  if (Array.isArray(cell.archivos) && cell.archivos.length > 0) return true;
  if (Array.isArray(cell.subBloquesMinutos) && cell.subBloquesMinutos.length > 0) return true;
  return false;
}

function findAssignedTasksForSlot(
  tasks: TaskItem[] | undefined,
  diaInfo: FechaDiaInfo,
  hora: number
): TaskItem[] {
  if (!tasks || tasks.length === 0) return [];
  const hourStr = `${pad2(hora)}:00`;
  const fullPrefix = `${diaInfo.etiquetaCompleta} · ${hourStr}`;
  const isoPrefix = `${diaInfo.isoDate} · ${hourStr}`;
  return tasks.filter((t) => {
    const assigned = (t.asignada || '').trim();
    if (!assigned) return false;
    return assigned === fullPrefix || assigned === isoPrefix || assigned.includes(`${diaInfo.etiquetaCompleta} · ${hourStr}`);
  });
}

export interface RichHourCalendarDetails {
  summary: string;
  description: string;
  minuteRangeCount: number;
  subBlockCount: number;
  detailCount: number;
  categoria: string;
  estado: EstadoCelda;
  prioridad: Prioridad;
  tipoNota: TipoBloqueNota | null;
  categoriaRecordatorio: string;
}

/**
 * Construye el título y la descripción enriquecida de un evento de Google Calendar
 * preservando cada detalle colocado en esa hora (notas, categoría, estado, prioridad,
 * recordatorio/pendiente/tarea, costumbres, acompañantes, archivos, tareas asignadas,
 * sub-bloques y desglose minuto a minuto).
 */
export function formatHourDetailsForCalendar(params: {
  cell?: CeldaHora | null;
  dia: DiaNombre;
  isoDate: string;
  hora: number;
  minuteCells?: Record<number, CeldaMinuto> | null;
  assignedTasks?: TaskItem[];
  onlySpecialistTags?: boolean;
}): RichHourCalendarDetails {
  const { cell, dia, isoDate, hora, minuteCells, assignedTasks = [], onlySpecialistTags = false } = params;
  const safeCell = cell || crearCeldaHoraDefault();
  const baseUserDesc = stripGeneratedSopDetailsBlock(safeCell.descripcion);
  const rawActividad = (safeCell.actividad || '').trim();
  const hasCategory = Boolean(safeCell.categoria && safeCell.categoria !== 'Sin Asignar');
  const minuteRanges = compactMinuteCellsToRanges(hora, minuteCells);
  const subBlocks = Array.isArray(safeCell.subBloquesMinutos)
    ? safeCell.subBloquesMinutos.filter(
        (sb) =>
          sb &&
          ((sb.titulo || '').trim() || (sb.categoria && sb.categoria !== 'Sin Asignar'))
      )
    : [];

  const parsedSpecialist = parseCalendarEventSpecialistInfo(rawActividad, baseUserDesc);
  const isSpecialist = Boolean(parsedSpecialist.tagSpec);

  // Construcción del título (preserva etiquetas [ESPECIALISTA] intactas)
  let summary = '';
  if (isSpecialist) {
    summary = rawActividad;
  } else {
    let coreTitle = rawActividad;
    if (!coreTitle && !onlySpecialistTags) {
      if (hasCategory) coreTitle = safeCell.categoria.trim();
      else if ((safeCell.categoriaRecordatorio || '').trim()) {
        coreTitle = safeCell.categoriaRecordatorio!.trim();
      } else if (subBlocks.length > 0) {
        coreTitle = (subBlocks[0].titulo || subBlocks[0].categoria || '').trim();
      } else if (minuteRanges.length > 0) {
        coreTitle = (minuteRanges[0].actividad || minuteRanges[0].categoria || '').trim();
      } else if (assignedTasks.length > 0) {
        coreTitle = assignedTasks[0].titulo.trim();
      } else if (baseUserDesc) {
        coreTitle = baseUserDesc.split('\n')[0].slice(0, 80).trim();
      } else if (safeCell.tipoNota) {
        coreTitle = TIPO_NOTA_LABELS[safeCell.tipoNota];
      }
    }

    if (coreTitle && safeCell.tipoNota) {
      const notePrefix = `[${TIPO_NOTA_LABELS[safeCell.tipoNota]}]`;
      if (!coreTitle.toLowerCase().startsWith(notePrefix.toLowerCase())) {
        summary = `${notePrefix} ${coreTitle}`;
      } else {
        summary = coreTitle;
      }
    } else {
      summary = coreTitle;
    }
  }

  // Detalles estructurados de la hora
  const detailLines: string[] = [];
  let detailCount = 0;

  if (baseUserDesc) detailCount++;

  if (hasCategory) {
    detailLines.push(`Categoría: ${safeCell.categoria}`);
    detailCount++;
  }

  const asignacionLabel =
    safeCell.tipoAsignacion === 'Fija'
      ? `Fija (${ALCANCE_FIJO_LABELS[safeCell.alcanceFijo] || safeCell.alcanceFijo})`
      : 'Variable';
  detailLines.push(
    `Estado: ${safeCell.estado} · Prioridad: ${safeCell.prioridad} · Asignación: ${asignacionLabel}`
  );
  detailCount++;

  if (safeCell.tipoNota || (safeCell.categoriaRecordatorio || '').trim() || safeCell.recordatorioSemanal) {
    const parts: string[] = [];
    if (safeCell.tipoNota) parts.push(TIPO_NOTA_LABELS[safeCell.tipoNota]);
    if ((safeCell.categoriaRecordatorio || '').trim()) {
      parts.push(`Cat.: ${safeCell.categoriaRecordatorio!.trim()}`);
    }
    if (safeCell.recordatorioSemanal) {
      parts.push('Aplicado en la semana');
    }
    detailLines.push(`Clasificación: ${parts.join(' · ')}`);
    detailCount++;
  }

  if (safeCell.aceptaTareas) {
    detailLines.push('Acepta tareas: Sí');
    detailCount++;
  }

  const costumbres = (safeCell.costumbresActivas || []).map((x) => x.trim()).filter(Boolean);
  if (costumbres.length > 0) {
    detailLines.push(`Costumbres activas: ${costumbres.join(', ')}`);
    detailCount += costumbres.length;
  }

  const acompanantes = (safeCell.seleccionesAcompanantes || []).map((x) => x.trim()).filter(Boolean);
  if (acompanantes.length > 0) {
    detailLines.push(`Acompañantes / selecciones: ${acompanantes.join(', ')}`);
    detailCount += acompanantes.length;
  }

  const archivos = (safeCell.archivos || []).map((x) => x.trim()).filter(Boolean);
  if (archivos.length > 0) {
    detailLines.push(`Archivos / referencias:\n${archivos.map((a) => `• ${a}`).join('\n')}`);
    detailCount += archivos.length;
  }

  if (assignedTasks.length > 0) {
    const taskLines = assignedTasks.map(
      (t) => `• ${t.titulo.trim()} (${t.prioridad}${t.categoria && t.categoria !== 'Sin Asignar' ? ` · ${t.categoria}` : ''})`
    );
    detailLines.push(`Tareas asignadas:\n${taskLines.join('\n')}`);
    detailCount += assignedTasks.length;
  }

  if (subBlocks.length > 0) {
    const sbLines = subBlocks.map((sb) => {
      const from = formatMinuteClock(hora, sb.desde);
      const to = formatMinuteClock(hora, sb.hasta);
      const title = (sb.titulo || '').trim() || (sb.categoria || 'Sub-bloque').trim();
      const catSuffix =
        sb.categoria && sb.categoria !== 'Sin Asignar' && sb.categoria !== title
          ? ` (${sb.categoria})`
          : '';
      return `• ${from}–${to} · ${title}${catSuffix}`;
    });
    detailLines.push(`Sub-bloques de minutos:\n${sbLines.join('\n')}`);
    detailCount += subBlocks.length;
  }

  if (minuteRanges.length > 0) {
    const minLines = minuteRanges.map((mr) => {
      const label = mr.actividad || mr.categoria || 'Bloque';
      const catPart =
        mr.categoria && mr.categoria !== 'Sin Asignar' && mr.categoria !== label
          ? ` (${mr.categoria})`
          : '';
      const statusPart = mr.estado === 'Cumplido' ? ' [Cumplido]' : '';
      const descPart = mr.descripcion ? ` — ${mr.descripcion}` : '';
      return `• ${mr.startLabel}–${mr.endLabel} · ${label}${catPart}${statusPart}${descPart}`;
    });
    detailLines.push(`Detalle minuto a minuto:\n${minLines.join('\n')}`);
    detailCount += minuteRanges.length;
  }

  detailLines.push(`Bloque S.O.P.: ${dia} ${isoDate} · ${pad2(hora)}:00`);

  const sections: string[] = [];
  if (baseUserDesc) sections.push(baseUserDesc);
  if (detailLines.length > 0) {
    sections.push(`${SOP_DETAILS_MARKER}\n${detailLines.join('\n')}`);
  }

  return {
    summary: summary.slice(0, 200),
    description: sections.join('\n\n').trim(),
    minuteRangeCount: minuteRanges.length,
    subBlockCount: subBlocks.length,
    detailCount,
    categoria: safeCell.categoria,
    estado: safeCell.estado,
    prioridad: safeCell.prioridad,
    tipoNota: safeCell.tipoNota ?? null,
    categoriaRecordatorio: (safeCell.categoriaRecordatorio || '').trim(),
  };
}

export interface PushPlanItem {
  action: 'create' | 'update';
  isoDate: string;
  dia: DiaNombre;
  hora: number;
  slotKey: string;
  existingEventId?: string;
  draft: CalendarEventDraft;
  isSpecialist: boolean;
  minuteRangeCount: number;
  subBlockCount: number;
  detailCount: number;
  categoria: string;
  estado: EstadoCelda;
  prioridad: Prioridad;
  tipoNota: TipoBloqueNota | null;
  categoriaRecordatorio: string;
}

export interface PushWeekPlan {
  items: PushPlanItem[];
  skippedProtectedCount: number;
  unchangedCount: number;
  totalMinuteRanges: number;
  validation: BatchValidationResult;
}

export function planPushWeekToCalendar(params: {
  fechasSemana: Record<DiaNombre, FechaDiaInfo>;
  schedulesByDate: SchedulesByDate;
  minutesByDateHour?: MinutesByDateHour;
  tasks?: TaskItem[];
  existingEvents: GoogleCalendarEventItem[];
  onlySpecialistTags: boolean;
  durationMinutes?: number;
  includeRichDetails?: boolean;
}): PushWeekPlan {
  const {
    fechasSemana,
    schedulesByDate,
    minutesByDateHour,
    tasks,
    existingEvents,
    onlySpecialistTags,
    durationMinutes = 30,
    includeRichDetails = true,
  } = params;

  const byId = new Map<string, GoogleCalendarEventItem>();
  const bySlotKey = new Map<string, GoogleCalendarEventItem>();
  for (const ev of existingEvents) {
    byId.set(ev.id, ev);
    const key = ev.extendedProperties?.private?.sopSlotKey;
    if (key) bySlotKey.set(key, ev);
  }

  const items: PushPlanItem[] = [];
  let skippedProtectedCount = 0;
  let unchangedCount = 0;
  let totalMinuteRanges = 0;

  for (const dia of DIAS) {
    const diaInfo = fechasSemana[dia];
    const isoDate = diaInfo.isoDate;
    const dayObj = schedulesByDate[isoDate];

    for (const hora of HORAS) {
      const cell = dayObj?.[hora];
      const minuteCells = minutesByDateHour?.[`${isoDate}-${hora}`];
      const assignedTasks = findAssignedTasksForSlot(tasks, diaInfo, hora);

      if (!hasHourCalendarDetails(cell, minuteCells, assignedTasks)) continue;

      const rich = includeRichDetails
        ? formatHourDetailsForCalendar({
            cell,
            dia,
            isoDate,
            hora,
            minuteCells,
            assignedTasks,
            onlySpecialistTags,
          })
        : (() => {
            const safeCell = cell || crearCeldaHoraDefault();
            const rawActividad = (safeCell.actividad || '').trim();
            const hasCategory = Boolean(safeCell.categoria && safeCell.categoria !== 'Sin Asignar');
            const summary = rawActividad || (!onlySpecialistTags && hasCategory ? safeCell.categoria.trim() : '');
            return {
              summary,
              description: safeCell.descripcion || '',
              minuteRangeCount: 0,
              subBlockCount: 0,
              detailCount: summary ? 1 : 0,
              categoria: safeCell.categoria,
              estado: safeCell.estado,
              prioridad: safeCell.prioridad,
              tipoNota: safeCell.tipoNota ?? null,
              categoriaRecordatorio: (safeCell.categoriaRecordatorio || '').trim(),
            };
          })();

      if (!rich.summary) continue;

      const parsed = parseCalendarEventSpecialistInfo(rich.summary, rich.description);
      const isSpecialist = Boolean(parsed.tagSpec);
      if (onlySpecialistTags && !isSpecialist) continue;

      // Protección contra bucles: si el evento ya está marcado [PROCESADO]/[HECHO] en Google Calendar, no sobrescribirlo accidentalmente
      const slotKey = `${isoDate}|${hora}`;
      const matched =
        (cell?.gcalEventId ? byId.get(cell.gcalEventId) : undefined) || bySlotKey.get(slotKey);

      if (matched) {
        const remoteParsed = parseCalendarEventSpecialistInfo(matched.summary, matched.description);
        if (remoteParsed.status === 'procesado' && parsed.status !== 'procesado') {
          skippedProtectedCount++;
          continue;
        }
        // Si ya es idéntico en título y descripción, no requiere actualización
        const sameTitle = (matched.summary || '').trim() === rich.summary.trim();
        const sameDesc = (matched.description || '').trim() === rich.description.trim();
        if (sameTitle && sameDesc) {
          unchangedCount++;
          continue;
        }
      }

      const startDateTime = buildLocalIsoDateTime(isoDate, hora, 0);
      const endDateTime = addMinutesToLocalDateTime(isoDate, hora, 0, durationMinutes);
      totalMinuteRanges += rich.minuteRangeCount + rich.subBlockCount;

      items.push({
        action: matched ? 'update' : 'create',
        isoDate,
        dia,
        hora,
        slotKey,
        existingEventId: matched?.id,
        isSpecialist,
        minuteRangeCount: rich.minuteRangeCount,
        subBlockCount: rich.subBlockCount,
        detailCount: rich.detailCount,
        categoria: rich.categoria,
        estado: rich.estado,
        prioridad: rich.prioridad,
        tipoNota: rich.tipoNota,
        categoriaRecordatorio: rich.categoriaRecordatorio,
        draft: {
          summary: rich.summary,
          description: rich.description,
          startDateTime,
          endDateTime,
          timeZone: getBrowserTimeZone(),
          sopSlotKey: slotKey,
        },
      });
    }
  }

  const allPendingForValidation = [
    ...existingEvents
      .filter((ev) => !items.some((it) => it.existingEventId === ev.id))
      .map((ev) => ({
        startMs: ev.start?.dateTime ? Date.parse(ev.start.dateTime) : NaN,
        summary: ev.summary || '',
      }))
      .filter((x) => Number.isFinite(x.startMs)),
    ...items.map((it) => ({
      startMs: Date.parse(it.draft.startDateTime),
      summary: it.draft.summary,
    })),
  ];

  return {
    items,
    skippedProtectedCount,
    unchangedCount,
    totalMinuteRanges,
    validation: validateSpecialistBatchSpacing(allPendingForValidation),
  };
}

/**
 * Construye una vista previa local instantánea (sin llamadas de red) de todas las horas
 * y detalles de la semana activa que se enviarán a Google Calendar al guardar.
 */
export function buildLocalWeekCalendarPreview(params: {
  fechasSemana: Record<DiaNombre, FechaDiaInfo>;
  schedulesByDate: SchedulesByDate;
  minutesByDateHour?: MinutesByDateHour;
  tasks?: TaskItem[];
  durationMinutes?: number;
}): PushWeekPlan {
  return planPushWeekToCalendar({
    fechasSemana: params.fechasSemana,
    schedulesByDate: params.schedulesByDate,
    minutesByDateHour: params.minutesByDateHour,
    tasks: params.tasks,
    existingEvents: [],
    onlySpecialistTags: false,
    durationMinutes: params.durationMinutes ?? 60,
    includeRichDetails: true,
  });
}

export interface FailedCalendarPushItem {
  slotKey: string;
  summary: string;
  message: string;
}

export interface UploadedCalendarPushItem {
  slotKey: string;
  isoDate: string;
  dia: DiaNombre;
  hora: number;
  eventId: string;
  summary: string;
  startDateTime: string;
  endDateTime: string;
  htmlLink?: string;
  action: 'create' | 'update';
}

export interface ExecuteCalendarPushResult {
  nextSchedules: SchedulesByDate;
  createdCount: number;
  updatedCount: number;
  uploadedItems: UploadedCalendarPushItem[];
  failedItems: FailedCalendarPushItem[];
  uploadedAtIso: string;
}

export interface VerifyUploadedEventsResult {
  expectedCount: number;
  verifiedCount: number;
  allVerified: boolean;
  missingIds: string[];
  verifiedEvents: GoogleCalendarEventItem[];
  verifiedById: Record<string, GoogleCalendarEventItem>;
  remoteEvents: GoogleCalendarEventItem[];
}

/**
 * Comprueba leyendo directamente desde Google Calendar API que los eventos recién
 * subidos existan realmente en el calendario destino.
 */
export async function verifyUploadedCalendarEvents(params: {
  accessToken: string;
  calendarId: string;
  timeMinIso: string;
  timeMaxIso: string;
  expectedEventIds: string[];
}): Promise<VerifyUploadedEventsResult> {
  const uniqueExpected = Array.from(
    new Set(params.expectedEventIds.map((id) => String(id || '').trim()).filter(Boolean))
  );
  const remoteEvents = await listCalendarEventsForRange(
    params.accessToken,
    params.calendarId,
    params.timeMinIso,
    params.timeMaxIso
  );
  const byId = new Map<string, GoogleCalendarEventItem>();
  for (const ev of remoteEvents) {
    if (ev.id && ev.status !== 'cancelled') {
      byId.set(ev.id, ev);
    }
  }
  const verifiedEvents: GoogleCalendarEventItem[] = [];
  const verifiedById: Record<string, GoogleCalendarEventItem> = {};
  const missingIds: string[] = [];
  for (const id of uniqueExpected) {
    const found = byId.get(id);
    if (found) {
      verifiedEvents.push(found);
      verifiedById[id] = found;
    } else {
      missingIds.push(id);
    }
  }
  return {
    expectedCount: uniqueExpected.length,
    verifiedCount: verifiedEvents.length,
    allVerified: uniqueExpected.length > 0 && missingIds.length === 0,
    missingIds,
    verifiedEvents,
    verifiedById,
    remoteEvents,
  };
}

/**
 * Ejecuta un plan confirmado de creación/actualización en Google Calendar:
 * - Pacing suave entre escrituras en lotes grandes para evitar `rateLimitExceeded`.
 * - Recuperación automática si un evento a actualizar fue borrado remotamente (404/410 -> crea nuevo).
 * - Conserva los `gcalEventId` ya subidos incluso si algún bloque aislado falla.
 */
export async function executeCalendarPushPlan(params: {
  accessToken: string;
  calendarId: string;
  plan: PushWeekPlan;
  schedulesByDate: SchedulesByDate;
  paceDelayMs?: number;
  onProgress?: (completed: number, total: number, currentItem: PushPlanItem) => void;
}): Promise<ExecuteCalendarPushResult> {
  const {
    accessToken,
    calendarId,
    plan,
    schedulesByDate,
    paceDelayMs,
    onProgress,
  } = params;
  const nextSchedules: SchedulesByDate = { ...schedulesByDate };
  let createdCount = 0;
  let updatedCount = 0;
  const uploadedItems: UploadedCalendarPushItem[] = [];
  const failedItems: FailedCalendarPushItem[] = [];
  const uploadedAtIso = new Date().toISOString();
  const total = plan.items.length;
  const effectiveDelay = paceDelayMs !== undefined ? paceDelayMs : total > 3 ? 120 : 0;

  for (let i = 0; i < plan.items.length; i++) {
    const item = plan.items[i];
    if (i > 0 && effectiveDelay > 0) {
      await sleepMs(effectiveDelay);
    }

    try {
      let resultEv: GoogleCalendarEventItem;
      let resolvedAction: 'create' | 'update' = item.action;
      if (item.action === 'update' && item.existingEventId) {
        try {
          resultEv = await updateCalendarEvent(accessToken, calendarId, item.existingEventId, {
            summary: item.draft.summary,
            description: item.draft.description,
            startDateTime: item.draft.startDateTime,
            endDateTime: item.draft.endDateTime,
            timeZone: item.draft.timeZone,
            sopSlotKey: item.draft.sopSlotKey,
          });
          updatedCount++;
          resolvedAction = 'update';
        } catch (updateErr) {
          if (
            updateErr instanceof GoogleCalendarApiError &&
            (updateErr.status === 404 || updateErr.status === 410)
          ) {
            // El evento previo ya no existe en este calendario: crear uno nuevo limpiamente
            resultEv = await createCalendarEvent(accessToken, calendarId, item.draft);
            createdCount++;
            resolvedAction = 'create';
          } else {
            throw updateErr;
          }
        }
      } else {
        resultEv = await createCalendarEvent(accessToken, calendarId, item.draft);
        createdCount++;
        resolvedAction = 'create';
      }

      uploadedItems.push({
        slotKey: item.slotKey,
        isoDate: item.isoDate,
        dia: item.dia,
        hora: item.hora,
        eventId: resultEv.id,
        summary: resultEv.summary || item.draft.summary,
        startDateTime: resultEv.start?.dateTime || item.draft.startDateTime,
        endDateTime: resultEv.end?.dateTime || item.draft.endDateTime,
        htmlLink: resultEv.htmlLink,
        action: resolvedAction,
      });

      const dayObj = { ...(nextSchedules[item.isoDate] || {}) };
      const existingCell = dayObj[item.hora];
      const parsed = parseCalendarEventSpecialistInfo(resultEv.summary, resultEv.description);
      if (existingCell) {
        dayObj[item.hora] = {
          ...existingCell,
          gcalEventId: resultEv.id,
          gcalCalendarId: calendarId,
          gcalStatus: parsed.status,
          gcalDocUrl: parsed.docUrl || existingCell.gcalDocUrl,
          gcalLastSync: uploadedAtIso,
        };
        const comp = compactarDia(dayObj);
        if (comp) nextSchedules[item.isoDate] = comp;
      }
    } catch (itemErr) {
      if (
        itemErr instanceof GoogleCalendarApiError &&
        (itemErr.isAuthError || itemErr.isPermissionError)
      ) {
        throw itemErr;
      }
      failedItems.push({
        slotKey: item.slotKey,
        summary: item.draft.summary,
        message:
          itemErr instanceof Error
            ? itemErr.message
            : 'Error inesperado al subir este bloque.',
      });
    }

    onProgress?.(i + 1, total, item);
  }

  return {
    nextSchedules,
    createdCount,
    updatedCount,
    uploadedItems,
    failedItems,
    uploadedAtIso,
  };
}

export interface PullApplyResult {
  nextSchedules: SchedulesByDate;
  importedCount: number;
  updatedCount: number;
  processedReportsCount: number;
  errorsCount: number;
}

/**
 * Aplica los eventos leídos desde Google Calendar hacia `schedulesByDate`:
 * - Actualiza títulos renombrados a `[Procesado]` / `[ERROR]`, descripciones con enlaces de Drive y metadatos `gcal*`.
 * - Importa eventos nuevos creados directamente en Google Calendar a la celda de fecha/hora correspondiente.
 */
export function applyPulledCalendarEventsToSchedules(params: {
  schedulesByDate: SchedulesByDate;
  events: GoogleCalendarEventItem[];
  calendarId: string;
  availableCategories: string[];
}): PullApplyResult {
  const { schedulesByDate, events, calendarId, availableCategories } = params;
  const next: SchedulesByDate = { ...schedulesByDate };
  const nowIso = new Date().toISOString();

  let importedCount = 0;
  let updatedCount = 0;
  let processedReportsCount = 0;
  let errorsCount = 0;

  const fallbackCat = availableCategories.includes('📖 Costumbre de Erudición')
    ? '📖 Costumbre de Erudición'
    : availableCategories.find((c) => c !== 'Sin Asignar') || 'Sin Asignar';

  for (const ev of events) {
    if (!ev.start?.dateTime) continue; // Ignorar eventos all-day sin hora
    const dt = new Date(ev.start.dateTime);
    if (Number.isNaN(dt.getTime())) continue;

    // Prioriza slotKey si el evento nació en S.O.P., si no usa la fecha/hora real del evento
    let isoDate = formatIsoDate(dt);
    let hora = dt.getHours();
    const slotKey = ev.extendedProperties?.private?.sopSlotKey;
    if (slotKey && /^\d{4}-\d{2}-\d{2}\|\d{1,2}$/.test(slotKey)) {
      const [skDate, skHour] = slotKey.split('|');
      const parsedH = Number(skHour);
      if (parsedH >= 0 && parsedH <= 23) {
        isoDate = skDate;
        hora = parsedH;
      }
    }

    const parsed = parseCalendarEventSpecialistInfo(ev.summary, ev.description);
    if (parsed.status === 'procesado') processedReportsCount++;
    if (parsed.status === 'error') errorsCount++;

    const currentDay = { ...(next[isoDate] || {}) };
    const existingCell = currentDay[hora];

    const recommendedCat =
      parsed.tagSpec && availableCategories.includes(parsed.tagSpec.recommendedCategory)
        ? parsed.tagSpec.recommendedCategory
        : fallbackCat;

    const mergedCell: CeldaHora = existingCell
      ? {
          ...crearCeldaHoraDefault(),
          ...existingCell,
          categoria:
            existingCell.categoria && existingCell.categoria !== 'Sin Asignar'
              ? existingCell.categoria
              : recommendedCat,
          actividad: (ev.summary || existingCell.actividad || '').slice(0, 200),
          descripcion: ev.description !== undefined ? ev.description : existingCell.descripcion,
          estado: parsed.status === 'procesado' ? 'Cumplido' : existingCell.estado,
          gcalEventId: ev.id,
          gcalCalendarId: calendarId,
          gcalStatus: parsed.status,
          gcalDocUrl: parsed.docUrl || existingCell.gcalDocUrl,
          gcalLastSync: nowIso,
        }
      : {
          ...crearCeldaHoraDefault(),
          categoria: recommendedCat,
          actividad: (ev.summary || 'Evento Google Calendar').slice(0, 200),
          descripcion: ev.description || '',
          estado: parsed.status === 'procesado' ? 'Cumplido' : 'Pendiente',
          gcalEventId: ev.id,
          gcalCalendarId: calendarId,
          gcalStatus: parsed.status,
          gcalDocUrl: parsed.docUrl || undefined,
          gcalLastSync: nowIso,
        };

    if (existingCell) updatedCount++;
    else importedCount++;

    currentDay[hora] = mergedCell;
    const comp = compactarDia(currentDay);
    if (comp) next[isoDate] = comp;
  }

  return {
    nextSchedules: next,
    importedCount,
    updatedCount,
    processedReportsCount,
    errorsCount,
  };
}
