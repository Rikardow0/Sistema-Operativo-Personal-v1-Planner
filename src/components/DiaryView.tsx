import { useState } from 'react';
import { BTN, CARD, COLORES_SUBRAYADO, INP } from '../constants/catalogs';
import type {
  Categoria,
  DailyClusterEntry,
  DailyClusters,
  DiaNombre,
  DiarioMatrix,
  DiaryEntry,
  FechaDiaInfo,
  SchedulesByDate,
} from '../types/sop';
import { CanvasDrawingBoard } from './CanvasDrawingBoard';
import { ClusterSkillPanel } from './ClusterSkillPanel';

interface DiaryViewProps {
  fechaDiaActivo: FechaDiaInfo;
  fechasSemanaActiva: Record<DiaNombre, FechaDiaInfo>;
  dpHoy: { diario: string; proyecto: string };
  diarioMatrix: DiarioMatrix;
  categorias: Record<string, Categoria>;
  diaryEntries: DiaryEntry[];
  onSaveEntry: (entry: { texto: string; canon: string; color: string; img: string | null; notificar: boolean }) => void;
  onToggleNotify: (id: string) => void;
  onDeleteEntry: (id: string) => void;
  // Cluster props
  clusterTargetIso: string;
  onChangeClusterTargetIso: (iso: string) => void;
  datosManana: {
    info: { isoDate: string; etiquetaCorta: string };
    clusterStats: { llenos: number; total: number; faltantes: string[]; completo: boolean };
  };
  dailyClusters: DailyClusters;
  schedulesByDate: SchedulesByDate;
  anioBase: number;
  onSetCampoCluster: (isoDate: string, key: keyof DailyClusterEntry, valor: string) => void;
  onNavigateToHour: (dateObj: Date, hora: number) => void;
  onSyncClusterWithDayFocus: (isoDate: string, text: string) => void;
  banner: React.ReactNode;
  showToast: (msg: string) => void;
}

