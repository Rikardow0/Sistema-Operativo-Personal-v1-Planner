import { useState } from 'react';
import { BTN, CANONES_PRECONFIGURADOS, DIAS, HORAS, INP } from '../constants/catalogs';
import type {
  Categoria,
  CeldaHora,
  CHRItem,
  DailyObjective,
  DailyObjectiveMarks,
  DiaNombre,
  FechaDiaInfo,
  ModoBase24h,
} from '../types/sop';
import {
  colorPct,
  verificarCumplimientoObjetivoEnFecha,
  type WeekComplianceMetrics,
} from '../utils/metrics';
import { ComplianceLineChart } from './ChartsPanel';

interface DualBoardViewProps {
  metrics: WeekComplianceMetrics;
  modoBase24h: ModoBase24h;
  onToggleModoBase24h: () => void;
  currentSchedule: Record<DiaNombre, Record<number, CeldaHora>>;
  fechasSemanaActiva: Record<DiaNombre, FechaDiaInfo>;
  categorias: Record<string, Categoria>;
  dailyObjectives: DailyObjective[];
  dailyObjectiveMarks: DailyObjectiveMarks;
  catalogoCHR: CHRItem[];
  onToggleCumplimientoHora: (dia: DiaNombre, hora: number) => void;
  onMarcarDiaCompleto: (dia: DiaNombre) => void;
  onToggleObjetivoFranklin: (obj: DailyObjective, iso: string) => void;
  onToggleActivoObjetivo: (id: string, activo: boolean) => void;
  onAgregarObjetivo: (titulo: string) => void;
}

