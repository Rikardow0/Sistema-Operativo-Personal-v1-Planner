import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  isQuotaError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      isQuotaError: false,
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const msg = error?.message || 'Error inesperado en la aplicación';
    return {
      hasError: true,
      errorMessage: msg,
      isQuotaError: msg.toLowerCase().includes('quota exceeded'),
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('S.O.P. V6 ErrorBoundary:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4 shadow-2xl">
            <h1 className="text-lg font-bold text-white">
              {this.state.isQuotaError
                ? 'Límite diario de Firestore alcanzado'
                : 'Ocurrió un error al sincronizar'}
            </h1>
            <p className="text-xs text-slate-300 leading-relaxed">
              {this.state.isQuotaError
                ? 'Se superó la cuota gratuita diaria de Cloud Firestore. La cuota se restablece al día siguiente; tus datos locales en IndexedDB siguen seguros.'
                : 'La aplicación detectó un problema durante una operación de datos. Puedes recargar para continuar trabajando con tu copia local.'}
            </p>
            <div className="text-[11px] font-mono bg-slate-950 border border-slate-800 rounded-xl p-3 text-rose-300 break-words max-h-36 overflow-y-auto">
              {this.state.errorMessage}
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs py-2.5 rounded-xl cursor-pointer"
            >
              Recargar aplicación
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
