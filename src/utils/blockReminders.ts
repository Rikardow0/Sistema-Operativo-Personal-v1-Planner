import { CATALOGO_RECORDATORIOS_DEFAULT, DIAS } from '../constants/catalogs';
import type {
  CeldaHora,
  DiaNombre,
  FechaDiaInfo,
  ScheduledNotificationRule,
  SchedulesByDate,
  TaskItem,
  TipoBloqueNota,
} from '../types/sop';
import { compactarDia, crearCeldaHoraDefault, esCeldaConContenido } from './dates';

export interface BlockNoteMeta {
  tipo: TipoBloqueNota;
  label: string;
  shortLabel: string;
  badgeClass: string;
  activeButtonClass: string;
}

export const BLOCK_NOTE_META: Record<TipoBloqueNota, BlockNoteMeta> = {
  recordatorio: {
    tipo: 'recordatorio',
    label: 'Recordatorio semanal',
    shortLabel: 'Rec. Sem',
    badgeClass:
      'bg-amber-100 text-amber-900 dark:bg-amber-950/90 dark:text-amber-200 border border-amber-300/80 dark:border-amber-700/80',
    activeButtonClass:
      'bg-amber-600 text-white border-amber-700 shadow-xs hover:bg-amber-500',
  },
  pendiente: {
    tipo: 'pendiente',
    label: 'Pendiente',
    shortLabel: 'Pendiente',
    badgeClass:
      'bg-sky-100 text-sky-900 dark:bg-sky-950/90 dark:text-sky-200 border border-sky-300/80 dark:border-sky-700/80',
    activeButtonClass:
      'bg-sky-600 text-white border-sky-700 shadow-xs hover:bg-sky-500',
  },
  tarea: {
    tipo: 'tarea',
    label: 'Tarea',
    shortLabel: 'Tarea',
    badgeClass:
      'bg-violet-100 text-violet-900 dark:bg-violet-950/90 dark:text-violet-200 border border-violet-300/80 dark:border-violet-700/80',
    activeButtonClass:
      'bg-violet-600 text-white border-violet-700 shadow-xs hover:bg-violet-500',
  },
};

