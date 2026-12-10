import { useState } from 'react';
import { ArrowLeft, Copy, MapPin, Target } from 'lucide-react';
import { ALCANCES, BTN, CARD, DIAS, HORAS, INP, MESES, PRIORIDADES } from '../constants/catalogs';
import type {
  AlcanceFijo,
  Categoria,
  CeldaHora,
  CHRItem,
  DiaNombre,
  FechaDiaInfo,
  MinutesByDateHour,
  Prioridad,
  TipoAsignacion,
} from '../types/sop';
import { generarHorasDeBloque, obtenerMinutoDeHora } from '../utils/dates';
import {
  MAX_MINUTE_COLORS,
  findMinutesAtCapacity,
  formatMinuteList,
  normalizeMinuteRange,
  resolveCategoryColor,
  resolveMinuteTileVisual,
} from '../utils/minuteBlocks';

interface HourCommandCenterProps {
  selectedPeriodoLabel: string;
  selectedYear: string;
  selectedMonthIdx: number;
  selectedWeekNum: number;
  selectedDia: DiaNombre;
  selectedHora: number;
  fechaDiaActivo: FechaDiaInfo;
  enfoqueVigente: [string, string] | null;
  enfoqueDiaValor: string;
  onChangeEnfoqueDia: (val: string) => void;
  currentHourData: CeldaHora;
  categorias: Record<string, Categoria>;
  catalogoCHR: CHRItem[];
  minutesByDateHour: MinutesByDateHour;
  diasReplica: DiaNombre[];
  onChangeDiasReplica: (dias: DiaNombre[]) => void;
  onBack: () => void;
  onUpdateHour: (patch: Partial<CeldaHora>) => void;
  onPropagateFixed: () => void;
  onCloneHour: (horasTarget: number[], diasTarget: DiaNombre[]) => void;
  onAddMinuteSubBlock: (
    desde: number,
    hasta: number,
    titulo: string,
    desc: string,
    categoria: string
  ) => boolean | void;
  onRemoveMinuteSubBlock: (idx: number) => void;
}

