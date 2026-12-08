import { useEffect, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  ListChecks,
  Paintbrush,
  RotateCcw,
  SlidersHorizontal,
  X,
  Zap,
} from 'lucide-react';
import { BTN, INP, PRIORIDADES } from '../constants/catalogs';
import type { BloqueDia, Categoria, HistorialBloque, Prioridad } from '../types/sop';
import { getDefaultSopTemplateRules, type SopTemplateHourRule } from '../utils/sopTemplate';

type TemplateModalTab = 'plantilla24h' | 'bloques' | 'canones';

interface SopTemplateModalProps {
  selectedWeekNum: number;
  currentIsoWeekKey: string;
  rules: SopTemplateHourRule[];
  categorias: Record<string, Categoria>;
  bloquesDia: BloqueDia[];
  historialBloques: HistorialBloque[];
  pendingTasksCount: number;
  onSaveRules: (nextRules: SopTemplateHourRule[]) => void;
  onApplyTemplate: (nextRules: SopTemplateHourRule[], opts: { onlyEmpty: boolean }) => void;
  onClonePrevWeek: () => void;
  onDistributeTasks: () => void;
  onGuardarBloqueHorario: (id: string, field: 'horaInicio' | 'horaFin', value: number) => void;
  onUpdateCategoria: (key: string, patch: Partial<Categoria>) => void;
  onDeleteCategoria: (key: string) => void;
  onCreateCategoria: (nombre: string, emoji: string, color: string, meta: number) => void;
  onClose: () => void;
}

