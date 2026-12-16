import { CLUSTER_FIELDS, DIAS, HORAS } from '../constants/catalogs';
import type {
  Categoria,
  CeldaHora,
  CHRItem,
  DailyClusterEntry,
  DailyClusterFieldKey,
  DailyClusters,
  DailyObjective,
  DailyObjectiveMarks,
  DiaNombre,
  FechaDiaInfo,
  MinutesByDateHour,
  ModoBase24h,
  SchedulesByDate,
} from '../types/sop';
import {
  construirSemanaDesdeFechas,
  crearCeldaHoraDefault,
  getFechasDeSemanaAnterior,
  obtenerHorasVaciasDeFecha,
} from './dates';

export function colorPct(p: number): string {
  return p >= 80 ? '#059669' : p >= 50 ? '#d97706' : '#dc2626';
}

export const CLUSTER_DAILY_KEYS: ReadonlySet<DailyClusterFieldKey> = new Set(['tema', 'logro']);
export const CLUSTER_MONTHLY_KEYS: ReadonlySet<DailyClusterFieldKey> = new Set([
  'pildoras',
  'podcast',
  'audiolibro',
  'libro',
  'cursos',
  'documental',
  'teoria',
]);

export function isMonthlyClusterField(key: DailyClusterFieldKey): boolean {
  return CLUSTER_MONTHLY_KEYS.has(key);
}

/** Normaliza 'YYYY-MM-DD' o 'YYYY-MM' a su clave mensual canónica 'YYYY-MM'. */
export function getClusterMonthKey(isoOrMonth: string): string {
  const m = String(isoOrMonth || '').trim().match(/^(\d{4}-\d{2})/);
  return m ? m[1] : String(isoOrMonth || '').slice(0, 7);
}

export function isClusterMonthKey(key: string): boolean {
  return /^\d{4}-\d{2}$/.test(key);
}

/**
 * Resuelve los 9 espacios del Clúster para una fecha específica ('YYYY-MM-DD'):
 * - Punto 1 (tema, logro): exclusivamente por día (`dailyClusters[isoDate]`).
 * - Puntos 2 y 3 (7 espacios): configurados por mes (`dailyClusters['YYYY-MM']`),
 *   con respaldo automático a valores heredados por día si aún no existe registro mensual.
 */
export function resolveClusterForDate(
  dailyClusters: DailyClusters | undefined | null,
  isoDate: string
): DailyClusterEntry {
  if (!dailyClusters || !isoDate) return {};
  const dayEntry = dailyClusters[isoDate] || {};
  const monthKey = getClusterMonthKey(isoDate);
  const monthEntry = monthKey ? dailyClusters[monthKey] || {} : {};
  const resolved: DailyClusterEntry = {};

  CLUSTER_FIELDS.forEach((f) => {
    const key = f.key;
    if (isMonthlyClusterField(key)) {
      const monthVal = monthEntry[key];
      if (monthVal !== undefined && monthVal.trim() !== '') {
        resolved[key] = monthVal;
      } else if (dayEntry[key] !== undefined && dayEntry[key]!.trim() !== '') {
        resolved[key] = dayEntry[key];
      }
    } else if (dayEntry[key] !== undefined && dayEntry[key]!.trim() !== '') {
      resolved[key] = dayEntry[key];
    }
  });

  if (dayEntry.logroConseguido) {
    resolved.logroConseguido = true;
  }

  return resolved;
}

/**
 * Resuelve los 7 espacios mensuales (Puntos 2 y 3) para un mes ('YYYY-MM') y, opcionalmente,
 * un día de referencia ('YYYY-MM-DD') del mismo mes para compatibilidad con datos heredados.
 */
