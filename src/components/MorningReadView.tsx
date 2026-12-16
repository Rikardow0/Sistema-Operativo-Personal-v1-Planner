import { Check, Trophy } from 'lucide-react';
import { CANONES_PRECONFIGURADOS } from '../constants/catalogs';
import type {
  ActiveRangeInfo,
  BloqueDia,
  Categoria,
  CeldaHora,
  CHRItem,
  DailyClusterEntry,
  DailyObjective,
  DailyObjectiveMarks,
  DiaNombre,
  FechaDiaInfo,
} from '../types/sop';
import { verificarCumplimientoObjetivoEnFecha, type DayComplianceMetric } from '../utils/metrics';

interface MorningReadViewProps {
  fechaDiaActivo: FechaDiaInfo;
  selectedDia: DiaNombre;
  enfoqueVigente: [string, string] | null;
  clusterHoy: DailyClusterEntry;
  rangosDiaActivo: ActiveRangeInfo[];
  bloquesDia: BloqueDia[];
  activeBlockObj: BloqueDia;
  horasDelBloqueActivo: number[];
  onSelectBlock: (id: string) => void;
  currentScheduleDay: Record<number, CeldaHora>;
  categorias: Record<string, Categoria>;
  dailyObjectives: DailyObjective[];
  dailyObjectiveMarks: DailyObjectiveMarks;
  catalogoCHR: CHRItem[];
  dayMetrics: DayComplianceMetric | undefined;
  onToggleCumplimientoHora: (dia: DiaNombre, hora: number) => void;
  onToggleObjetivoFranklin: (obj: DailyObjective, iso: string) => void;
  onToggleLogroConseguido: (isoDate: string) => void;
}

export function MorningReadView({
  fechaDiaActivo,
  selectedDia,
  enfoqueVigente,
  clusterHoy,
  rangosDiaActivo,
  bloquesDia,
  activeBlockObj,
  horasDelBloqueActivo,
  onSelectBlock,
  currentScheduleDay,
  categorias,
  dailyObjectives,
  dailyObjectiveMarks,
  catalogoCHR,
  dayMetrics,
  onToggleCumplimientoHora,
  onToggleObjetivoFranklin,
  onToggleLogroConseguido,
}: MorningReadViewProps) {
  const iso = fechaDiaActivo.isoDate;
  const objs = dailyObjectives.filter((o) => o.activo !== false);
  const logroConseguido = Boolean(clusterHoy.logroConseguido);

  return (
    <section
      aria-label="Vista de lectura matutina"
      className="rounded-2xl bg-slate-900 text-white p-5 space-y-5 animate-fade-in border border-slate-800"
    >
      <div className="space-y-1.5">
        <p className="text-xs font-semibold text-cyan-300">
          Brújula del Día · {fechaDiaActivo.etiquetaCompleta}
        </p>
        <p data-spy-sensitive="true" className="text-sm font-bold text-white">
          Enfoque{enfoqueVigente ? ` (${enfoqueVigente[0]})` : ''}:{' '}
          {enfoqueVigente ? enfoqueVigente[1] : 'sin definir'}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <p data-spy-sensitive="true" className="text-xs text-slate-300">
            Tema: {clusterHoy.tema || 'sin definir'} · Logro: {clusterHoy.logro || 'sin definir'}
          </p>
          <button
            type="button"
            aria-pressed={logroConseguido}
            aria-label={
              logroConseguido
                ? 'Desmarcar logro del día conseguido'
                : 'Marcar logro del día como conseguido'
            }
            onClick={() => onToggleLogroConseguido(iso)}
            className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 border transition-colors cursor-pointer ${
              logroConseguido
                ? 'bg-emerald-600 text-white border-emerald-500'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
            }`}
          >
            {logroConseguido ? (
              <Check className="w-3 h-3" aria-hidden="true" />
            ) : (
              <Trophy className="w-3 h-3 text-amber-400" aria-hidden="true" />
            )}
            <span>{logroConseguido ? 'Logro conseguido' : 'Marcar logro'}</span>
          </button>
        </div>
        {rangosDiaActivo.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1 text-xs">
            {rangosDiaActivo.map((r) => (
              <span
                key={r.id}
                data-spy-sensitive="true"
                className="font-semibold px-2.5 py-0.5 rounded-md text-white"
                style={{ backgroundColor: r.color }}
              >
                {r.etiquetaConteo} · {r.titulo}
              </span>
            ))}
          </div>
        )}
      </div>

      <div>
        <div className="flex flex-wrap gap-1.5 mb-3">
          {bloquesDia.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => onSelectBlock(b.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                activeBlockObj.id === b.id
                  ? 'bg-cyan-500 text-slate-950'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {b.nombre}{' '}
              <span className="font-mono-num">
                {String(b.horaInicio).padStart(2, '0')}–{String(b.horaFin).padStart(2, '0')}
              </span>
            </button>
          ))}
        </div>

        <div className="space-y-2">
          {horasDelBloqueActivo.map((h) => {
            const c = currentScheduleDay[h];
            const ok = c.estado === 'Cumplido';
            const cat = categorias[c.categoria] || CANONES_PRECONFIGURADOS['Sin Asignar'];
            return (
              <button
                key={h}
                type="button"
                aria-pressed={ok}
                onClick={() => onToggleCumplimientoHora(selectedDia, h)}
                className={`w-full flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                  ok ? 'bg-emerald-600' : 'bg-slate-800 hover:bg-slate-700'
                }`}
              >
                <span
                  className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold text-sm shrink-0 ${
                    ok ? 'bg-white text-emerald-700' : 'bg-slate-700 text-slate-400'
                  }`}
                >
                  {ok ? 'X' : ''}
                </span>
                <span className="font-mono-num font-bold text-sm w-12 shrink-0">
                  {String(h).padStart(2, '0')}:00
                </span>
                <span data-spy-sensitive="true" className="text-sm font-semibold truncate">
                  {cat.emoji} {c.actividad || 'Bloque libre'}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <h3 className="text-xs font-bold text-cyan-300 mb-2">
          Objetivos de hoy ({dayMetrics ? dayMetrics.objCumplidos : 0}/{objs.length})
        </h3>
        <div className="grid sm:grid-cols-2 gap-2">
          {objs.map((o) => {
            const ok = verificarCumplimientoObjetivoEnFecha(o, iso, dailyObjectiveMarks, catalogoCHR);
            return (
              <button
                key={o.id}
                type="button"
                aria-pressed={ok}
                onClick={() => onToggleObjetivoFranklin(o, iso)}
                className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold transition-colors cursor-pointer ${
                  ok ? 'bg-emerald-600' : 'bg-slate-800 hover:bg-slate-700'
                }`}
              >
                <span
                  className={`w-7 h-7 rounded-lg flex items-center justify-center font-bold shrink-0 ${
                    ok ? 'bg-white text-emerald-700' : 'bg-slate-700 text-slate-400'
                  }`}
                >
                  {ok ? 'X' : ''}
                </span>
                <span data-spy-sensitive="true" className="truncate">{o.nombre}</span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