export function DualBoardView({
  metrics,
  modoBase24h,
  onToggleModoBase24h,
  currentSchedule,
  fechasSemanaActiva,
  categorias,
  dailyObjectives,
  dailyObjectiveMarks,
  catalogoCHR,
  onToggleCumplimientoHora,
  onMarcarDiaCompleto,
  onToggleObjetivoFranklin,
  onToggleActivoObjetivo,
  onAgregarObjetivo,
}: DualBoardViewProps) {
  const [nuevoTitulo, setNuevoTitulo] = useState('');
  const activos = dailyObjectives.filter((o) => o.activo !== false);
  const inactivos = dailyObjectives.filter((o) => o.activo === false);

  const renderPct = (p: number) => (
    <span className="font-mono-num font-bold text-xs" style={{ color: colorPct(p) }}>
      {p}%
    </span>
  );

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          ['Horario 24h', metrics.pct24hSemana],
          ['Objetivos (X)', metrics.pctObjetivosSemana],
          ['Índice S.O.P. 50/50', metrics.pctGlobalSemana],
        ].map(([titulo, pct]) => (
          <div key={String(titulo)} className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-center">
            <div className="text-xs font-medium text-slate-500">{titulo}</div>
            <div className="text-2xl font-bold font-mono-num mt-0.5" style={{ color: colorPct(Number(pct)) }}>
              {pct}%
            </div>
          </div>
        ))}
        <button
          type="button"
          onClick={onToggleModoBase24h}
          className="bg-white hover:bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
        >
          Base de cálculo: {modoBase24h === '24h' ? '24h / 168h fijas' : 'Solo horas asignadas'}
          <span className="block text-[11px] text-indigo-600 mt-0.5">Cambiar base</span>
        </button>
      </div>

      <div
        className={`rounded-xl px-3.5 py-2.5 text-xs font-semibold border ${
          metrics.enZonaOptima80
            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
            : 'bg-amber-50 text-amber-800 border-amber-200'
        }`}
      >
        {metrics.enZonaOptima80
          ? 'Zona Óptima alcanzada (≥ 80% del Índice S.O.P.)'
          : 'Meta de la semana: alcanzar al menos 80% en el Índice S.O.P.'}
      </div>

      <div>
        <h3 className="text-xs font-bold text-slate-700 mb-2">
          Tablero 1 · Matriz de Cumplimiento de las 24 Horas
        </h3>
        <div className="overflow-x-auto rounded-xl border border-slate-200 max-h-[520px] overflow-y-auto">
          <table className="w-full min-w-[540px] text-center franklin-table text-xs">
            <thead className="sticky top-0 z-10">
              <tr className="bg-slate-100 text-slate-700">
                <th className="p-2 font-bold">Hora</th>
                {DIAS.map((d) => (
                  <th key={d} className="p-2 font-bold">
                    {d.slice(0, 3)} {fechasSemanaActiva[d].diaNumero}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {HORAS.map((h) => (
                <tr key={h}>
                  <td className="p-1.5 font-mono-num font-bold bg-slate-50 text-slate-600">
                    {String(h).padStart(2, '0')}
                  </td>
                  {DIAS.map((d) => {
                    const c = currentSchedule[d][h];
                    const ok = c.estado === 'Cumplido';
                    const asg =
                      (c.categoria && c.categoria !== 'Sin Asignar') ||
                      (c.actividad && c.actividad.trim() !== '');
                    const cat = categorias[c.categoria] || CANONES_PRECONFIGURADOS['Sin Asignar'];
                    return (
                      <td key={d} className="p-1">
                        <button
                          type="button"
                          aria-label={`${d} ${String(h).padStart(2, '0')}:00 ${c.actividad || 'Bloque libre'} — ${ok ? 'Cumplida' : 'Pendiente'}`}
                          aria-pressed={ok}
                          onClick={() => onToggleCumplimientoHora(d, h)}
                          className="franklin-mark-btn w-full cursor-pointer"
                          style={{
                            backgroundColor: ok ? '#10b981' : asg ? `${cat.color}20` : '#f8fafc',
                            color: ok ? '#ffffff' : cat.color,
                          }}
                        >
                          {ok ? 'X' : asg ? cat.emoji : ''}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
              <tr className="bg-slate-100 font-bold">
                <td className="p-2">% 24h</td>
                {DIAS.map((d) => (
                  <td key={d} className="p-2">
                    {renderPct(metrics.porDia[d].pct24h)}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap gap-1.5 mt-2">
          {DIAS.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => onMarcarDiaCompleto(d)}
              className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 cursor-pointer"
            >
              Marcar {d.slice(0, 3)}
            </button>
          ))}
        </div>
      </div>

      <div>
        <h3 className="text-xs font-bold text-slate-700 mb-2">
          Tablero 2 · Matriz de Objetivos Diarios (estilo Franklin)
        </h3>
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full min-w-[580px] text-center franklin-table text-xs">
            <thead>
              <tr className="bg-slate-100 text-slate-700">
                <th className="p-2.5 text-left font-bold">Objetivo</th>
                {DIAS.map((d) => (
                  <th key={d} className="p-2 font-bold">
                    {d.slice(0, 3)} {fechasSemanaActiva[d].diaNumero}
                  </th>
                ))}
                <th className="p-2 font-bold">Sem</th>
              </tr>
            </thead>
            <tbody>
              {activos.map((o) => (
                <tr key={o.id}>
                  <td className="p-2 text-left font-semibold text-slate-800 max-w-[230px]">
                    <span className="block truncate" title={o.nombre}>
                      {o.nombre}
                    </span>
                    <div className="flex items-center gap-2 text-[11px] text-slate-500 mt-0.5">
                      <span>{o.tipo}</span>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={() => onToggleActivoObjetivo(o.id, false)}
                        className="text-rose-600 hover:underline font-semibold cursor-pointer"
                      >
                        Ocultar
                      </button>
                    </div>
                  </td>
                  {DIAS.map((d) => {
                    const iso = fechasSemanaActiva[d].isoDate;
                    const ok = verificarCumplimientoObjetivoEnFecha(
                      o,
                      iso,
                      dailyObjectiveMarks,
                      catalogoCHR
                    );
                    return (
                      <td key={d} className="p-1">
                        <button
                          type="button"
                          aria-label={`${o.nombre} el ${d}: ${ok ? 'Cumplido' : 'Pendiente'}`}
                          aria-pressed={ok}
                          onClick={() => onToggleObjetivoFranklin(o, iso)}
                          className={`franklin-mark-btn cursor-pointer ${
                            ok
                              ? 'bg-emerald-500 text-white'
                              : 'bg-slate-100 text-slate-400 hover:bg-emerald-100'
                          }`}
                        >
                          {ok ? 'X' : ''}
                        </button>
                      </td>
                    );
                  })}
                  <td className="p-2 font-mono-num font-bold text-slate-700">
                    {metrics.porObjetivo[o.id]?.hechos || 0}/{metrics.porObjetivo[o.id]?.meta || 7}
                  </td>
                </tr>
              ))}
              <tr className="bg-slate-100 font-bold">
                <td className="p-2 text-left">% Objetivos</td>
                {DIAS.map((d) => (
                  <td key={d} className="p-2">
                    {renderPct(metrics.porDia[d].pctObjetivos)}
                  </td>
                ))}
                <td className="p-2">{renderPct(metrics.pctObjetivosSemana)}</td>
              </tr>
              <tr className="bg-slate-50 font-bold">
                <td className="p-2 text-left">Índice S.O.P.</td>
                {DIAS.map((d) => (
                  <td key={d} className="p-2">
                    {renderPct(metrics.porDia[d].pctCombinado)}
                  </td>
                ))}
                <td className="p-2">{renderPct(metrics.pctGlobalSemana)}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!nuevoTitulo.trim()) return;
            onAgregarObjetivo(nuevoTitulo.trim());
            setNuevoTitulo('');
          }}
          className="flex flex-wrap gap-2 mt-3 items-center"
        >
          <input
            aria-label="Nuevo objetivo diario"
            className={`${INP} max-w-[260px]`}
            placeholder="Nuevo objetivo diario…"
            value={nuevoTitulo}
            onChange={(e) => setNuevoTitulo(e.target.value)}
          />
          <button type="submit" className={BTN}>
            Agregar objetivo
          </button>
          {inactivos.map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => onToggleActivoObjetivo(o.id, true)}
              className="text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
            >
              Restaurar: {o.nombre}
            </button>
          ))}
        </form>
      </div>

      <ComplianceLineChart metrics={metrics} />
    </div>
  );
}