export function resolveClusterMonthlyValues(
  dailyClusters: DailyClusters | undefined | null,
  monthKeyOrIso: string,
  fallbackDayIso?: string
): DailyClusterEntry {
  if (!dailyClusters || !monthKeyOrIso) return {};
  const monthKey = getClusterMonthKey(monthKeyOrIso);
  const monthEntry = monthKey ? dailyClusters[monthKey] || {} : {};
  const sameMonthFallback =
    fallbackDayIso && getClusterMonthKey(fallbackDayIso) === monthKey
      ? dailyClusters[fallbackDayIso] || {}
      : {};
  const resolved: DailyClusterEntry = {};

  CLUSTER_FIELDS.forEach((f) => {
    const key = f.key;
    if (!isMonthlyClusterField(key)) return;
    const monthVal = monthEntry[key];
    if (monthVal !== undefined && monthVal.trim() !== '') {
      resolved[key] = monthVal;
    } else if (sameMonthFallback[key] !== undefined && sameMonthFallback[key]!.trim() !== '') {
      resolved[key] = sameMonthFallback[key];
    }
  });

  return resolved;
}

/**
 * Aplica una edición sobre un campo del Clúster en el alcance correcto:
 * - Punto 1 (tema, logro) -> guarda bajo `isoOrMonth` ('YYYY-MM-DD').
 * - Puntos 2 y 3 (7 espacios) -> guarda bajo `YYYY-MM` y limpia duplicados heredados de ese mes.
 */
export function applyClusterFieldUpdate(
  prev: DailyClusters,
  isoOrMonth: string,
  key: DailyClusterFieldKey,
  valor: string
): DailyClusters {
  const next: DailyClusters = { ...prev };
  if (isMonthlyClusterField(key)) {
    const monthKey = getClusterMonthKey(isoOrMonth);
    if (!monthKey) return prev;
    const curMonth: DailyClusterEntry = { ...(next[monthKey] || {}) };
    if (valor.trim() !== '') curMonth[key] = valor;
    else delete curMonth[key];
    if (Object.keys(curMonth).length > 0) next[monthKey] = curMonth;
    else delete next[monthKey];

    // Limpiar posibles duplicados heredados por día del mismo mes para mantener consistencia
    const prefix = `${monthKey}-`;
    Object.keys(next).forEach((k) => {
      if (!k.startsWith(prefix)) return;
      const dayRec = next[k];
      if (!dayRec || dayRec[key] === undefined) return;
      const cleaned = { ...dayRec };
      delete cleaned[key];
      if (Object.keys(cleaned).length > 0) next[k] = cleaned;
      else delete next[k];
    });
    return next;
  }

  const cur: DailyClusterEntry = { ...(next[isoOrMonth] || {}) };
  if (valor.trim() !== '') cur[key] = valor;
  else delete cur[key];
  if (Object.keys(cur).length > 0) next[isoOrMonth] = cur;
  else delete next[isoOrMonth];
  return next;
}

export const DAY_REPORT_CLUSTER_PREFIX = 'dayreport_';

export function getDayReportClusterKey(isoDate: string): string {
  return `${DAY_REPORT_CLUSTER_PREFIX}${isoDate}`;
}

/**
 * Resuelve los valores del Mini Informe del Día para una fecha específica ('YYYY-MM-DD').
 * Toma como base los valores del día/mes, pero cualquier edición realizada en el Mini Informe
 * vive aislada bajo `dayreport_YYYY-MM-DD` sin conectarse ni modificar la Matrix.
 */
export function resolveClusterForDayReport(
  dailyClusters: DailyClusters | undefined | null,
  isoDate: string
): DailyClusterEntry {
  if (!isoDate) return {};
  const base = resolveClusterForDate(dailyClusters, isoDate);
  if (!dailyClusters) return base;
  const reportEntry = dailyClusters[getDayReportClusterKey(isoDate)];
  if (!reportEntry) return base;

  const resolved: DailyClusterEntry = { ...base };
  CLUSTER_FIELDS.forEach((f) => {
    const key = f.key;
    if (Object.prototype.hasOwnProperty.call(reportEntry, key)) {
      const val = reportEntry[key];
      if (val !== undefined && val.trim() !== '') {
        resolved[key] = val;
      } else {
        delete resolved[key];
      }
    }
  });
  if (Object.prototype.hasOwnProperty.call(reportEntry, 'logroConseguido')) {
    if (reportEntry.logroConseguido) resolved.logroConseguido = true;
    else delete resolved.logroConseguido;
  }
  return resolved;
}

/**
 * Aplica una modificación únicamente para el día seleccionado dentro del Mini Informe del Día.
 * Nunca escribe ni altera el Clúster Mensual (Matrix) ni otros días.
 */