export function SopTemplateModal({
  selectedWeekNum,
  currentIsoWeekKey,
  rules,
  categorias,
  bloquesDia,
  historialBloques,
  pendingTasksCount,
  onSaveRules,
  onApplyTemplate,
  onClonePrevWeek,
  onDistributeTasks,
  onGuardarBloqueHorario,
  onUpdateCategoria,
  onDeleteCategoria,
  onCreateCategoria,
  onClose,
}: SopTemplateModalProps) {
  const [activeTab, setActiveTab] = useState<TemplateModalTab>('plantilla24h');
  const [draftRules, setDraftRules] = useState<SopTemplateHourRule[]>(() =>
    rules.map((r) => ({ ...r }))
  );
  const [onlyEmptyApply, setOnlyEmptyApply] = useState(false);

  // Nuevo canon inline
  const [cNombre, setCNombre] = useState('');
  const [cEmoji, setCEmoji] = useState('⭐');
  const [cColor, setCColor] = useState('#4f46e5');
  const [cMeta, setCMeta] = useState(5);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const catKeys = Object.keys(categorias);

  const updateHourRule = (hora: number, patch: Partial<SopTemplateHourRule>) => {
    setDraftRules((prev) =>
      prev.map((r) => (r.hora === hora ? { ...r, ...patch } : r))
    );
  };

  const assignedHoursCount = draftRules.filter((r) => r.categoria !== 'Sin Asignar').length;
  const sundayHoursCount = draftRules.filter(
    (r) => r.categoria !== 'Sin Asignar' && r.incluirDomingo
  ).length;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-2.5 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sop-template-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Encabezado */}
        <div className="bg-slate-900 text-white px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 flex items-center justify-center shrink-0">
              <Zap className="w-4 h-4 text-white" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="sop-template-modal-title" className="text-sm font-bold text-white truncate">
                Configuración de Plantilla Base · Semana {selectedWeekNum} ({currentIsoWeekKey})
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                Edita tu horario base 24h, franjas del día y cánones en un solo lugar
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Cerrar configuración de plantilla"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Navegación interna de 3 pestañas (trae Bloques y Cánones directamente aquí) */}
        <div className="bg-slate-50 border-b border-slate-200 px-4 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div
            role="tablist"
            aria-label="Secciones de configuración de plantilla"
            className="flex items-center gap-1 bg-slate-200/70 p-1 rounded-xl"
          >
            {(
              [
                ['plantilla24h', 'Plantilla 24h', Clock],
                ['bloques', 'Bloques del Día', SlidersHorizontal],
                ['canones', 'Cánones y Metas', Paintbrush],
              ] as Array<[TemplateModalTab, string, typeof Clock]>
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={activeTab === id}
                onClick={() => setActiveTab(id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  activeTab === id
                    ? 'bg-white text-indigo-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <div className="text-[11px] font-mono-num text-slate-500">
            L–S: <strong className="text-slate-800">{assignedHoursCount}h/día</strong> · Dom:{' '}
            <strong className="text-slate-800">{sundayHoursCount}h</strong>
          </div>
        </div>

        {/* Contenido */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-4 bg-white">
          {activeTab === 'plantilla24h' && (
            <>
              {/* Acciones rápidas traídas del flujo de planificación semanal */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-slate-700">
                  <span className="font-bold text-slate-900">Acciones rápidas de semana:</span>{' '}
                  clona tus bloques fijos anteriores o reparte tareas pendientes sin salir de aquí.
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onClonePrevWeek();
                      onClose();
                    }}
                    className="bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 font-semibold text-xs px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5 text-indigo-600" aria-hidden="true" />
                    <span>Clonar semana anterior</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onDistributeTasks();
                      onClose();
                    }}
                    className="bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 font-semibold text-xs px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <ListChecks className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                    <span>Repartir tareas ({pendingTasksCount})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDraftRules(getDefaultSopTemplateRules())}
                    className="bg-white hover:bg-rose-50 text-slate-700 hover:text-rose-700 border border-slate-200 font-semibold text-xs px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                    title="Restaurar los horarios predeterminados de fábrica"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Restaurar base</span>
                  </button>
                </div>
              </div>

              {/* Tabla editable de las 24 horas */}
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-left text-xs">
                    <thead>
                      <tr className="bg-slate-100 text-slate-600 font-bold border-b border-slate-200">
                        <th className="py-2 px-2.5 w-16 text-center">Hora</th>
                        <th className="py-2 px-2.5 w-52">Canon / Categoría</th>
                        <th className="py-2 px-2.5">Actividad predeterminada</th>
                        <th className="py-2 px-2.5 w-24">Prioridad</th>
                        <th className="py-2 px-2.5 w-20 text-center">Domingo</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {draftRules.map((rule) => {
                        const catCfg = categorias[rule.categoria];
                        const isAssigned = rule.categoria !== 'Sin Asignar';
                        return (
                          <tr
                            key={rule.hora}
                            className={isAssigned ? 'bg-white hover:bg-slate-50/70' : 'bg-slate-50/50'}
                          >
                            <td className="py-1.5 px-2.5 text-center font-mono-num font-bold text-slate-600">
                              {String(rule.hora).padStart(2, '0')}:00
                            </td>
                            <td className="py-1.5 px-2">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className="w-2.5 h-2.5 rounded-full shrink-0"
                                  style={{ backgroundColor: catCfg?.color || '#94a3b8' }}
                                  aria-hidden="true"
                                />
                                <select
                                  aria-label={`Categoría para las ${String(rule.hora).padStart(2, '0')}:00`}
                                  className="w-full border border-slate-200 rounded-lg px-2 py-1 text-xs bg-white font-medium text-slate-800 focus:outline-none focus:border-indigo-500"
                                  value={categorias[rule.categoria] ? rule.categoria : 'Sin Asignar'}
                                  onChange={(e) => {
                                    const nextCat = e.target.value;
                                    updateHourRule(rule.hora, {
                                      categoria: nextCat,
                                      actividad:
                                        nextCat === 'Sin Asignar'
                                          ? ''
                                          : rule.actividad || categorias[nextCat]?.shortLabel || '',
                                    });
                                  }}
                                >
                                  {catKeys.map((ck) => (
                                    <option key={ck} value={ck}>
                                      {categorias[ck].emoji} {categorias[ck].shortLabel}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </td>
                            <td className="py-1.5 px-2">
                              <input
                                type="text"
                                maxLength={120}
                                disabled={!isAssigned}
                                aria-label={`Actividad para las ${String(rule.hora).padStart(2, '0')}:00`}
                                placeholder={isAssigned ? 'Nombre de actividad…' : 'Bloque libre'}
                                value={rule.actividad}
                                onChange={(e) =>
                                  updateHourRule(rule.hora, { actividad: e.target.value })
                                }
                                className="w-full border border-slate-200 rounded-lg px-2.5 py-1 text-xs bg-white text-slate-800 focus:outline-none focus:border-indigo-500 disabled:bg-slate-100 disabled:text-slate-400"
                              />
                            </td>
                            <td className="py-1.5 px-2">
                              <select
                                disabled={!isAssigned}
                                aria-label={`Prioridad para las ${String(rule.hora).padStart(2, '0')}:00`}
                                value={rule.prioridad}
                                onChange={(e) =>
                                  updateHourRule(rule.hora, {
                                    prioridad: e.target.value as Prioridad,
                                  })
                                }
                                className="w-full border border-slate-200 rounded-lg px-2 py-1 text-xs bg-white text-slate-700 disabled:bg-slate-100 disabled:text-slate-400"
                              >
                                {PRIORIDADES.map((p) => (
                                  <option key={p} value={p}>
                                    {p}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="py-1.5 px-2 text-center">
                              <input
                                type="checkbox"
                                disabled={!isAssigned}
                                aria-label={`Aplicar las ${String(rule.hora).padStart(2, '0')}:00 también en Domingo`}
                                checked={rule.incluirDomingo}
                                onChange={(e) =>
                                  updateHourRule(rule.hora, { incluirDomingo: e.target.checked })
                                }
                                className="rounded border-slate-300 cursor-pointer disabled:opacity-40"
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {activeTab === 'bloques' && (
            <div className="space-y-3">
              <p className="text-xs text-slate-600">
                Configura las franjas horarias del día (sincronizadas con Bot Matrix y Lectura Matutina).
              </p>
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2.5">
                <div className="grid grid-cols-3 gap-2 text-xs font-bold text-slate-500">
                  <span>Bloque del día</span>
                  <span>Hora inicio (0–23)</span>
                  <span>Hora fin (0–23)</span>
                </div>
                {bloquesDia.map((b) => (
                  <div key={b.id} className="grid grid-cols-3 gap-2 items-center text-xs font-semibold">
                    <span className="text-slate-800">{b.nombre}</span>
                    <input
                      type="number"
                      aria-label={`Hora de inicio de ${b.nombre}`}
                      min={0}
                      max={23}
                      className={`${INP} font-mono-num`}
                      value={b.horaInicio}
                      onChange={(e) =>
                        onGuardarBloqueHorario(b.id, 'horaInicio', Number(e.target.value))
                      }
                    />
                    <input
                      type="number"
                      aria-label={`Hora de fin de ${b.nombre}`}
                      min={0}
                      max={23}
                      className={`${INP} font-mono-num`}
                      value={b.horaFin}
                      onChange={(e) =>
                        onGuardarBloqueHorario(b.id, 'horaFin', Number(e.target.value))
                      }
                    />
                  </div>
                ))}
                <div className="text-[11px] text-slate-500 font-mono-num pt-1">
                  Cambios registrados en historial: {historialBloques.length}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'canones' && (
            <div className="space-y-4">
              <p className="text-xs text-slate-600">
                Modifica colores, metas semanales o crea nuevos cánones/pinceles (sincronizado con Herramientas y el panel Progreso Sem).
              </p>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2">
                {catKeys.map((k) => {
                  const c = categorias[k];
                  return (
                    <div key={k} className="flex items-center gap-2 text-xs font-semibold">
                      <input
                        type="color"
                        aria-label={`Color de ${c.nombre}`}
                        value={c.color}
                        onChange={(e) => onUpdateCategoria(k, { color: e.target.value })}
                        className="w-7 h-7 rounded cursor-pointer border border-slate-200 shrink-0"
                      />
                      <span className="flex-1 truncate text-slate-800">{c.nombre}</span>
                      <input
                        type="number"
                        aria-label={`Meta semanal en horas de ${c.nombre}`}
                        className={`${INP} !w-20 font-mono-num`}
                        value={c.meta}
                        onChange={(e) =>
                          onUpdateCategoria(k, { meta: Number(e.target.value) || 0 })
                        }
                      />
                      <span className="text-slate-500">h/sem</span>
                      {k !== 'Sin Asignar' ? (
                        <button
                          type="button"
                          aria-label={`Eliminar canon ${c.nombre}`}
                          className="text-rose-600 hover:bg-rose-50 font-bold w-6 h-6 rounded flex items-center justify-center cursor-pointer"
                          onClick={() => onDeleteCategoria(k)}
                        >
                          ✕
                        </button>
                      ) : (
                        <span className="w-6 inline-block" aria-hidden="true" />
                      )}
                    </div>
                  );
                })}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!cNombre.trim()) return;
                  onCreateCategoria(cNombre.trim(), cEmoji, cColor, cMeta);
                  setCNombre('');
                }}
                className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-2 sm:grid-cols-4 gap-2"
              >
                <input
                  aria-label="Nombre del nuevo canon"
                  className={`${INP} sm:col-span-2`}
                  placeholder="Nuevo canon / pincel…"
                  value={cNombre}
                  onChange={(e) => setCNombre(e.target.value)}
                />
                <input
                  aria-label="Emoji del nuevo canon"
                  className={INP}
                  placeholder="Emoji"
                  value={cEmoji}
                  onChange={(e) => setCEmoji(e.target.value)}
                />
                <div className="flex gap-2">
                  <input
                    type="color"
                    aria-label="Color del nuevo canon"
                    className="w-9 h-8 rounded border border-slate-200 cursor-pointer shrink-0"
                    value={cColor}
                    onChange={(e) => setCColor(e.target.value)}
                  />
                  <input
                    type="number"
                    aria-label="Meta semanal del nuevo canon"
                    className={`${INP} font-mono-num`}
                    value={cMeta}
                    onChange={(e) => setCMeta(Number(e.target.value))}
                  />
                </div>
                <button type="submit" className={`${BTN} col-span-2 sm:col-span-4`}>
                  Crear canon
                </button>
              </form>
            </div>
          )}
        </div>

        {/* Pie con guardado y aplicación a la semana */}
        <div className="bg-slate-50 border-t border-slate-200 px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={onlyEmptyApply}
              onChange={(e) => setOnlyEmptyApply(e.target.checked)}
              className="rounded border-slate-300"
            />
            <span>Al aplicar, respetar horas ya ocupadas</span>
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onSaveRules(draftRules);
              }}
              className="bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 font-semibold text-xs px-3.5 py-2 rounded-lg cursor-pointer"
            >
              Solo guardar plantilla
            </button>
            <button
              type="button"
              onClick={() => {
                onSaveRules(draftRules);
                onApplyTemplate(draftRules, { onlyEmpty: onlyEmptyApply });
                onClose();
              }}
              className="bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs px-4 py-2 rounded-lg inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Guardar y aplicar a Semana {selectedWeekNum}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
