import { useState } from 'react';
import { BellRing, Clock, Download, ExternalLink, Smartphone, WifiOff, X } from 'lucide-react';
import type { MainTab } from '../types/sop';
import { useOnlineStatus, usePWAInstall } from '../utils/usePWAInstall';

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        title="Instalar S.O.P. como aplicación en tu PC o celular"
        className={`inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800/70 bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/70 text-indigo-700 dark:text-indigo-200 font-semibold transition-colors cursor-pointer whitespace-nowrap ${
          compact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1.5 text-xs'
        }`}
      >
        <Download className={compact ? 'w-3 h-3 shrink-0' : 'w-3.5 h-3.5 shrink-0'} aria-hidden="true" />
        <span className={compact ? 'hidden sm:inline' : 'hidden xl:inline'}>Instalar App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          title="Instalar en iPhone / iPad para activar notificaciones"
          className={`inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800/70 bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/70 text-indigo-700 dark:text-indigo-200 font-semibold transition-colors cursor-pointer whitespace-nowrap ${
            compact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1.5 text-xs'
          }`}
        >
          <Smartphone className={compact ? 'w-3 h-3 shrink-0' : 'w-3.5 h-3.5 shrink-0'} aria-hidden="true" />
          <span>Instalar iOS</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-2xl space-y-3"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Instalar en iPhone / iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  aria-label="Cerrar"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                En iPhone y iPad, Safari exige instalar la app en la pantalla de inicio para recibir notificaciones nativas:
              </p>
              <ol className="text-xs text-slate-700 dark:text-slate-200 space-y-1.5 list-decimal pl-4">
                <li>
                  Toca el botón <strong>Compartir</strong> en la barra inferior de Safari.
                </li>
                <li>
                  Desliza y selecciona <strong>Agregar a pantalla de inicio</strong>.
                </li>
                <li>
                  Abre <strong>S.O.P. V6</strong> desde el ícono nuevo y activa las notificaciones.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full mt-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold py-2.5 cursor-pointer"
              >
                Entendido
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-[70] flex items-center gap-2 rounded-xl bg-amber-600 text-white px-3 py-2 text-xs font-semibold shadow-lg"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>Sin conexión · tus alertas locales siguen activas</span>
    </div>
  );
}

export interface ActiveInAppAlert {
  id: string;
  titulo: string;
  mensaje: string;
  targetTab: MainTab;
  isoDate?: string;
  hour?: number;
  ruleId?: string;
  deliveredVia: 'service-worker' | 'window' | 'in-app-only';
}

export function ActiveNotificationBanner({
  alert,
  onOpen,
  onSnooze,
  onDismiss,
}: {
  alert: ActiveInAppAlert | null;
  onOpen: (alert: ActiveInAppAlert) => void;
  onSnooze: (alert: ActiveInAppAlert, minutes: number) => void;
  onDismiss: () => void;
}) {
  if (!alert) return null;

  return (
    <div
      role="alert"
      className="fixed top-4 right-4 z-[90] w-[calc(100vw-2rem)] max-w-sm rounded-2xl border border-indigo-300 dark:border-indigo-700 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md shadow-2xl p-4 animate-zoom-in"
    >
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-sm">
          <BellRing className="w-4 h-4" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100 leading-snug">
              {alert.titulo}
            </h4>
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Descartar alerta"
              className="p-0.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {alert.mensaje}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onOpen(alert)}
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold px-2.5 py-1.5 cursor-pointer"
            >
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
              Abrir
            </button>
            <button
              type="button"
              onClick={() => onSnooze(alert, 5)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-semibold px-2 py-1.5 cursor-pointer"
            >
              <Clock className="w-3 h-3" aria-hidden="true" />
              +5m
            </button>
            <button
              type="button"
              onClick={() => onSnooze(alert, 10)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-semibold px-2 py-1.5 cursor-pointer"
            >
              +10m
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