export function applyDayReportClusterFieldUpdate(
  prev: DailyClusters,
  isoDate: string,
  key: DailyClusterFieldKey,
  valor: string
): DailyClusters {
  if (!isoDate) return prev;
  const reportKey = getDayReportClusterKey(isoDate);
  const next: DailyClusters = { ...prev };
  const cur: DailyClusterEntry = { ...(next[reportKey] || {}) };
  const baseVal = resolveClusterForDate(prev, isoDate)[key] || '';

  if (valor.trim() !== '') {
    cur[key] = valor;
  } else if (baseVal.trim() !== '') {
    // Guardar vacío explícito para que limpiar un campo en este día no vuelva a heredar la Matrix
    cur[key] = '';
  } else {
    delete cur[key];
  }

  if (Object.keys(cur).length > 0) next[reportKey] = cur;
  else delete next[reportKey];
  return next;
}

/**
 * Marca o desmarca el Logro del Día como conseguido para una fecha específica ('YYYY-MM-DD').
 */
export function toggleDailyLogroConseguido(
  prev: DailyClusters,
  isoDate: string
): DailyClusters {
  if (!isoDate) return prev;
  const next: DailyClusters = { ...prev };
  const cur: DailyClusterEntry = { ...(next[isoDate] || {}) };
  if (cur.logroConseguido) {
    delete cur.logroConseguido;
  } else {
    cur.logroConseguido = true;
  }
  if (Object.keys(cur).length > 0) next[isoDate] = cur;
  else delete next[isoDate];
  return next;
}

/**
 * Marca o desmarca el Logro del Día únicamente dentro del Mini Informe de esa fecha,
 * sin modificar el registro principal ni la Matrix.
 */
export function toggleDayReportLogroConseguido(
  prev: DailyClusters,
  isoDate: string
): DailyClusters {
  if (!isoDate) return prev;
  const reportKey = getDayReportClusterKey(isoDate);
  const next: DailyClusters = { ...prev };
  const cur: DailyClusterEntry = { ...(next[reportKey] || {}) };
  const currentResolved = Boolean(resolveClusterForDayReport(prev, isoDate).logroConseguido);
  const baseDone = Boolean(resolveClusterForDate(prev, isoDate).logroConseguido);
  const nextDone = !currentResolved;

  if (nextDone === baseDone) {
    delete cur.logroConseguido;
  } else {
    cur.logroConseguido = nextDone;
  }

  if (Object.keys(cur).length > 0) next[reportKey] = cur;
  else delete next[reportKey];
  return next;
}

export function contarCamposDiariosCluster(clusterDiaObj?: DailyClusterEntry | null) {
  const dailyFields = CLUSTER_FIELDS.filter((f) => !isMonthlyClusterField(f.key));
  const faltantes: string[] = [];
  let llenos = 0;
  dailyFields.forEach((f) => {
    if ((clusterDiaObj?.[f.key] || '').trim() !== '') llenos++;
    else faltantes.push(f.short);
  });
  return {
    llenos,
    total: dailyFields.length,
    faltantes,
    completo: llenos === dailyFields.length,
  };
}

export function contarCamposMensualesCluster(clusterMesObj?: DailyClusterEntry | null) {
  const monthlyFields = CLUSTER_FIELDS.filter((f) => isMonthlyClusterField(f.key));
  const faltantes: string[] = [];
  let llenos = 0;
  monthlyFields.forEach((f) => {
    if ((clusterMesObj?.[f.key] || '').trim() !== '') llenos++;
    else faltantes.push(f.short);
  });
  return {
    llenos,
    total: monthlyFields.length,
    faltantes,
    completo: llenos === monthlyFields.length,
  };
}

