import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronDown,
  EyeOff,
  FileSpreadsheet,
  Focus,
  MonitorOff,
  Palette,
  Search,
  Shield,
  ShieldCheck,
} from 'lucide-react';
import type { AntiSpySettings } from '../utils/antiSpy';

interface AntiSpyHeaderControlProps {
  settings: AntiSpySettings;
  onUpdate: (patch: Partial<AntiSpySettings>) => void;
  onActivateCamouflage: () => void;
  compact?: boolean;
}

export function AntiSpyHeaderControl({
  settings,
  onUpdate,
  onActivateCamouflage,
  compact = false,
}: AntiSpyHeaderControlProps) {
  const [open, setOpen] = useState(false);
  const [popoverPos, setPopoverPos] = useState<{ top: number; right: number }>({ top: 56, right: 16 });
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const syncPosition = () => {
      const rect = wrapRef.current?.getBoundingClientRect();
      if (!rect) return;
      const rightOffset = Math.max(12, window.innerWidth - rect.right);
      const topOffset = Math.min(window.innerHeight - 24, rect.bottom + 8);
      setPopoverPos({ top: topOffset, right: rightOffset });
    };
    syncPosition();
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (wrapRef.current?.contains(target) || popoverRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', syncPosition);
    window.addEventListener('scroll', syncPosition, true);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', syncPosition);
      window.removeEventListener('scroll', syncPosition, true);
    };
  }, [open]);

  const toggleMaster = () => {
    onUpdate({ enabled: !settings.enabled });
  };

  return (
    <div ref={wrapRef} className="relative inline-flex items-center shrink-0">
      <div
        className={`inline-flex items-center rounded-lg border overflow-hidden transition-colors ${
          settings.enabled
            ? 'border-indigo-500/60 bg-indigo-950/90 text-indigo-100'
            : 'border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200'
        }`}
      >
        <button
          type="button"
          onClick={toggleMaster}
          aria-pressed={settings.enabled}
          aria-label={settings.enabled ? 'Desactivar modo anti-espía' : 'Activar modo anti-espía'}
          title={
            settings.enabled
              ? 'Modo Anti-Espía activo · Clic para desactivar (Alt+P para camuflar)'
              : 'Activar Modo Anti-Espía (tono oscuro + velo de privacidad)'
          }
          className={`inline-flex items-center gap-1.5 font-semibold whitespace-nowrap cursor-pointer transition-colors ${
            compact ? 'px-1.5 py-1 text-[11px]' : 'px-2 py-1.5 text-xs'
          } ${
            settings.enabled
              ? 'hover:bg-indigo-900/90 text-indigo-100'
              : 'hover:bg-white dark:hover:bg-slate-700/80 text-slate-700 dark:text-slate-200'
          }`}
        >
          {settings.enabled ? (
            <ShieldCheck className={compact ? 'w-3.5 h-3.5 text-indigo-300' : 'w-3.5 h-3.5 text-indigo-300'} aria-hidden="true" />
          ) : (
            <EyeOff className={compact ? 'w-3.5 h-3.5' : 'w-3.5 h-3.5'} aria-hidden="true" />
          )}
          {!compact && <span className="hidden 2xl:inline">Anti-Espía</span>}
        </button>

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-label="Opciones del modo anti-espía"
          title="Opciones de privacidad"
          className={`border-l inline-flex items-center justify-center cursor-pointer transition-colors ${
            compact ? 'px-1 py-1' : 'px-1.5 py-1.5'
          } ${
            settings.enabled
              ? 'border-indigo-500/40 hover:bg-indigo-900/90 text-indigo-200'
              : 'border-slate-200 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-700/80 text-slate-500 dark:text-slate-400'
          }`}
        >
          <ChevronDown
            className={`w-3 h-3 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>
      </div>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label="Panel de Modo Anti-Espía"
            style={{ top: popoverPos.top, right: popoverPos.right }}
            className="fixed w-72 sm:w-80 rounded-2xl bg-slate-900 text-slate-100 border border-slate-700/90 shadow-2xl p-3.5 space-y-3 z-[9990] animate-fade-in"
          >
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-800">
            <div className="flex items-center gap-2 min-w-0">
              <Shield className="w-4 h-4 text-indigo-400 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <div className="text-xs font-bold text-white">Modo Anti-Espía</div>
                <div className="text-[11px] text-slate-400 truncate">
                  Tono oscuro y protección visual
                </div>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.enabled}
              onClick={toggleMaster}
              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                settings.enabled ? 'bg-indigo-500' : 'bg-slate-700'
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                  settings.enabled ? 'translate-x-4.5' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          <div className="space-y-1.5">
            <label className="flex items-start justify-between gap-2.5 p-2 rounded-xl hover:bg-slate-800/70 cursor-pointer transition-colors">
              <span className="flex items-start gap-2 min-w-0">
                <EyeOff className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block text-xs font-semibold text-slate-100">Velo inteligente</span>
                  <span className="block text-[11px] text-slate-400">
                    Difumina textos y revela solo al pasar el cursor
                  </span>
                </span>
              </span>
              <input
                type="checkbox"
                checked={settings.blurSensitive}
                onChange={(e) =>
                  onUpdate({
                    enabled: settings.enabled || e.target.checked,
                    blurSensitive: e.target.checked,
                  })
                }
                className="mt-1 accent-indigo-500 cursor-pointer"
              />
            </label>

            <label className="flex items-start justify-between gap-2.5 p-2 rounded-xl hover:bg-slate-800/70 cursor-pointer transition-colors">
              <span className="flex items-start gap-2 min-w-0">
                <Focus className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block text-xs font-semibold text-slate-100">Foco de lectura</span>
                  <span className="block text-[11px] text-slate-400">
                    Oscurece la pantalla fuera de donde apunta el mouse
                  </span>
                </span>
              </span>
              <input
                type="checkbox"
                checked={settings.spotlight}
                onChange={(e) =>
                  onUpdate({
                    enabled: settings.enabled || e.target.checked,
                    spotlight: e.target.checked,
                  })
                }
                className="mt-1 accent-indigo-500 cursor-pointer"
              />
            </label>

            <label className="flex items-start justify-between gap-2.5 p-2 rounded-xl hover:bg-slate-800/70 cursor-pointer transition-colors">
              <span className="flex items-start gap-2 min-w-0">
                <Palette className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block text-xs font-semibold text-slate-100">Colores discretos</span>
                  <span className="block text-[11px] text-slate-400">
                    Atenúa bloques de agenda para llamar menos atención
                  </span>
                </span>
              </span>
              <input
                type="checkbox"
                checked={settings.mutedColors}
                onChange={(e) =>
                  onUpdate({
                    enabled: settings.enabled || e.target.checked,
                    mutedColors: e.target.checked,
                  })
                }
                className="mt-1 accent-indigo-500 cursor-pointer"
              />
            </label>

            <label className="flex items-start justify-between gap-2.5 p-2 rounded-xl hover:bg-slate-800/70 cursor-pointer transition-colors">
              <span className="flex items-start gap-2 min-w-0">
                <MonitorOff className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block text-xs font-semibold text-slate-100">
                    Camuflar al cambiar pestaña
                  </span>
                  <span className="block text-[11px] text-slate-400">
                    Activa pantalla neutra si sales de esta ventana
                  </span>
                </span>
              </span>
              <input
                type="checkbox"
                checked={settings.autoCamouflageOnBlur}
                onChange={(e) =>
                  onUpdate({
                    enabled: settings.enabled || e.target.checked,
                    autoCamouflageOnBlur: e.target.checked,
                  })
                }
                className="mt-1 accent-indigo-500 cursor-pointer"
              />
            </label>
          </div>

          <div className="pt-2 border-t border-slate-800 space-y-1.5">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onActivateCamouflage();
              }}
              className="w-full bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white font-semibold text-xs py-2 px-3 rounded-xl inline-flex items-center justify-between gap-2 cursor-pointer transition-colors"
            >
              <span className="inline-flex items-center gap-2">
                <FileSpreadsheet className="w-3.5 h-3.5 text-slate-300" aria-hidden="true" />
                <span>Pantalla camuflaje</span>
              </span>
              <kbd className="font-mono-num text-[10px] text-slate-400 bg-slate-900 border border-slate-700 px-1.5 py-0.5 rounded">
                Alt + P
              </kbd>
            </button>
          </div>
          </div>,
          document.body
        )}
    </div>
  );
}

export function ReadingSpotlightOverlay({ active }: { active: boolean }) {
  const overlayRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!active) return;
    let rafId = 0;
    let lastX = window.innerWidth / 2;
    let lastY = window.innerHeight / 2;

    const commit = () => {
      rafId = 0;
      if (overlayRef.current) {
        overlayRef.current.style.setProperty('--spy-x', `${lastX}px`);
        overlayRef.current.style.setProperty('--spy-y', `${lastY}px`);
      }
    };

    const onMove = (e: PointerEvent) => {
      lastX = e.clientX;
      lastY = e.clientY;
      if (!rafId) rafId = window.requestAnimationFrame(commit);
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [active]);

  if (!active) return null;
  return <div ref={overlayRef} className="spy-spotlight-overlay" aria-hidden="true" />;
}

interface DecoyRow {
  codigo: string;
  modulo: string;
  responsable: string;
  avance: string;
  variacion: string;
  estado: 'Consolidado' | 'En revisión' | 'Programado';
}

const DECOY_ROWS: DecoyRow[] = [
  { codigo: 'OP-104', modulo: 'Conciliación de registros Q4', responsable: 'Área Técnica', avance: '94.2%', variacion: '+1.4%', estado: 'Consolidado' },
  { codigo: 'OP-109', modulo: 'Normalización de catálogo base', responsable: 'Operaciones', avance: '87.5%', variacion: '+0.8%', estado: 'Consolidado' },
  { codigo: 'OP-112', modulo: 'Auditoría de tiempos de respuesta', responsable: 'Calidad', avance: '72.0%', variacion: '-0.3%', estado: 'En revisión' },
  { codigo: 'OP-118', modulo: 'Verificación de lotes semanales', responsable: 'Control Interno', avance: '100.0%', variacion: '+2.1%', estado: 'Consolidado' },
  { codigo: 'OP-121', modulo: 'Actualización de matriz de costos', responsable: 'Finanzas', avance: '61.8%', variacion: '+0.4%', estado: 'En revisión' },
  { codigo: 'OP-126', modulo: 'Depuración de tablas históricas', responsable: 'Datos', avance: '48.0%', variacion: '0.0%', estado: 'Programado' },
  { codigo: 'OP-130', modulo: 'Cierre de indicadores operativos', responsable: 'Dirección', avance: '83.6%', variacion: '+1.1%', estado: 'Consolidado' },
  { codigo: 'OP-134', modulo: 'Validación de respaldos periódicos', responsable: 'Infraestructura', avance: '91.0%', variacion: '+0.5%', estado: 'Consolidado' },
];

export function CamouflageScreen({
  active,
  onExit,
}: {
  active: boolean;
  onExit: () => void;
}) {
  const [query, setQuery] = useState('');
  const [estadoFiltro, setEstadoFiltro] = useState<'Todos' | DecoyRow['estado']>('Todos');

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return DECOY_ROWS.filter((r) => {
      if (estadoFiltro !== 'Todos' && r.estado !== estadoFiltro) return false;
      if (!q) return true;
      return (
        r.codigo.toLowerCase().includes(q) ||
        r.modulo.toLowerCase().includes(q) ||
        r.responsable.toLowerCase().includes(q)
      );
    });
  }, [query, estadoFiltro]);

  if (!active) return null;

  return (
    <div
      role="region"
      aria-label="Control de Operaciones"
      className="fixed inset-0 z-[200] bg-[#0b1120] text-slate-200 overflow-y-auto flex flex-col"
    >
      <header className="border-b border-slate-800 bg-[#0f172a] px-5 py-3 flex flex-wrap items-center justify-between gap-3">
        <div
          onDoubleClick={onExit}
          className="flex items-center gap-2.5 select-none cursor-default"
        >
          <FileSpreadsheet className="w-4 h-4 text-slate-400" aria-hidden="true" />
          <span className="text-sm font-semibold text-slate-100">
            Control de Operaciones · Matriz Trimestral
          </span>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-400 font-mono-num">
          <span>Lote 48</span>
          <span aria-hidden="true">·</span>
          <span>8 registros</span>
        </div>
      </header>

      <div className="max-w-5xl w-full mx-auto px-5 py-6 space-y-5 flex-1">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            ['Cumplimiento medio', '79.8%'],
            ['Lotes consolidados', '5 / 8'],
            ['En revisión', '2'],
            ['Desviación neta', '+0.75%'],
          ].map(([label, val]) => (
            <div
              key={label}
              className="rounded-xl bg-[#0f172a] border border-slate-800 px-3.5 py-3"
            >
              <div className="text-[11px] text-slate-400">{label}</div>
              <div className="text-base font-bold text-slate-100 font-mono-num mt-1">{val}</div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search
              className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filtrar por código o módulo…"
              aria-label="Filtrar matriz operativa"
              className="w-full bg-[#0f172a] border border-slate-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-slate-600"
            />
          </div>
          <div className="flex items-center gap-1 bg-[#0f172a] border border-slate-800 p-1 rounded-lg text-xs">
            {(['Todos', 'Consolidado', 'En revisión', 'Programado'] as const).map((est) => (
              <button
                key={est}
                type="button"
                onClick={() => setEstadoFiltro(est)}
                className={`px-2.5 py-1 rounded-md font-medium cursor-pointer transition-colors ${
                  estadoFiltro === est
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {est}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0f172a] overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2.5 px-3 font-semibold">Código</th>
                <th className="py-2.5 px-3 font-semibold">Módulo operativo</th>
                <th className="py-2.5 px-3 font-semibold">Responsable</th>
                <th className="py-2.5 px-3 font-semibold text-right">Avance</th>
                <th className="py-2.5 px-3 font-semibold text-right">Variación</th>
                <th className="py-2.5 px-3 font-semibold">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {rows.map((r) => (
                <tr key={r.codigo} className="hover:bg-slate-800/40 transition-colors">
                  <td className="py-2.5 px-3 font-mono-num text-slate-300">{r.codigo}</td>
                  <td className="py-2.5 px-3 text-slate-200 font-medium">{r.modulo}</td>
                  <td className="py-2.5 px-3 text-slate-400">{r.responsable}</td>
                  <td className="py-2.5 px-3 text-right font-mono-num text-slate-200">{r.avance}</td>
                  <td className="py-2.5 px-3 text-right font-mono-num text-slate-400">{r.variacion}</td>
                  <td className="py-2.5 px-3 text-slate-300">{r.estado}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <footer className="border-t border-slate-800/80 px-5 py-2.5 flex items-center justify-between text-[11px] text-slate-500">
        <span>Consolidado interno · Solo lectura</span>
        <button
          type="button"
          onClick={onExit}
          title="Salir de pantalla camuflaje (Alt + P)"
          className="text-slate-500 hover:text-slate-300 transition-colors cursor-pointer"
        >
          Restaurar vista (Alt + P)
        </button>
      </footer>
    </div>
  );
}
