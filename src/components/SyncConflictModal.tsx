import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Calendar,
  CalendarClock,
  CheckCircle2,
  CheckSquare,
  Code2,
  Columns2,
  Compass,
  Download,
  Eye,
  Laptop,
  Layers,
  Loader2,
  Search,
  Smartphone,
} from 'lucide-react';
import type { SyncConflictRecord, SyncConflictVersion } from '../types/sop';
import {
  CONFLICT_CLUSTER_FIELD_LABELS,
  buildConflictInspection,
  type ConflictDiffStatus,
  type InspectableHourEntry,
} from '../utils/conflictInspector';

interface SyncConflictModalProps {
  conflict: SyncConflictRecord | null;
  resolving: boolean;
  onChoose: (choice: 'existing' | 'incoming') => void;
}

type ViewMode = 'summary' | 'compare' | 'full_a' | 'full_b';
type InspectorSection = 'agenda' | 'tasks' | 'diary' | 'clusters' | 'strategy' | 'json';

function formatConflictDate(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('es-CO', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function isMobileLabel(label: string): boolean {
  return /móvil|movil|android|ios|iphone|ipad|celular|teléfono/i.test(label);
}

function exportBothVersionsJson(conflict: SyncConflictRecord): void {
  try {
    const payload = {
      tipo: 'respaldo_conflicto_sop_v6',
      exportado: new Date().toISOString(),
      conflictoId: conflict.id,
      detectadoEn: conflict.detectedAt,
      origen: conflict.slotLabel,
      diferencias: conflict.diffHighlights,
      versionA: {
        dispositivo: conflict.existingVersion.deviceLabel,
        guardadoEn: conflict.existingVersion.savedAt,
        horario: conflict.existingVersion.slotLabel,
        snapshot: conflict.existingVersion.snapshot,
      },
      versionB: {
        dispositivo: conflict.incomingVersion.deviceLabel,
        guardadoEn: conflict.incomingVersion.savedAt,
        horario: conflict.incomingVersion.slotLabel,
        snapshot: conflict.incomingVersion.snapshot,
      },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `SOP_Conflicto_Ambas_Versiones_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  } catch {
    // ignore download failure
  }
}

function StatusBadge({ status }: { status: ConflictDiffStatus }) {
  if (status === 'same') {
    return (
      <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
        Igual
      </span>
    );
  }
  if (status === 'modified') {
    return (
      <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
        Modificado
      </span>
    );
  }
  if (status === 'only_a') {
    return (
      <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-indigo-100 dark:bg-indigo-950/70 text-indigo-800 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
        Solo en A
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
      Solo en B
    </span>
  );
}

function HourEntryDetails({
  entry,
  accent,
}: {
  entry: InspectableHourEntry | null;
  accent: 'indigo' | 'emerald';
}) {
  if (!entry) {
    return (
      <div className="text-xs italic text-slate-400 dark:text-slate-500 py-1">
        Sin bloque en esta versión
      </div>
    );
  }
  const ring =
    accent === 'indigo'
      ? 'border-indigo-200/80 dark:border-indigo-900/70 bg-indigo-50/30 dark:bg-indigo-950/20'
      : 'border-emerald-200/80 dark:border-emerald-900/70 bg-emerald-50/30 dark:bg-emerald-950/20';

  return (
    <div className={`rounded-xl border p-2.5 space-y-1.5 text-xs ${ring}`}>
      <div className="font-bold text-slate-900 dark:text-slate-100 break-words whitespace-pre-wrap">
        {entry.actividad || entry.categoria}
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-600 dark:text-slate-400">
        {entry.categoria && entry.categoria !== 'Sin Asignar' && (
          <span className="font-semibold text-slate-700 dark:text-slate-300">
            {entry.categoria}
          </span>
        )}
        <span>· Estado: {entry.estado}</span>
        <span>· Prioridad: {entry.prioridad}</span>
        {entry.tipoNota && (
          <span className="font-semibold text-amber-700 dark:text-amber-300">
            · {entry.tipoNota}
            {entry.categoriaRecordatorio ? ` (${entry.categoriaRecordatorio})` : ''}
            {entry.recordatorioSemanal ? ' [Semanal]' : ''}
          </span>
        )}
      </div>

      {entry.descripcion && (
        <div className="text-xs text-slate-700 dark:text-slate-300 bg-white/80 dark:bg-slate-900/70 rounded-lg p-2 border border-slate-200/70 dark:border-slate-800 whitespace-pre-wrap break-words leading-relaxed">
          {entry.descripcion}
        </div>
      )}

      {entry.costumbresActivas.length > 0 && (
        <div className="text-[11px] text-slate-600 dark:text-slate-300">
          <span className="font-semibold">Costumbres:</span> {entry.costumbresActivas.join(', ')}
        </div>
      )}

      {entry.seleccionesAcompanantes.length > 0 && (
        <div className="text-[11px] text-slate-600 dark:text-slate-300">
          <span className="font-semibold">Acompañantes:</span>{' '}
          {entry.seleccionesAcompanantes.join(', ')}
        </div>
      )}

      {entry.archivos.length > 0 && (
        <div className="text-[11px] text-slate-600 dark:text-slate-300 break-all">
          <span className="font-semibold">Archivos:</span> {entry.archivos.join(', ')}
        </div>
      )}

      {entry.subBloquesMinutos.length > 0 && (
        <div className="space-y-0.5 pt-1 border-t border-slate-200/70 dark:border-slate-800">
          <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Sub-bloques ({entry.subBloquesMinutos.length})
          </div>
          {entry.subBloquesMinutos.map((sb, i) => (
            <div key={i} className="text-[11px] text-slate-700 dark:text-slate-300 break-words">
              • min {sb.desde}–{sb.hasta}: {sb.titulo || sb.categoria}
            </div>
          ))}
        </div>
      )}

      {entry.minuteRanges.length > 0 && (
        <div className="space-y-0.5 pt-1 border-t border-slate-200/70 dark:border-slate-800">
          <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Detalle por minutos ({entry.minuteRanges.length})
          </div>
          {entry.minuteRanges.map((mr, i) => (
            <div key={i} className="text-[11px] text-slate-700 dark:text-slate-300 break-words">
              • <span className="font-mono-num font-semibold">{mr.startLabel}–{mr.endLabel}</span>{' '}
              {mr.actividad || mr.categoria}
              {mr.descripcion ? ` — ${mr.descripcion}` : ''}
              {mr.estado === 'Cumplido' ? ' ✓' : ''}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function VersionCard(props: {
  badge: string;
  title: string;
  subtitle: string;
  version: SyncConflictVersion;
  accent: 'indigo' | 'emerald';
  resolving: boolean;
  selectedChoice: 'existing' | 'incoming' | null;
  choiceKey: 'existing' | 'incoming';
  onInspectFull: () => void;
  onSelect: () => void;
}) {
  const { version, accent, resolving, selectedChoice, choiceKey } = props;
  const DeviceIcon = isMobileLabel(version.deviceLabel) ? Smartphone : Laptop;
  const isThisResolving = resolving && selectedChoice === choiceKey;

  const borderClasses =
    accent === 'indigo'
      ? 'border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/40 dark:bg-indigo-950/30'
      : 'border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/40 dark:bg-emerald-950/30';
  const badgeClasses =
    accent === 'indigo' ? 'bg-indigo-600 text-white' : 'bg-emerald-600 text-white';
  const btnClasses =
    accent === 'indigo'
      ? 'bg-indigo-600 hover:bg-indigo-700 text-white'
      : 'bg-emerald-600 hover:bg-emerald-700 text-white';
  const inspectBtnClasses =
    accent === 'indigo'
      ? 'border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
      : 'border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300';

  return (
    <div
      className={`rounded-2xl border p-4 flex flex-col justify-between gap-3.5 ${borderClasses}`}
    >
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <span
              className={`inline-block text-[11px] font-bold px-2 py-0.5 rounded-md ${badgeClasses}`}
            >
              {props.badge}
            </span>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-1.5">
              {props.title}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">{props.subtitle}</p>
          </div>
          <div className="p-2 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-700/80 shrink-0">
            <DeviceIcon
              className="w-4 h-4 text-slate-700 dark:text-slate-200"
              aria-hidden="true"
            />
          </div>
        </div>

        <div className="bg-white/90 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 rounded-xl p-2.5 text-xs space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500 dark:text-slate-400">Dispositivo</span>
            <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
              {version.deviceLabel}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500 dark:text-slate-400">Guardado</span>
            <span className="font-mono-num font-semibold text-slate-800 dark:text-slate-200">
              {formatConflictDate(version.savedAt)}
            </span>
          </div>
          {version.slotLabel && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">Origen</span>
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                {version.slotLabel}
              </span>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="bg-white/90 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 rounded-xl px-2.5 py-2">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Horas en agenda</div>
            <div className="font-mono-num font-bold text-slate-900 dark:text-slate-100 text-sm">
              {version.summary.scheduledHoursCount}
            </div>
          </div>
          <div className="bg-white/90 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 rounded-xl px-2.5 py-2">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Tareas en lista</div>
            <div className="font-mono-num font-bold text-slate-900 dark:text-slate-100 text-sm">
              {version.summary.tasksCount}
            </div>
          </div>
          <div className="bg-white/90 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 rounded-xl px-2.5 py-2">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Entradas diario</div>
            <div className="font-mono-num font-bold text-slate-900 dark:text-slate-100 text-sm">
              {version.summary.diaryEntriesCount}
            </div>
          </div>
          <div className="bg-white/90 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 rounded-xl px-2.5 py-2">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Síntesis / Clúster</div>
            <div className="font-mono-num font-bold text-slate-900 dark:text-slate-100 text-sm">
              {version.summary.clustersCount}
            </div>
          </div>
        </div>

        {version.summary.sampleHighlights.length > 0 && (
          <div className="bg-white/90 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 rounded-xl p-2.5 space-y-1">
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Vista rápida de bloques
            </div>
            <ul className="space-y-1 text-xs text-slate-800 dark:text-slate-200">
              {version.summary.sampleHighlights.map((item, idx) => (
                <li key={idx} className="break-words font-medium">
                  • {item}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="space-y-2">
        <button
          type="button"
          disabled={resolving}
          onClick={props.onInspectFull}
          className={`w-full py-2 px-3 rounded-xl font-bold text-xs border flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 ${inspectBtnClasses}`}
        >
          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Ver completa {props.badge}</span>
        </button>

        <button
          type="button"
          disabled={resolving}
          onClick={props.onSelect}
          className={`w-full py-2.5 px-3.5 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60 ${btnClasses}`}
        >
          {isThisResolving ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              <span>Aplicando y sincronizando…</span>
            </>
          ) : (
            <>
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              <span>Conservar {props.badge}</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}

export function SyncConflictModal({
  conflict,
  resolving,
  onChoose,
}: SyncConflictModalProps) {
  const [selectedChoice, setSelectedChoice] = useState<'existing' | 'incoming' | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('summary');
  const [section, setSection] = useState<InspectorSection>('agenda');
  const [onlyDiffs, setOnlyDiffs] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');

  const inspection = useMemo(() => {
    if (!conflict) return null;
    return buildConflictInspection(
      conflict.existingVersion.snapshot,
      conflict.incomingVersion.snapshot
    );
  }, [conflict]);

  const jsonPreviewText = useMemo(() => {
    if (!conflict || section !== 'json') return '';
    if (viewMode === 'full_a') {
      return JSON.stringify(conflict.existingVersion.snapshot, null, 2);
    }
    if (viewMode === 'full_b') {
      return JSON.stringify(conflict.incomingVersion.snapshot, null, 2);
    }
    return JSON.stringify(
      {
        versionA: conflict.existingVersion.snapshot,
        versionB: conflict.incomingVersion.snapshot,
      },
      null,
      2
    );
  }, [conflict, section, viewMode]);

  if (!conflict || !inspection) return null;

  const handleSelect = (choice: 'existing' | 'incoming') => {
    setSelectedChoice(choice);
    onChoose(choice);
  };

  const openMode = (nextMode: ViewMode) => {
    setViewMode(nextMode);
    if (nextMode === 'compare') {
      setOnlyDiffs(true);
    } else if (nextMode === 'full_a' || nextMode === 'full_b') {
      setOnlyDiffs(false);
    }
  };

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const matchesQuery = (text: string) =>
    !normalizedQuery || text.toLowerCase().includes(normalizedQuery);

  const visibleScheduleRows = inspection.scheduleRows.filter((row) => {
    if (viewMode === 'full_a' && !row.a) return false;
    if (viewMode === 'full_b' && !row.b) return false;
    if (onlyDiffs && row.status === 'same') return false;
    return matchesQuery(
      `${row.isoDate} ${row.hourLabel} ${JSON.stringify(row.a || '')} ${JSON.stringify(row.b || '')}`
    );
  });

  const visibleTaskRows = inspection.taskRows.filter((row) => {
    if (viewMode === 'full_a' && !row.a) return false;
    if (viewMode === 'full_b' && !row.b) return false;
    if (onlyDiffs && row.status === 'same') return false;
    return matchesQuery(
      `${row.bucket} ${JSON.stringify(row.a || '')} ${JSON.stringify(row.b || '')}`
    );
  });

  const visibleDiaryRows = inspection.diaryRows.filter((row) => {
    if (viewMode === 'full_a' && !row.a) return false;
    if (viewMode === 'full_b' && !row.b) return false;
    if (onlyDiffs && row.status === 'same') return false;
    return matchesQuery(
      `${row.fecha} ${row.a?.texto || ''} ${row.a?.diarioTipo || ''} ${row.b?.texto || ''} ${row.b?.diarioTipo || ''}`
    );
  });

  const visibleClusterRows = inspection.clusterRows.filter((row) => {
    if (viewMode === 'full_a' && !row.a) return false;
    if (viewMode === 'full_b' && !row.b) return false;
    if (onlyDiffs && row.status === 'same') return false;
    return matchesQuery(`${row.fecha} ${JSON.stringify(row.a || '')} ${JSON.stringify(row.b || '')}`);
  });

  const visibleStrategyRows = inspection.strategyRows.filter((row) => {
    if (viewMode === 'full_a' && !row.a) return false;
    if (viewMode === 'full_b' && !row.b) return false;
    if (onlyDiffs && row.status === 'same') return false;
    return matchesQuery(
      `${row.levelLabel} ${row.periodKey} ${row.a || ''} ${row.b || ''}`
    );
  });

  const sectionTabs: Array<{
    id: InspectorSection;
    label: string;
    count: number;
    diffs: number;
    icon: typeof Calendar;
  }> = [
    {
      id: 'agenda',
      label: 'Agenda',
      count: inspection.counts.agendaTotal,
      diffs: inspection.counts.agendaDiff,
      icon: Calendar,
    },
    {
      id: 'tasks',
      label: 'Tareas y rangos',
      count: inspection.counts.tasksTotal,
      diffs: inspection.counts.tasksDiff,
      icon: CheckSquare,
    },
    {
      id: 'diary',
      label: 'Diario',
      count: inspection.counts.diaryTotal,
      diffs: inspection.counts.diaryDiff,
      icon: BookOpen,
    },
    {
      id: 'clusters',
      label: 'Síntesis / Clúster',
      count: inspection.counts.clustersTotal,
      diffs: inspection.counts.clustersDiff,
      icon: Layers,
    },
    {
      id: 'strategy',
      label: 'Enfoques y Finanzas',
      count: inspection.counts.strategyTotal,
      diffs: inspection.counts.strategyDiff,
      icon: Compass,
    },
    {
      id: 'json',
      label: 'JSON completo',
      count: 0,
      diffs: 0,
      icon: Code2,
    },
  ];

  const isInspecting = viewMode !== 'summary';

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="sync-conflict-title"
      aria-describedby="sync-conflict-desc"
      className="fixed inset-0 z-[120] bg-slate-950/75 flex items-center justify-center p-2.5 sm:p-4"
    >
      <div
        className={`w-full ${
          isInspecting ? 'max-w-6xl' : 'max-w-4xl'
        } max-h-[94vh] flex flex-col overflow-hidden bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl`}
      >
        {/* Header fijo */}
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800 space-y-3 shrink-0">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300 shrink-0">
              <AlertTriangle className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="space-y-1 min-w-0 flex-1">
              <h2
                id="sync-conflict-title"
                className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white leading-snug"
              >
                Se detectaron datos sobrepuestos: revisa cada versión antes de elegir
              </h2>
              <p
                id="sync-conflict-desc"
                className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed"
              >
                Ninguna versión se borró. Puedes visualizar el contenido completo de la Versión A,
                la Versión B o compararlas lado a lado antes de decidir cuál conservar.
              </p>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-0.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1">
                  <CalendarClock className="w-3.5 h-3.5" aria-hidden="true" />
                  Detectado: {formatConflictDate(conflict.detectedAt)}
                </span>
                <span>·</span>
                <span>Evento: {conflict.slotLabel}</span>
                <span>·</span>
                <span className="text-amber-700 dark:text-amber-300">
                  {inspection.counts.totalDiffs} diferencia(s) detectada(s)
                </span>
              </div>
            </div>
          </div>

          {/* Selector de modo de visualización */}
          <div
            role="tablist"
            aria-label="Modo de visualización de versiones en conflicto"
            className="flex flex-wrap items-center gap-1.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'summary'}
              onClick={() => openMode('summary')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                viewMode === 'summary'
                  ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              Resumen
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'compare'}
              onClick={() => openMode('compare')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                viewMode === 'compare'
                  ? 'bg-amber-600 text-white'
                  : 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/60'
              }`}
            >
              <Columns2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Comparar lado a lado</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'full_a'}
              onClick={() => openMode('full_a')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                viewMode === 'full_a'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-800 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100 dark:hover:bg-indigo-900/60'
              }`}
            >
              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Versión A completa</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'full_b'}
              onClick={() => openMode('full_b')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                viewMode === 'full_b'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 dark:hover:bg-emerald-900/60'
              }`}
            >
              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Versión B completa</span>
            </button>
          </div>
        </div>

        {/* Cuerpo scrolleable */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
          {viewMode === 'summary' ? (
            <>
              {conflict.diffHighlights.length > 0 && (
                <div className="rounded-xl bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 p-3 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-amber-900 dark:text-amber-200">
                      Diferencias detectadas entre ambas versiones
                    </div>
                    <button
                      type="button"
                      onClick={() => openMode('compare')}
                      className="text-[11px] font-bold text-amber-800 dark:text-amber-200 underline cursor-pointer"
                    >
                      Inspeccionar cambios detalle a detalle →
                    </button>
                  </div>
                  <ul className="space-y-1 text-xs text-amber-900/90 dark:text-amber-100/90">
                    {conflict.diffHighlights.map((diff, idx) => (
                      <li key={idx}>• {diff}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <VersionCard
                  badge="Versión A"
                  title="Guardada previamente"
                  subtitle="Versión que ya estaba almacenada antes de la sobreposición"
                  version={conflict.existingVersion}
                  accent="indigo"
                  resolving={resolving}
                  selectedChoice={selectedChoice}
                  choiceKey="existing"
                  onInspectFull={() => openMode('full_a')}
                  onSelect={() => handleSelect('existing')}
                />
                <VersionCard
                  badge="Versión B"
                  title="Guardado superpuesto"
                  subtitle="Versión capturada en otra pestaña o dispositivo al mismo tiempo"
                  version={conflict.incomingVersion}
                  accent="emerald"
                  resolving={resolving}
                  selectedChoice={selectedChoice}
                  choiceKey="incoming"
                  onInspectFull={() => openMode('full_b')}
                  onSelect={() => handleSelect('incoming')}
                />
              </div>
            </>
          ) : (
            <div className="space-y-3.5">
              {/* Banner contextual de qué versión(es) se están visualizando */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                {(viewMode === 'compare' || viewMode === 'full_a') && (
                  <div className="rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/50 dark:bg-indigo-950/30 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-indigo-900 dark:text-indigo-200">
                      Versión A · {conflict.existingVersion.deviceLabel}
                    </span>
                    <span className="font-mono-num text-[11px] text-indigo-700 dark:text-indigo-300">
                      {formatConflictDate(conflict.existingVersion.savedAt)}
                    </span>
                  </div>
                )}
                {(viewMode === 'compare' || viewMode === 'full_b') && (
                  <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/30 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-emerald-900 dark:text-emerald-200">
                      Versión B · {conflict.incomingVersion.deviceLabel}
                    </span>
                    <span className="font-mono-num text-[11px] text-emerald-700 dark:text-emerald-300">
                      {formatConflictDate(conflict.incomingVersion.savedAt)}
                    </span>
                  </div>
                )}
              </div>

              {/* Pestañas de secciones + filtro */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  {sectionTabs.map((tab) => {
                    const Icon = tab.icon;
                    const active = section === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setSection(tab.id)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                          active
                            ? 'bg-indigo-600 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{tab.label}</span>
                        {tab.id !== 'json' && (
                          <span
                            className={`text-[10px] font-mono-num px-1.5 py-0.2 rounded ${
                              active
                                ? 'bg-white/20 text-white'
                                : tab.diffs > 0
                                  ? 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300'
                                  : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {tab.diffs > 0 ? `${tab.diffs} dif.` : tab.count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {section !== 'json' && (
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={onlyDiffs}
                        onChange={(e) => setOnlyDiffs(e.target.checked)}
                        className="rounded border-slate-300 text-amber-600 focus:ring-amber-500 cursor-pointer"
                      />
                      <span>Solo diferencias</span>
                    </label>
                    <div className="relative">
                      <Search
                        className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        type="search"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Filtrar fecha o texto…"
                        aria-label="Filtrar contenido de las versiones"
                        className="pl-8 pr-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-100 w-44 sm:w-52 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Sección 1: Agenda completa */}
              {section === 'agenda' && (
                <div className="space-y-2.5">
                  {visibleScheduleRows.length === 0 ? (
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                      {onlyDiffs
                        ? 'No hay diferencias en bloques de agenda con este filtro.'
                        : 'No hay bloques de agenda registrados en esta vista.'}
                    </div>
                  ) : (
                    visibleScheduleRows.map((row) => (
                      <div
                        key={row.key}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 p-3 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-xs font-bold text-slate-900 dark:text-slate-100 font-mono-num">
                            {row.isoDate} · {row.hourLabel}
                          </div>
                          <StatusBadge status={row.status} />
                        </div>

                        {viewMode === 'compare' ? (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                            <div className="space-y-1">
                              <div className="text-[10px] font-bold uppercase tracking-wide text-indigo-700 dark:text-indigo-300">
                                Versión A
                              </div>
                              <HourEntryDetails entry={row.a} accent="indigo" />
                            </div>
                            <div className="space-y-1">
                              <div className="text-[10px] font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
                                Versión B
                              </div>
                              <HourEntryDetails entry={row.b} accent="emerald" />
                            </div>
                          </div>
                        ) : viewMode === 'full_a' ? (
                          <HourEntryDetails entry={row.a} accent="indigo" />
                        ) : (
                          <HourEntryDetails entry={row.b} accent="emerald" />
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* Sección 2: Tareas y rangos */}
              {section === 'tasks' && (
                <div className="space-y-2.5">
                  {visibleTaskRows.length === 0 ? (
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                      {onlyDiffs
                        ? 'No hay diferencias en tareas o rangos.'
                        : 'No hay tareas registradas en esta vista.'}
                    </div>
                  ) : (
                    visibleTaskRows.map((row) => (
                      <div
                        key={row.key}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                            {row.bucket}
                          </span>
                          <StatusBadge status={row.status} />
                        </div>

                        <div
                          className={`grid grid-cols-1 ${
                            viewMode === 'compare' ? 'md:grid-cols-2' : ''
                          } gap-2.5`}
                        >
                          {(viewMode === 'compare' || viewMode === 'full_a') && (
                            <div className="rounded-lg border border-indigo-200/80 dark:border-indigo-900/70 bg-white dark:bg-slate-900 p-2.5 text-xs space-y-1">
                              {viewMode === 'compare' && (
                                <div className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300">
                                  Versión A
                                </div>
                              )}
                              {row.a ? (
                                <>
                                  <div className="font-bold text-slate-900 dark:text-slate-100 break-words">
                                    {row.a.hecha ? '✓ ' : ''}
                                    {row.a.titulo}
                                  </div>
                                  <div className="text-[11px] text-slate-600 dark:text-slate-400">
                                    {row.a.categoria} · Prioridad {row.a.prioridad} · {row.a.detalle}
                                  </div>
                                </>
                              ) : (
                                <div className="italic text-slate-400">No existe en Versión A</div>
                              )}
                            </div>
                          )}

                          {(viewMode === 'compare' || viewMode === 'full_b') && (
                            <div className="rounded-lg border border-emerald-200/80 dark:border-emerald-900/70 bg-white dark:bg-slate-900 p-2.5 text-xs space-y-1">
                              {viewMode === 'compare' && (
                                <div className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                                  Versión B
                                </div>
                              )}
                              {row.b ? (
                                <>
                                  <div className="font-bold text-slate-900 dark:text-slate-100 break-words">
                                    {row.b.hecha ? '✓ ' : ''}
                                    {row.b.titulo}
                                  </div>
                                  <div className="text-[11px] text-slate-600 dark:text-slate-400">
                                    {row.b.categoria} · Prioridad {row.b.prioridad} · {row.b.detalle}
                                  </div>
                                </>
                              ) : (
                                <div className="italic text-slate-400">No existe en Versión B</div>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* Sección 3: Diario completo */}
              {section === 'diary' && (
                <div className="space-y-2.5">
                  {visibleDiaryRows.length === 0 ? (
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                      {onlyDiffs
                        ? 'No hay diferencias en entradas de diario.'
                        : 'No hay entradas de diario en esta vista.'}
                    </div>
                  ) : (
                    visibleDiaryRows.map((row) => (
                      <div
                        key={row.key}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold font-mono-num text-slate-800 dark:text-slate-200">
                            {row.fecha || 'Sin fecha'}
                          </span>
                          <StatusBadge status={row.status} />
                        </div>

                        <div
                          className={`grid grid-cols-1 ${
                            viewMode === 'compare' ? 'md:grid-cols-2' : ''
                          } gap-2.5`}
                        >
                          {(viewMode === 'compare' || viewMode === 'full_a') && (
                            <div className="rounded-lg border border-indigo-200/80 dark:border-indigo-900/70 bg-white dark:bg-slate-900 p-2.5 text-xs space-y-1">
                              {viewMode === 'compare' && (
                                <div className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300">
                                  Versión A
                                </div>
                              )}
                              {row.a ? (
                                <>
                                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                    {row.a.diarioTipo}
                                    {row.a.proyecto ? ` · ${row.a.proyecto}` : ''}
                                    {row.a.canon ? ` · ${row.a.canon}` : ''}
                                  </div>
                                  <div className="text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words leading-relaxed">
                                    {row.a.texto || '(Solo dibujo / sin texto)'}
                                  </div>
                                </>
                              ) : (
                                <div className="italic text-slate-400">No existe en Versión A</div>
                              )}
                            </div>
                          )}

                          {(viewMode === 'compare' || viewMode === 'full_b') && (
                            <div className="rounded-lg border border-emerald-200/80 dark:border-emerald-900/70 bg-white dark:bg-slate-900 p-2.5 text-xs space-y-1">
                              {viewMode === 'compare' && (
                                <div className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                                  Versión B
                                </div>
                              )}
                              {row.b ? (
                                <>
                                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                    {row.b.diarioTipo}
                                    {row.b.proyecto ? ` · ${row.b.proyecto}` : ''}
                                    {row.b.canon ? ` · ${row.b.canon}` : ''}
                                  </div>
                                  <div className="text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words leading-relaxed">
                                    {row.b.texto || '(Solo dibujo / sin texto)'}
                                  </div>
                                </>
                              ) : (
                                <div className="italic text-slate-400">No existe en Versión B</div>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* Sección 4: Síntesis / Clústeres */}
              {section === 'clusters' && (
                <div className="space-y-2.5">
                  {visibleClusterRows.length === 0 ? (
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                      {onlyDiffs
                        ? 'No hay diferencias en síntesis o clústeres.'
                        : 'No hay síntesis registradas en esta vista.'}
                    </div>
                  ) : (
                    visibleClusterRows.map((row) => (
                      <div
                        key={row.key}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold font-mono-num text-slate-800 dark:text-slate-200">
                            {row.fecha}
                          </span>
                          <StatusBadge status={row.status} />
                        </div>
                        <div
                          className={`grid grid-cols-1 ${
                            viewMode === 'compare' ? 'md:grid-cols-2' : ''
                          } gap-2.5`}
                        >
                          {(viewMode === 'compare' || viewMode === 'full_a') && (
                            <div className="rounded-lg border border-indigo-200/80 dark:border-indigo-900/70 bg-white dark:bg-slate-900 p-2.5 text-xs space-y-1">
                              {viewMode === 'compare' && (
                                <div className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300">
                                  Versión A
                                </div>
                              )}
                              {row.a ? (
                                <>
                                  {CONFLICT_CLUSTER_FIELD_LABELS.map(({ key, label }) => {
                                    const val = row.a?.[key];
                                    if (typeof val !== 'string' || !val.trim()) return null;
                                    return (
                                      <div key={key} className="break-words whitespace-pre-wrap">
                                        <span className="font-semibold text-slate-600 dark:text-slate-400">
                                          {label}:
                                        </span>{' '}
                                        <span className="text-slate-800 dark:text-slate-200">
                                          {val}
                                        </span>
                                      </div>
                                    );
                                  })}
                                  {row.a.logroConseguido && (
                                    <div className="text-emerald-700 dark:text-emerald-300 font-semibold">
                                      ✓ Logro del día marcado como conseguido
                                    </div>
                                  )}
                                </>
                              ) : (
                                <div className="italic text-slate-400">Sin datos en Versión A</div>
                              )}
                            </div>
                          )}

                          {(viewMode === 'compare' || viewMode === 'full_b') && (
                            <div className="rounded-lg border border-emerald-200/80 dark:border-emerald-900/70 bg-white dark:bg-slate-900 p-2.5 text-xs space-y-1">
                              {viewMode === 'compare' && (
                                <div className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                                  Versión B
                                </div>
                              )}
                              {row.b ? (
                                <>
                                  {CONFLICT_CLUSTER_FIELD_LABELS.map(({ key, label }) => {
                                    const val = row.b?.[key];
                                    if (typeof val !== 'string' || !val.trim()) return null;
                                    return (
                                      <div key={key} className="break-words whitespace-pre-wrap">
                                        <span className="font-semibold text-slate-600 dark:text-slate-400">
                                          {label}:
                                        </span>{' '}
                                        <span className="text-slate-800 dark:text-slate-200">
                                          {val}
                                        </span>
                                      </div>
                                    );
                                  })}
                                  {row.b.logroConseguido && (
                                    <div className="text-emerald-700 dark:text-emerald-300 font-semibold">
                                      ✓ Logro del día marcado como conseguido
                                    </div>
                                  )}
                                </>
                              ) : (
                                <div className="italic text-slate-400">Sin datos en Versión B</div>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* Sección 5: Enfoques estratégicos y Finanzas */}
              {section === 'strategy' && (
                <div className="space-y-3">
                  {/* Finanzas */}
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                        Resumen financiero e ingresos
                      </span>
                      <StatusBadge status={inspection.finances.changed ? 'modified' : 'same'} />
                    </div>
                    <div
                      className={`grid grid-cols-1 ${
                        viewMode === 'compare' ? 'md:grid-cols-2' : ''
                      } gap-2.5 text-xs`}
                    >
                      {(viewMode === 'compare' || viewMode === 'full_a') && (
                        <div className="rounded-lg border border-indigo-200/80 dark:border-indigo-900/70 bg-white dark:bg-slate-900 p-2.5 space-y-1">
                          <div className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300">
                            Versión A
                          </div>
                          <div>
                            Ganancia: <strong>${inspection.finances.a.totalGanancia.toLocaleString('es-CO')}</strong> ·
                            Deuda: <strong>${inspection.finances.a.totalDeuda.toLocaleString('es-CO')}</strong> ·
                            Pagado: <strong>${inspection.finances.a.totalPagado.toLocaleString('es-CO')}</strong> ·
                            Mes: <strong>${inspection.finances.a.llegadoEnElMes.toLocaleString('es-CO')}</strong>
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Ingresos registrados: {inspection.finances.ingresosA.length}
                          </div>
                        </div>
                      )}
                      {(viewMode === 'compare' || viewMode === 'full_b') && (
                        <div className="rounded-lg border border-emerald-200/80 dark:border-emerald-900/70 bg-white dark:bg-slate-900 p-2.5 space-y-1">
                          <div className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                            Versión B
                          </div>
                          <div>
                            Ganancia: <strong>${inspection.finances.b.totalGanancia.toLocaleString('es-CO')}</strong> ·
                            Deuda: <strong>${inspection.finances.b.totalDeuda.toLocaleString('es-CO')}</strong> ·
                            Pagado: <strong>${inspection.finances.b.totalPagado.toLocaleString('es-CO')}</strong> ·
                            Mes: <strong>${inspection.finances.b.llegadoEnElMes.toLocaleString('es-CO')}</strong>
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Ingresos registrados: {inspection.finances.ingresosB.length}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Enfoques */}
                  {visibleStrategyRows.length === 0 ? (
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-5 text-center text-xs text-slate-500 dark:text-slate-400">
                      {onlyDiffs
                        ? 'No hay diferencias en enfoques estratégicos.'
                        : 'No hay enfoques estratégicos registrados en esta vista.'}
                    </div>
                  ) : (
                    visibleStrategyRows.map((row) => (
                      <div
                        key={row.key}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                            {row.levelLabel} · {row.periodKey}
                          </span>
                          <StatusBadge status={row.status} />
                        </div>
                        <div
                          className={`grid grid-cols-1 ${
                            viewMode === 'compare' ? 'md:grid-cols-2' : ''
                          } gap-2.5 text-xs`}
                        >
                          {(viewMode === 'compare' || viewMode === 'full_a') && (
                            <div className="rounded-lg border border-indigo-200/80 dark:border-indigo-900/70 bg-white dark:bg-slate-900 p-2.5 whitespace-pre-wrap break-words">
                              {row.a || <span className="italic text-slate-400">Vacío en Versión A</span>}
                            </div>
                          )}
                          {(viewMode === 'compare' || viewMode === 'full_b') && (
                            <div className="rounded-lg border border-emerald-200/80 dark:border-emerald-900/70 bg-white dark:bg-slate-900 p-2.5 whitespace-pre-wrap break-words">
                              {row.b || <span className="italic text-slate-400">Vacío en Versión B</span>}
                            </div>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* Sección 6: JSON completo sin recortes */}
              {section === 'json' && (
                <div className="space-y-2">
                  <div className="text-xs text-slate-600 dark:text-slate-400">
                    Vista íntegra del archivo de datos{' '}
                    {viewMode === 'full_a'
                      ? '(Versión A completa)'
                      : viewMode === 'full_b'
                        ? '(Versión B completa)'
                        : '(Versión A y Versión B completas)'}
                    :
                  </div>
                  <pre className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-100 p-3.5 text-[11px] font-mono overflow-x-auto max-h-[48vh] leading-relaxed">
                    {jsonPreviewText}
                  </pre>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer fijo con decisiones siempre visibles */}
        <div className="px-4 sm:px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/95 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <button
            type="button"
            disabled={resolving}
            onClick={() => exportBothVersionsJson(conflict)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 cursor-pointer disabled:opacity-60"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Descargar ambas (.json)</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={resolving}
              onClick={() => handleSelect('existing')}
              className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {resolving && selectedChoice === 'existing' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>Conservar Versión A</span>
            </button>
            <button
              type="button"
              disabled={resolving}
              onClick={() => handleSelect('incoming')}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {resolving && selectedChoice === 'incoming' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>Conservar Versión B</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
