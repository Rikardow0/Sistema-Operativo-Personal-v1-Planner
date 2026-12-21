import { DIAS, HORAS } from '../constants/catalogs';
import type {
  ActiveRangeInfo,
  BloqueDia,
  Categoria,
  CeldaHora,
  DailyClusterEntry,
  DailyObjective,
  DiaNombre,
  DiaryEntry,
  EnfoquesMatrix,
  FechaDiaInfo,
  TaskItem,
} from '../types/sop';
import {
  contarCamposCluster,
  type WeekComplianceMetrics,
  type WeeklyAnalysisData,
} from './metrics';

export type CoachAgentMode =
  | 'checkin'
  | 'auditoria_bloques'
  | 'reflexion_diario'
  | 'rescate_80'
  | 'chat';

export type CoachAlertLevel = 'alta' | 'media' | 'info';
export type CoachAlertArea =
  | 'cumplimiento'
  | 'bloques'
  | 'diario'
  | 'objetivos'
  | 'tareas'
  | 'cluster';

export interface CoachAlert {
  nivel: CoachAlertLevel;
  titulo: string;
  detalle: string;
  area: CoachAlertArea;
}

export type CoachSuggestedView = 'agenda' | 'botmatrix' | 'diario' | 'tareas';

export interface CoachRecommendation {
  titulo: string;
  accion: string;
  impacto: 'alto' | 'medio';
  horizonte: 'hoy' | 'semana' | 'habito';
  vistaSugerida?: CoachSuggestedView;
}

export interface CoachFollowUpStep {
  id: string;
  texto: string;
  bloqueSugerido?: string;
}

export interface CoachDayMetricSummary {
  dia: DiaNombre;
  isoDate: string;
  horasAsignadas: number;
  horasCumplidas: number;
  pct24h: number;
  objCumplidos: number;
  objActivos: number;
  pctCombinado: number;
}

export interface CoachBlockPerformance {
  id: string;
  nombre: string;
  rango: string;
  asignadas: number;
  cumplidas: number;
  pendientes: number;
  pct: number;
}

export interface CoachCategorySummary {
  categoria: string;
  actualesHoras: number;
  cumplidasHoras: number;
  metaHoras: number;
  semanaAnteriorHoras: number;
}

export interface CoachObjectiveSummary {
  id: string;
  nombre: string;
  tipo: string;
  hechos: number;
  meta: number;
  pct: number;
}

export interface CoachDaySlotSummary {
  hora: number;
  categoria: string;
  actividad: string;
  estado: string;
  prioridad: string;
}

export interface CoachDiaryNoteSummary {
  fecha: string;
  tipo: string;
  proyecto: string;
  canon: string;
  texto: string;
}

export interface CoachSnapshot {
  fechaActivaIso: string;
  diaActivo: DiaNombre;
  weekLabel: string;
  proyecto: string;
  diario: string;
  tipoSemana: string;
  modoSemana: string;
  objetivoSemana: string;
  enfoques: string[];
  cumplimiento: {
    pctGlobalSemana: number;
    pct24hSemana: number;
    pctObjetivosSemana: number;
    enZonaOptima80: boolean;
    totalHorasAsignadasSem: number;
    totalHorasCumplidasSem: number;
    totalObjCumplidosSem: number;
    totalObjPosiblesSem: number;
  };
  cumplimientoPorDia: CoachDayMetricSummary[];
  bloquesRendimiento: CoachBlockPerformance[];
  categoriasResumen: CoachCategorySummary[];
  objetivosResumen: CoachObjectiveSummary[];
  agendaDiaActivo: CoachDaySlotSummary[];
  notasDiarioRecientes: CoachDiaryNoteSummary[];
  tareasPendientes: string[];
  rangosActivos: string[];
  clusterDia: {
    tema: string;
    logro: string;
    logroConseguido: boolean;
    llenos: number;
    total: number;
    faltantes: string[];
  };
  horasVaciasManana: number;
  alertasLocales: CoachAlert[];
}

export interface CoachAgentStructuredOutput {
  resumenEjecutivo: string;
  estadoGeneral: 'optimo' | 'atencion' | 'alerta';
  puntuacionEnfoque: number;
  alertas: CoachAlert[];
  recomendaciones: CoachRecommendation[];
  planSeguimientoHoy: CoachFollowUpStep[];
  preguntasSeguimiento: string[];
  interactionId?: string;
}

export interface CoachAgentResponse extends Partial<CoachAgentStructuredOutput> {
  ok: boolean;
  error?: string;
}

