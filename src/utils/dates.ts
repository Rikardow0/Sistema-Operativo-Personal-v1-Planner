import {
  DIAS,
  HORAS,
  MESES,
  MESES_CORTOS,
  PERIODOS_PRESIDENCIALES,
} from '../constants/catalogs';
import type {
  ActiveRangeInfo,
  CalendarMarker,
  CeldaHora,
  CeldaMinuto,
  DiaNombre,
  FechaDiaInfo,
  MinutesByDateHour,
  PeriodoId,
  RangeTaskItem,
  SchedulesByDate,
} from '../types/sop';

export function generarHorasDeBloque(inicio: number, fin: number): number[] {
  const hrs: number[] = [];
  let h = ((Number(inicio) || 0) % 24 + 24) % 24;
  const end = ((Number(fin) || 0) % 24 + 24) % 24;
  let safety = 0;
  while (safety < 24) {
    hrs.push(h);
    if (h === end) break;
    h = (h + 1) % 24;
    safety++;
  }
  return hrs;
}

export function formatearSubtituloBloque(inicio: number, fin: number): string {
  const ampmIni = inicio < 12 ? 'AM' : 'PM';
  const h12Ini = inicio % 12 === 0 ? 12 : inicio % 12;
  const ampmFin = fin < 12 ? 'AM' : 'PM';
  const h12Fin = fin % 12 === 0 ? 12 : fin % 12;
  return `De ${h12Ini}:00 ${ampmIni} a ${h12Fin}:59 ${ampmFin}`;
}

export function formatIsoDate(dateObj: Date): string {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseIsoDate(isoDate: string): Date {
  const match = String(isoDate || '').trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!match) return new Date(2026, 0, 1);
  const y = Number(match[1]) || 2026;
  const m = Number(match[2]) || 1;
  const d = Number(match[3]) || 1;
  return new Date(y, m - 1, d);
}

