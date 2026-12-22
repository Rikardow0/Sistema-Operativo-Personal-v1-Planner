import type {
  CeldaHora,
  DailyClusterEntry,
  DiaryEntry,
  FinanzasData,
  IngresoItem,
  RangeTaskItem,
  SopSnapshot,
  SubBloqueMinuto,
  TaskItem,
  TipoBloqueNota,
} from '../types/sop';
import { compactMinuteCellsToRanges, type CompactMinuteRange } from './googleCalendar';

export type ConflictDiffStatus = 'same' | 'modified' | 'only_a' | 'only_b';

export interface InspectableHourEntry {
  categoria: string;
  actividad: string;
  descripcion: string;
  prioridad: string;
  estado: string;
  tipoNota: TipoBloqueNota | null;
  categoriaRecordatorio: string;
  recordatorioSemanal: boolean;
  costumbresActivas: string[];
  seleccionesAcompanantes: string[];
  archivos: string[];
  subBloquesMinutos: SubBloqueMinuto[];
  minuteRanges: CompactMinuteRange[];
}

export interface ConflictScheduleRow {
  key: string;
  isoDate: string;
  hora: number;
  hourLabel: string;
  status: ConflictDiffStatus;
  a: InspectableHourEntry | null;
  b: InspectableHourEntry | null;
}

export interface ConflictTaskRow {
  key: string;
  bucket: 'Pendiente' | '10 Días' | '15 Días' | 'Rango libre';
  status: ConflictDiffStatus;
  a: {
    titulo: string;
    prioridad: string;
    categoria: string;
    detalle: string;
    hecha: boolean;
  } | null;
  b: {
    titulo: string;
    prioridad: string;
    categoria: string;
    detalle: string;
    hecha: boolean;
  } | null;
}

export interface ConflictDiaryRow {
  key: string;
  fecha: string;
  status: ConflictDiffStatus;
  a: DiaryEntry | null;
  b: DiaryEntry | null;
}

export interface ConflictClusterRow {
  key: string;
  fecha: string;
  status: ConflictDiffStatus;
  a: DailyClusterEntry | null;
  b: DailyClusterEntry | null;
}

export interface ConflictStrategyRow {
  key: string;
  levelLabel: string;
  periodKey: string;
  status: ConflictDiffStatus;
  a: string | null;
  b: string | null;
}

export interface ConflictFinanceSummary {
  changed: boolean;
  a: FinanzasData;
  b: FinanzasData;
  ingresosA: IngresoItem[];
  ingresosB: IngresoItem[];
  ingresosChanged: boolean;
}

export interface ConflictFullInspection {
  scheduleRows: ConflictScheduleRow[];
  taskRows: ConflictTaskRow[];
  diaryRows: ConflictDiaryRow[];
  clusterRows: ConflictClusterRow[];
  strategyRows: ConflictStrategyRow[];
  finances: ConflictFinanceSummary;
  counts: {
    agendaTotal: number;
    agendaDiff: number;
    tasksTotal: number;
    tasksDiff: number;
    diaryTotal: number;
    diaryDiff: number;
    clustersTotal: number;
    clustersDiff: number;
    strategyTotal: number;
    strategyDiff: number;
    totalDiffs: number;
  };
}

const CLUSTER_LABELS: Array<{ key: keyof DailyClusterEntry; label: string }> = [
  { key: 'tema', label: 'Tema del día' },
  { key: 'logro', label: 'Logro principal' },
  { key: 'pildoras', label: 'Píldoras' },
  { key: 'podcast', label: 'Podcast' },
  { key: 'audiolibro', label: 'Audiolibro' },
  { key: 'libro', label: 'Libro' },
  { key: 'cursos', label: 'Cursos' },
  { key: 'documental', label: 'Documental' },
  { key: 'teoria', label: 'Teoría' },
];

export const CONFLICT_CLUSTER_FIELD_LABELS = CLUSTER_LABELS;

const ENFOQUE_LEVEL_LABELS: Record<string, string> = {
  periodo: 'Periodo',
  anio: 'Año',
  semestre: 'Semestre',
  trimestre: 'Trimestre',
  mes: 'Mes',
  semana: 'Semana',
  dia: 'Día',
};

function pad2(n: number): string {
  return String(Math.max(0, Math.trunc(n))).padStart(2, '0');
}

