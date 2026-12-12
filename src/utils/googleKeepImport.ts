import JSZip from 'jszip';
import type { DiaryEntry, Prioridad, TaskItem } from '../types/sop';
import { formatIsoDate, getIsoWeekKey } from './dates';

export interface KeepChecklistItem {
  text: string;
  isChecked: boolean;
}

export interface ParsedKeepNote {
  id: string;
  title: string;
  textContent: string;
  checklist: KeepChecklistItem[];
  labels: string[];
  colorId: 'amarillo' | 'verde' | 'azul' | 'rosa';
  isoDate: string;
  isArchived: boolean;
  isTrashed: boolean;
  isPinned: boolean;
  sourceFile: string;
}

function mapKeepColorToUnderline(rawColor: string | undefined): 'amarillo' | 'verde' | 'azul' | 'rosa' {
  const c = String(rawColor || '').toUpperCase().trim();
  switch (c) {
    case 'GREEN':
    case 'TEAL':
      return 'verde';
    case 'BLUE':
    case 'CERULEAN':
    case 'DARKBLUE':
      return 'azul';
    case 'RED':
    case 'PINK':
    case 'PURPLE':
    case 'BROWN':
      return 'rosa';
    case 'YELLOW':
    case 'ORANGE':
    case 'DEFAULT':
    default:
      return 'amarillo';
  }
}

function usecToIsoDate(usec: unknown, fallbackIso: string): string {
  const num = Number(usec);
  if (!Number.isFinite(num) || num <= 0) return fallbackIso;
  // Google Keep Takeout usa microsegundos (16 dígitos), pero toleramos milisegundos (13 dígitos)
  const ms = num > 1e14 ? Math.floor(num / 1000) : Math.floor(num);
  const dt = new Date(ms);
  if (Number.isNaN(dt.getTime())) return fallbackIso;
  return formatIsoDate(dt);
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#(\d+);/g, (_, code) => {
      const n = Number(code);
      return Number.isFinite(n) ? String.fromCharCode(n) : '';
    });
}

function stripHtmlTags(html: string): string {
  return decodeHtmlEntities(
    html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|h\d)>/gi, '\n')
      .replace(/<[^>]+>/g, '')
  )
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function normalizeForDedup(str: string): string {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Parsea un archivo JSON individual exportado por Google Keep (Google Takeout).
 */
export function parseGoogleKeepJson(
  rawJson: string,
  sourceFile = 'keep.json',
  fallbackIsoDate = formatIsoDate(new Date())
): ParsedKeepNote | null {
  let obj: Record<string, unknown>;
  try {
    const parsed = JSON.parse(rawJson);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    obj = parsed as Record<string, unknown>;
  } catch {
    return null;
  }

  // Verificar que tenga al menos un campo característico de nota de Google Keep
  const hasKeepShape =
    'textContent' in obj ||
    'listContent' in obj ||
    'title' in obj ||
    'userEditedTimestampUsec' in obj ||
    'isTrashed' in obj;
  if (!hasKeepShape) return null;

  const title = typeof obj.title === 'string' ? obj.title.trim() : '';
  const textContent = typeof obj.textContent === 'string' ? obj.textContent.trim() : '';

  const checklist: KeepChecklistItem[] = [];
  if (Array.isArray(obj.listContent)) {
    for (const item of obj.listContent) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const text = typeof rec.text === 'string' ? rec.text.trim() : '';
      if (!text) continue;
      checklist.push({
        text,
        isChecked: Boolean(rec.isChecked),
      });
    }
  }

  if (!title && !textContent && checklist.length === 0) {
    return null;
  }

  const labels: string[] = [];
  if (Array.isArray(obj.labels)) {
    for (const lb of obj.labels) {
      if (lb && typeof lb === 'object' && typeof (lb as { name?: unknown }).name === 'string') {
        const name = (lb as { name: string }).name.trim();
        if (name && !labels.includes(name)) labels.push(name);
      }
    }
  }

  const isoDate = usecToIsoDate(
    obj.userEditedTimestampUsec ?? obj.createdTimestampUsec,
    fallbackIsoDate
  );

  return {
    id: `keep_${sourceFile}_${isoDate}_${normalizeForDedup(title || textContent).slice(0, 24)}`,
    title,
    textContent,
    checklist,
    labels,
    colorId: mapKeepColorToUnderline(typeof obj.color === 'string' ? obj.color : undefined),
    isoDate,
    isArchived: Boolean(obj.isArchived),
    isTrashed: Boolean(obj.isTrashed),
    isPinned: Boolean(obj.isPinned),
    sourceFile,
  };
}

