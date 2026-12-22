import { DIAS, HORAS } from '../constants/catalogs';
import type {
  CeldaHora,
  DiaNombre,
  FechaDiaInfo,
  SchedulesByDate,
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
  isAuthError: boolean;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'GoogleCalendarApiError';
    this.status = status;
    this.isAuthError = status === 401;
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

async function gcalFetch<T>(
  path: string,
  accessToken: string,
  init?: RequestInit
): Promise<T> {
  const res = await fetch(`${CALENDAR_API_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });

  if (!res.ok) {
    let msg = `Error de Google Calendar (${res.status})`;
    try {
      const errJson = (await res.json()) as { error?: { message?: string } };
      if (errJson?.error?.message) {
        msg = errJson.error.message;
      }
    } catch {
      // ignore non-json error body
    }
    if (res.status === 401) {
      msg = 'La sesión de Google Calendar expiró. Vuelve a conectar Google Calendar para continuar.';
    } else if (res.status === 403) {
      msg = 'Permiso denegado en Google Calendar. Vuelve a conectar Google Calendar aceptando el permiso para crear y gestionar calendarios.';
    }
    throw new GoogleCalendarApiError(msg, res.status);
  }

  if (res.status === 204) {
    return undefined as T;
  }
  return (await res.json()) as T;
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

/**
 * Crea un nuevo calendario secundario dedicado en la cuenta de Google del usuario
 * para modificar y empatar bloques de S.O.P. sin alterar su calendario personal principal.
 */
export async function createSecondaryCalendar(
  accessToken: string,
  summary: string,
  description = 'Calendario dedicado de S.O.P. V6 para empatar automáticamente tus bloques diarios sin modificar tu calendario principal.'
): Promise<GoogleCalendarListItem> {
  const cleanSummary = summary.trim().slice(0, 120) || SOP_DEDICATED_CALENDAR_NAME;
  const created = await gcalFetch<{ id: string; summary: string; description?: string; timeZone?: string }>(
    '/calendars',
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        summary: cleanSummary,
        description,
        timeZone: getBrowserTimeZone(),
      }),
    }
  );
  return {
    id: created.id,
    summary: created.summary || cleanSummary,
    description: created.description,
    primary: false,
    accessRole: 'owner',
    timeZone: created.timeZone || getBrowserTimeZone(),
  };
}

export async function listCalendarEventsForRange(
  accessToken: string,
  calendarId: string,
  timeMinIso: string,
  timeMaxIso: string
): Promise<GoogleCalendarEventItem[]> {
  const params = new URLSearchParams({
    singleEvents: 'true',
    orderBy: 'startTime',
    timeMin: timeMinIso,
    timeMax: timeMaxIso,
    maxResults: '250',
  });
  const data = await gcalFetch<{ items?: GoogleCalendarEventItem[] }>(
    `/calendars/${encodeURIComponent(calendarId)}/events?${params.toString()}`,
    accessToken
  );
  return (Array.isArray(data.items) ? data.items : []).filter(
    (ev) => ev.status !== 'cancelled'
  );
}

export async function createCalendarEvent(
  accessToken: string,
  calendarId: string,
  draft: CalendarEventDraft
): Promise<GoogleCalendarEventItem> {
  const timeZone = draft.timeZone || getBrowserTimeZone();
  const body: Record<string, unknown> = {
    summary: draft.summary,
    description: draft.description,
    start: { dateTime: draft.startDateTime, timeZone },
    end: { dateTime: draft.endDateTime, timeZone },
  };
  if (draft.sopSlotKey) {
    body.extendedProperties = {
      private: {
        sopSlotKey: draft.sopSlotKey,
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
  const tz = patch.timeZone || getBrowserTimeZone();
  if (patch.summary !== undefined) body.summary = patch.summary;
  if (patch.description !== undefined) body.description = patch.description;
  if (patch.startDateTime !== undefined) {
    body.start = { dateTime: patch.startDateTime, timeZone: tz };
  }
  if (patch.endDateTime !== undefined) {
    body.end = { dateTime: patch.endDateTime, timeZone: tz };
  }
  if (patch.sopSlotKey) {
    body.extendedProperties = {
      private: {
        sopSlotKey: patch.sopSlotKey,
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

export interface PushPlanItem {
  action: 'create' | 'update';
  isoDate: string;
  dia: DiaNombre;
  hora: number;
  slotKey: string;
  existingEventId?: string;
  draft: CalendarEventDraft;
  isSpecialist: boolean;
}

export interface PushWeekPlan {
  items: PushPlanItem[];
  skippedProtectedCount: number;
  validation: BatchValidationResult;
}

export function planPushWeekToCalendar(params: {
  fechasSemana: Record<DiaNombre, FechaDiaInfo>;
  schedulesByDate: SchedulesByDate;
  existingEvents: GoogleCalendarEventItem[];
  onlySpecialistTags: boolean;
  durationMinutes?: number;
}): PushWeekPlan {
  const {
    fechasSemana,
    schedulesByDate,
    existingEvents,
    onlySpecialistTags,
    durationMinutes = 30,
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

  for (const dia of DIAS) {
    const isoDate = fechasSemana[dia].isoDate;
    const dayObj = schedulesByDate[isoDate];
    if (!dayObj) continue;

    for (const hora of HORAS) {
      const cell = dayObj[hora];
      if (!cell) continue;
      const rawActividad = (cell.actividad || '').trim();
      const hasCategory = Boolean(cell.categoria && cell.categoria !== 'Sin Asignar');
      const summary = rawActividad || (!onlySpecialistTags && hasCategory ? cell.categoria.trim() : '');
      if (!summary) continue;
      if (!hasCategory && !parseCalendarEventSpecialistInfo(summary).tagSpec) {
        continue;
      }

      const parsed = parseCalendarEventSpecialistInfo(summary, cell.descripcion);
      const isSpecialist = Boolean(parsed.tagSpec);
      if (onlySpecialistTags && !isSpecialist) continue;

      // Protección contra bucles: si el evento ya está marcado [PROCESADO]/[HECHO] en Google Calendar, no sobrescribirlo accidentalmente
      const slotKey = `${isoDate}|${hora}`;
      const matched =
        (cell.gcalEventId ? byId.get(cell.gcalEventId) : undefined) || bySlotKey.get(slotKey);

      if (matched) {
        const remoteParsed = parseCalendarEventSpecialistInfo(matched.summary, matched.description);
        if (remoteParsed.status === 'procesado' && parsed.status !== 'procesado') {
          skippedProtectedCount++;
          continue;
        }
        // Si ya es idéntico en título y descripción, no requiere actualización
        const sameTitle = (matched.summary || '').trim() === summary;
        const sameDesc = (matched.description || '').trim() === (cell.descripcion || '').trim();
        if (sameTitle && sameDesc) continue;
      }

      const startDateTime = buildLocalIsoDateTime(isoDate, hora, 0);
      const endDateTime = addMinutesToLocalDateTime(isoDate, hora, 0, durationMinutes);

      items.push({
        action: matched ? 'update' : 'create',
        isoDate,
        dia,
        hora,
        slotKey,
        existingEventId: matched?.id,
        isSpecialist,
        draft: {
          summary,
          description: cell.descripcion || '',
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
    validation: validateSpecialistBatchSpacing(allPendingForValidation),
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