export function contarCamposCluster(clusterDiaObj?: DailyClusterEntry | null) {
  const daily = contarCamposDiariosCluster(clusterDiaObj);
  const monthly = contarCamposMensualesCluster(clusterDiaObj);
  if (!clusterDiaObj) {
    return {
      llenos: 0,
      total: CLUSTER_FIELDS.length,
      faltantes: CLUSTER_FIELDS.map((f) => f.short),
      completo: false,
      dailyLlenos: 0,
      dailyTotal: daily.total,
      dailyCompleto: false,
      monthlyLlenos: 0,
      monthlyTotal: monthly.total,
      monthlyCompleto: false,
    };
  }
  const faltantes = [...daily.faltantes, ...monthly.faltantes];
  const llenos = daily.llenos + monthly.llenos;
  return {
    llenos,
    total: CLUSTER_FIELDS.length,
    faltantes,
    completo: llenos === CLUSTER_FIELDS.length,
    dailyLlenos: daily.llenos,
    dailyTotal: daily.total,
    dailyCompleto: daily.completo,
    monthlyLlenos: monthly.llenos,
    monthlyTotal: monthly.total,
    monthlyCompleto: monthly.completo,
  };
}

export function verificarCumplimientoObjetivoEnFecha(
  obj: DailyObjective | null | undefined,
  iso: string | undefined,
  marks: DailyObjectiveMarks,
  chr: CHRItem[]
): boolean {
  if (!obj || !iso) return false;
  if (marks?.[iso]?.[obj.id]) return true;
  const it = obj.chrId && Array.isArray(chr) ? chr.find((c) => c.id === obj.chrId) : null;
  return Boolean(
    it &&
      it.tipo === 'Rutina' &&
      it.cumplimiento &&
      (Number(it.cumplimiento[iso]) || 0) >= (Number(it.vecesDia) || 1)
  );
}

export interface DayComplianceMetric {
  isoDate: string;
  horasAsignadas: number;
  horasCumplidas: number;
  horasMarcadasTotal: number;
  pct24h: number;
  objActivos: number;
  objCumplidos: number;
  pctObjetivos: number;
  pctCombinado: number;
}

export interface WeekComplianceMetrics {
  porDia: Record<DiaNombre, DayComplianceMetric>;
  porObjetivo: Record<string, { hechos: number; meta: number; pct: number }>;
  totalHorasAsignadasSem: number;
  totalHorasCumplidasSem: number;
  totalHorasMarcadasSem: number;
  pct24hSemana: number;
  totalObjPosiblesSem: number;
  totalObjCumplidosSem: number;
  pctObjetivosSemana: number;
  pctGlobalSemana: number;
  enZonaOptima80: boolean;
}

export function calcularMetricasCumplimientoSemana(
  sched: Record<DiaNombre, Record<number, CeldaHora>>,
  fechas: Record<DiaNombre, FechaDiaInfo>,
  objs: DailyObjective[] = [],
  marks: DailyObjectiveMarks = {},
  chr: CHRItem[] = [],
  base: ModoBase24h = 'asignadas'
): WeekComplianceMetrics {
  const act = (objs || []).filter((o) => o.activo !== false);
  const porDia = {} as Record<DiaNombre, DayComplianceMetric>;
  let tA = 0;
  let tC = 0;
  let tM = 0;
  let tOP = 0;
  let tOC = 0;

  DIAS.forEach((d) => {
    const iso = fechas[d]?.isoDate || '';
    let a = 0;
    let c = 0;
    let m = 0;
    HORAS.forEach((h) => {
      const cell = sched?.[d]?.[h];
      if (!cell) return;
      const asg =
        (cell.categoria && cell.categoria !== 'Sin Asignar') ||
        (cell.actividad && cell.actividad.trim() !== '');
      const ok = cell.estado === 'Cumplido';
      if (asg) {
        a++;
        if (ok) c++;
      }
      if (ok) m++;
    });
    const p24 = base === '24h' ? (m / 24) * 100 : a > 0 ? (c / a) * 100 : m > 0 ? 100 : 0;
    const oc = act.filter((o) => verificarCumplimientoObjetivoEnFecha(o, iso, marks, chr)).length;
    const pO = act.length ? (oc / act.length) * 100 : 0;
    const comb =
      (base === '24h' || a > 0) && act.length ? p24 * 0.5 + pO * 0.5 : act.length ? pO : p24;

    porDia[d] = {
      isoDate: iso,
      horasAsignadas: a,
      horasCumplidas: c,
      horasMarcadasTotal: m,
      pct24h: Math.min(100, Math.round(p24)),
      objActivos: act.length,
      objCumplidos: oc,
      pctObjetivos: Math.min(100, Math.round(pO)),
      pctCombinado: Math.min(100, Math.round(comb)),
    };
    tA += a;
    tC += c;
    tM += m;
    tOP += act.length;
    tOC += oc;
  });

  const p24S =
    base === '24h'
      ? Math.min(100, Math.round((tM / 168) * 100))
      : tA > 0
      ? Math.min(100, Math.round((tC / tA) * 100))
      : 0;
  const pOS = tOP > 0 ? Math.min(100, Math.round((tOC / tOP) * 100)) : 0;
  const glob =
    (base === '24h' || tA > 0) && tOP > 0 ? Math.round(p24S * 0.5 + pOS * 0.5) : tOP > 0 ? pOS : p24S;

  const porObjetivo: Record<string, { hechos: number; meta: number; pct: number }> = {};
  act.forEach((o) => {
    let n = 0;
    DIAS.forEach((d) => {
      if (verificarCumplimientoObjetivoEnFecha(o, fechas[d]?.isoDate, marks, chr)) n++;
    });
    const meta = Math.max(1, Math.min(7, Number(o.metaSemanal) || 7));
    porObjetivo[o.id] = { hechos: n, meta, pct: Math.min(100, Math.round((n / meta) * 100)) };
  });

  return {
    porDia,
    porObjetivo,
    totalHorasAsignadasSem: tA,
    totalHorasCumplidasSem: tC,
    totalHorasMarcadasSem: tM,
    pct24hSemana: p24S,
    totalObjPosiblesSem: tOP,
    totalObjCumplidosSem: tOC,
    pctObjetivosSemana: pOS,
    pctGlobalSemana: glob,
    enZonaOptima80: glob >= 80,
  };
}