export interface CoachChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  mode?: CoachAgentMode;
  createdAt: string;
  structured?: CoachAgentStructuredOutput;
}

export interface CoachServerHealth {
  reachable: boolean;
  aiConfigured: boolean;
  coachAgent: boolean;
}

export interface BuildCoachSnapshotParams {
  selectedDia: DiaNombre;
  selectedYear: string;
  selectedMonthIdx: number;
  selectedWeekNum: number;
  currentIsoWeekKey: string;
  fechasSemanaActiva: Record<DiaNombre, FechaDiaInfo>;
  currentSchedule: Record<DiaNombre, Record<number, CeldaHora>>;
  bloquesDia: BloqueDia[];
  categorias: Record<string, Categoria>;
  matrixAnalysis: WeeklyAnalysisData;
  metricasCumplimientoSem: WeekComplianceMetrics;
  dailyObjectives: DailyObjective[];
  diaryEntries: DiaryEntry[];
  tasks: TaskItem[];
  rangosSemanaActiva?: Record<DiaNombre, ActiveRangeInfo[]>;
  enfoquesMatrix?: EnfoquesMatrix;
  clusterDiaActivo?: DailyClusterEntry | null;
  horasVaciasManana?: number;
  configSemana: {
    diario: string;
    proyecto: string;
    tipoSemana: string;
    modoSemana: string;
    objetivo: string;
  };
}

function isHourInBlock(hour: number, inicio: number, fin: number): boolean {
  if (inicio <= fin) {
    return hour >= inicio && hour <= fin;
  }
  // Soporta bloques que cruzan la medianoche (ej. 22 a 4)
  return hour >= inicio || hour <= fin;
}

function formatHourRange(inicio: number, fin: number): string {
  const s = String(inicio).padStart(2, '0');
  const e = String(fin).padStart(2, '0');
  return `${s}:00–${e}:59`;
}

export function computeBlockPerformance(
  currentSchedule: Record<DiaNombre, Record<number, CeldaHora>>,
  bloquesDia: BloqueDia[]
): CoachBlockPerformance[] {
  return bloquesDia.map((bloque) => {
    let asignadas = 0;
    let cumplidas = 0;
    for (const dia of DIAS) {
      const daySched = currentSchedule[dia];
      if (!daySched) continue;
      for (const h of HORAS) {
        if (!isHourInBlock(h, bloque.horaInicio, bloque.horaFin)) continue;
        const cell = daySched[h];
        if (!cell) continue;
        const isAssigned =
          (cell.categoria && cell.categoria !== 'Sin Asignar') ||
          Boolean(cell.actividad && cell.actividad.trim());
        if (!isAssigned) continue;
        asignadas += 1;
        if (cell.estado === 'Cumplido') cumplidas += 1;
      }
    }
    const pendientes = Math.max(0, asignadas - cumplidas);
    const pct = asignadas > 0 ? Math.round((cumplidas / asignadas) * 100) : 0;
    return {
      id: bloque.id,
      nombre: bloque.nombre,
      rango: formatHourRange(bloque.horaInicio, bloque.horaFin),
      asignadas,
      cumplidas,
      pendientes,
      pct,
    };
  });
}