/**
 * Parsea un archivo HTML individual exportado por Google Keep (Google Takeout) de forma segura sin innerHTML.
 */
export function parseGoogleKeepHtml(
  rawHtml: string,
  sourceFile = 'keep.html',
  fallbackIsoDate = formatIsoDate(new Date())
): ParsedKeepNote | null {
  const html = String(rawHtml || '');
  if (!html.includes('note') && !html.includes('content') && !html.includes('listitem')) {
    return null;
  }

  const titleMatch = html.match(/<div[^>]*class="[^"]*\btitle\b[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
  const title = titleMatch ? stripHtmlTags(titleMatch[1]) : '';

  const checklist: KeepChecklistItem[] = [];
  const listItemRegex = /<li[^>]*class="[^"]*\blistitem([^"]*)"[^>]*>([\s\S]*?)<\/li>/gi;
  let liMatch: RegExpExecArray | null;
  while ((liMatch = listItemRegex.exec(html)) !== null) {
    const classExtra = liMatch[1] || '';
    const isChecked = /\bchecked\b/i.test(classExtra);
    const textSpan = liMatch[2].match(/<span[^>]*class="[^"]*\btext\b[^"]*"[^>]*>([\s\S]*?)<\/span>/i);
    const text = stripHtmlTags(textSpan ? textSpan[1] : liMatch[2]).replace(/^[☐☑✓]\s*/, '').trim();
    if (text) {
      checklist.push({ text, isChecked });
    }
  }

  let textContent = '';
  if (checklist.length === 0) {
    const contentMatch = html.match(/<div[^>]*class="[^"]*\bcontent\b[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
    if (contentMatch) {
      textContent = stripHtmlTags(contentMatch[1]);
    }
  }

  if (!title && !textContent && checklist.length === 0) return null;

  const labels: string[] = [];
  const labelRegex = /<span[^>]*class="[^"]*\blabel-name\b[^"]*"[^>]*>([\s\S]*?)<\/span>/gi;
  let lbMatch: RegExpExecArray | null;
  while ((lbMatch = labelRegex.exec(html)) !== null) {
    const name = stripHtmlTags(lbMatch[1]);
    if (name && !labels.includes(name)) labels.push(name);
  }

  const isArchived = /class="[^"]*\barchived\b[^"]*"/i.test(html);
  const isTrashed = /class="[^"]*\btrashed\b[^"]*"/i.test(html);
  const isPinned = /class="[^"]*\bpinned\b[^"]*"/i.test(html);

  const colorMatch = html.match(/class="[^"]*\bnote\b[^"]*\b(YELLOW|GREEN|TEAL|BLUE|RED|PINK|PURPLE|ORANGE)\b/i);

  return {
    id: `keep_html_${sourceFile}_${normalizeForDedup(title || textContent).slice(0, 24)}`,
    title,
    textContent,
    checklist,
    labels,
    colorId: mapKeepColorToUnderline(colorMatch?.[1]),
    isoDate: fallbackIsoDate,
    isArchived,
    isTrashed,
    isPinned,
    sourceFile,
  };
}

/**
 * Parsea texto pegado directamente desde Google Keep (una nota o múltiples separadas por `---`).
 * Detecta listas de verificación con `- [ ]`, `- [x]`, `☐`, `☑`.
 */
export function parsePastedKeepText(
  rawText: string,
  fallbackIsoDate = formatIsoDate(new Date())
): ParsedKeepNote[] {
  const blocks = String(rawText || '')
    .replace(/\r\n/g, '\n')
    .split(/\n\s*---+\s*\n/)
    .map((b) => b.trim())
    .filter(Boolean);

  const out: ParsedKeepNote[] = [];

  blocks.forEach((block, idx) => {
    const lines = block.split('\n').map((l) => l.trimEnd());
    const checklist: KeepChecklistItem[] = [];
    const bodyLines: string[] = [];
    let title = '';

    for (let i = 0; i < lines.length; i++) {
      const trimmed = lines[i].trim();
      if (!trimmed) {
        if (bodyLines.length > 0) bodyLines.push('');
        continue;
      }

      const checkMatch = trimmed.match(/^(?:[-*]\s*\[( |x|X)\]|(☐|☑|✓|✔))\s+(.+)$/);
      if (checkMatch) {
        const isChecked =
          Boolean(checkMatch[1] && checkMatch[1].toLowerCase() === 'x') ||
          Boolean(checkMatch[2] && checkMatch[2] !== '☐');
        const text = (checkMatch[3] || '').trim();
        if (text) checklist.push({ text, isChecked });
        continue;
      }

      if (i === 0 && lines.length > 1 && trimmed.length <= 100) {
        title = trimmed;
      } else {
        bodyLines.push(trimmed);
      }
    }

    const textContent = bodyLines.join('\n').trim();
    if (!title && !textContent && checklist.length === 0) return;

    out.push({
      id: `keep_paste_${idx}_${Date.now()}`,
      title,
      textContent,
      checklist,
      labels: ['Google Keep'],
      colorId: 'amarillo',
      isoDate: fallbackIsoDate,
      isArchived: false,
      isTrashed: false,
      isPinned: false,
      sourceFile: 'pegado-directo',
    });
  });

  return out;
}

/**
 * Extrae todas las notas de Google Keep desde un archivo `.zip` de Google Takeout
 * sin necesidad de descomprimirlo manualmente. Prioriza `.json` sobre `.html` para evitar duplicados.
 */
export async function extractKeepNotesFromZip(
  data: ArrayBuffer | Uint8Array,
  fallbackIsoDate = formatIsoDate(new Date())
): Promise<ParsedKeepNote[]> {
  const zip = await JSZip.loadAsync(data);
  const jsonEntries: Array<{ path: string; stem: string; file: JSZip.JSZipObject }> = [];
  const htmlEntries: Array<{ path: string; stem: string; file: JSZip.JSZipObject }> = [];

  zip.forEach((relativePath, file) => {
    if (file.dir) return;
    const lower = relativePath.toLowerCase();
    // Ignorar archivos de metadatos del navegador o archivos que no son notas
    if (lower.includes('__macosx/') || lower.endsWith('archive_browser.html')) return;
    if (lower.endsWith('.json')) {
      jsonEntries.push({
        path: relativePath,
        stem: lower.replace(/\.json$/, ''),
        file,
      });
    } else if (lower.endsWith('.html')) {
      htmlEntries.push({
        path: relativePath,
        stem: lower.replace(/\.html$/, ''),
        file,
      });
    }
  });

  const parsed: ParsedKeepNote[] = [];
  const coveredStems = new Set<string>();

  for (const entry of jsonEntries) {
    try {
      const content = await entry.file.async('string');
      const note = parseGoogleKeepJson(content, entry.path, fallbackIsoDate);
      if (note) {
        parsed.push(note);
        coveredStems.add(entry.stem);
      }
    } catch {
      // Ignorar JSON corrupto o que no sea nota Keep
    }
  }

  for (const entry of htmlEntries) {
    if (coveredStems.has(entry.stem)) continue;
    try {
      const content = await entry.file.async('string');
      const note = parseGoogleKeepHtml(content, entry.path, fallbackIsoDate);
      if (note) parsed.push(note);
    } catch {
      // Ignorar HTML que no sea nota Keep
    }
  }

  // Ordenar más recientes primero (fijadas primero si misma fecha)
  parsed.sort((a, b) => {
    if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
    return b.isoDate.localeCompare(a.isoDate);
  });

  return parsed;
}

/** Formatea una nota de Keep al texto limpio que se guarda en el Diario S.O.P. */
export function formatKeepNoteAsDiaryText(note: ParsedKeepNote): string {
  const parts: string[] = [];
  if (note.title) {
    parts.push(note.title);
  }
  if (note.textContent) {
    parts.push(note.textContent);
  }
  if (note.checklist.length > 0) {
    parts.push(
      note.checklist
        .map((item) => `${item.isChecked ? '☑' : '☐'} ${item.text}`)
        .join('\n')
    );
  }
  const cleanLabels = note.labels.filter((l) => l.trim().length > 0);
  if (cleanLabels.length > 0) {
    const hashtags = cleanLabels.map((l) => `#${l.replace(/\s+/g, '_')}`).join(' ');
    parts.push(`[Keep] ${hashtags}`);
  } else {
    parts.push('[Keep]');
  }
  return parts.join('\n').trim();
}

export function isKeepNoteAlreadyInDiary(
  note: ParsedKeepNote,
  existingEntries: DiaryEntry[]
): boolean {
  const candidateNorm = normalizeForDedup(formatKeepNoteAsDiaryText(note));
  if (!candidateNorm) return false;
  return existingEntries.some(
    (entry) => normalizeForDedup(entry.texto || '') === candidateNorm
  );
}

export interface ConvertKeepToDiaryResult {
  newEntries: DiaryEntry[];
  skippedDuplicates: number;
}

export function convertKeepNotesToDiaryEntries(params: {
  notes: ParsedKeepNote[];
  existingEntries: DiaryEntry[];
  diarioTipo: string;
  proyecto: string;
  canon: string;
  colorMode: 'keep' | 'amarillo' | 'verde' | 'azul' | 'rosa';
  notificar: boolean;
}): ConvertKeepToDiaryResult {
  const { notes, existingEntries, diarioTipo, proyecto, canon, colorMode, notificar } = params;
  const existingNorms = new Set(
    existingEntries.map((e) => normalizeForDedup(e.texto || '')).filter(Boolean)
  );

  const newEntries: DiaryEntry[] = [];
  let skippedDuplicates = 0;
  const baseTs = Date.now();

  notes.forEach((note, idx) => {
    const texto = formatKeepNoteAsDiaryText(note);
    const norm = normalizeForDedup(texto);
    if (!norm || existingNorms.has(norm)) {
      skippedDuplicates++;
      return;
    }
    existingNorms.add(norm);

    const [y, m, d] = note.isoDate.split('-').map(Number);
    const dateObj = new Date(y || 2026, (m || 1) - 1, d || 1);
    const semanaKey = Number.isNaN(dateObj.getTime())
      ? getIsoWeekKey(new Date())
      : getIsoWeekKey(dateObj);

    newEntries.push({
      id: `keep_${baseTs}_${idx}`,
      fecha: note.isoDate,
      semanaKey,
      diarioTipo,
      proyecto,
      texto,
      canon,
      color: colorMode === 'keep' ? note.colorId : colorMode,
      img: null,
      notificar,
    });
  });

  return { newEntries, skippedDuplicates };
}

export function extractPendingChecklistTasksFromKeepNotes(params: {
  notes: ParsedKeepNote[];
  existingTasks: TaskItem[];
  defaultCategory: string;
  defaultPriority?: Prioridad;
}): TaskItem[] {
  const { notes, existingTasks, defaultCategory, defaultPriority = 'Media' } = params;
  const existingNorms = new Set(
    existingTasks.map((t) => normalizeForDedup(t.titulo || '')).filter(Boolean)
  );

  const extracted: TaskItem[] = [];
  const baseTs = Date.now();

  for (const note of notes) {
    for (const item of note.checklist) {
      if (item.isChecked) continue;
      const titulo = note.title ? `${note.title}: ${item.text}` : item.text;
      const norm = normalizeForDedup(titulo);
      if (!norm || existingNorms.has(norm)) continue;
      existingNorms.add(norm);

      extracted.push({
        id: `keep_task_${baseTs}_${extracted.length}`,
        titulo: titulo.slice(0, 180),
        prioridad: defaultPriority,
        categoria: defaultCategory,
        asignada: null,
      });
    }
  }

  return extracted;
}
