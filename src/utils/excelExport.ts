import { DIAS, HORAS, MESES } from '../constants/catalogs';
import type {
  DailyClusters,
  DailyObjective,
  DailyObjectiveMarks,
  DiaryEntry,
  FinanzasData,
  IngresoItem,
  MinutesByDateHour,
  RangeTaskItem,
  SchedulesByDate,
} from '../types/sop';
import { parseIsoDate } from './dates';
import {
  contarCamposCluster,
  isClusterMonthKey,
  resolveClusterForDate,
  type WeekComplianceMetrics,
} from './metrics';

export interface ExcelExportInput {
  anioBase: number;
  currentIsoWeekKey: string;
  fechaDiaActivoIso: string;
  schedulesByDate: SchedulesByDate;
  minutesByDateHour: MinutesByDateHour;
  diaryEntries: DiaryEntry[];
  finanzas: FinanzasData;
  ingresos: IngresoItem[];
  dailyClusters: DailyClusters;
  tasks10d: RangeTaskItem[];
  tasks15d: RangeTaskItem[];
  customRanges: RangeTaskItem[];
  dailyObjectives: DailyObjective[];
  dailyObjectiveMarks: DailyObjectiveMarks;
  metricasCumplimientoSem: WeekComplianceMetrics;
}

/** Exporta un libro Excel (.xlsx) completo de 9 hojas con todos los datos del ciclo. */
export async function exportarExcelCompleto(input: ExcelExportInput): Promise<void> {
  const XLSX = await import('xlsx');
  const {
    anioBase,
    currentIsoWeekKey,
    fechaDiaActivoIso,
    schedulesByDate,
    minutesByDateHour,
    diaryEntries,
    finanzas,
    ingresos,
    dailyClusters,
    tasks10d,
    tasks15d,
    customRanges,
    dailyObjectives,
    dailyObjectiveMarks,
    metricasCumplimientoSem,
  } = input;

  const agenda: Array<Record<string, unknown>> = [];
  Object.keys(schedulesByDate)
    .sort()
    .forEach((iso) => {
      const dayObj = schedulesByDate[iso] || {};
      const dt = parseIsoDate(iso);
      const diaNombre = DIAS[(dt.getDay() + 6) % 7];
      HORAS.forEach((h) => {
        const c = dayObj[h];
        if (c && (c.categoria !== 'Sin Asignar' || c.actividad)) {
          agenda.push({
            Fecha: iso,
            Dia: diaNombre,
            Hora: `${String(h).padStart(2, '0')}:00`,
            Categoria: c.categoria,
            Actividad: c.actividad,
            Descripcion: c.descripcion,
            Estado: c.estado,
            Tipo: c.tipoAsignacion,
          });
        }
      });
    });

  const minutos: Array<Record<string, unknown>> = [];
  Object.keys(minutesByDateHour)
    .sort()
    .forEach((k) => {
      Object.values(minutesByDateHour[k]).forEach((mm) => {
        minutos.push({
          Clave: k,
          Minuto: mm.minute,
          Categoria: mm.categoria,
          Actividad: mm.actividad,
          Estado: mm.estado,
        });
      });
    });

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(agenda.length ? agenda : [{ Estado: 'Sin registros aún' }]),
    'Agenda'
  );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(minutos.length ? minutos : [{ Estado: 'Sin minutos registrados' }]),
    'Minutos'
  );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      diaryEntries.length
        ? diaryEntries.map((n) => ({
            ID: n.id,
            Fecha: n.fecha,
            Diario: n.diarioTipo,
            Proyecto: n.proyecto,
            Canon: n.canon,
            Texto: n.texto,
          }))
        : [{ Estado: 'Sin notas en el diario' }]
    ),
    'Diario'
  );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet([
      {
        ...finanzas,
        BalanceNeto: (Number(finanzas.totalGanancia) || 0) - (Number(finanzas.totalDeuda) || 0),
      },
    ]),
    'Finanzas'
  );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      ingresos.length
        ? ingresos.map((i) => ({
            Fecha: i.fecha,
            Anio: i.anio,
            Mes: MESES[i.mes] || i.mes,
            Concepto: i.concepto,
            Monto: i.monto,
          }))
        : [{ Estado: 'Sin ingresos registrados' }]
    ),
    'Ingresos'
  );

  const clusterRows = Object.keys(dailyClusters)
    .sort()
    .map((clave) => {
      const esMensual = isClusterMonthKey(clave);
      const c = esMensual ? dailyClusters[clave] || {} : resolveClusterForDate(dailyClusters, clave);
      const st = contarCamposCluster(c);
      return {
        Alcance: esMensual ? 'Mensual' : 'Diario',
        Fecha: clave,
        Tema_del_Dia: esMensual ? '' : c.tema || '',
        Logro_del_Dia: esMensual ? '' : c.logro || '',
        Pildoras_Info: c.pildoras || '',
        Podcast: c.podcast || '',
        Audiolibro: c.audiolibro || '',
        Libro: c.libro || '',
        Cursos: c.cursos || '',
        Documental: c.documental || '',
        Teoria: c.teoria || '',
        Completado: esMensual
          ? `${st.monthlyLlenos}/7`
          : `Día ${st.dailyLlenos}/2 · Mes ${st.monthlyLlenos}/7`,
      };
    });
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      clusterRows.length ? clusterRows : [{ Fecha: fechaDiaActivoIso, Estado: 'Sin registros aún' }]
    ),
    'Cluster_Habilidad'
  );

  const rangosRows = [
    ...tasks10d.map((t) => ({
      Tipo: '10 Días',
      Dias: 10,
      Clasificacion: t.clasificacion,
      Titulo: t.titulo,
      Canon: t.canon,
      Inicio: t.fechaInicio || '',
      Fin: t.fechaFin || '',
      Hecha: t.hecha ? 'Sí' : 'No',
    })),
    ...tasks15d.map((t) => ({
      Tipo: '15 Días',
      Dias: 15,
      Clasificacion: t.clasificacion,
      Titulo: t.titulo,
      Canon: t.canon,
      Inicio: t.fechaInicio || '',
      Fin: t.fechaFin || '',
      Hecha: t.hecha ? 'Sí' : 'No',
    })),
    ...customRanges.map((t) => ({
      Tipo: `${t.diasRango} Días`,
      Dias: t.diasRango,
      Clasificacion: t.clasificacion,
      Titulo: t.titulo,
      Canon: t.canon,
      Inicio: t.fechaInicio || '',
      Fin: t.fechaFin || '',
      Hecha: t.hecha ? 'Sí' : 'No',
    })),
  ];
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(rangosRows.length ? rangosRows : [{ Estado: 'Sin rangos registrados aún' }]),
    'Rangos_Tiempo'
  );

  const filasMarcas: Array<Record<string, unknown>> = [];
  Object.keys(dailyObjectiveMarks)
    .sort()
    .forEach((fch) =>
      Object.keys(dailyObjectiveMarks[fch] || {}).forEach((id) => {
        if (!dailyObjectiveMarks[fch][id]) return;
        const o = dailyObjectives.find((x) => x.id === id);
        filasMarcas.push({
          Fecha: fch,
          Objetivo_ID: id,
          Objetivo: o ? o.nombre : id,
          Tipo: o ? o.tipo : 'Objetivo',
          Estado: 'X',
        });
      })
    );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(filasMarcas.length ? filasMarcas : [{ Estado: 'Sin marcas aún' }]),
    'Matriz_Cumplimiento'
  );

  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      DIAS.map((d) => {
        const m = metricasCumplimientoSem.porDia[d];
        return {
          Semana_ISO: currentIsoWeekKey,
          Dia: d,
          Fecha: m.isoDate,
          Horas_Asignadas: m.horasAsignadas,
          Horas_Cumplidas_X: m.horasCumplidas,
          Pct_24h: m.pct24h,
          Objetivos_X: m.objCumplidos,
          Pct_Objetivos: m.pctObjetivos,
          Pct_Combinado: m.pctCombinado,
        };
      })
    ),
    'Cumplimiento_Semanal'
  );

  XLSX.writeFile(wb, `sop_v6_ciclo_${anioBase}.xlsx`);
}