function buildHourEntry(
  cell: CeldaHora | undefined,
  hora: number,
  minuteCells?: Record<number, import('../types/sop').CeldaMinuto>
): InspectableHourEntry | null {
  const minuteRanges = compactMinuteCellsToRanges(hora, minuteCells);
  const categoria = cell?.categoria || 'Sin Asignar';
  const actividad = (cell?.actividad || '').trim();
  const descripcion = (cell?.descripcion || '').trim();
  const tipoNota = cell?.tipoNota ?? null;
  const categoriaRecordatorio = (cell?.categoriaRecordatorio || '').trim();
  const recordatorioSemanal = Boolean(cell?.recordatorioSemanal);
  const costumbresActivas = Array.isArray(cell?.costumbresActivas)
    ? cell!.costumbresActivas.filter(Boolean)
    : [];
  const seleccionesAcompanantes = Array.isArray(cell?.seleccionesAcompanantes)
    ? cell!.seleccionesAcompanantes.filter(Boolean)
    : [];
  const archivos = Array.isArray(cell?.archivos) ? cell!.archivos.filter(Boolean) : [];
  const subBloquesMinutos = Array.isArray(cell?.subBloquesMinutos)
    ? cell!.subBloquesMinutos.filter((s) => s && ((s.titulo || '').trim() || s.categoria))
    : [];

  const hasContent =
    (categoria && categoria !== 'Sin Asignar') ||
    Boolean(actividad) ||
    Boolean(descripcion) ||
    Boolean(tipoNota) ||
    Boolean(categoriaRecordatorio) ||
    recordatorioSemanal ||
    costumbresActivas.length > 0 ||
    seleccionesAcompanantes.length > 0 ||
    archivos.length > 0 ||
    subBloquesMinutos.length > 0 ||
    minuteRanges.length > 0;

  if (!hasContent) return null;

  return {
    categoria,
    actividad,
    descripcion,
    prioridad: cell?.prioridad || 'Media',
    estado: cell?.estado || 'Pendiente',
    tipoNota,
    categoriaRecordatorio,
    recordatorioSemanal,
    costumbresActivas,
    seleccionesAcompanantes,
    archivos,
    subBloquesMinutos,
    minuteRanges,
  };
}

function hourEntrySignature(entry: InspectableHourEntry | null): string {
  if (!entry) return '';
  return JSON.stringify(entry);
}

function normalizeTaskItem(t: TaskItem) {
  return {
    titulo: (t.titulo || '').trim(),
    prioridad: t.prioridad || 'Media',
    categoria: t.categoria || 'Sin Asignar',
    detalle: t.asignada ? `Asignada: ${t.asignada}` : 'Sin asignar en agenda',
    hecha: t.gtaskStatus === 'completed',
  };
}

function normalizeRangeTaskItem(t: RangeTaskItem) {
  const rangePart =
    t.fechaInicio && t.fechaFin ? `${t.fechaInicio} → ${t.fechaFin} (${t.diasRango}d)` : `${t.diasRango} días`;
  const classPart = t.clasificacion ? ` · ${t.clasificacion}` : '';
  return {
    titulo: (t.titulo || '').trim(),
    prioridad: t.prioridad || 'Media',
    categoria: t.canon || 'Sin Asignar',
    detalle: `${rangePart}${classPart}`,
    hecha: Boolean(t.hecha),
  };
}

function hasClusterContent(entry: DailyClusterEntry | undefined | null): boolean {
  if (!entry || typeof entry !== 'object') return false;
  if (entry.logroConseguido) return true;
  return CLUSTER_LABELS.some(({ key }) => {
    const val = entry[key];
    return typeof val === 'string' && val.trim().length > 0;
  });
}

function defaultFinanzas(f?: Partial<FinanzasData> | null): FinanzasData {
  return {
    totalDeuda: Number(f?.totalDeuda || 0),
    totalGanancia: Number(f?.totalGanancia || 0),
    totalPagado: Number(f?.totalPagado || 0),
    llegadoEnElMes: Number(f?.llegadoEnElMes || 0),
  };
}

/**
 * Construye una inspección completa y comparable de ambas versiones en conflicto
 * para que el usuario pueda ver 100% de las horas, detalles, minutos, tareas, diario,
 * síntesis, enfoques y finanzas antes de decidir qué versión conservar.
 */