export interface WeeklyAnalysisData {
  doneByCat: Record<string, number>;
  currentByCat: Record<string, number>;
  prevByCat: Record<string, number>;
  breakdownBuckets: Array<{ label: string; byCat: Record<string, number> }>;
  totalCurrentHours: number;
  totalPrevHours: number;
  periodLabel: string;
  prevPeriodLabel: string;
}

function acumularMinutosDeHora(
  isoDate: string,
  cell: CeldaHora,
  h: number,
  minutesByDateHour: MinutesByDateHour,
  targetByCat: Record<string, number>,
  dayCat: Record<string, number> | null,
  doneTarget: Record<string, number> | null
): number {
  const mKey = `${isoDate}-${h}`;
  const customMins = minutesByDateHour[mKey];
  let added = 0;
  if (customMins && Object.keys(customMins).length > 0) {
    for (let m = 0; m < 60; m++) {
      const mCat =
        customMins[m] && customMins[m].categoria && customMins[m].categoria !== 'Sin Asignar'
          ? customMins[m].categoria
          : cell.categoria;
      if (mCat && mCat !== 'Sin Asignar') {
        targetByCat[mCat] = (targetByCat[mCat] || 0) + 1;
        const est = customMins[m]?.estado || cell.estado;
        if (doneTarget && est === 'Cumplido') doneTarget[mCat] = (doneTarget[mCat] || 0) + 1;
        if (dayCat) dayCat[mCat] = (dayCat[mCat] || 0) + 1;
        added += 1;
      }
    }
  } else if (cell.categoria && cell.categoria !== 'Sin Asignar') {
    targetByCat[cell.categoria] = (targetByCat[cell.categoria] || 0) + 60;
    if (doneTarget && cell.estado === 'Cumplido') {
      doneTarget[cell.categoria] = (doneTarget[cell.categoria] || 0) + 60;
    }
    if (dayCat) dayCat[cell.categoria] = (dayCat[cell.categoria] || 0) + 60;
    added += 60;
  }
  return added;
}

