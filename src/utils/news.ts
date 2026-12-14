import { CLUSTER_FIELDS, DIAS, MESES, MESES_CORTOS } from '../constants/catalogs';
import type {
  ActiveRangeInfo,
  CalendarMarker,
  DailyClusters,
  DiaryEntry,
  EnfoquesMatrix,
  FechaDiaInfo,
  NewsConfig,
  NewsItem,
  RangeTaskItem,
  TaskItem,
} from '../types/sop';
import { evaluarMarcadoresDelDia, formatIsoDate } from './dates';
import {
  colorPct,
  contarCamposCluster,
  resolveClusterForDate,
  type WeekComplianceMetrics,
  type WeeklyAnalysisData,
} from './metrics';

export interface BuildNewsParams {
  newsConfig: NewsConfig;
  fechaDiaActivo: FechaDiaInfo;
  hoyRealDate?: Date;
  calendarMarkers: CalendarMarker[];
  matrixAnalysis: WeeklyAnalysisData;
  metricasCumplimientoSem: WeekComplianceMetrics;
  tasks: TaskItem[];
  tasks10d: RangeTaskItem[];
  tasks15d: RangeTaskItem[];
  customRanges: RangeTaskItem[];
  rangosDiaActivo: ActiveRangeInfo[];
  diaryEntries: DiaryEntry[];
  enfoquesMatrix: EnfoquesMatrix;
  nivelesEnfoque: Array<[string, string, string]>;
  selectedWeekNum: number;
  info10y15Activo: { decenaLabel: string; quincenaLabel: string };
  datosManana: {
    info: { etiquetaCorta: string; isoDate: string };
    horasVacias: number[];
    clusterStats: {
      llenos: number;
      total: number;
      faltantes: string[];
      completo: boolean;
      dailyLlenos?: number;
      dailyTotal?: number;
      monthlyLlenos?: number;
      monthlyTotal?: number;
    };
  };
  dailyClusters: DailyClusters;
  configDiarioSemanaActiva: { diario: string; proyecto: string; objetivo: string };
}

