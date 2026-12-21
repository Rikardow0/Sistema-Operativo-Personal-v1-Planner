import { useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Download,
  Laptop,
  Loader2,
  Smartphone,
} from 'lucide-react';
import type { SyncConflictRecord, SyncConflictVersion } from '../types/sop';

interface SyncConflictModalProps {
  conflict: SyncConflictRecord | null;
  resolving: boolean;
  onChoose: (choice: 'existing' | 'incoming') => void;
}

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

function VersionCard(props: {
  badge: string;
  title: string;
  subtitle: string;
  version: SyncConflictVersion;
  accent: 'indigo' | 'emerald';
  resolving: boolean;
  selectedChoice: 'existing' | 'incoming' | null;
  choiceKey: 'existing' | 'incoming';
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
    accent === 'indigo'
      ? 'bg-indigo-600 text-white'
      : 'bg-emerald-600 text-white';
  const btnClasses =
    accent === 'indigo'
      ? 'bg-indigo-600 hover:bg-indigo-700 text-white'
      : 'bg-emerald-600 hover:bg-emerald-700 text-white';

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
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {props.subtitle}
            </p>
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
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Horas en agenda
            </div>
            <div className="font-mono-num font-bold text-slate-900 dark:text-slate-100 text-sm">
              {version.summary.scheduledHoursCount}
            </div>
          </div>
          <div className="bg-white/90 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 rounded-xl px-2.5 py-2">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Tareas en lista
            </div>
            <div className="font-mono-num font-bold text-slate-900 dark:text-slate-100 text-sm">
              {version.summary.tasksCount}
            </div>
          </div>
          <div className="bg-white/90 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 rounded-xl px-2.5 py-2">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Entradas diario
            </div>
            <div className="font-mono-num font-bold text-slate-900 dark:text-slate-100 text-sm">
              {version.summary.diaryEntriesCount}
            </div>
          </div>
          <div className="bg-white/90 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 rounded-xl px-2.5 py-2">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Síntesis / Clúster
            </div>
            <div className="font-mono-num font-bold text-slate-900 dark:text-slate-100 text-sm">
              {version.summary.clustersCount}
            </div>
          </div>
        </div>

        {version.summary.sampleHighlights.length > 0 && (
          <div className="bg-white/90 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 rounded-xl p-2.5 space-y-1">
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Últimos bloques registrados
            </div>
            <ul className="space-y-1 text-xs text-slate-800 dark:text-slate-200">
              {version.summary.sampleHighlights.map((item, idx) => (
                <li key={idx} className="truncate font-medium">
                  • {item}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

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
  );
}

export function SyncConflictModal({
  conflict,
  resolving,
  onChoose,
}: SyncConflictModalProps) {
  const [selectedChoice, setSelectedChoice] = useState<'existing' | 'incoming' | null>(null);

  if (!conflict) return null;

  const handleSelect = (choice: 'existing' | 'incoming') => {
    setSelectedChoice(choice);
    onChoose(choice);
  };

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="sync-conflict-title"
      aria-describedby="sync-conflict-desc"
      className="fixed inset-0 z-[120] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
    >
      <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl p-4 sm:p-6 space-y-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300 shrink-0">
            <AlertTriangle className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="space-y-1 min-w-0">
            <h2
              id="sync-conflict-title"
              className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white leading-snug"
            >
              Se detectaron datos sobrepuestos entre dispositivos o pestañas
            </h2>
            <p
              id="sync-conflict-desc"
              className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed"
            >
              Para proteger tu agenda, ninguna versión se borró. Elige cuál versión deseas conservar
              como definitiva; la elegida se guardará ahora y se sincronizará con todos tus
              dispositivos.
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1">
                <CalendarClock className="w-3.5 h-3.5" aria-hidden="true" />
                Detectado: {formatConflictDate(conflict.detectedAt)}
              </span>
              <span>·</span>
              <span>Evento: {conflict.slotLabel}</span>
            </div>
          </div>
        </div>

        {conflict.diffHighlights.length > 0 && (
          <div className="rounded-xl bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 p-3 space-y-1.5">
            <div className="text-xs font-bold text-amber-900 dark:text-amber-200">
              Diferencias detectadas entre ambas versiones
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
            onSelect={() => handleSelect('existing')}
          />
          <VersionCard
            badge="Versión B"
            title="Auto-guardado superpuesto"
            subtitle="Versión capturada en otra pestaña o dispositivo al mismo tiempo"
            version={conflict.incomingVersion}
            accent="emerald"
            resolving={resolving}
            selectedChoice={selectedChoice}
            choiceKey="incoming"
            onSelect={() => handleSelect('incoming')}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Si deseas revisar ambas con calma, descarga una copia de respaldo antes de elegir.
          </p>
          <button
            type="button"
            disabled={resolving}
            onClick={() => exportBothVersionsJson(conflict)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 cursor-pointer disabled:opacity-60"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Descargar respaldo de ambas (.json)</span>
          </button>
        </div>
      </div>
    </div>
  );
}
