import { Clock, Shuffle, SlidersHorizontal, Play } from 'lucide-react';
import type { NewsConfig, NewsItem } from '../types/sop';

interface NewsTickerProps {
  newsConfig: NewsConfig;
  poolNoticias: NewsItem[];
  newsIdx: number;
  newsRep: number;
  tickerCycleKey: number;
  datosManana: {
    info: { diaNombre: string; diaNumero: number; etiquetaCompleta: string };
    horasVacias: number[];
  };
  onOpenTomorrowPopup: () => void;
  onAnimationIteration: () => void;
  onAdvanceNews: () => void;
  onToggleRandom: () => void;
  onOpenNewsSettings: () => void;
}

export function NewsTicker({
  newsConfig,
  poolNoticias,
  newsIdx,
  newsRep,
  tickerCycleKey,
  datosManana,
  onOpenTomorrowPopup,
  onAnimationIteration,
  onAdvanceNews,
  onToggleRandom,
  onOpenNewsSettings,
}: NewsTickerProps) {
  if (!newsConfig.mostrarBarra || poolNoticias.length === 0) return null;

  const noticiaActual = poolNoticias[newsIdx % poolNoticias.length] || poolNoticias[0];
  const segPorPase = Math.max(4, Number(newsConfig.intervaloSeg) || 14) * 4;
  const hvManana = datosManana.horasVacias;
  const resumenHv =
    hvManana.length === 0
      ? '0h vacías'
      : `${hvManana.length}h vacías (${hvManana
          .slice(0, 4)
          .map((h) => `${String(h).padStart(2, '0')}h`)
          .join(', ')}${hvManana.length > 4 ? '…' : ''})`;

  return (
    <div
      role="region"
      aria-label="Barra de noticias y alertas del S.O.P."
      className="bg-slate-950 text-white border-b border-slate-800 px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs"
    >
      <button
        type="button"
        onClick={onOpenTomorrowPopup}
        aria-label={`Inspeccionar día siguiente ${datosManana.info.etiquetaCompleta}`}
        className={`shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 border transition-colors whitespace-nowrap cursor-pointer ${
          hvManana.length > 0
            ? 'bg-rose-950/80 border-rose-500/50 text-rose-200 hover:bg-rose-900'
            : 'bg-emerald-950/80 border-emerald-500/50 text-emerald-200 hover:bg-emerald-900'
        }`}
      >
        <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span className="tabular-nums">
          Mañana ({datosManana.info.diaNombre.slice(0, 3)} {datosManana.info.diaNumero}): {resumenHv}
        </span>
      </button>

      <div className="flex items-center gap-2 min-w-[180px] flex-1 overflow-hidden bg-slate-900/90 border border-slate-800 rounded-lg px-2.5 py-1">
        <span
          className="shrink-0 text-[11px] font-bold tracking-tight whitespace-nowrap"
          style={{ color: noticiaActual.color }}
        >
          {noticiaActual.tipo}
        </span>
        <span className="text-slate-600" aria-hidden="true">
          ·
        </span>
        <div className="sop-ticker-viewport">
          <div
            key={`${newsIdx}-${tickerCycleKey}`}
            className="sop-ticker-item font-medium text-slate-100"
            style={{
              animationName: 'sopTickerMarquee',
              animationDuration: `${segPorPase}s`,
              animationTimingFunction: 'linear',
              animationIterationCount: 5,
              animationFillMode: 'forwards',
            }}
            onAnimationIteration={onAnimationIteration}
            onAnimationEnd={onAdvanceNews}
          >
            {noticiaActual.texto}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <span className="text-[11px] font-mono-num text-slate-400 px-1 hidden sm:inline">
          Rep {newsRep}/5 · {(newsIdx % poolNoticias.length) + 1}/{poolNoticias.length}
        </span>
        <button
          type="button"
          onClick={onAdvanceNews}
          aria-label="Siguiente noticia"
          className="bg-slate-800 hover:bg-slate-700 text-cyan-300 px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap cursor-pointer"
        >
          {newsConfig.modoRandom ? (
            <>
              <Shuffle className="w-3 h-3" aria-hidden="true" />
              <span>Azar</span>
            </>
          ) : (
            <>
              <Play className="w-3 h-3" aria-hidden="true" />
              <span>Sig</span>
            </>
          )}
        </button>
        <button
          type="button"
          onClick={onToggleRandom}
          aria-pressed={newsConfig.modoRandom}
          className={`px-2 py-1 rounded-lg text-[11px] font-semibold border whitespace-nowrap cursor-pointer ${
            newsConfig.modoRandom
              ? 'bg-indigo-600/30 border-indigo-400 text-indigo-200'
              : 'bg-slate-900 border-slate-700 text-slate-400'
          }`}
        >
          {newsConfig.modoRandom ? 'Aleatorio' : 'Orden'}
        </button>
        <button
          type="button"
          onClick={onOpenNewsSettings}
          aria-label="Configurar barra de noticias"
          className="bg-slate-800 hover:bg-slate-700 text-slate-300 p-1.5 rounded-lg cursor-pointer"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