/** Función 100% pura y determinista (sin Math.random) para construir el pool de noticias. */
export function construirPoolNoticias(params: BuildNewsParams): NewsItem[] {
  const {
    newsConfig,
    fechaDiaActivo,
    hoyRealDate,
    calendarMarkers,
    matrixAnalysis,
    metricasCumplimientoSem,
    tasks,
    tasks10d,
    tasks15d,
    customRanges,
    rangosDiaActivo,
    diaryEntries,
    enfoquesMatrix,
    nivelesEnfoque,
    selectedWeekNum,
    info10y15Activo,
    datosManana,
    dailyClusters,
    configDiarioSemanaActiva,
  } = params;

  const items: NewsItem[] = [];
  const cfg = newsConfig?.fuentes || ({} as NewsConfig['fuentes']);
  const hoyDate = new Date(hoyRealDate || fechaDiaActivo.dateObj);
  const ventana = Math.max(1, Number(newsConfig?.diasAvisoEventos) || 15);

  for (let offset = 0; offset <= ventana; offset++) {
    const dProbe = new Date(hoyDate);
    dProbe.setDate(dProbe.getDate() + offset);
    const dowIdx = (dProbe.getDay() + 6) % 7;
    const probeInfo = {
      diaNombre: DIAS[dowIdx],
      diaNumero: dProbe.getDate(),
      mesNombre: MESES[dProbe.getMonth()],
      mesCorto: MESES_CORTOS[dProbe.getMonth()],
      isoDate: formatIsoDate(dProbe),
    };
    const hits = evaluarMarcadoresDelDia(probeInfo, calendarMarkers);
    hits.forEach((mk) => {
      if (mk.tipo === 'festivo' && !cfg.festivos) return;
      if (mk.tipo === 'cumpleanos' && !cfg.cumpleanos) return;
      if ((mk.tipo === 'diaMes' || mk.tipo === 'diaSemanaNumero') && !cfg.reglasNumeros) return;
      if (mk.tipo === 'fechaExacta' && !cfg.proximoEvento) return;
      const cuando = offset === 0 ? '¡HOY!' : offset === 1 ? 'Mañana' : `En ${offset} días`;
      const tagTipo =
        mk.tipo === 'cumpleanos'
          ? '🎂 Cumpleaños'
          : mk.tipo === 'festivo'
          ? '🎌 Festivo'
          : mk.tipo === 'diaSemanaNumero'
          ? '🔮 Regla Especial'
          : '📅 Evento/Día Fijo';
      items.push({
        tipo: tagTipo,
        color: mk.color || '#38bdf8',
        texto: `${cuando} (${probeInfo.diaNombre} ${probeInfo.diaNumero} ${probeInfo.mesCorto}): ${mk.titulo}`,
      });
    });
  }

  if (cfg.analisisDatos) {
    const totH = matrixAnalysis.totalCurrentHours;
    const diffH = totH - matrixAnalysis.totalPrevHours;
    let topCat: string | null = null;
    let topMin = 0;
    Object.entries(matrixAnalysis.currentByCat || {}).forEach(([k, v]) => {
      if (k !== 'Sin Asignar' && v > topMin) {
        topMin = v;
        topCat = k;
      }
    });
    items.push({
      tipo: '📊 Análisis S.O.P.',
      color: '#34d399',
      texto: `Semana ${selectedWeekNum}: ${totH.toFixed(1)}h registradas (${diffH >= 0 ? '+' : ''}${diffH.toFixed(1)}h vs. sem anterior)${
        topCat ? ` · Líder: ${topCat} (${(topMin / 60).toFixed(1)}h)` : ''
      }`,
    });
  }

  if (cfg.tareasPendientes) {
    const pend = tasks.filter((t) => !t.asignada);
    if (pend.length > 0) {
      const altas = pend.filter((t) => t.prioridad === 'Alta');
      const muestra = altas[0] || pend[0];
      items.push({
        tipo: '⚡ Tareas Pendientes',
        color: '#fbbf24',
        texto: `Tienes ${pend.length} tarea(s) por asignar (${altas.length} Alta prioridad) · Próxima: "${muestra.titulo}"`,
      });
    }
  }

  if (cfg.tareas10y15) {
    const p10 = tasks10d.filter((t) => !t.hecha);
    const p15 = tasks15d.filter((t) => !t.hecha);
    const pCustom = customRanges.filter((t) => !t.hecha);

    rangosDiaActivo.forEach((rg) => {
      items.push({
        tipo: `⏳ Rango Activo (${rg.etiquetaConteo})`,
        color: rg.color || '#38bdf8',
        texto: `[${rg.clasificacion}] ${rg.titulo} · Del ${rg.fechaInicio} al ${rg.fechaFin} (${
          rg.diasRestantes === 0 ? 'Último día' : `Quedan ${rg.diasRestantes}d`
        })`,
      });
    });

    if (p10.length > 0) {
      const t = p10[0];
      items.push({
        tipo: `🔟 Rango 10 Días (${info10y15Activo.decenaLabel})`,
        color: '#a78bfa',
        texto: `[${t.clasificacion}] ${t.titulo} · (${p10.length} activa(s) en 10d)`,
      });
    }
    if (p15.length > 0) {
      const t = p15[0];
      items.push({
        tipo: `📆 Rango 15 Días (${info10y15Activo.quincenaLabel})`,
        color: '#f472b6',
        texto: `[${t.clasificacion}] ${t.titulo} · (${p15.length} activa(s) en 15d)`,
      });
    }
    if (pCustom.length > 0) {
      const t = pCustom[0];
      items.push({
        tipo: `⏳ Rango ${t.diasRango} Días`,
        color: '#22d3ee',
        texto: `[${t.clasificacion}] ${t.titulo} · (${pCustom.length} rango(s) personalizado(s) activo(s))`,
      });
    }
  }

  if (cfg.notasDiario) {
    const notasNotif = diaryEntries.filter((n) => n.notificar !== false && (n.texto || '').trim());
    notasNotif.slice(0, 6).forEach((n) => {
      items.push({
        tipo: `📓 Nota Diario (${n.canon})`,
        color: '#38bdf8',
        texto: `"${n.texto.slice(0, 110)}${n.texto.length > 110 ? '…' : ''}" (${n.fecha})`,
      });
    });
  }

  if (cfg.enfoques) {
    items.push({
      tipo: `📓 Diario Sem ${selectedWeekNum}`,
      color: '#22d3ee',
      texto: `Toca: "${configDiarioSemanaActiva.diario}" · Proyecto asociado: "${configDiarioSemanaActiva.proyecto}"${
        configDiarioSemanaActiva.objetivo ? ` · Foco: ${configDiarioSemanaActiva.objetivo}` : ''
      }`,
    });
    nivelesEnfoque.forEach(([niv, nom, k]) => {
      const val = ((enfoquesMatrix[niv] || {})[k] || '').trim();
      if (val) {
        items.push({
          tipo: `🎯 Enfoque ${nom}`,
          color: '#818cf8',
          texto: val,
        });
      }
    });
  }

  if (cfg.horasVaciasManana !== false) {
    const hv = datosManana.horasVacias;
    const listaHoras =
      hv.length === 0
        ? '¡0 horas vacías! Día siguiente 100% asignado'
        : `${hv.length}h sin asignar (${hv.map((h) => `${String(h).padStart(2, '0')}:00`).join(', ')})`;
    const dLlenos = datosManana.clusterStats.dailyLlenos ?? 0;
    const mLlenos = datosManana.clusterStats.monthlyLlenos ?? 0;
    items.unshift({
      tipo: `⏳ Mañana (${datosManana.info.etiquetaCorta})`,
      color: hv.length > 0 ? '#f43f5e' : '#10b981',
      texto: `Horas libres: ${listaHoras} · Día: ${dLlenos}/2 · Clúster: ${mLlenos}/7`,
    });
  }

  if (cfg.cumplimientoSemanal !== false) {
    const mc = metricasCumplimientoSem;
    items.unshift({
      tipo: '✅ Cumplimiento Semana',
      color: colorPct(mc.pctGlobalSemana),
      texto: `Horario 24h: ${mc.pct24hSemana}% · Objetivos X: ${mc.pctObjetivosSemana}% · Índice S.O.P.: ${mc.pctGlobalSemana}%${
        mc.enZonaOptima80 ? ' · Zona óptima ≥ 80%' : ' · Meta: 80%'
      }`,
    });
  }

  if (cfg.clusterDia !== false) {
    const cHoy = resolveClusterForDate(dailyClusters, fechaDiaActivo.isoDate);
    const stHoy = contarCamposCluster(cHoy);
    if (stHoy.llenos > 0) {
      const partes = CLUSTER_FIELDS.filter((fl) => (cHoy[fl.key] || '').trim())
        .map((fl) => `${fl.short}: ${cHoy[fl.key]}`)
        .join(' · ');
      items.push({
        tipo: `🧠 Clúster (${fechaDiaActivo.etiquetaCorta})`,
        color: '#c084fc',
        texto: `[Día ${stHoy.dailyLlenos}/2 · Mes ${stHoy.monthlyLlenos}/7] ${partes}`,
      });
    }
    if (!datosManana.clusterStats.completo) {
      items.push({
        tipo: `🧠 Clúster Mañana (${datosManana.info.etiquetaCorta})`,
        color: '#fb923c',
        texto: `Pendiente para mañana: ${datosManana.clusterStats.faltantes.join(', ')}`,
      });
    }
  }

  if (cfg.mensajesCustom) {
    (newsConfig.mensajesCustom || [])
      .filter((m) => m.activo !== false && (m.texto || '').trim())
      .forEach((m) => {
        items.push({
          tipo: '📣 Aviso Personal',
          color: '#f59e0b',
          texto: m.texto,
        });
      });
  }

  if (items.length === 0) {
    items.push({
      tipo: '🛰️ S.O.P. Noticias',
      color: '#38bdf8',
      texto: 'Todo al día. Configura tus fuentes, cumpleaños, festivos y avisos en Herramientas › Noticias.',
    });
  }

  return items;
}
