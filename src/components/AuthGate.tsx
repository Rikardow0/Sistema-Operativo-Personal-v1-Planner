import { CheckCircle2, Cloud, Compass, HardDrive, Loader2, LogIn, RefreshCw, ShieldCheck, X } from 'lucide-react';
import type { CloudUser, GoogleAuthMethod } from '../utils/cloudSync';
import { getRecommendedGoogleAuthMethod, isEmbeddedIframe } from '../utils/cloudSync';

interface AuthGateProps {
  cloudAuthBusy: boolean;
  authStepLabel: string;
  authError: string | null;
  authSuggestRedirect: boolean;
  hasLocalBrowserData: boolean;
  onSignInGoogle: (method: GoogleAuthMethod) => void;
  onCancelAuth: () => void;
  onContinueLocal: () => void;
}

interface AuthLoadingScreenProps {
  cloudUser: CloudUser | null;
  statusLabel: string;
  onFallbackLocal?: () => void;
}

function GoogleGlyph() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47a5.54 5.54 0 0 1-2.4 3.63v3h3.88c2.27-2.09 3.54-5.17 3.54-8.87z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.09A12 12 0 0 0 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.29A7.22 7.22 0 0 1 4.9 12c0-.79.14-1.56.38-2.29V6.62H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l3.99-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.62l3.99 3.09c.95-2.85 3.6-4.96 6.72-4.96z"
      />
    </svg>
  );
}

function StepRow({ activeStep }: { activeStep: 1 | 2 | 3 }) {
  const steps = [
    { num: 1, label: 'Acceso' },
    { num: 2, label: 'Verificación' },
    { num: 3, label: 'Tus datos' },
  ] as const;

  return (
    <ol aria-label="Progreso de ingreso" className="grid grid-cols-3 gap-2">
      {steps.map((s) => {
        const done = activeStep > s.num;
        const current = activeStep === s.num;
        return (
          <li
            key={s.num}
            className={`rounded-xl px-2.5 py-2 border text-center transition-colors ${
              done
                ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-300'
                : current
                  ? 'bg-indigo-950/70 border-indigo-500/50 text-indigo-200'
                  : 'bg-slate-950/60 border-slate-800 text-slate-500'
            }`}
          >
            <div className="text-[10px] font-mono-num font-bold uppercase tracking-wider">
              {done ? '✓ Listo' : `Paso ${s.num}`}
            </div>
            <div className="text-[11px] font-semibold mt-0.5 truncate">{s.label}</div>
          </li>
        );
      })}
    </ol>
  );
}

export function AuthLoadingScreen({ cloudUser, statusLabel, onFallbackLocal }: AuthLoadingScreenProps) {
  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-7 shadow-2xl space-y-5">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-indigo-600/20 border border-indigo-500/40 text-indigo-300 flex items-center justify-center shrink-0">
            <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base font-bold text-white truncate">
              {cloudUser ? `Cuenta verificada · ${cloudUser.displayName || 'Google'}` : 'Iniciando S.O.P. V6…'}
            </h1>
            <p className="text-xs text-slate-400 truncate">
              {cloudUser?.email || 'Comprobando sesión guardada'}
            </p>
          </div>
        </div>

        <StepRow activeStep={cloudUser ? 3 : 2} />

        <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3.5 text-xs text-slate-300 flex items-center gap-2.5">
          {cloudUser ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
          ) : (
            <Compass className="w-4 h-4 text-indigo-400 shrink-0" aria-hidden="true" />
          )}
          <span>{statusLabel}</span>
        </div>

        {onFallbackLocal && (
          <div className="text-center">
            <button
              type="button"
              onClick={onFallbackLocal}
              className="text-xs text-slate-400 hover:text-slate-200 underline cursor-pointer"
            >
              Abrir directamente en modo local
            </button>
          </div>
        )}
      </div>
    </main>
  );
}

