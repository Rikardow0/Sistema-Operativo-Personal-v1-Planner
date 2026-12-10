import { useEffect, useRef, useState } from 'react';
import { Brush, Trash2, Paperclip } from 'lucide-react';

interface CanvasDrawingBoardProps {
  onSaveDrawing: (dataUrl: string) => void;
}

export function CanvasDrawingBoard({ onSaveDrawing }: CanvasDrawingBoardProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [strokeColor, setStrokeColor] = useState('#4f46e5');
  const [strokeWidth, setStrokeWidth] = useState(4);

  useEffect(() => {
    const c = canvasRef.current;
    if (c) {
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, c.width, c.height);
      }
    }
  }, []);

  const getCoords = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    const c = canvasRef.current!;
    const r = c.getBoundingClientRect();
    const sX = c.width / r.width;
    const sY = c.height / r.height;
    if ('touches' in e && e.touches.length > 0) {
      return {
        x: (e.touches[0].clientX - r.left) * sX,
        y: (e.touches[0].clientY - r.top) * sY,
      };
    }
    const me = e as React.MouseEvent<HTMLCanvasElement>;
    return {
      x: (me.clientX - r.left) * sX,
      y: (me.clientY - r.top) * sY,
    };
  };

  const startDraw = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const { x, y } = getCoords(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    setIsDrawing(true);
  };

  const draw = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const { x, y } = getCoords(e);
    ctx.lineTo(x, y);
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = strokeWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
  };

  const stopDraw = () => setIsDrawing(false);

  const clearCanvas = () => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, c.width, c.height);
    }
  };

  const handleSave = () => {
    const c = canvasRef.current;
    if (!c) return;
    // Guardar en WebP/JPEG comprimido para optimizar peso en IndexedDB
    let dataUrl = c.toDataURL('image/webp', 0.8);
    if (!dataUrl.startsWith('data:image/webp')) {
      dataUrl = c.toDataURL('image/jpeg', 0.82);
    }
    onSaveDrawing(dataUrl);
  };

  return (
    <div className="bg-slate-50/70 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-2xl p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <span className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
          <Brush className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
          Pizarra táctil (Canvas)
        </span>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">
            <span className="sr-only">Color del trazo</span>
            <input
              type="color"
              aria-label="Color del trazo"
              value={strokeColor}
              onChange={(e) => setStrokeColor(e.target.value)}
              className="w-7 h-7 rounded cursor-pointer border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </label>
          <select
            aria-label="Grosor del trazo"
            value={strokeWidth}
            onChange={(e) => setStrokeWidth(Number(e.target.value))}
            className="text-xs border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 font-semibold bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200"
          >
            <option value={2}>Fino</option>
            <option value={4}>Medio</option>
            <option value={8}>Grueso</option>
          </select>
          <button
            type="button"
            onClick={clearCanvas}
            className="text-xs bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold px-2.5 py-1.5 rounded-lg flex items-center gap-1 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Limpiar</span>
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="text-xs bg-indigo-600 hover:bg-indigo-700 text-white font-semibold px-3 py-1.5 rounded-lg flex items-center gap-1 cursor-pointer"
          >
            <Paperclip className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Adjuntar dibujo</span>
          </button>
        </div>
      </div>
      <div
        data-spy-sensitive="true"
        className="border border-dashed border-slate-300 dark:border-slate-700 rounded-xl overflow-hidden touch-none bg-white"
      >
        <canvas
          ref={canvasRef}
          width={600}
          height={220}
          data-testid="diary-canvas"
          onMouseDown={startDraw}
          onMouseMove={draw}
          onMouseUp={stopDraw}
          onMouseLeave={stopDraw}
          onTouchStart={startDraw}
          onTouchMove={draw}
          onTouchEnd={stopDraw}
          className="w-full h-[200px] cursor-crosshair block"
        />
      </div>
    </div>
  );
}