export function HourCommandCenter({
  selectedPeriodoLabel,
  selectedYear,
  selectedMonthIdx,
  selectedWeekNum,
  selectedDia,
  selectedHora,
  fechaDiaActivo,
  enfoqueVigente,
  enfoqueDiaValor,
  onChangeEnfoqueDia,
  currentHourData,
  categorias,
  catalogoCHR,
  minutesByDateHour,
  diasReplica,
  onChangeDiasReplica,
  onBack,
  onUpdateHour,
  onPropagateFixed,
  onCloneHour,
  onAddMinuteSubBlock,
  onRemoveMinuteSubBlock,
}: HourCommandCenterProps) {
  const [subMinDesde, setSubMinDesde] = useState(0);
  const [subMinHasta, setSubMinHasta] = useState(14);
  const [subMinTitulo, setSubMinTitulo] = useState('');
  const [subMinDesc, setSubMinDesc] = useState('');
  const [subMinCat, setSubMinCat] = useState('⚡ Productividad');
  const [nuevaSeleccionTexto, setNuevaSeleccionTexto] = useState('');

  const [clonModo, setClonModo] = useState<'rango' | 'multiple'>('rango');
  const [clonDesde, setClonDesde] = useState(7);
  const [clonHasta, setClonHasta] = useState(11);
  const [clonHorasSel, setClonHorasSel] = useState<number[]>([]);
  const [clonDiasSel, setClonDiasSel] = useState<DiaNombre[]>([]);

  const hh = String(selectedHora).padStart(2, '0');
  const minKeyActual = `${fechaDiaActivo.isoDate}-${selectedHora}`;
  const safeSubMinCat = categorias[subMinCat]
    ? subMinCat
    : Object.keys(categorias)[0] || 'Sin Asignar';
  const activeMinuteRange = normalizeMinuteRange(subMinDesde, subMinHasta);
  const saturatedMinutesInRange = findMinutesAtCapacity(
    currentHourData.subBloquesMinutos,
    activeMinuteRange.desde,
    activeMinuteRange.hasta,
    MAX_MINUTE_COLORS
  );

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="Volver a la agenda"
          className="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 text-slate-700 dark:text-slate-200" aria-hidden="true" />
        </button>
        <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
          Centro de Comando · <span className="font-mono-num">{hh}:00</span>
        </h2>
      </div>

      <div className="bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-900/70 rounded-2xl p-3.5 text-xs text-indigo-950 dark:text-indigo-100 space-y-1.5">
        <div className="font-semibold flex items-center gap-1.5">
          <MapPin className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" aria-hidden="true" />
          <span>
            {selectedPeriodoLabel} › Año {selectedYear} › {MESES[selectedMonthIdx]} › Sem{' '}
            {selectedWeekNum} › {fechaDiaActivo.etiquetaCompleta} › {hh}:00–{hh}:59
          </span>
        </div>
        <div className="text-indigo-700 dark:text-indigo-300">
          {currentHourData.tipoAsignacion === 'Fija'
            ? `Bloque Fijo · alcance: ${currentHourData.alcanceFijo}`
            : 'Bloque Variable · solo esta fecha'} · {currentHourData.categoria}
        </div>
        <div className="text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
          <Target className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" aria-hidden="true" />
          <span data-spy-sensitive="true">
            Enfoque{enfoqueVigente ? ` (${enfoqueVigente[0]})` : ''}:{' '}
            {enfoqueVigente ? enfoqueVigente[1] : 'sin definir'}
          </span>
        </div>
        <textarea
          aria-label="Enfoque del día"
          className={`${INP} mt-1`}
          rows={2}
          placeholder="Enfoque del día"
          value={enfoqueDiaValor}
          onChange={(e) => onChangeEnfoqueDia(e.target.value)}
        />
      </div>

      <button
        type="button"
        aria-pressed={currentHourData.estado === 'Cumplido'}
        onClick={() =>
          onUpdateHour({
            estado: currentHourData.estado === 'Cumplido' ? 'Pendiente' : 'Cumplido',
          })
        }
        className={`w-full py-2.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
          currentHourData.estado === 'Cumplido'
            ? 'bg-emerald-600 border-emerald-700 text-white'
            : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
        }`}
      >
        {currentHourData.estado === 'Cumplido'
          ? 'Hora cumplida (X) · clic para reiniciar'
          : 'Marcar esta hora como cumplida (X)'}
      </button>

      <div className={`${CARD} space-y-3`}>
        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
          Canon / Categoría
          <select
            className={`${INP} mt-1`}
            value={currentHourData.categoria}
            onChange={(e) => onUpdateHour({ categoria: e.target.value })}
          >
            {Object.keys(categorias).map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </label>
        <input
          aria-label="Actividad"
          className={INP}
          placeholder="Actividad principal de esta hora"
          value={currentHourData.actividad}
          onChange={(e) => onUpdateHour({ actividad: e.target.value })}
        />
        <textarea
          aria-label="Descripción"
          className={INP}
          rows={2}
          placeholder="Descripción o detalles operativos"
          value={currentHourData.descripcion}
          onChange={(e) => onUpdateHour({ descripcion: e.target.value })}
        />
        <div className="grid grid-cols-2 gap-2">
          <select
            aria-label="Prioridad"
            className={INP}
            value={currentHourData.prioridad}
            onChange={(e) => onUpdateHour({ prioridad: e.target.value as Prioridad })}
          >
            {PRIORIDADES.map((p) => (
              <option key={p} value={p}>
                Prioridad {p}
              </option>
            ))}
          </select>
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-2 px-1">
            <input
              type="checkbox"
              checked={!!currentHourData.aceptaTareas}
              onChange={(e) => onUpdateHour({ aceptaTareas: e.target.checked })}
            />
            Acepta tareas del Bot
          </label>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <select
            aria-label="Tipo de asignación"
            className={INP}
            value={currentHourData.tipoAsignacion}
            onChange={(e) => onUpdateHour({ tipoAsignacion: e.target.value as TipoAsignacion })}
          >
            <option value="Variable">Variable</option>
            <option value="Fija">Fija</option>
          </select>
          <select
            aria-label="Alcance fijo"
            className={INP}
            value={currentHourData.alcanceFijo}
            disabled={currentHourData.tipoAsignacion !== 'Fija'}
            onChange={(e) => onUpdateHour({ alcanceFijo: e.target.value as AlcanceFijo })}
          >
            {ALCANCES.map((a) => (
              <option key={a} value={a}>
                Alcance: {a}
              </option>
            ))}
          </select>
        </div>

        {currentHourData.tipoAsignacion === 'Fija' && (
          <div className="space-y-2 pt-1">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Repetir en estos días (vacío = según alcance):
            </div>
            <div className="flex gap-1">
              {DIAS.map((d, i) => {
                const on = diasReplica.includes(d);
                return (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={on}
                    aria-label={`Replicar en ${d}`}
                    onClick={() =>
                      onChangeDiasReplica(
                        on ? diasReplica.filter((x) => x !== d) : [...diasReplica, d]
                      )
                    }
                    className={`flex-1 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                      on
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {['L', 'M', 'X', 'J', 'V', 'S', 'D'][i]}
                  </button>
                );
              })}
            </div>
            <button type="button" className={BTN} onClick={onPropagateFixed}>
              Replicar desde {fechaDiaActivo.soloFecha} hasta fin de {currentHourData.alcanceFijo}
            </button>
          </div>
        )}
      </div>

      <div className={`${CARD} space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
            <Copy className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
            Clonar configuración de las {hh}:00 a otras horas
          </span>
          <div className="flex gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-lg text-xs font-semibold">
            <button
              type="button"
              onClick={() => setClonModo('rango')}
              className={`px-2.5 py-1 rounded cursor-pointer ${
                clonModo === 'rango'
                  ? 'bg-white dark:bg-slate-900 shadow-sm text-indigo-700 dark:text-indigo-300'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Por rango
            </button>
            <button
              type="button"
              onClick={() => setClonModo('multiple')}
              className={`px-2.5 py-1 rounded cursor-pointer ${
                clonModo === 'multiple'
                  ? 'bg-white dark:bg-slate-900 shadow-sm text-indigo-700 dark:text-indigo-300'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Específicas
            </button>
          </div>
        </div>

        {clonModo === 'rango' ? (
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Desde hora
              <select
                className={`${INP} mt-1`}
                value={clonDesde}
                onChange={(e) => setClonDesde(Number(e.target.value))}
              >
                {HORAS.map((h) => (
                  <option key={h} value={h}>
                    {String(h).padStart(2, '0')}:00
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Hasta hora
              <select
                className={`${INP} mt-1`}
                value={clonHasta}
                onChange={(e) => setClonHasta(Number(e.target.value))}
              >
                {HORAS.map((h) => (
                  <option key={h} value={h}>
                    {String(h).padStart(2, '0')}:00
                  </option>
                ))}
              </select>
            </label>
          </div>
        ) : (
          <div className="grid grid-cols-8 gap-1">
            {HORAS.map((h) => {
              const sel = clonHorasSel.includes(h);
              return (
                <button
                  key={h}
                  type="button"
                  aria-pressed={sel}
                  onClick={() =>
                    setClonHorasSel(sel ? clonHorasSel.filter((x) => x !== h) : [...clonHorasSel, h])
                  }
                  className={`py-1 rounded text-[11px] font-mono-num font-semibold border cursor-pointer ${
                    sel
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {String(h).padStart(2, '0')}h
                </button>
              );
            })}
          </div>
        )}

        <div>
          <div className="text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
            Días destino (vacío = solo {selectedDia}):
          </div>
          <div className="flex gap-1">
            {DIAS.map((d, i) => {
              const on = clonDiasSel.includes(d);
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  aria-label={`Clonar en ${d}`}
                  onClick={() =>
                    setClonDiasSel(on ? clonDiasSel.filter((x) => x !== d) : [...clonDiasSel, d])
                  }
                  className={`flex-1 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    on
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {['L', 'M', 'X', 'J', 'V', 'S', 'D'][i]}
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          className={`${BTN} w-full`}
          onClick={() => {
            const horasTarget =
              clonModo === 'rango' ? generarHorasDeBloque(clonDesde, clonHasta) : clonHorasSel;
            const diasTarget = clonDiasSel.length > 0 ? clonDiasSel : [selectedDia];
            onCloneHour(horasTarget, diasTarget);
          }}
        >
          Copiar asignación de {hh}:00 a las horas seleccionadas
        </button>
      </div>

      <div className={`${CARD} space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-700 dark:text-slate-200">Agrupaciones de 60 Minutos</span>
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Máx. {MAX_MINUTE_COLORS} colores/min
            </span>
          </div>
          <span className="font-mono-num text-indigo-600 dark:text-indigo-400 font-semibold">
            :{String(activeMinuteRange.desde).padStart(2, '0')} – :
            {String(activeMinuteRange.hasta).padStart(2, '0')}
          </span>
        </div>

        <div className="grid grid-cols-10 sm:grid-cols-12 gap-1">
          {Array.from({ length: 60 }, (_, i) => {
            const m = obtenerMinutoDeHora(minutesByDateHour, minKeyActual, i);
            const visual = resolveMinuteTileVisual({
              minute: i,
              subBloques: currentHourData.subBloquesMinutos,
              fallbackCell: m,
              categorias,
              maxColors: MAX_MINUTE_COLORS,
            });
            const inRange = i >= activeMinuteRange.desde && i <= activeMinuteRange.hasta;
            return (
              <button
                key={i}
                type="button"
                title={visual.tooltip}
                aria-label={visual.tooltip}
                data-minute={i}
                data-minute-colors={visual.colors.length}
                onClick={() => {
                  setSubMinDesde(i);
                  setSubMinHasta(Math.min(59, i + 14));
                }}
                className={`h-6 rounded text-[10px] font-mono-num font-bold transition-transform cursor-pointer ${
                  inRange ? 'ring-2 ring-indigo-600 dark:ring-indigo-400 scale-105 z-10' : ''
                } ${
                  visual.colors.length === 0
                    ? 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    : 'text-white [text-shadow:0_1px_2px_rgba(15,23,42,0.9),0_0_4px_rgba(15,23,42,0.55)]'
                }`}
                style={
                  visual.colors.length > 0
                    ? {
                        background: visual.background,
                      }
                    : undefined
                }
              >
                {i}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <input
            type="number"
            aria-label="Minuto inicio"
            min={0}
            max={59}
            className={INP}
            value={subMinDesde}
            onChange={(e) => {
              const v = Math.trunc(Number(e.target.value));
              setSubMinDesde(Number.isFinite(v) ? Math.max(0, Math.min(59, v)) : 0);
            }}
          />
          <input
            type="number"
            aria-label="Minuto fin"
            min={0}
            max={59}
            className={INP}
            value={subMinHasta}
            onChange={(e) => {
              const v = Math.trunc(Number(e.target.value));
              setSubMinHasta(Number.isFinite(v) ? Math.max(0, Math.min(59, v)) : 0);
            }}
          />
          <input
            aria-label="Título del sub-bloque"
            className={`${INP} col-span-2`}
            placeholder="Título del sub-bloque de minutos..."
            value={subMinTitulo}
            onChange={(e) => setSubMinTitulo(e.target.value)}
          />
        </div>
        <div className="flex gap-2">
          <select
            aria-label="Canon del sub-bloque"
            className={INP}
            value={safeSubMinCat}
            onChange={(e) => setSubMinCat(e.target.value)}
          >
            {Object.keys(categorias).map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
          <button
            type="button"
            className={BTN}
            onClick={() => {
              const added = onAddMinuteSubBlock(
                activeMinuteRange.desde,
                activeMinuteRange.hasta,
                subMinTitulo,
                subMinDesc,
                safeSubMinCat
              );
              if (added !== false) {
                setSubMinTitulo('');
                setSubMinDesc('');
              }
            }}
          >
            Añadir sub-bloque
          </button>
        </div>

        {saturatedMinutesInRange.length > 0 && (
          <div className="text-[11px] font-medium text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 rounded-lg px-3 py-1.5">
            Capacidad máxima ({MAX_MINUTE_COLORS}/{MAX_MINUTE_COLORS} colores) alcanzada en{' '}
            <span className="font-mono-num font-bold">
              {formatMinuteList(saturatedMinutesInRange)}
            </span>
            . Ajusta el rango o elimina un sub-bloque existente para agregar otro color.
          </div>
        )}

        {(currentHourData.subBloquesMinutos || []).map((sb, i) => {
          const sbRange = normalizeMinuteRange(sb.desde, sb.hasta);
          const sbColor = resolveCategoryColor(sb.categoria, categorias);
          return (
            <div
              key={`${sbRange.desde}-${sbRange.hasta}-${i}`}
              className="flex justify-between items-center gap-2 text-xs font-semibold bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded-lg px-3 py-1.5"
            >
              <span data-spy-sensitive="true" className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0 border border-slate-900/10"
                  style={{ backgroundColor: sbColor }}
                  title={sb.categoria}
                />
                <span className="font-mono-num truncate">
                  :{String(sbRange.desde).padStart(2, '0')} – :
                  {String(sbRange.hasta).padStart(2, '0')} · {sb.titulo || sb.categoria}
                </span>
              </span>
              <button
                type="button"
                aria-label={`Eliminar sub-bloque ${sb.titulo || sb.categoria}`}
                className="text-rose-600 dark:text-rose-400 font-bold cursor-pointer shrink-0"
                onClick={() => onRemoveMinuteSubBlock(i)}
              >
                ✕
              </button>
            </div>
          );
        })}
      </div>

      <div className={`${CARD} space-y-3`}>
        <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200">
          Hábitos, Costumbres y Micro-objetivos de esta hora
        </h3>
        <div className="flex flex-wrap gap-1.5">
          {catalogoCHR.map((item) => {
            const active = (currentHourData.costumbresActivas || []).includes(item.nombre);
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() =>
                  onUpdateHour({
                    costumbresActivas: active
                      ? currentHourData.costumbresActivas.filter((x) => x !== item.nombre)
                      : [...currentHourData.costumbresActivas, item.nombre],
                  })
                }
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                {active ? '✓ ' : '+ '}
                {item.nombre}
              </button>
            );
          })}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!nuevaSeleccionTexto.trim()) return;
            onUpdateHour({
              seleccionesAcompanantes: [
                ...(currentHourData.seleccionesAcompanantes || []),
                nuevaSeleccionTexto.trim(),
              ],
            });
            setNuevaSeleccionTexto('');
          }}
          className="flex gap-2"
        >
          <input
            aria-label="Añadir micro-objetivo"
            className={INP}
            placeholder="Añadir ítem acompañante o micro-objetivo..."
            value={nuevaSeleccionTexto}
            onChange={(e) => setNuevaSeleccionTexto(e.target.value)}
          />
          <button type="submit" className={BTN}>
            Añadir
          </button>
        </form>

        {(currentHourData.seleccionesAcompanantes || []).length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {currentHourData.seleccionesAcompanantes.map((selTxt, idx) => (
              <span
                key={`${selTxt}-${idx}`}
                data-spy-sensitive="true"
                className="bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/70 text-emerald-900 dark:text-emerald-200 text-xs font-semibold px-2.5 py-1 rounded-lg flex items-center gap-1.5"
              >
                {selTxt}
                <button
                  type="button"
                  aria-label={`Quitar ${selTxt}`}
                  className="text-rose-600 dark:text-rose-400 font-bold cursor-pointer"
                  onClick={() =>
                    onUpdateHour({
                      seleccionesAcompanantes: currentHourData.seleccionesAcompanantes.filter(
                        (_, j) => j !== idx
                      ),
                    })
                  }
                >
                  ✕
                </button>
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