export function calcularAnalisisSemanal(
  schedulesByDate: SchedulesByDate,
  minutesByDateHour: MinutesByDateHour,
  fechasSemanaActiva: Record<DiaNombre, FechaDiaInfo>,
  categorias: Record<string, Categoria>,
  selectedWeekNum: number
): WeeklyAnalysisData {
  const doneByCat: Record<string, number> = {};
  const currentByCat: Record<string, number> = {};
  const prevByCat: Record<string, number> = {};
  Object.keys(categorias).forEach((c) => {
    currentByCat[c] = 0;
    prevByCat[c] = 0;
  });

  const currentSchedule = construirSemanaDesdeFechas(schedulesByDate, fechasSemanaActiva);
  const breakdownBuckets: Array<{ label: string; byCat: Record<string, number> }> = [];
  let tMins = 0;

  DIAS.forEach((d) => {
    const dayCat: Record<string, number> = {};
    const iso = fechasSemanaActiva[d].isoDate;
    HORAS.forEach((h) => {
      tMins += acumularMinutosDeHora(
        iso,
        currentSchedule[d]?.[h] || crearCeldaHoraDefault(),
        h,
        minutesByDateHour,
        currentByCat,
        dayCat,
        doneByCat
      );
    });
    breakdownBuckets.push({ label: d.slice(0, 3), byCat: dayCat });
  });

  const prevFechas = getFechasDeSemanaAnterior(fechasSemanaActiva);
  const prevSchedule = construirSemanaDesdeFechas(schedulesByDate, prevFechas);
  let tPrevMins = 0;
  DIAS.forEach((d) => {
    const iso = prevFechas[d].isoDate;
    HORAS.forEach((h) => {
      tPrevMins += acumularMinutosDeHora(
        iso,
        prevSchedule[d]?.[h] || crearCeldaHoraDefault(),
        h,
        minutesByDateHour,
        prevByCat,
        null,
        null
      );
    });
  });

  return {
    doneByCat,
    currentByCat,
    prevByCat,
    breakdownBuckets,
    totalCurrentHours: tMins / 60,
    totalPrevHours: tPrevMins / 60,
    periodLabel: `Semana ${selectedWeekNum}`,
    prevPeriodLabel: 'Semana Anterior',
  };
}

export interface RadarEntry {
  offset: number;
  etiquetaDistancia: string;
  info: ReturnType<typeof obtenerHorasVaciasDeFecha>['info'];
  horasVacias: number[];
  primeraHora?: number;
  cStats: ReturnType<typeof contarCamposCluster>;
}

/** Escaneo perezoso (bajo demanda) hasta 4 años hacia adelante; invocar SOLO cuando el panel Radar esté abierto. */
export function escanearRadarVacios(
  baseDate: Date,
  schedulesByDate: SchedulesByDate,
  dailyClusters: DailyClusters,
  anioBase = 2026,
  maxDays = 1460
) {
  let proximoHorarioVacio: RadarEntry | null = null;
  let proximoClusterVacio: RadarEntry | null = null;
  const listaHuecos: RadarEntry[] = [];

  for (let offset = 0; offset <= maxDays; offset++) {
    const dProbe = new Date(baseDate);
    dProbe.setDate(dProbe.getDate() + offset);
    const { info, horasVacias } = obtenerHorasVaciasDeFecha(dProbe, schedulesByDate, anioBase);
    const cStats = contarCamposCluster(resolveClusterForDate(dailyClusters, info.isoDate));

    const etiquetaDistancia =
      offset === 0
        ? 'Hoy (Día Activo)'
        : offset === 1
        ? 'Mañana (+1 día)'
        : offset < 30
        ? `En ${offset} días`
        : offset < 365
        ? `En ~${Math.round(offset / 30)} mes(es) (${offset}d)`
        : `En ~${(offset / 365).toFixed(1)} año(s) (${offset}d)`;

    if (horasVacias.length > 0 && !proximoHorarioVacio) {
      proximoHorarioVacio = {
        offset,
        etiquetaDistancia,
        info,
        horasVacias,
        primeraHora: horasVacias[0],
        cStats,
      };
    }
    if (!cStats.completo && !proximoClusterVacio) {
      proximoClusterVacio = { offset, etiquetaDistancia, info, horasVacias, cStats };
    }
    if ((horasVacias.length > 0 || !cStats.completo) && listaHuecos.length < 6) {
      listaHuecos.push({ offset, etiquetaDistancia, info, horasVacias, cStats });
    }
    if (proximoHorarioVacio && proximoClusterVacio && listaHuecos.length >= 6) break;
  }

  return { proximoHorarioVacio, proximoClusterVacio, listaHuecos };
}