export function computeLocalCoachAlerts(params: {
  cumplimiento: CoachSnapshot['cumplimiento'];
  bloquesRendimiento: CoachBlockPerformance[];
  categoriasResumen: CoachCategorySummary[];
  objetivosResumen: CoachObjectiveSummary[];
  notasDiarioRecientes: CoachDiaryNoteSummary[];
  tareasAltaPendientes: number;
  horasVaciasManana: number;
  clusterDia: CoachSnapshot['clusterDia'];
}): CoachAlert[] {
  const alerts: CoachAlert[] = [];
  const {
    cumplimiento,
    bloquesRendimiento,
    categoriasResumen,
    objetivosResumen,
    notasDiarioRecientes,
    tareasAltaPendientes,
    horasVaciasManana,
    clusterDia,
  } = params;

  if (cumplimiento.totalHorasAsignadasSem === 0) {
    alerts.push({
      nivel: 'media',
      area: 'cumplimiento',
      titulo: 'Semana sin horas asignadas',
      detalle:
        'Aún no hay bloques horarios asignados esta semana. Planifica tus franjas clave para activar el seguimiento de cumplimiento.',
    });
  } else if (!cumplimiento.enZonaOptima80) {
    const gap = 80 - cumplimiento.pctGlobalSemana;
    alerts.push({
      nivel: cumplimiento.pctGlobalSemana < 55 ? 'alta' : 'media',
      area: 'cumplimiento',
      titulo: `Cumplimiento semanal en ${cumplimiento.pctGlobalSemana}% (a ${gap} pts del 80%)`,
      detalle: `Llevas ${cumplimiento.pct24hSemana}% en bloques 24h (${cumplimiento.totalHorasCumplidasSem}/${cumplimiento.totalHorasAsignadasSem}h) y ${cumplimiento.pctObjetivosSemana}% en objetivos Franklin.`,
    });
  } else {
    alerts.push({
      nivel: 'info',
      area: 'cumplimiento',
      titulo: `En Zona Óptima (${cumplimiento.pctGlobalSemana}%)`,
      detalle:
        'Mantienes consistencia por encima del 80% esta semana. Protege tus bloques clave para sostener el ritmo sin sobrecarga.',
    });
  }

  // Bloque del día con mayor fricción (con al menos 2 horas asignadas)
  const blocksWithLoad = bloquesRendimiento.filter((b) => b.asignadas >= 2);
  if (blocksWithLoad.length > 0) {
    const weakest = [...blocksWithLoad].sort((a, b) => a.pct - b.pct || b.pendientes - a.pendientes)[0];
    if (weakest.pct < 65 && weakest.pendientes >= 2) {
      alerts.push({
        nivel: weakest.pct < 40 ? 'alta' : 'media',
        area: 'bloques',
        titulo: `Cuello de botella en ${weakest.nombre} (${weakest.pct}%)`,
        detalle: `En la franja ${weakest.rango} tienes ${weakest.pendientes}h pendientes de ${weakest.asignadas}h asignadas. Revisa energía o sobrecarga en ese bloque.`,
      });
    }
  }

  // Objetivos diarios en riesgo
  const laggingObjs = objetivosResumen.filter((o) => o.pct < 55).sort((a, b) => a.pct - b.pct);
  if (laggingObjs.length > 0) {
    const topNames = laggingObjs
      .slice(0, 2)
      .map((o) => `${o.nombre} (${o.hechos}/${o.meta})`)
      .join(', ');
    alerts.push({
      nivel: laggingObjs.length >= 3 ? 'alta' : 'media',
      area: 'objetivos',
      titulo: `${laggingObjs.length} objetivo(s) diario(s) rezagados`,
      detalle: `Requieren atención para no perder la racha semanal: ${topNames}.`,
    });
  }

  // Categoría con mayor brecha frente a meta semanal
  const laggingCats = categoriasResumen
    .filter((c) => c.metaHoras >= 3 && c.actualesHoras < c.metaHoras * 0.6)
    .sort((a, b) => b.metaHoras - b.actualesHoras - (a.metaHoras - a.actualesHoras));
  if (laggingCats.length > 0) {
    const cat = laggingCats[0];
    alerts.push({
      nivel: 'media',
      area: 'bloques',
      titulo: `Brecha en ${cat.categoria}`,
      detalle: `Llevas ${cat.actualesHoras.toFixed(1)}h asignadas frente a una meta semanal de ${cat.metaHoras}h.`,
    });
  }

  // Tareas de prioridad Alta sin asignar
  if (tareasAltaPendientes > 0) {
    alerts.push({
      nivel: tareasAltaPendientes >= 3 ? 'alta' : 'media',
      area: 'tareas',
      titulo: `${tareasAltaPendientes} tarea(s) de prioridad Alta sin agendar`,
      detalle:
        'Asigna estas tareas a huecos concretos en tu agenda para evitar que se acumulen fuera del bloque diario.',
    });
  }

  // Clúster del día incompleto o logro pendiente
  if (!clusterDia.tema || !clusterDia.logro) {
    alerts.push({
      nivel: 'info',
      area: 'cluster',
      titulo: 'Clúster diario sin foco o logro definido',
      detalle:
        'Definir el Tema y el Logro del día ancla tus 1.440 minutos a un resultado concreto.',
    });
  } else if (!clusterDia.logroConseguido) {
    alerts.push({
      nivel: 'info',
      area: 'cluster',
      titulo: 'Logro del día aún pendiente',
      detalle: `Meta registrada: "${clusterDia.logro}". Recuerda proteger un bloque para cerrarlo hoy.`,
    });
  }

  // Horas vacías mañana
  if (horasVaciasManana >= 8) {
    alerts.push({
      nivel: 'info',
      area: 'bloques',
      titulo: `Mañana tiene ${horasVaciasManana}h sin planificar`,
      detalle:
        'Anticipar tus bloques clave antes de cerrar el día reduce la fricción de decisión en la mañana.',
    });
  }

  // Sin notas recientes en el diario
  if (notasDiarioRecientes.length === 0) {
    alerts.push({
      nivel: 'info',
      area: 'diario',
      titulo: 'Sin registros recientes en el Diario',
      detalle:
        'Anotar aprendizajes o bloqueos en el Diario permite que el Coach cruce tu energía real con tus métricas.',
    });
  }

  return alerts.slice(0, 6);
}

