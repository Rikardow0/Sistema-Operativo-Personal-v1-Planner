import type { Categoria, CHRItem, SchedulesByDate } from '../types/sop';
import { compactarDia, crearCeldaHoraDefault } from './dates';

export const HABIT_DRAG_MIME = 'application/x-sop-habit';
const HABIT_TEXT_PREFIX = 'sop-habit:';

export interface DraggedHabitPayload {
  id: string;
  nombre: string;
  tipo: CHRItem['tipo'];
}

export function serializeDraggedHabit(item: CHRItem | DraggedHabitPayload): string {
  const payload: DraggedHabitPayload = {
    id: item.id,
    nombre: item.nombre,
    tipo: item.tipo,
  };
  return JSON.stringify(payload);
}

export function encodeHabitTextFallback(item: CHRItem | DraggedHabitPayload): string {
  return `${HABIT_TEXT_PREFIX}${serializeDraggedHabit(item)}`;
}

export function parseDraggedHabitRaw(raw: string | null | undefined): DraggedHabitPayload | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const jsonCandidate = trimmed.startsWith(HABIT_TEXT_PREFIX)
    ? trimmed.slice(HABIT_TEXT_PREFIX.length)
    : trimmed;
  try {
    const obj = JSON.parse(jsonCandidate) as Record<string, unknown>;
    if (
      typeof obj.id === 'string' &&
      typeof obj.nombre === 'string' &&
      obj.nombre.trim().length > 0 &&
      (obj.tipo === 'Costumbre' || obj.tipo === 'Hábito' || obj.tipo === 'Rutina')
    ) {
      return {
        id: obj.id,
        nombre: obj.nombre.trim(),
        tipo: obj.tipo,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function extractDraggedHabitFromTransfer(
  dt: Pick<DataTransfer, 'getData'> | null | undefined
): DraggedHabitPayload | null {
  if (!dt) return null;
  const custom = parseDraggedHabitRaw(dt.getData(HABIT_DRAG_MIME));
  if (custom) return custom;
  const text = dt.getData('text/plain');
  if (text && text.startsWith(HABIT_TEXT_PREFIX)) {
    return parseDraggedHabitRaw(text);
  }
  return null;
}

export function resolvePreferredHabitCategory(
  habit: DraggedHabitPayload,
  categorias: Record<string, Categoria>,
  fallbackCategory?: string
): string {
  if (fallbackCategory && categorias[fallbackCategory] && fallbackCategory !== 'Sin Asignar') {
    return fallbackCategory;
  }
  const lower = habit.nombre.toLowerCase();
  const keys = Object.keys(categorias).filter((k) => k !== 'Sin Asignar');
  if (keys.length === 0) return 'Sin Asignar';

  if (/(lectura|leer|estudio|curso|libro|idioma|erudic)/i.test(lower)) {
    const match = keys.find((k) => /erudic|estudio|lectura/i.test(k));
    if (match) return match;
  }
  if (/(ejercicio|entrena|gym|correr|agua|hidrat|estira|salud|medita|respir)/i.test(lower)) {
    const match = keys.find((k) => /salud|ejercicio|físic|fisic|deporte|descanso/i.test(k));
    if (match) return match;
  }
  const prod = keys.find((k) => /productiv/i.test(k));
  return prod || keys[0];
}

/**
 * Suelta un hábito sobre una celda horaria específica (`isoDate`, `hora`):
 * - Agrega el hábito a `costumbresActivas` sin duplicarlo.
 * - Si la hora estaba libre (`Sin Asignar` y sin actividad), asigna el nombre del hábito como actividad
 *   y una categoría coherente para que el bloque quede activo y se sincronice con Google Calendar.
 */
export function applyHabitDropToHourCell(params: {
  schedulesByDate: SchedulesByDate;
  isoDate: string;
  hora: number;
  habit: DraggedHabitPayload;
  categorias: Record<string, Categoria>;
  fallbackCategory?: string;
}): {
  nextSchedules: SchedulesByDate;
  added: boolean;
  alreadyPresent: boolean;
  assignedAsPrimaryActivity: boolean;
} {
  const { schedulesByDate, isoDate, hora, habit, categorias, fallbackCategory } = params;
  const curDay = { ...(schedulesByDate[isoDate] || {}) };
  const existing = curDay[hora]
    ? { ...crearCeldaHoraDefault(), ...curDay[hora] }
    : crearCeldaHoraDefault();

  const currentHabits = Array.isArray(existing.costumbresActivas) ? existing.costumbresActivas : [];
  if (currentHabits.includes(habit.nombre)) {
    return {
      nextSchedules: schedulesByDate,
      added: false,
      alreadyPresent: true,
      assignedAsPrimaryActivity: false,
    };
  }

  const wasUnassigned =
    (!existing.categoria || existing.categoria === 'Sin Asignar') && !existing.actividad.trim();

  const nextCell = {
    ...existing,
    categoria: wasUnassigned
      ? resolvePreferredHabitCategory(habit, categorias, fallbackCategory)
      : existing.categoria,
    actividad: wasUnassigned ? habit.nombre : existing.actividad,
    costumbresActivas: [...currentHabits, habit.nombre],
  };

  curDay[hora] = nextCell;
  const next: SchedulesByDate = { ...schedulesByDate };
  const comp = compactarDia(curDay);
  if (comp) next[isoDate] = comp;

  return {
    nextSchedules: next,
    added: true,
    alreadyPresent: false,
    assignedAsPrimaryActivity: wasUnassigned,
  };
}

/**
 * Suelta un hábito sobre la cabecera de un Bloque del Día completo (ej. Mañana 05:00–11:59):
 * - Si hay una hora libre dentro del bloque, lo coloca en la primera hora libre del bloque.
 * - Si todas las horas del bloque están ocupadas, lo adjunta a la primera hora del bloque que aún no lo tenga.
 */
export function applyHabitDropToDayBlock(params: {
  schedulesByDate: SchedulesByDate;
  isoDate: string;
  blockHours: number[];
  habit: DraggedHabitPayload;
  categorias: Record<string, Categoria>;
  fallbackCategory?: string;
}): {
  nextSchedules: SchedulesByDate;
  targetHora: number | null;
  added: boolean;
} {
  const { schedulesByDate, isoDate, blockHours, habit, categorias, fallbackCategory } = params;
  if (blockHours.length === 0) {
    return { nextSchedules: schedulesByDate, targetHora: null, added: false };
  }

  const dayMap = schedulesByDate[isoDate] || {};
  const firstFreeHour = blockHours.find((h) => {
    const c = dayMap[h];
    return !c || ((!c.categoria || c.categoria === 'Sin Asignar') && !c.actividad?.trim());
  });

  const targetHora =
    firstFreeHour !== undefined
      ? firstFreeHour
      : blockHours.find((h) => !(dayMap[h]?.costumbresActivas || []).includes(habit.nombre)) ?? null;

  if (targetHora === null) {
    return { nextSchedules: schedulesByDate, targetHora: null, added: false };
  }

  const res = applyHabitDropToHourCell({
    schedulesByDate,
    isoDate,
    hora: targetHora,
    habit,
    categorias,
    fallbackCategory,
  });

  return {
    nextSchedules: res.nextSchedules,
    targetHora,
    added: res.added,
  };
}

export function removeHabitFromHourCell(params: {
  schedulesByDate: SchedulesByDate;
  isoDate: string;
  hora: number;
  habitName: string;
}): SchedulesByDate {
  const { schedulesByDate, isoDate, hora, habitName } = params;
  const dayMap = schedulesByDate[isoDate];
  if (!dayMap || !dayMap[hora]) return schedulesByDate;

  const existing = { ...crearCeldaHoraDefault(), ...dayMap[hora] };
  const filtered = (existing.costumbresActivas || []).filter((x) => x !== habitName);
  if (filtered.length === (existing.costumbresActivas || []).length) {
    return schedulesByDate;
  }

  const nextDay = {
    ...dayMap,
    [hora]: {
      ...existing,
      costumbresActivas: filtered,
    },
  };

  const next: SchedulesByDate = { ...schedulesByDate };
  const comp = compactarDia(nextDay);
  if (comp) next[isoDate] = comp;
  else delete next[isoDate];
  return next;
}