export function getReminderCatalog(raw?: string[] | null): string[] {
  if (!Array.isArray(raw)) return [...CATALOGO_RECORDATORIOS_DEFAULT];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const clean = String(item || '').trim().slice(0, 60);
    if (!clean) continue;
    const key = clean.toLocaleLowerCase('es');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

export function addReminderCategory(current: string[] | undefined, rawName: string): string[] {
  const base = getReminderCatalog(current);
  const clean = rawName.trim().slice(0, 60);
  if (!clean) return base;
  const exists = base.some((x) => x.toLocaleLowerCase('es') === clean.toLocaleLowerCase('es'));
  return exists ? base : [...base, clean];
}

export function removeReminderCategory(current: string[] | undefined, name: string): string[] {
  const base = getReminderCatalog(current);
  return base.filter((x) => x !== name);
}

/**
 * Configura un bloque como recordatorio aplicado a los 7 días de la semana activa (misma hora).
 * Respeta las actividades existentes de otros días de la semana y solo copia la actividad base si el hueco está vacío.
 */
export function applyBlockAsWeeklyReminder(params: {
  schedulesByDate: SchedulesByDate;
  fechasSemana: Record<DiaNombre, FechaDiaInfo>;
  sourceDia: DiaNombre;
  hora: number;
  cell: CeldaHora;
  categoriaRecordatorio?: string;
}): { nextSchedules: SchedulesByDate; appliedDays: number } {
  const { schedulesByDate, fechasSemana, sourceDia, hora, cell } = params;
  const cleanCat = (params.categoriaRecordatorio ?? cell.categoriaRecordatorio ?? '').trim();
  const nextSchedules: SchedulesByDate = { ...schedulesByDate };
  let appliedDays = 0;

  for (const dia of DIAS) {
    const iso = fechasSemana[dia].isoDate;
    const dayObj = { ...(nextSchedules[iso] || {}) };
    const existingRaw = dayObj[hora];
    const existing: CeldaHora = existingRaw
      ? { ...crearCeldaHoraDefault(), ...existingRaw }
      : crearCeldaHoraDefault();

    if (dia === sourceDia) {
      dayObj[hora] = {
        ...cell,
        tipoNota: 'recordatorio',
        recordatorioSemanal: true,
        categoriaRecordatorio: cleanCat,
      };
    } else if (!esCeldaConContenido(existing)) {
      dayObj[hora] = {
        ...cell,
        estado: 'Pendiente',
        tipoNota: 'recordatorio',
        recordatorioSemanal: true,
        categoriaRecordatorio: cleanCat,
      };
    } else {
      dayObj[hora] = {
        ...existing,
        categoria:
          existing.categoria !== 'Sin Asignar' ? existing.categoria : cell.categoria,
        actividad: existing.actividad.trim() ? existing.actividad : cell.actividad,
        descripcion: existing.descripcion.trim() ? existing.descripcion : cell.descripcion,
        tipoNota: 'recordatorio',
        recordatorioSemanal: true,
        categoriaRecordatorio: cleanCat,
      };
    }

    const comp = compactarDia(dayObj);
    if (comp) nextSchedules[iso] = comp;
    appliedDays++;
  }

  return { nextSchedules, appliedDays };
}

/**
 * Quita la marca de recordatorio semanal en todos los días de la semana activa para esa hora,
 * conservando la categoría y actividad de cada celda.
 */
export function clearWeeklyReminderFromWeek(params: {
  schedulesByDate: SchedulesByDate;
  fechasSemana: Record<DiaNombre, FechaDiaInfo>;
  hora: number;
}): SchedulesByDate {
  const { schedulesByDate, fechasSemana, hora } = params;
  const nextSchedules: SchedulesByDate = { ...schedulesByDate };

  for (const dia of DIAS) {
    const iso = fechasSemana[dia].isoDate;
    const existingDay = nextSchedules[iso];
    if (!existingDay || !existingDay[hora]) continue;
    const cur = existingDay[hora];
    if (cur.tipoNota !== 'recordatorio' && !cur.recordatorioSemanal) continue;
    const dayObj = { ...existingDay };
    dayObj[hora] = {
      ...cur,
      tipoNota: null,
      recordatorioSemanal: false,
    };
    const comp = compactarDia(dayObj);
    if (comp) nextSchedules[iso] = comp;
    else delete nextSchedules[iso];
  }

  return nextSchedules;
}

/** Configura el bloque seleccionado como Pendiente. */
export function applyBlockAsPending(
  cell: CeldaHora,
  categoriaRecordatorio?: string
): CeldaHora {
  const cleanCat = (categoriaRecordatorio ?? cell.categoriaRecordatorio ?? '').trim();
  return {
    ...cell,
    estado: 'Pendiente',
    tipoNota: 'pendiente',
    recordatorioSemanal: false,
    categoriaRecordatorio: cleanCat,
  };
}

/**
 * Configura el bloque seleccionado como Tarea y genera (si aún no existe) una entrada vinculada
 * para la lista de Tareas de Bot Matrix.
 */
export function applyBlockAsTask(params: {
  cell: CeldaHora;
  categoriaRecordatorio?: string;
  isoDate: string;
  hora: number;
  existingTasks: TaskItem[];
  nowId?: string;
}): { nextCell: CeldaHora; createdTask: TaskItem | null } {
  const { cell, isoDate, hora, existingTasks, nowId } = params;
  const cleanCat = (params.categoriaRecordatorio ?? cell.categoriaRecordatorio ?? '').trim();
  const nextCell: CeldaHora = {
    ...cell,
    tipoNota: 'tarea',
    recordatorioSemanal: false,
    aceptaTareas: true,
    categoriaRecordatorio: cleanCat,
  };

  const slotRef = `${isoDate}|${hora}`;
  const hh = String(hora).padStart(2, '0');
  const baseTitle = cell.actividad.trim() || `Bloque ${hh}:00 (${isoDate})`;
  const formattedTitle =
    cleanCat && !baseTitle.toLocaleLowerCase('es').includes(cleanCat.toLocaleLowerCase('es'))
      ? `[${cleanCat}] ${baseTitle}`
      : baseTitle;

  const alreadyLinked = existingTasks.some(
    (t) =>
      t.asignada === slotRef ||
      t.titulo.trim().toLocaleLowerCase('es') === formattedTitle.trim().toLocaleLowerCase('es')
  );

  if (alreadyLinked) {
    return { nextCell, createdTask: null };
  }

  const createdTask: TaskItem = {
    id: nowId || `task_blk_${Date.now()}_${hora}`,
    titulo: formattedTitle,
    prioridad: cell.prioridad || 'Media',
    categoria: cell.categoria !== 'Sin Asignar' ? cell.categoria : '⚡ Productividad',
    asignada: slotRef,
  };

  return { nextCell, createdTask };
}

/** Crea o actualiza la regla de notificación semanal asociada al bloque configurado como recordatorio semanal. */
export function buildWeeklyReminderNotificationRule(params: {
  hora: number;
  cell: CeldaHora;
  categoriaRecordatorio?: string;
  createdAtIso?: string;
}): ScheduledNotificationRule {
  const { hora, cell, createdAtIso } = params;
  const hh = String(hora).padStart(2, '0');
  const cleanCat = (params.categoriaRecordatorio ?? cell.categoriaRecordatorio ?? '').trim();
  const titleBase = cell.actividad.trim() || (cell.categoria !== 'Sin Asignar' ? cell.categoria : `Bloque ${hh}:00`);
  const titulo = cleanCat ? `Recordatorio (${cleanCat}) · ${titleBase}` : `Recordatorio semanal · ${titleBase}`;
  const mensaje =
    cell.descripcion.trim() ||
    `Bloque recordatorio programado en tu semana a las ${hh}:00${cleanCat ? ` · ${cleanCat}` : ''}.`;

  return {
    id: `rem_week_h_${hora}`,
    titulo: titulo.slice(0, 120),
    mensaje: mensaje.slice(0, 220),
    tipoProgramacion: 'semanal',
    hora: `${hh}:00`,
    diasSemana: [...DIAS],
    minutosAntes: 0,
    sonido: true,
    vibrar: true,
    activa: true,
    vincularVista: 'agenda',
    creadaEn: createdAtIso || new Date().toISOString(),
  };
}