export function buildCoachSnapshot(params: BuildCoachSnapshotParams): CoachSnapshot {
  const {
    selectedDia,
    selectedYear,
    selectedMonthIdx,
    selectedWeekNum,
    currentIsoWeekKey,
    fechasSemanaActiva,
    currentSchedule,
    bloquesDia,
    categorias,
    matrixAnalysis,
    metricasCumplimientoSem,
    dailyObjectives,
    diaryEntries,
    tasks,
    rangosSemanaActiva,
    enfoquesMatrix,
    clusterDiaActivo,
    horasVaciasManana = 0,
    configSemana,
  } = params;

  const activeDayInfo = fechasSemanaActiva[selectedDia];
  const fechaActivaIso = activeDayInfo?.isoDate || '';

  const enfoques: string[] = [];
  if (enfoquesMatrix) {
    const pushIf = (label: string, val?: string) => {
      const clean = (val || '').trim();
      if (clean) enfoques.push(`${label}: ${clean}`);
    };
    pushIf('Año', enfoquesMatrix.anio?.[selectedYear]);
    pushIf('Mes', enfoquesMatrix.mes?.[`${selectedYear}-${selectedMonthIdx}`]);
    pushIf('Semana', enfoquesMatrix.semana?.[currentIsoWeekKey]);
    pushIf(`Día (${selectedDia})`, enfoquesMatrix.dia?.[fechaActivaIso]);
  }

  const cumplimiento: CoachSnapshot['cumplimiento'] = {
    pctGlobalSemana: metricasCumplimientoSem.pctGlobalSemana,
    pct24hSemana: metricasCumplimientoSem.pct24hSemana,
    pctObjetivosSemana: metricasCumplimientoSem.pctObjetivosSemana,
    enZonaOptima80: metricasCumplimientoSem.enZonaOptima80,
    totalHorasAsignadasSem: metricasCumplimientoSem.totalHorasAsignadasSem,
    totalHorasCumplidasSem: metricasCumplimientoSem.totalHorasCumplidasSem,
    totalObjCumplidosSem: metricasCumplimientoSem.totalObjCumplidosSem,
    totalObjPosiblesSem: metricasCumplimientoSem.totalObjPosiblesSem,
  };

  const cumplimientoPorDia: CoachDayMetricSummary[] = DIAS.map((dia) => {
    const m = metricasCumplimientoSem.porDia[dia];
    return {
      dia,
      isoDate: m?.isoDate || fechasSemanaActiva[dia]?.isoDate || '',
      horasAsignadas: m?.horasAsignadas ?? 0,
      horasCumplidas: m?.horasCumplidas ?? 0,
      pct24h: m?.pct24h ?? 0,
      objCumplidos: m?.objCumplidos ?? 0,
      objActivos: m?.objActivos ?? 0,
      pctCombinado: m?.pctCombinado ?? 0,
    };
  });

  const bloquesRendimiento = computeBlockPerformance(currentSchedule, bloquesDia);

  const categoriasResumen: CoachCategorySummary[] = Object.entries(categorias)
    .filter(([key]) => key !== 'Sin Asignar')
    .map(([key, cat]) => ({
      categoria: key,
      actualesHoras: Number(((matrixAnalysis.currentByCat[key] || 0) / 60).toFixed(1)),
      cumplidasHoras: Number(((matrixAnalysis.doneByCat[key] || 0) / 60).toFixed(1)),
      metaHoras: Number(cat.meta) || 0,
      semanaAnteriorHoras: Number(((matrixAnalysis.prevByCat[key] || 0) / 60).toFixed(1)),
    }))
    .filter((c) => c.actualesHoras > 0 || c.metaHoras > 0 || c.semanaAnteriorHoras > 0);

  const objetivosResumen: CoachObjectiveSummary[] = dailyObjectives
    .filter((o) => o.activo !== false)
    .map((o) => {
      const stat = metricasCumplimientoSem.porObjetivo[o.id];
      const meta = stat?.meta ?? Math.max(1, Math.min(7, Number(o.metaSemanal) || 7));
      const hechos = stat?.hechos ?? 0;
      const pct = stat?.pct ?? Math.min(100, Math.round((hechos / meta) * 100));
      return {
        id: o.id,
        nombre: o.nombre,
        tipo: o.tipo,
        hechos,
        meta,
        pct,
      };
    });

  const agendaDiaActivo: CoachDaySlotSummary[] = [];
  const activeDaySched = currentSchedule[selectedDia] || {};
  for (const h of HORAS) {
    const cell = activeDaySched[h];
    if (!cell) continue;
    const assigned =
      (cell.categoria && cell.categoria !== 'Sin Asignar') ||
      Boolean(cell.actividad && cell.actividad.trim());
    if (!assigned) continue;
    agendaDiaActivo.push({
      hora: h,
      categoria: cell.categoria,
      actividad: (cell.actividad || '').trim().slice(0, 90),
      estado: cell.estado,
      prioridad: cell.prioridad,
    });
  }

  const notasDiarioRecientes: CoachDiaryNoteSummary[] = [...diaryEntries]
    .filter((e) => e && typeof e.texto === 'string' && e.texto.trim().length > 0)
    .sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || '')))
    .slice(0, 7)
    .map((e) => ({
      fecha: e.fecha || '',
      tipo: e.diarioTipo || 'General',
      proyecto: e.proyecto || '',
      canon: e.canon || '',
      texto: e.texto.trim().replace(/\s+/g, ' ').slice(0, 320),
    }));

  const unassignedTasks = tasks.filter(
    (t) => !t.asignada && t.gtaskStatus !== 'completed' && t.titulo.trim().length > 0
  );
  const tareasAltaPendientes = unassignedTasks.filter((t) => t.prioridad === 'Alta').length;
  const tareasPendientes = unassignedTasks
    .slice(0, 12)
    .map((t) => `${t.titulo.trim()} [${t.prioridad}${t.categoria ? ` · ${t.categoria}` : ''}]`);

  const rangosMap = new Map<string, string>();
  if (rangosSemanaActiva) {
    for (const d of DIAS) {
      for (const r of rangosSemanaActiva[d] ?? []) {
        if (r.hecha || rangosMap.has(r.id)) continue;
        rangosMap.set(
          r.id,
          `${r.titulo} (${r.clasificacion} · ${r.etiquetaConteo}, restan ${r.diasRestantes}d)`
        );
      }
    }
  }
  const rangosActivos = Array.from(rangosMap.values()).slice(0, 8);

  const cStats = contarCamposCluster(clusterDiaActivo);
  const clusterDia: CoachSnapshot['clusterDia'] = {
    tema: (clusterDiaActivo?.tema || '').trim(),
    logro: (clusterDiaActivo?.logro || '').trim(),
    logroConseguido: Boolean(clusterDiaActivo?.logroConseguido),
    llenos: cStats.llenos,
    total: cStats.total,
    faltantes: cStats.faltantes,
  };

  const alertasLocales = computeLocalCoachAlerts({
    cumplimiento,
    bloquesRendimiento,
    categoriasResumen,
    objetivosResumen,
    notasDiarioRecientes,
    tareasAltaPendientes,
    horasVaciasManana,
    clusterDia,
  });

  return {
    fechaActivaIso,
    diaActivo: selectedDia,
    weekLabel: `Semana ${selectedWeekNum}`,
    proyecto: (configSemana.proyecto || '').trim(),
    diario: (configSemana.diario || '').trim(),
    tipoSemana: (configSemana.tipoSemana || '').trim(),
    modoSemana: (configSemana.modoSemana || '').trim(),
    objetivoSemana: (configSemana.objetivo || '').trim(),
    enfoques,
    cumplimiento,
    cumplimientoPorDia,
    bloquesRendimiento,
    categoriasResumen,
    objetivosResumen,
    agendaDiaActivo,
    notasDiarioRecientes,
    tareasPendientes,
    rangosActivos,
    clusterDia,
    horasVaciasManana,
    alertasLocales,
  };
}