export function buildConflictInspection(
  snapshotA: Partial<SopSnapshot> | null | undefined,
  snapshotB: Partial<SopSnapshot> | null | undefined
): ConflictFullInspection {
  const a = snapshotA || {};
  const b = snapshotB || {};

  // 1. Agenda completa (fechas + horas + minutos)
  const scheduleRows: ConflictScheduleRow[] = [];
  const slotKeySet = new Set<string>();

  const collectScheduleKeys = (snap: Partial<SopSnapshot>) => {
    const sched = snap.schedulesByDate || {};
    for (const [iso, dayObj] of Object.entries(sched)) {
      if (!dayObj || typeof dayObj !== 'object') continue;
      for (const hStr of Object.keys(dayObj)) {
        const h = Number(hStr);
        if (Number.isInteger(h) && h >= 0 && h <= 23) {
          slotKeySet.add(`${iso}|${h}`);
        }
      }
    }
    const mins = snap.minutesByDateHour || {};
    for (const mk of Object.keys(mins)) {
      const m = mk.match(/^(\d{4}-\d{2}-\d{2})-(\d{1,2})$/);
      if (m) {
        const h = Number(m[2]);
        if (Number.isInteger(h) && h >= 0 && h <= 23) {
          slotKeySet.add(`${m[1]}|${h}`);
        }
      }
    }
  };

  collectScheduleKeys(a);
  collectScheduleKeys(b);

  const sortedSlots = Array.from(slotKeySet).sort((x, y) => {
    const [dX, hX] = x.split('|');
    const [dY, hY] = y.split('|');
    if (dX !== dY) return dY.localeCompare(dX); // fechas más recientes primero
    return Number(hX) - Number(hY); // horas en orden ascendente dentro del día
  });

  for (const key of sortedSlots) {
    const [isoDate, hStr] = key.split('|');
    const hora = Number(hStr);
    const entryA = buildHourEntry(
      a.schedulesByDate?.[isoDate]?.[hora],
      hora,
      a.minutesByDateHour?.[`${isoDate}-${hora}`]
    );
    const entryB = buildHourEntry(
      b.schedulesByDate?.[isoDate]?.[hora],
      hora,
      b.minutesByDateHour?.[`${isoDate}-${hora}`]
    );
    if (!entryA && !entryB) continue;

    let status: ConflictDiffStatus = 'same';
    if (entryA && !entryB) status = 'only_a';
    else if (!entryA && entryB) status = 'only_b';
    else if (hourEntrySignature(entryA) !== hourEntrySignature(entryB)) status = 'modified';

    scheduleRows.push({
      key,
      isoDate,
      hora,
      hourLabel: `${pad2(hora)}:00`,
      status,
      a: entryA,
      b: entryB,
    });
  }

  // 2. Tareas y rangos (Pendientes, 10D, 15D, Rango libre)
  const taskRows: ConflictTaskRow[] = [];

  const mergeTasks = <T extends { id: string }>(
    listA: T[] | undefined,
    listB: T[] | undefined,
    bucket: ConflictTaskRow['bucket'],
    mapper: (item: T) => NonNullable<ConflictTaskRow['a']>
  ) => {
    const mapA = new Map<string, T>();
    const mapB = new Map<string, T>();
    (listA || []).forEach((item) => mapA.set(item.id, item));
    (listB || []).forEach((item) => mapB.set(item.id, item));
    const allIds = Array.from(new Set([...mapA.keys(), ...mapB.keys()]));

    for (const id of allIds) {
      const itemA = mapA.get(id);
      const itemB = mapB.get(id);
      const normA = itemA ? mapper(itemA) : null;
      const normB = itemB ? mapper(itemB) : null;
      let status: ConflictDiffStatus = 'same';
      if (normA && !normB) status = 'only_a';
      else if (!normA && normB) status = 'only_b';
      else if (JSON.stringify(normA) !== JSON.stringify(normB)) status = 'modified';

      taskRows.push({
        key: `${bucket}|${id}`,
        bucket,
        status,
        a: normA,
        b: normB,
      });
    }
  };

  mergeTasks(a.tasks, b.tasks, 'Pendiente', normalizeTaskItem);
  mergeTasks(a.tasks10d, b.tasks10d, '10 Días', normalizeRangeTaskItem);
  mergeTasks(a.tasks15d, b.tasks15d, '15 Días', normalizeRangeTaskItem);
  mergeTasks(a.customRanges, b.customRanges, 'Rango libre', normalizeRangeTaskItem);

  // 3. Diario completo
  const diaryRows: ConflictDiaryRow[] = [];
  const diaryMapA = new Map<string, DiaryEntry>();
  const diaryMapB = new Map<string, DiaryEntry>();
  (a.diaryEntries || []).forEach((d) => diaryMapA.set(d.id, d));
  (b.diaryEntries || []).forEach((d) => diaryMapB.set(d.id, d));
  const allDiaryIds = Array.from(new Set([...diaryMapA.keys(), ...diaryMapB.keys()]));

  for (const id of allDiaryIds) {
    const dA = diaryMapA.get(id) || null;
    const dB = diaryMapB.get(id) || null;
    const fecha = dA?.fecha || dB?.fecha || '';
    let status: ConflictDiffStatus = 'same';
    if (dA && !dB) status = 'only_a';
    else if (!dA && dB) status = 'only_b';
    else if (
      dA &&
      dB &&
      (dA.texto !== dB.texto ||
        dA.fecha !== dB.fecha ||
        dA.diarioTipo !== dB.diarioTipo ||
        dA.proyecto !== dB.proyecto ||
        dA.canon !== dB.canon)
    ) {
      status = 'modified';
    }
    diaryRows.push({ key: id, fecha, status, a: dA, b: dB });
  }
  diaryRows.sort((x, y) => y.fecha.localeCompare(x.fecha));

  // 4. Síntesis / Clústeres por fecha
  const clusterRows: ConflictClusterRow[] = [];
  const clusterDates = Array.from(
    new Set([
      ...Object.keys(a.dailyClusters || {}),
      ...Object.keys(b.dailyClusters || {}),
    ])
  ).sort((x, y) => y.localeCompare(x));

  for (const fecha of clusterDates) {
    const rawA = a.dailyClusters?.[fecha] || null;
    const rawB = b.dailyClusters?.[fecha] || null;
    const cA = hasClusterContent(rawA) ? rawA : null;
    const cB = hasClusterContent(rawB) ? rawB : null;
    if (!cA && !cB) continue;

    let status: ConflictDiffStatus = 'same';
    if (cA && !cB) status = 'only_a';
    else if (!cA && cB) status = 'only_b';
    else if (JSON.stringify(cA) !== JSON.stringify(cB)) status = 'modified';

    clusterRows.push({ key: fecha, fecha, status, a: cA, b: cB });
  }

  // 5. Enfoques estratégicos
  const strategyRows: ConflictStrategyRow[] = [];
  const levels = Array.from(
    new Set([
      ...Object.keys(a.enfoquesMatrix || {}),
      ...Object.keys(b.enfoquesMatrix || {}),
    ])
  );
  for (const lvl of levels) {
    const mA = a.enfoquesMatrix?.[lvl] || {};
    const mB = b.enfoquesMatrix?.[lvl] || {};
    const pKeys = Array.from(new Set([...Object.keys(mA), ...Object.keys(mB)])).sort();
    for (const pk of pKeys) {
      const valA = (mA[pk] || '').trim() || null;
      const valB = (mB[pk] || '').trim() || null;
      if (!valA && !valB) continue;
      let status: ConflictDiffStatus = 'same';
      if (valA && !valB) status = 'only_a';
      else if (!valA && valB) status = 'only_b';
      else if (valA !== valB) status = 'modified';
      strategyRows.push({
        key: `${lvl}|${pk}`,
        levelLabel: ENFOQUE_LEVEL_LABELS[lvl] || lvl,
        periodKey: pk,
        status,
        a: valA,
        b: valB,
      });
    }
  }

  // 6. Finanzas e ingresos
  const finA = defaultFinanzas(a.finanzas);
  const finB = defaultFinanzas(b.finanzas);
  const ingA = Array.isArray(a.ingresos) ? a.ingresos : [];
  const ingB = Array.isArray(b.ingresos) ? b.ingresos : [];
  const finanzasChanged = JSON.stringify(finA) !== JSON.stringify(finB);
  const ingresosChanged = JSON.stringify(ingA) !== JSON.stringify(ingB);
  const finances: ConflictFinanceSummary = {
    changed: finanzasChanged || ingresosChanged,
    a: finA,
    b: finB,
    ingresosA: ingA,
    ingresosB: ingB,
    ingresosChanged,
  };

  const agendaDiff = scheduleRows.filter((r) => r.status !== 'same').length;
  const tasksDiff = taskRows.filter((r) => r.status !== 'same').length;
  const diaryDiff = diaryRows.filter((r) => r.status !== 'same').length;
  const clustersDiff = clusterRows.filter((r) => r.status !== 'same').length;
  const strategyDiff =
    strategyRows.filter((r) => r.status !== 'same').length + (finances.changed ? 1 : 0);

  return {
    scheduleRows,
    taskRows,
    diaryRows,
    clusterRows,
    strategyRows,
    finances,
    counts: {
      agendaTotal: scheduleRows.length,
      agendaDiff,
      tasksTotal: taskRows.length,
      tasksDiff,
      diaryTotal: diaryRows.length,
      diaryDiff,
      clustersTotal: clusterRows.length,
      clustersDiff,
      strategyTotal: strategyRows.length,
      strategyDiff,
      totalDiffs: agendaDiff + tasksDiff + diaryDiff + clustersDiff + strategyDiff,
    },
  };
}