export function DiaryView({
  fechaDiaActivo,
  fechasSemanaActiva,
  dpHoy,
  diarioMatrix,
  categorias,
  diaryEntries,
  onSaveEntry,
  onToggleNotify,
  onDeleteEntry,
  clusterTargetIso,
  onChangeClusterTargetIso,
  datosManana,
  dailyClusters,
  schedulesByDate,
  anioBase,
  onSetCampoCluster,
  onNavigateToHour,
  onSyncClusterWithDayFocus,
  banner,
  showToast,
}: DiaryViewProps) {
  const [nota, setNota] = useState('');
  const [canon, setCanon] = useState('Sin Asignar');
  const [color, setColor] = useState('amarillo');
  const [img, setImg] = useState<string | null>(null);
  const [notificar, setNotificar] = useState(true);

  const [q, setQ] = useState('');
  const [filtroDiario, setFiltroDiario] = useState('');
  const [filtroProyecto, setFiltroProyecto] = useState('');
  const [filtroCanon, setFiltroCanon] = useState('');
  const [filtroColor, setFiltroColor] = useState('');

  const bgSubrayado = (id: string) => COLORES_SUBRAYADO.find((c) => c.id === id)?.bg;

  const lista = diaryEntries.filter(
    (n) =>
      (!q || (n.texto || '').toLowerCase().includes(q.toLowerCase())) &&
      (!filtroCanon || n.canon === filtroCanon) &&
      (!filtroColor || n.color === filtroColor) &&
      (!filtroDiario || n.diarioTipo === filtroDiario) &&
      (!filtroProyecto || n.proyecto === filtroProyecto)
  );

  const handleSave = () => {
    if (!nota.trim() && !img) {
      showToast('Escribe una nota o adjunta un dibujo antes de guardar');
      return;
    }
    onSaveEntry({ texto: nota.trim(), canon, color, img, notificar });
    setNota('');
    setImg(null);
  };

  return (
    <div className="space-y-4 animate-fade-in">
      {banner}
      <ClusterSkillPanel
        targetIso={clusterTargetIso}
        onChangeTargetIso={onChangeClusterTargetIso}
        fechaDiaActivo={fechaDiaActivo}
        fechasSemanaActiva={fechasSemanaActiva}
        datosManana={datosManana}
        dailyClusters={dailyClusters}
        schedulesByDate={schedulesByDate}
        anioBase={anioBase}
        onSetCampoCluster={onSetCampoCluster}
        onNavigateToHour={onNavigateToHour}
        onSyncWithDayFocus={onSyncClusterWithDayFocus}
      />

      <div className={`${CARD} space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-slate-600 bg-slate-50 border border-slate-200 rounded-xl p-2.5">
          <span>
            {fechaDiaActivo.etiquetaCompleta} · Guardando en{' '}
            <strong className="text-slate-900">{dpHoy.diario}</strong>
          </span>
          <span>
            Proyecto: <strong className="text-slate-900">{dpHoy.proyecto}</strong>
          </span>
        </div>

        <textarea
          aria-label="Texto de la nota del diario"
          className={INP}
          rows={3}
          placeholder="Escribe una reflexión, aprendizaje o nota del día..."
          value={nota}
          onChange={(e) => setNota(e.target.value)}
          style={{ backgroundColor: bgSubrayado(color) }}
        />

        <div className="grid grid-cols-2 gap-2">
          <select aria-label="Canon de la nota" className={INP} value={canon} onChange={(e) => setCanon(e.target.value)}>
            {Object.keys(categorias).map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
          <select aria-label="Color de subrayado" className={INP} value={color} onChange={(e) => setColor(e.target.value)}>
            {COLORES_SUBRAYADO.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
        </div>

        <CanvasDrawingBoard
          onSaveDrawing={(dataUrl) => {
            setImg(dataUrl);
            showToast('Dibujo adjuntado (comprimido para IndexedDB)');
          }}
        />

        {img && (
          <div className="flex items-center gap-3">
            <img src={img} alt="Vista previa del dibujo adjunto" className="h-20 rounded-lg border border-slate-200" />
            <button
              type="button"
              onClick={() => setImg(null)}
              className="text-xs font-semibold text-rose-600 hover:underline cursor-pointer"
            >
              Quitar dibujo
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="text-xs font-semibold text-slate-700 flex items-center gap-2">
            <input type="checkbox" checked={notificar} onChange={(e) => setNotificar(e.target.checked)} />
            Incluir en la Barra de Noticias
          </label>
          <button type="button" className={BTN} onClick={handleSave}>
            Guardar nota
          </button>
        </div>
      </div>

      <div className={`${CARD} grid grid-cols-1 md:grid-cols-5 gap-2`}>
        <input
          aria-label="Buscar en el diario"
          className={INP}
          placeholder="Buscar texto..."
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select aria-label="Filtrar por diario" className={INP} value={filtroDiario} onChange={(e) => setFiltroDiario(e.target.value)}>
          <option value="">Todos los Diarios</option>
          {diarioMatrix.catalogoDiarios.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
        <select aria-label="Filtrar por proyecto" className={INP} value={filtroProyecto} onChange={(e) => setFiltroProyecto(e.target.value)}>
          <option value="">Todos los Proyectos</option>
          {diarioMatrix.catalogoProyectos.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <select aria-label="Filtrar por canon" className={INP} value={filtroCanon} onChange={(e) => setFiltroCanon(e.target.value)}>
          <option value="">Todos los cánones</option>
          {Object.keys(categorias).map((k) => (
            <option key={k} value={k}>
              {k}
            </option>
          ))}
        </select>
        <select aria-label="Filtrar por color" className={INP} value={filtroColor} onChange={(e) => setFiltroColor(e.target.value)}>
          <option value="">Todos los colores</option>
          {COLORES_SUBRAYADO.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nombre}
            </option>
          ))}
        </select>
      </div>

      {lista.length === 0 ? (
        <div className="bg-slate-50 border border-dashed border-slate-300 rounded-2xl p-6 text-center text-xs text-slate-500">
          No hay notas que coincidan con el filtro actual.
        </div>
      ) : (
        lista.map((n) => (
          <article key={n.id} className={CARD}>
            <div className="flex flex-wrap justify-between items-center gap-2 text-xs text-slate-500">
              <span>
                {n.fecha} · {n.diarioTipo} · {n.proyecto} · {n.canon}
              </span>
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-1 cursor-pointer text-indigo-700 font-semibold">
                  <input
                    type="checkbox"
                    checked={n.notificar !== false}
                    onChange={() => onToggleNotify(n.id)}
                  />
                  Noticias
                </label>
                <button
                  type="button"
                  onClick={() => onDeleteEntry(n.id)}
                  className="text-rose-600 font-semibold hover:underline cursor-pointer"
                >
                  Eliminar
                </button>
              </div>
            </div>
            {n.texto && (
              <p className="text-sm font-medium text-slate-900 mt-2 px-2 py-1 rounded" style={{ backgroundColor: bgSubrayado(n.color) }}>
                {n.texto}
              </p>
            )}
            {n.img && (
              <img src={n.img} alt="Dibujo adjunto a la nota" className="mt-2 h-28 rounded-lg border border-slate-200" />
            )}
          </article>
        ))
      )}
    </div>
  );
}