export function AuthGate({
  cloudAuthBusy,
  authStepLabel,
  authError,
  authSuggestRedirect,
  hasLocalBrowserData,
  onSignInGoogle,
  onCancelAuth,
  onContinueLocal,
}: AuthGateProps) {
  const embedded = isEmbeddedIframe();
  const primaryMethod: GoogleAuthMethod = getRecommendedGoogleAuthMethod();
  const secondaryMethod: GoogleAuthMethod = primaryMethod === 'popup' ? 'redirect' : 'popup';

  return (
    <main className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-5 sm:p-7 shadow-2xl space-y-5">
        {/* Encabezado S.O.P. V6 */}
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-indigo-600 flex items-center justify-center shrink-0 shadow-lg shadow-indigo-950/50">
            <Compass className="w-6 h-6 text-white" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl font-extrabold tracking-tight text-white">S.O.P. V6</h1>
            <p className="text-xs text-slate-400 truncate">Sistema Operativo Personal · Acceso a tu espacio</p>
          </div>
        </div>

        {/* Progreso visual en 3 pasos */}
        <StepRow activeStep={cloudAuthBusy ? 2 : 1} />

        {/* Aviso si ya existen datos guardados localmente en el navegador */}
        {hasLocalBrowserData && (
          <div className="bg-emerald-950/40 border border-emerald-500/30 rounded-xl p-3 text-xs text-emerald-200 flex items-start gap-2.5 leading-relaxed">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              Detectamos tu agenda guardada en este navegador. Puedes entrar directo o enlazar tu cuenta de Google para subirla a la nube sin perder nada.
            </span>
          </div>
        )}

        {/* Estado activo de verificación con opción de cancelar si se queda esperando */}
        {cloudAuthBusy && (
          <div
            role="status"
            aria-live="polite"
            className="bg-indigo-950/70 border border-indigo-500/40 text-indigo-100 text-xs rounded-xl p-3.5 space-y-2.5"
          >
            <div className="flex items-center gap-2 font-semibold">
              <Loader2 className="w-4 h-4 animate-spin text-indigo-300 shrink-0" aria-hidden="true" />
              <span>{authStepLabel || 'Conectando con Google…'}</span>
            </div>
            <div className="flex items-center justify-between gap-2 text-[11px] text-indigo-300">
              <span>Al completar la verificación entrarás automáticamente a tus datos.</span>
              <button
                type="button"
                onClick={onCancelAuth}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900/90 hover:bg-slate-800 text-slate-100 font-semibold shrink-0 cursor-pointer"
              >
                <X className="w-3 h-3" aria-hidden="true" />
                <span>Cancelar</span>
              </button>
            </div>
          </div>
        )}

        {/* Diagnóstico claro y recuperación directa ante cualquier error */}
        {authError && !cloudAuthBusy && (
          <div
            role="alert"
            className="bg-rose-950/70 border border-rose-500/40 text-rose-100 text-xs rounded-xl p-3.5 space-y-2.5 leading-relaxed"
          >
            <p>{authError}</p>
            <div className="flex flex-wrap gap-2">
              {authSuggestRedirect && !embedded && (
                <button
                  type="button"
                  onClick={() => onSignInGoogle('redirect')}
                  className="bg-white text-slate-950 hover:bg-slate-100 font-semibold text-xs px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Ingresar en esta pestaña (sin popup)</span>
                </button>
              )}
              <button
                type="button"
                onClick={onContinueLocal}
                className="bg-slate-800 hover:bg-slate-700 text-white font-semibold text-xs px-3 py-1.5 rounded-lg cursor-pointer"
              >
                Usar guardado local ahora
              </button>
            </div>
          </div>
        )}

        {/* Opciones de acceso integradas en tarjetas claras (sin ventanas innecesarias) */}
        <div className="space-y-3">
          {/* Opción 1: Cuenta de Google */}
          <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-white flex items-center gap-1.5 whitespace-nowrap">
                <Cloud className="w-3.5 h-3.5 text-indigo-400 shrink-0" aria-hidden="true" />
                <span>Perfil en la nube</span>
              </span>
              <span className="text-[11px] font-medium text-indigo-300 whitespace-nowrap">
                {primaryMethod === 'redirect' ? 'Misma pestaña · sin popup' : 'Verificación directa Google'}
              </span>
            </div>

            <button
              type="button"
              disabled={cloudAuthBusy}
              onClick={() => onSignInGoogle(primaryMethod)}
              className="w-full bg-white hover:bg-slate-100 text-slate-950 font-bold text-sm py-3 px-4 rounded-xl transition-colors flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60 shadow-md"
            >
              <GoogleGlyph />
              <span className="whitespace-nowrap">
                {cloudAuthBusy ? 'Verificando cuenta de Google…' : 'Ingresar con mi cuenta de Google'}
              </span>
            </button>

            {!embedded && (
              <button
                type="button"
                disabled={cloudAuthBusy}
                onClick={() => onSignInGoogle(secondaryMethod)}
                className="w-full text-[11px] font-semibold text-slate-400 hover:text-slate-200 py-1 inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <LogIn className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>
                  {secondaryMethod === 'redirect'
                    ? 'Alternativa sin ventana: ingresar en esta pestaña'
                    : 'Prefiero usar ventana emergente'}
                </span>
              </button>
            )}
          </div>

          {/* Opción 2: Continuar sin cuenta (guardado persistente en el navegador) */}
          <div className="bg-slate-950/50 border border-slate-800/80 rounded-xl p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-200 flex items-center gap-1.5 whitespace-nowrap">
                <HardDrive className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                <span>Sin cuenta · Este navegador</span>
              </span>
              <span className="text-[11px] text-slate-400 whitespace-nowrap">IndexedDB</span>
            </div>
            <button
              type="button"
              disabled={cloudAuthBusy}
              onClick={onContinueLocal}
              className="w-full bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 font-semibold text-sm py-2.5 px-4 rounded-xl transition-colors cursor-pointer disabled:opacity-60"
            >
              Continuar sin cuenta (guardar en navegador)
            </button>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Usa toda la plataforma de inmediato. Tus datos quedan guardados en este navegador y podrás vincular tu correo de Google más adelante sin perder nada.
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}