/** Clave de semana ISO-8601 (ej. "2026-W49") para referencias semanales sin colisiones. */
export function getIsoWeekKey(dateObj: Date): string {
  const tmp = new Date(Date.UTC(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate()));
  const dayNum = tmp.getUTCDay() || 7;
  tmp.setUTCDate(tmp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((tmp.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${tmp.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function getFechaDia(
  anio: string | number,
  mesIdx: number,
  semanaNum: number,
  diaNombre: DiaNombre
): FechaDiaInfo {
  const yearNum = Number(anio) || 2026;
  const mIdx = Math.max(0, Math.min(11, Number(mesIdx) || 0));
  const wNum = Math.max(1, Math.min(5, Number(semanaNum) || 1));
  const dIdx = Math.max(0, DIAS.indexOf(diaNombre));
  const firstDayOfMonth = new Date(yearNum, mIdx, 1);
  const firstDayDow = (firstDayOfMonth.getDay() + 6) % 7;
  const dayOffset = 1 - firstDayDow + (wNum - 1) * 7 + dIdx;
  const realDate = new Date(yearNum, mIdx, dayOffset);
  const diaNumero = realDate.getDate();
  const realMonthIdx = realDate.getMonth();
  const realYear = realDate.getFullYear();
  const mesCorto = MESES_CORTOS[realMonthIdx];
  return {
    dateObj: realDate,
    diaNombre: DIAS[dIdx],
    diaNumero,
    mesCorto,
    mesNombre: MESES[realMonthIdx],
    mesIdx: realMonthIdx,
    anioReal: realYear,
    esMesActual: realMonthIdx === mIdx && realYear === yearNum,
    isoDate: formatIsoDate(realDate),
    isoWeekKey: getIsoWeekKey(realDate),
    etiquetaCompleta: `${DIAS[dIdx]} ${diaNumero} · ${mesCorto} ${realYear}`,
    etiquetaCorta: `${DIAS[dIdx]} ${diaNumero} · ${mesCorto}`,
    soloFecha: `${diaNumero} ${mesCorto} ${realYear}`,
  };
}

export function getFechasDeSemana(
  anio: string | number,
  mesIdx: number,
  semanaNum: number
): Record<DiaNombre, FechaDiaInfo> {
  const map = {} as Record<DiaNombre, FechaDiaInfo>;
  DIAS.forEach((d) => {
    map[d] = getFechaDia(anio, mesIdx, semanaNum, d);
  });
  return map;
}

export function getFechasDeSemanaAnterior(
  fechasSemanaActiva: Record<DiaNombre, FechaDiaInfo>
): Record<DiaNombre, FechaDiaInfo> {
  const map = {} as Record<DiaNombre, FechaDiaInfo>;
  DIAS.forEach((d) => {
    const prevDate = new Date(fechasSemanaActiva[d].dateObj);
    prevDate.setDate(prevDate.getDate() - 7);
    const mIdx = prevDate.getMonth();
    const y = prevDate.getFullYear();
    const dNum = prevDate.getDate();
    map[d] = {
      dateObj: prevDate,
      diaNombre: d,
      diaNumero: dNum,
      mesCorto: MESES_CORTOS[mIdx],
      mesNombre: MESES[mIdx],
      mesIdx: mIdx,
      anioReal: y,
      esMesActual: true,
      isoDate: formatIsoDate(prevDate),
      isoWeekKey: getIsoWeekKey(prevDate),
      etiquetaCompleta: `${d} ${dNum} · ${MESES_CORTOS[mIdx]} ${y}`,
      etiquetaCorta: `${d} ${dNum} · ${MESES_CORTOS[mIdx]}`,
      soloFecha: `${dNum} ${MESES_CORTOS[mIdx]} ${y}`,
    };
  });
  return map;
}

export function getDecenaQuincena(fechaInfo?: FechaDiaInfo) {
  const d = Number(fechaInfo?.diaNumero) || 1;
  const decena = d <= 10 ? 1 : d <= 20 ? 2 : 3;
  const quincena = d <= 15 ? 1 : 2;
  const y = fechaInfo?.anioReal || 2026;
  const mIdx = fechaInfo ? fechaInfo.mesIdx : 0;
  return {
    decenaNum: decena,
    quincenaNum: quincena,
    decenaKey: `${y}-${mIdx}-D${decena}`,
    quincenaKey: `${y}-${mIdx}-Q${quincena}`,
    decenaLabel: `D${decena} (${decena === 1 ? '1–10' : decena === 2 ? '11–20' : '21–Fin'})`,
    quincenaLabel: `15d-${quincena} (${quincena === 1 ? '1–15' : '16–Fin'})`,
  };
}

export function sumarDiasAFechaIso(isoDate: string, diasRango: number): string {
  const dt = parseIsoDate(isoDate);
  const totalDias = Math.max(1, Number(diasRango) || 1);
  dt.setDate(dt.getDate() + (totalDias - 1));
  return formatIsoDate(dt);
}

export function mapearDateObjACalendarioSOP(dateObj: Date, anioBase = 2026) {
  const y = dateObj.getFullYear();
  const m = dateObj.getMonth();
  const dNum = dateObj.getDate();
  const dowIdx = (dateObj.getDay() + 6) % 7;
  const dName = DIAS[dowIdx];
  const firstDow = (new Date(y, m, 1).getDay() + 6) % 7;
  const rawWeek = Math.floor((dNum + firstDow - 1) / 7) + 1;
  let navYear = y;
  let navMonth = m;
  let navWeek = rawWeek;
  if (rawWeek > 5) {
    const nextMonthFirst = new Date(y, m + 1, 1);
    navYear = nextMonthFirst.getFullYear();
    navMonth = nextMonthFirst.getMonth();
    navWeek = 1;
  }
  const offsetAnios = Math.max(0, navYear - Number(anioBase || 2026));
  const pIdx = Math.min(3, Math.floor(offsetAnios / 4));
  const periodoId: PeriodoId = PERIODOS_PRESIDENCIALES[pIdx] || 'P1';
  const isoDate = formatIsoDate(dateObj);
  return {
    dateObj: new Date(dateObj),
    anio: String(navYear),
    mesIdx: navMonth,
    mesNombre: MESES[m],
    mesCorto: MESES_CORTOS[m],
    semanaNum: Math.min(5, Math.max(1, navWeek)),
    diaNombre: dName,
    diaNumero: dNum,
    isoDate,
    isoWeekKey: getIsoWeekKey(dateObj),
    periodoId,
    etiquetaCompleta: `${dName} ${dNum} · ${MESES_CORTOS[m]} ${y}`,
    etiquetaCorta: `${dName} ${dNum} · ${MESES_CORTOS[m]}`,
  };
}

export interface CurrentCalendarPosition {
  selectedPeriodo: PeriodoId;
  selectedYear: string;
  selectedSemester: number;
  selectedTrimester: number;
  selectedMonthIdx: number;
  selectedWeekNum: number;
  selectedDia: DiaNombre;
  isoDate: string;
  isoWeekKey: string;
  mesNombre: string;
  diaNumero: number;
}

/** Calcula la ubicación exacta actual en Periodo, Año, Semestre, Trimestre, Mes, Semana y Día. */
export function buildCurrentCalendarPosition(
  now: Date = new Date(),
  anioBase = 2026
): CurrentCalendarPosition {
  const todayYear = now.getFullYear();
  const configured = Number(anioBase);
  let effectiveBase = todayYear;
  if (Number.isFinite(configured) && configured > 0) {
    if (todayYear < configured) effectiveBase = todayYear;
    else if (todayYear > configured + 15) effectiveBase = todayYear - 15;
    else effectiveBase = configured;
  }
  const info = mapearDateObjACalendarioSOP(now, effectiveBase);
  return {
    selectedPeriodo: info.periodoId,
    selectedYear: info.anio,
    selectedSemester: Math.floor(info.mesIdx / 6) + 1,
    selectedTrimester: Math.floor(info.mesIdx / 3) + 1,
    selectedMonthIdx: info.mesIdx,
    selectedWeekNum: info.semanaNum,
    selectedDia: info.diaNombre,
    isoDate: info.isoDate,
    isoWeekKey: info.isoWeekKey,
    mesNombre: info.mesNombre,
    diaNumero: info.diaNumero,
  };
}

export type CalendarPositionFields = Pick<
  CurrentCalendarPosition,
  | 'selectedPeriodo'
  | 'selectedYear'
  | 'selectedSemester'
  | 'selectedTrimester'
  | 'selectedMonthIdx'
  | 'selectedWeekNum'
  | 'selectedDia'
>;

/** Verifica si el estado actual del calendario coincide exactamente con hoy (Periodo, Año, Semestre, Trimestre, Mes, Semana y Día). */
export function isCalendarPositionSyncedWithDate(
  current: CalendarPositionFields,
  now: Date = new Date(),
  anioBase = 2026
): boolean {
  const target = buildCurrentCalendarPosition(now, anioBase);
  return (
    current.selectedPeriodo === target.selectedPeriodo &&
    String(current.selectedYear) === String(target.selectedYear) &&
    Number(current.selectedSemester) === target.selectedSemester &&
    Number(current.selectedTrimester) === target.selectedTrimester &&
    Number(current.selectedMonthIdx) === target.selectedMonthIdx &&
    Number(current.selectedWeekNum) === target.selectedWeekNum &&
    current.selectedDia === target.selectedDia
  );
}

export type CalendarAutoSnapTrigger =
  | 'hydration'
  | 'day_or_week_rollover'
  | 'focus_or_visibility'
  | 'periodic_tick';

/**
 * Decide si la app debe re-ubicar automáticamente al usuario en la semana, periodo, trimestre
 * y semestre actuales, respetando breves exploraciones manuales sin dejarlo atascado en semanas pasadas.
 */
export function shouldAutoSnapCalendarToToday(params: {
  trigger: CalendarAutoSnapTrigger;
  autoSyncHoy: boolean;
  current: CalendarPositionFields;
  now: Date;
  anioBase: number;
  lastManualNavAtMs: number | null;
  manualHoldMs?: number;
}): boolean {
  if (!params.autoSyncHoy) return false;
  const synced = isCalendarPositionSyncedWithDate(params.current, params.now, params.anioBase);
  if (synced) return false;

  // Al iniciar/cargar o al cambiar de día/semana/mes/año, siempre re-ubica inmediatamente
  if (params.trigger === 'hydration' || params.trigger === 'day_or_week_rollover') {
    return true;
  }

  // Si el usuario no ha navegado manualmente a otra fecha recientemente, re-ubica automáticamente
  if (params.lastManualNavAtMs === null) return true;
  const holdMs = Math.max(15_000, params.manualHoldMs ?? 120_000);
  return params.now.getTime() - params.lastManualNavAtMs >= holdMs;
}

/**
 * Compara la fecha activa con el día real de hoy para evitar mostrar días que ya pasaron
 * en los indicadores de "Hoy", "Mañana", Clúster de Habilidad y Radar.
 */
export function resolverFechasNoPasadas(
  selectedDate: Date,
  referenceNow: Date = new Date(),
  anioBase = 2026
) {
  const hoyRealDate = new Date(
    referenceNow.getFullYear(),
    referenceNow.getMonth(),
    referenceNow.getDate()
  );
  const selectedMidnight = new Date(
    selectedDate.getFullYear(),
    selectedDate.getMonth(),
    selectedDate.getDate()
  );

  const hoyRealIso = formatIsoDate(hoyRealDate);
  const selectedIso = formatIsoDate(selectedMidnight);

  const esDiaPasado = selectedIso < hoyRealIso;
  const esFuturo = selectedIso > hoyRealIso;

  const baseDate = esDiaPasado ? hoyRealDate : selectedMidnight;
  const nextDate = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + 1);

  const hoyRealInfo = mapearDateObjACalendarioSOP(hoyRealDate, anioBase);
  const diaReferenciaInfo = mapearDateObjACalendarioSOP(baseDate, anioBase);
  const diaSiguienteInfo = mapearDateObjACalendarioSOP(nextDate, anioBase);

  return {
    hoyRealDate,
    hoyRealIso,
    hoyRealInfo,
    esDiaPasado,
    esFuturo,
    diaReferenciaInfo,
    diaSiguienteInfo,
    etiquetaDiaReferencia: esFuturo
      ? `Día (${diaReferenciaInfo.etiquetaCorta})`
      : `Hoy (${diaReferenciaInfo.etiquetaCorta})`,
    etiquetaDiaSiguiente: esFuturo
      ? `Día siguiente (${diaSiguienteInfo.etiquetaCorta})`
      : `Mañana (${diaSiguienteInfo.etiquetaCorta})`,
  };
}

export function crearCeldaHoraDefault(): CeldaHora {
  return {
    categoria: 'Sin Asignar',
    actividad: '',
    descripcion: '',
    prioridad: 'Media',
    estado: 'Pendiente',
    tipoAsignacion: 'Variable',
    alcanceFijo: 'mes',
    aceptaTareas: true,
    costumbresActivas: [],
    seleccionesAcompanantes: [],
    archivos: [],
    subBloquesMinutos: [],
  };
}

export function esCeldaConContenido(cell?: Partial<CeldaHora> | null): boolean {
  if (!cell) return false;
  return Boolean(
    (cell.categoria && cell.categoria !== 'Sin Asignar') ||
      (cell.actividad && cell.actividad.trim() !== '') ||
      (cell.descripcion && cell.descripcion.trim() !== '') ||
      (cell.estado && cell.estado !== 'Pendiente') ||
      (cell.seleccionesAcompanantes && cell.seleccionesAcompanantes.length > 0) ||
      (cell.costumbresActivas && cell.costumbresActivas.length > 0) ||
      (cell.subBloquesMinutos && cell.subBloquesMinutos.length > 0) ||
      (cell.archivos && cell.archivos.length > 0) ||
      cell.tipoAsignacion === 'Fija' ||
      Boolean(cell.tipoNota) ||
      Boolean(cell.recordatorioSemanal) ||
      Boolean(cell.categoriaRecordatorio && cell.categoriaRecordatorio.trim() !== '')
  );
}

export function compactarDia(dayObj?: Record<number, CeldaHora> | null): Record<number, CeldaHora> | null {
  if (!dayObj) return null;
  const out: Record<number, CeldaHora> = {};
  let count = 0;
  HORAS.forEach((h) => {
    const cell = dayObj[h];
    if (cell && esCeldaConContenido(cell)) {
      out[h] = { ...crearCeldaHoraDefault(), ...cell };
      count++;
    }
  });
  return count > 0 ? out : null;
}

export function compactarMinutosDeHora(
  rawHourMinutes?: Record<number, CeldaMinuto> | CeldaMinuto[] | null
): Record<number, CeldaMinuto> | null {
  if (!rawHourMinutes) return null;
  const compact: Record<number, CeldaMinuto> = {};
  let count = 0;
  const entries = Array.isArray(rawHourMinutes)
    ? rawHourMinutes.map((m, idx) => [idx, m] as const)
    : Object.entries(rawHourMinutes);
  entries.forEach(([k, m]) => {
    if (!m) return;
    const minIdx = Number(m.minute !== undefined ? m.minute : k);
    if (
      (m.categoria && m.categoria !== 'Sin Asignar') ||
      (m.actividad && m.actividad.trim() !== '') ||
      (m.descripcion && m.descripcion.trim() !== '')
    ) {
      compact[minIdx] = {
        minute: minIdx,
        categoria: m.categoria || 'Sin Asignar',
        actividad: m.actividad || '',
        descripcion: m.descripcion || '',
        estado: m.estado || 'Pendiente',
      };
      count++;
    }
  });
  return count > 0 ? compact : null;
}

export function obtenerMinutoDeHora(
  minutesData: MinutesByDateHour,
  minKey: string,
  minIdx: number
): CeldaMinuto {
  const item = minutesData?.[minKey]?.[minIdx];
  if (!item) {
    return {
      minute: minIdx,
      categoria: 'Sin Asignar',
      actividad: '',
      descripcion: '',
      estado: 'Pendiente',
    };
  }
  return {
    minute: minIdx,
    categoria: item.categoria || 'Sin Asignar',
    actividad: item.actividad || '',
    descripcion: item.descripcion || '',
    estado: item.estado || 'Pendiente',
  };
}

/** Construye en memoria una vista semanal de 7x24 leyendo desde `schedulesByDate` (fuente única por fecha ISO). */
export function construirSemanaDesdeFechas(
  schedulesByDate: SchedulesByDate,
  fechasSemana: Record<DiaNombre, FechaDiaInfo>
): Record<DiaNombre, Record<number, CeldaHora>> {
  const full = {} as Record<DiaNombre, Record<number, CeldaHora>>;
  DIAS.forEach((d) => {
    const iso = fechasSemana[d].isoDate;
    const sparseDay = schedulesByDate[iso] || {};
    full[d] = {};
    HORAS.forEach((h) => {
      full[d][h] = sparseDay[h]
        ? { ...crearCeldaHoraDefault(), ...sparseDay[h] }
        : crearCeldaHoraDefault();
    });
  });
  return full;
}

export function crearPlantillaDiaSOP(diaNombre: DiaNombre): Record<number, CeldaHora> {
  const day: Record<number, CeldaHora> = {};
  HORAS.forEach((h) => {
    let cat = 'Sin Asignar';
    let act = '';
    let pri: 'Alta' | 'Media' = 'Media';
    if (h >= 22 || h <= 3) {
      cat = '💤 Sueño Real';
      act = 'Sueño Real Profundo';
      pri = 'Alta';
    } else if (h >= 4 && h <= 5) {
      cat = '🌅 Costumbre Holística';
      act = 'Hidratación y rutina';
      pri = 'Alta';
    } else if (h >= 6 && h <= 11 && diaNombre !== 'Domingo') {
      cat = '⚡ Productividad';
      act = 'Trabajo Profundo';
      pri = 'Alta';
    } else if (h >= 12 && h <= 15 && diaNombre !== 'Domingo') {
      cat = '💼 Prácticas';
      act = 'Bloque Operativo Tarde';
      pri = 'Media';
    } else if (h === 16) {
      cat = '🏃 Rutina Física';
      act = 'Entrenamiento';
      pri = 'Media';
    } else if (h >= 17 && h <= 19) {
      cat = '📖 Costumbre de Erudición';
      act = 'Formación';
      pri = 'Alta';
    }
    if (cat !== 'Sin Asignar') {
      day[h] = {
        ...crearCeldaHoraDefault(),
        categoria: cat,
        actividad: act,
        prioridad: pri,
        tipoAsignacion: 'Fija',
      };
    }
  });
  return day;
}

export function obtenerHorasVaciasDeFecha(
  dateObj: Date,
  schedulesByDate: SchedulesByDate,
  anioBase = 2026
) {
  const info = mapearDateObjACalendarioSOP(dateObj, anioBase);
  const sparseDay = schedulesByDate?.[info.isoDate] || {};
  const horasVacias: number[] = [];
  HORAS.forEach((h) => {
    const cell = sparseDay[h];
    const cat = cell?.categoria || 'Sin Asignar';
    const act = (cell?.actividad || '').trim();
    if (cat === 'Sin Asignar' && !act) {
      horasVacias.push(h);
    }
  });
  return { info, horasVacias };
}

export function evaluarRangosActivosDelDia(
  fechaInfo: Pick<FechaDiaInfo, 'isoDate'> | null | undefined,
  tasks10d: RangeTaskItem[] = [],
  tasks15d: RangeTaskItem[] = [],
  customRanges: RangeTaskItem[] = []
): ActiveRangeInfo[] {
  if (!fechaInfo || !fechaInfo.isoDate) return [];
  const targetMs = parseIsoDate(fechaInfo.isoDate).setHours(0, 0, 0, 0);
  const todos = [
    ...(tasks10d || []).map((t) => ({
      ...t,
      diasRango: Number(t.diasRango) || 10,
      origen: '10d',
      color: t.color || '#7c3aed',
    })),
    ...(tasks15d || []).map((t) => ({
      ...t,
      diasRango: Number(t.diasRango) || 15,
      origen: '15d',
      color: t.color || '#db2777',
    })),
    ...(customRanges || []).map((t) => ({
      ...t,
      diasRango: Math.max(1, Number(t.diasRango) || 7),
      origen: `${Number(t.diasRango) || 7}d`,
      color: t.color || '#0891b2',
    })),
  ];

  const activos: ActiveRangeInfo[] = [];
  todos.forEach((item) => {
    if (item.hecha || !item.fechaInicio) return;
    const dur = Math.max(1, Number(item.diasRango) || 10);
    const startMs = parseIsoDate(item.fechaInicio).setHours(0, 0, 0, 0);
    const diffDays = Math.round((targetMs - startMs) / 86400000);
    if (diffDays >= 0 && diffDays < dur) {
      const diaActualConteo = diffDays + 1;
      const diasRestantes = dur - diaActualConteo;
      activos.push({
        ...item,
        diaActualConteo,
        diasTotales: dur,
        diasRestantes,
        fechaFin: item.fechaFin || sumarDiasAFechaIso(item.fechaInicio, dur),
        etiquetaConteo: `Día ${diaActualConteo}/${dur}`,
      });
    } else if (item.repetirCiclo && diffDays >= dur) {
      const diaCiclo = (diffDays % dur) + 1;
      const diasRestantes = dur - diaCiclo;
      activos.push({
        ...item,
        diaActualConteo: diaCiclo,
        diasTotales: dur,
        diasRestantes,
        fechaFin: sumarDiasAFechaIso(fechaInfo.isoDate, diasRestantes + 1),
        etiquetaConteo: `Día ${diaCiclo}/${dur} (Ciclo)`,
      });
    }
  });
  return activos;
}

export function evaluarMarcadoresDelDia(
  fechaInfo: Pick<FechaDiaInfo, 'isoDate' | 'mesNombre' | 'diaNumero' | 'diaNombre'> | null | undefined,
  marcadores: CalendarMarker[] = []
): CalendarMarker[] {
  if (!fechaInfo) return [];
  const mIdx = MESES.indexOf(fechaInfo.mesNombre);
  return (marcadores || []).filter((mk) => {
    if (mk.activo === false) return false;
    if (mk.tipo === 'fechaExacta') return mk.isoDate === fechaInfo.isoDate;
    if (mk.tipo === 'festivo' || mk.tipo === 'cumpleanos') {
      return Number(mk.mes) === mIdx && Number(mk.diaNumero) === Number(fechaInfo.diaNumero);
    }
    if (mk.tipo === 'diaMes') {
      return Number(mk.diaNumero) === Number(fechaInfo.diaNumero);
    }
    if (mk.tipo === 'diaSemanaNumero') {
      return mk.diaNombre === fechaInfo.diaNombre && Number(mk.diaNumero) === Number(fechaInfo.diaNumero);
    }
    return false;
  });
}

/** Migra datos heredados de `schedulesByWeek` (YYYY-M-W) a `schedulesByDate` (YYYY-MM-DD) sin pérdida. */
export function migrateLegacySchedulesToByDate(
  legacySchedulesByWeek?: Record<string, Record<string, Record<number, Partial<CeldaHora>>>> | null
): SchedulesByDate {
  const result: SchedulesByDate = {};
  if (!legacySchedulesByWeek || typeof legacySchedulesByWeek !== 'object') return result;

  Object.entries(legacySchedulesByWeek).forEach(([wkKey, weekObj]) => {
    const parts = wkKey.split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return;
    const [y, m, w] = parts;
    if (!weekObj || typeof weekObj !== 'object') return;
    DIAS.forEach((dia) => {
      const dayData = weekObj[dia];
      if (!dayData || typeof dayData !== 'object') return;
      const iso = getFechaDia(y, m, w, dia).isoDate;
      const targetDay = result[iso] ? { ...result[iso] } : {};
      HORAS.forEach((h) => {
        const cell = dayData[h];
        if (cell && esCeldaConContenido(cell)) {
          targetDay[h] = { ...crearCeldaHoraDefault(), ...cell };
        }
      });
      const compact = compactarDia(targetDay);
      if (compact) result[iso] = compact;
    });
  });

  return result;
}

/** Migra minutos heredados `${wkKey}-${dia}-${hora}` a `${isoDate}-${hora}`. */
export function migrateLegacyMinutesToByDateHour(
  legacyMinutes?: Record<string, Record<number, CeldaMinuto>> | null
): MinutesByDateHour {
  const result: MinutesByDateHour = {};
  if (!legacyMinutes || typeof legacyMinutes !== 'object') return result;

  Object.entries(legacyMinutes).forEach(([key, val]) => {
    if (/^\d{4}-\d{2}-\d{2}-\d{1,2}$/.test(key)) {
      const compact = compactarMinutosDeHora(val);
      if (compact) result[key] = compact;
      return;
    }
    // Legacy format: `${year}-${monthIdx}-${weekNum}-${diaNombre}-${hora}`
    const match = key.match(/^(\d{4})-(\d{1,2})-(\d)-([^-]+)-(\d{1,2})$/);
    if (!match) return;
    const [, yStr, mStr, wStr, dia, hStr] = match;
    if (!DIAS.includes(dia as DiaNombre)) return;
    const iso = getFechaDia(Number(yStr), Number(mStr), Number(wStr), dia as DiaNombre).isoDate;
    const compact = compactarMinutosDeHora(val);
    if (compact) result[`${iso}-${Number(hStr)}`] = compact;
  });

  return result;
}
