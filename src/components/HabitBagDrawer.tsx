import { useMemo, useState } from 'react';
import {
  Backpack,
  Check,
  ChevronDown,
  ChevronUp,
  GripVertical,
  Hand,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { INP } from '../constants/catalogs';
import type { CHRItem } from '../types/sop';
import {
  HABIT_DRAG_MIME,
  encodeHabitTextFallback,
  serializeDraggedHabit,
  type DraggedHabitPayload,
} from '../utils/habitBag';

interface HabitBagDrawerProps {
  catalogoCHR: CHRItem[];
  isOpen: boolean;
  onToggleOpen: () => void;
  activeTouchHabit: DraggedHabitPayload | null;
  onSelectTouchHabit: (habit: DraggedHabitPayload | null) => void;
  onDraggingChange?: (dragging: boolean) => void;
  onAddCHR?: (item: Omit<CHRItem, 'id'>) => void;
}

type FilterType = 'Todos' | CHRItem['tipo'];

function badgeToneForType(tipo: CHRItem['tipo']): string {
  if (tipo === 'Hábito') {
    return 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800/80 hover:border-emerald-400';
  }
  if (tipo === 'Rutina') {
    return 'bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 border-amber-200 dark:border-amber-800/80 hover:border-amber-400';
  }
  return 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-200 border-indigo-200 dark:border-indigo-800/80 hover:border-indigo-400';
}

export function HabitBagDrawer({
  catalogoCHR,
  isOpen,
  onToggleOpen,
  activeTouchHabit,
  onSelectTouchHabit,
  onDraggingChange,
  onAddCHR,
}: HabitBagDrawerProps) {
  const [filter, setFilter] = useState<FilterType>('Todos');
  const [query, setQuery] = useState('');
  const [newHabitName, setNewHabitName] = useState('');
  const [newHabitType, setNewHabitType] = useState<CHRItem['tipo']>('Hábito');

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalogoCHR.filter((item) => {
      if (filter !== 'Todos' && item.tipo !== filter) return false;
      if (q && !item.nombre.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [catalogoCHR, filter, query]);

  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newHabitName.trim();
    if (!clean || !onAddCHR) return;
    onAddCHR(
      newHabitType === 'Rutina'
        ? { tipo: 'Rutina', nombre: clean, cantidad: 10, unidad: 'rep', vecesDia: 1, cumplimiento: {} }
        : { tipo: newHabitType, nombre: clean }
    );
    setNewHabitName('');
  };

  return (
    <div className="space-y-2" data-testid="habit-bag-drawer">
      {/* Banner activo cuando el usuario seleccionó un hábito para soltar (ideal en celular / táctil o clic rápido) */}
      {activeTouchHabit && (
        <div
          role="status"
          aria-live="polite"
          className="sticky top-2 z-30 bg-emerald-600 text-white rounded-xl px-3.5 py-2.5 shadow-lg border border-emerald-500 flex items-center justify-between gap-2 animate-fade-in"
        >
          <div className="flex items-center gap-2 min-w-0 text-xs">
            <Hand className="w-4 h-4 shrink-0 text-emerald-100" aria-hidden="true" />
            <div className="min-w-0">
              <span className="font-bold">Soltando hábito: </span>
              <span className="font-extrabold underline decoration-emerald-200">
                {activeTouchHabit.nombre}
              </span>
              <span className="hidden sm:inline text-emerald-100">
                {' '}
                — toca cualquier bloque del día u hora para colocarlo
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onSelectTouchHabit(null)}
            className="px-2.5 py-1 rounded-lg bg-white text-emerald-800 hover:bg-emerald-50 text-xs font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Listo</span>
          </button>
        </div>
      )}

      {/* Cabecera compacta de la Bolsa de Hábitos */}
      <div className="rounded-2xl border border-indigo-200/80 dark:border-indigo-800/70 bg-gradient-to-r from-indigo-50/80 via-white to-emerald-50/60 dark:from-slate-900 dark:via-slate-900 dark:to-emerald-950/30 p-3 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            aria-expanded={isOpen}
            onClick={onToggleOpen}
            className="flex items-center gap-2 text-left cursor-pointer group min-w-0 flex-1"
          >
            <span className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-xs group-hover:bg-indigo-500 transition-colors">
              <Backpack className="w-4 h-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <span>Bolsa de Hábitos</span>
                <span className="px-1.5 py-0.25 rounded-full text-[10px] font-mono-num font-bold bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300">
                  {catalogoCHR.length}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Arrastra y suelta en cualquier bloque u hora (o toca uno en celular para soltarlo)
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={onToggleOpen}
            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 inline-flex items-center gap-1 cursor-pointer shrink-0"
          >
            <span>{isOpen ? 'Ocultar bolsa' : 'Abrir bolsa'}</span>
            {isOpen ? (
              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>
        </div>

        {/* Vista rápida plegada: muestra los primeros hábitos arrastrables sin abrir todo el panel */}
        {!isOpen && catalogoCHR.length > 0 && (
          <div className="mt-2.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {catalogoCHR.slice(0, 8).map((item) => {
              const selected = activeTouchHabit?.id === item.id;
              return (
                <div
                  key={item.id}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = 'copy';
                    e.dataTransfer.setData(HABIT_DRAG_MIME, serializeDraggedHabit(item));
                    e.dataTransfer.setData('text/plain', encodeHabitTextFallback(item));
                    onDraggingChange?.(true);
                  }}
                  onDragEnd={() => onDraggingChange?.(false)}
                  onClick={() =>
                    onSelectTouchHabit(
                      selected
                        ? null
                        : { id: item.id, nombre: item.nombre, tipo: item.tipo }
                    )
                  }
                  title="Arrastra a una hora o bloque, o toca para modo soltar"
                  className={`shrink-0 px-2.5 py-1 rounded-xl border text-xs font-semibold inline-flex items-center gap-1 select-none cursor-grab active:cursor-grabbing transition-all ${
                    selected
                      ? 'bg-emerald-600 text-white border-emerald-600 ring-2 ring-emerald-300'
                      : badgeToneForType(item.tipo)
                  }`}
                >
                  <GripVertical className="w-3 h-3 opacity-60 shrink-0" aria-hidden="true" />
                  <span className="whitespace-nowrap">{item.nombre}</span>
                </div>
              );
            })}
            {catalogoCHR.length > 8 && (
              <button
                type="button"
                onClick={onToggleOpen}
                className="shrink-0 px-2 py-1 rounded-lg text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 hover:underline cursor-pointer"
              >
                +{catalogoCHR.length - 8} más…
              </button>
            )}
          </div>
        )}

        {/* Bolsa expandida */}
        {isOpen && (
          <div className="mt-3 pt-3 border-t border-slate-200/80 dark:border-slate-800 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1">
                {(['Todos', 'Hábito', 'Costumbre', 'Rutina'] as FilterType[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setFilter(t)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                      filter === t
                        ? 'bg-indigo-600 text-white'
                        : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {t === 'Todos' ? 'Todos' : `${t}s`}
                  </button>
                ))}
              </div>

              <div className="relative flex-1 min-w-[160px] max-w-xs">
                <Search
                  className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  aria-label="Buscar hábito en la bolsa"
                  placeholder="Buscar hábito…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className={`${INP} !pl-8 !py-1 text-xs`}
                />
                {query && (
                  <button
                    type="button"
                    aria-label="Limpiar búsqueda"
                    onClick={() => setQuery('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>

            {filteredItems.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 italic py-2 text-center">
                No hay hábitos que coincidan. Crea uno nuevo abajo para arrastrarlo a tus bloques.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5 max-h-44 overflow-y-auto p-0.5">
                {filteredItems.map((item) => {
                  const selected = activeTouchHabit?.id === item.id;
                  return (
                    <div
                      key={item.id}
                      draggable
                      role="button"
                      tabIndex={0}
                      aria-pressed={selected}
                      onDragStart={(e) => {
                        e.dataTransfer.effectAllowed = 'copy';
                        e.dataTransfer.setData(HABIT_DRAG_MIME, serializeDraggedHabit(item));
                        e.dataTransfer.setData('text/plain', encodeHabitTextFallback(item));
                        onDraggingChange?.(true);
                      }}
                      onDragEnd={() => onDraggingChange?.(false)}
                      onClick={() =>
                        onSelectTouchHabit(
                          selected
                            ? null
                            : { id: item.id, nombre: item.nombre, tipo: item.tipo }
                        )
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelectTouchHabit(
                            selected
                              ? null
                              : { id: item.id, nombre: item.nombre, tipo: item.tipo }
                          );
                        }
                      }}
                      className={`px-2.5 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 select-none cursor-grab active:cursor-grabbing transition-all shadow-2xs ${
                        selected
                          ? 'bg-emerald-600 text-white border-emerald-600 ring-2 ring-emerald-300'
                          : badgeToneForType(item.tipo)
                      }`}
                    >
                      <GripVertical className="w-3.5 h-3.5 opacity-60 shrink-0" aria-hidden="true" />
                      <span>{item.nombre}</span>
                      <span className="text-[10px] opacity-75 font-normal">· {item.tipo[0]}</span>
                    </div>
                  );
                })}
              </div>
            )}

            {onAddCHR && (
              <form
                onSubmit={handleQuickAdd}
                className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-slate-200/70 dark:border-slate-800"
              >
                <Sparkles className="w-3.5 h-3.5 text-indigo-500 shrink-0" aria-hidden="true" />
                <select
                  aria-label="Tipo de nuevo elemento en la bolsa"
                  value={newHabitType}
                  onChange={(e) => setNewHabitType(e.target.value as CHRItem['tipo'])}
                  className={`${INP} !w-auto !py-1 text-xs`}
                >
                  <option value="Hábito">Hábito</option>
                  <option value="Costumbre">Costumbre</option>
                  <option value="Rutina">Rutina</option>
                </select>
                <input
                  type="text"
                  aria-label="Nombre del nuevo hábito"
                  placeholder="Crear nuevo en la bolsa (ej. Hidratación, Lectura 20m)…"
                  value={newHabitName}
                  onChange={(e) => setNewHabitName(e.target.value)}
                  className={`${INP} flex-1 min-w-[180px] !py-1 text-xs`}
                />
                <button
                  type="submit"
                  disabled={!newHabitName.trim()}
                  className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Guardar en bolsa</span>
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