export async function checkCoachServerHealth(signal?: AbortSignal): Promise<CoachServerHealth> {
  try {
    const res = await fetch('/api/health', { method: 'GET', signal });
    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || !contentType.includes('application/json')) {
      return { reachable: false, aiConfigured: false, coachAgent: false };
    }
    const data = (await res.json()) as {
      ok?: boolean;
      aiConfigured?: boolean;
      coachAgent?: boolean;
    };
    return {
      reachable: Boolean(data.ok),
      aiConfigured: Boolean(data.aiConfigured),
      coachAgent: Boolean(data.coachAgent ?? data.ok),
    };
  } catch {
    return { reachable: false, aiConfigured: false, coachAgent: false };
  }
}

export async function sendCoachAgentRequest(params: {
  mode: CoachAgentMode;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  previousInteractionId?: string | null;
  snapshot: CoachSnapshot;
  signal?: AbortSignal;
}): Promise<CoachAgentResponse> {
  try {
    const res = await fetch('/api/coach-agent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: params.mode,
        messages: params.messages,
        previousInteractionId: params.previousInteractionId ?? undefined,
        snapshot: params.snapshot,
      }),
      signal: params.signal,
    });

    const contentType = res.headers.get('content-type') || '';
    const rawText = await res.text();
    let json: Record<string, unknown> | null = null;
    if (contentType.includes('application/json') || rawText.trim().startsWith('{')) {
      try {
        json = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        json = null;
      }
    }

    if (!json) {
      return {
        ok: false,
        error:
          'No se detectó el servidor Express (/api/coach-agent). Ejecuta la app con `npm run dev` o `npm start` y configura `GEMINI_API_KEY` en el servidor.',
      };
    }

    if (!res.ok || json.ok === false) {
      return {
        ok: false,
        error:
          typeof json.error === 'string' && json.error.trim()
            ? json.error
            : `Error del servidor del Agente Coach (HTTP ${res.status}).`,
      };
    }

    return {
      ok: true,
      resumenEjecutivo:
        typeof json.resumenEjecutivo === 'string'
          ? json.resumenEjecutivo
          : 'Diagnóstico actualizado.',
      estadoGeneral:
        json.estadoGeneral === 'optimo' ||
        json.estadoGeneral === 'atencion' ||
        json.estadoGeneral === 'alerta'
          ? json.estadoGeneral
          : 'atencion',
      puntuacionEnfoque:
        typeof json.puntuacionEnfoque === 'number'
          ? json.puntuacionEnfoque
          : params.snapshot.cumplimiento.pctGlobalSemana,
      alertas: Array.isArray(json.alertas) ? (json.alertas as CoachAlert[]) : [],
      recomendaciones: Array.isArray(json.recomendaciones)
        ? (json.recomendaciones as CoachRecommendation[])
        : [],
      planSeguimientoHoy: Array.isArray(json.planSeguimientoHoy)
        ? (json.planSeguimientoHoy as CoachFollowUpStep[])
        : [],
      preguntasSeguimiento: Array.isArray(json.preguntasSeguimiento)
        ? (json.preguntasSeguimiento as string[])
        : [],
      interactionId:
        typeof json.interactionId === 'string' ? json.interactionId : undefined,
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { ok: false, error: 'Solicitud cancelada.' };
    }
    return {
      ok: false,
      error:
        'No se pudo conectar con /api/coach-agent. Verifica que el backend Express (server.ts) esté en ejecución.',
    };
  }
}

const COACH_CHECKS_STORAGE_KEY = 'sop_v6_coach_daily_checks_v1';

export function loadCoachChecksForDate(isoDate: string): Record<string, boolean> {
  if (typeof window === 'undefined' || !isoDate) return {};
  try {
    const raw = window.localStorage.getItem(COACH_CHECKS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, Record<string, boolean>>;
    return parsed?.[isoDate] && typeof parsed[isoDate] === 'object' ? parsed[isoDate] : {};
  } catch {
    return {};
  }
}

export function saveCoachChecksForDate(
  isoDate: string,
  checks: Record<string, boolean>
): void {
  if (typeof window === 'undefined' || !isoDate) return;
  try {
    const raw = window.localStorage.getItem(COACH_CHECKS_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, Record<string, boolean>>) : {};
    const next: Record<string, Record<string, boolean>> = { ...parsed, [isoDate]: checks };
    // Mantener solo las últimas 30 fechas para no crecer indefinidamente
    const sortedKeys = Object.keys(next).sort().slice(-30);
    const trimmed: Record<string, Record<string, boolean>> = {};
    for (const k of sortedKeys) trimmed[k] = next[k];
    window.localStorage.setItem(COACH_CHECKS_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignorar si localStorage está restringido
  }
}
