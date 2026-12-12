import { useMemo, useRef, useState } from 'react';
import {
  CheckSquare,
  ClipboardPaste,
  ExternalLink,
  FileArchive,
  FolderInput,
  Loader2,
  Pin,
  Search,
  StickyNote,
  Tag,
  Upload,
} from 'lucide-react';
import { CARD, COLORES_SUBRAYADO, INP } from '../constants/catalogs';
import type {
  Categoria,
  DiarioMatrix,
  DiaryEntry,
  TaskItem,
} from '../types/sop';
import {
  convertKeepNotesToDiaryEntries,
  extractKeepNotesFromZip,
  extractPendingChecklistTasksFromKeepNotes,
  isKeepNoteAlreadyInDiary,
  parseGoogleKeepHtml,
  parseGoogleKeepJson,
  parsePastedKeepText,
  type ParsedKeepNote,
} from '../utils/googleKeepImport';

interface GoogleKeepImportPanelProps {
  defaultIsoDate: string;
  dpHoy: { diario: string; proyecto: string };
  diarioMatrix: DiarioMatrix;
  categorias: Record<string, Categoria>;
  diaryEntries: DiaryEntry[];
  existingTasks: TaskItem[];
  onImportNotes: (newEntries: DiaryEntry[], extraTasks: TaskItem[], summaryMsg: string) => void;
  showToast: (msg: string) => void;
}

export function GoogleKeepImportPanel({
  defaultIsoDate,
  dpHoy,
  diarioMatrix,
  categorias,
  diaryEntries,
  existingTasks,
  onImportNotes,
  showToast,
}: GoogleKeepImportPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [mode, setMode] = useState<'takeout' | 'paste'>('takeout');
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [pasteDraft, setPasteDraft] = useState('');

  // Parsed notes & selection state
  const [parsedNotes, setParsedNotes] = useState<ParsedKeepNote[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [searchQ, setSearchQ] = useState('');
  const [labelFilter, setLabelFilter] = useState('');
  const [includeArchived, setIncludeArchived] = useState(true);
  const [includeTrashed, setIncludeTrashed] = useState(false);

  // Destination mapping
  const [destDiario, setDestDiario] = useState(dpHoy.diario);
  const [destProyecto, setDestProyecto] = useState(dpHoy.proyecto);
  const [destCanon, setDestCanon] = useState('Sin Asignar');
  const [destColor, setDestColor] = useState<'keep' | 'amarillo' | 'verde' | 'azul' | 'rosa'>('keep');
  const [alsoExtractTasks, setAlsoExtractTasks] = useState(true);
  const [notifyInBar, setNotifyInBar] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadParsedBatch = (notes: ParsedKeepNote[]) => {
    setParsedNotes(notes);
    // Pre-select non-trashed notes that are not already in Diary
    const initialSel = new Set<string>();
    for (const n of notes) {
      if (!n.isTrashed && !isKeepNoteAlreadyInDiary(n, diaryEntries)) {
        initialSel.add(n.id);
      }
    }
    setSelectedIds(initialSel);
    setLabelFilter('');
    setSearchQ('');
  };

  const handleFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setParsing(true);
    setParseError(null);

    try {
      const collected: ParsedKeepNote[] = [];

      for (const file of Array.from(files)) {
        const lower = file.name.toLowerCase();
        if (lower.endsWith('.zip')) {
          const buf = await file.arrayBuffer();
          const fromZip = await extractKeepNotesFromZip(buf, defaultIsoDate);
          collected.push(...fromZip);
        } else if (lower.endsWith('.json')) {
          const text = await file.text();
          const note = parseGoogleKeepJson(text, file.name, defaultIsoDate);
          if (note) collected.push(note);
        } else if (lower.endsWith('.html') || lower.endsWith('.htm')) {
          const text = await file.text();
          const note = parseGoogleKeepHtml(text, file.name, defaultIsoDate);
          if (note) collected.push(note);
        }
      }

      if (collected.length === 0) {
        setParseError(
          'No se encontraron notas de Google Keep en los archivos seleccionados. Asegúrate de subir el .zip de Google Takeout (Keep) o archivos .json/.html de tus notas.'
        );
      } else {
        loadParsedBatch(collected);
        showToast(`${collected.length} nota(s) de Google Keep listas para revisar`);
      }
    } catch (err) {
      setParseError(
        err instanceof Error
          ? `No se pudo leer el archivo: ${err.message}`
          : 'No se pudo procesar el archivo de Google Keep.'
      );
    } finally {
      setParsing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleParsePaste = () => {
    setParseError(null);
    const notes = parsePastedKeepText(pasteDraft, defaultIsoDate);
    if (notes.length === 0) {
      setParseError('Pega el contenido de una o más notas de Google Keep primero.');
      return;
    }
    loadParsedBatch(notes);
    showToast(`${notes.length} nota(s) analizadas desde el portapapeles`);
  };

  const allLabels = useMemo(() => {
    const set = new Set<string>();
    for (const n of parsedNotes) {
      for (const l of n.labels) set.add(l);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [parsedNotes]);

  const filteredNotes = useMemo(() => {
    const qLower = searchQ.trim().toLowerCase();
    return parsedNotes.filter((n) => {
      if (!includeArchived && n.isArchived) return false;
      if (!includeTrashed && n.isTrashed) return false;
      if (labelFilter && !n.labels.includes(labelFilter)) return false;
      if (qLower) {
        const hay = `${n.title} ${n.textContent} ${n.checklist.map((c) => c.text).join(' ')} ${n.labels.join(' ')}`.toLowerCase();
        if (!hay.includes(qLower)) return false;
      }
      return true;
    });
  }, [parsedNotes, includeArchived, includeTrashed, labelFilter, searchQ]);

  const selectedNotes = useMemo(
    () => parsedNotes.filter((n) => selectedIds.has(n.id)),
    [parsedNotes, selectedIds]
  );

  const pendingChecklistCount = useMemo(
    () =>
      selectedNotes.reduce(
        (acc, n) => acc + n.checklist.filter((c) => !c.isChecked).length,
        0
      ),
    [selectedNotes]
  );

  const handleConfirmImport = () => {
    if (selectedNotes.length === 0) {
      showToast('Selecciona al menos una nota para importar');
      return;
    }

    const diarioTarget = destDiario || dpHoy.diario;
    const proyectoTarget = destProyecto || dpHoy.proyecto;

    const { newEntries, skippedDuplicates } = convertKeepNotesToDiaryEntries({
      notes: selectedNotes,
      existingEntries: diaryEntries,
      diarioTipo: diarioTarget,
      proyecto: proyectoTarget,
      canon: destCanon,
      colorMode: destColor,
      notificar: notifyInBar,
    });

    const fallbackTaskCat =
      destCanon !== 'Sin Asignar'
        ? destCanon
        : Object.keys(categorias).find((c) => c !== 'Sin Asignar') || 'Sin Asignar';

    const extraTasks = alsoExtractTasks
      ? extractPendingChecklistTasksFromKeepNotes({
          notes: selectedNotes,
          existingTasks,
          defaultCategory: fallbackTaskCat,
        })
      : [];

    if (newEntries.length === 0 && extraTasks.length === 0) {
      showToast(
        skippedDuplicates > 0
          ? 'Las notas seleccionadas ya estaban importadas en tu Diario.'
          : 'No hubo elementos nuevos para importar.'
      );
      return;
    }

    const parts: string[] = [];
    if (newEntries.length > 0) parts.push(`${newEntries.length} nota(s) de Keep al Diario`);
    if (extraTasks.length > 0) parts.push(`${extraTasks.length} tarea(s) a tu cola`);
    if (skippedDuplicates > 0) parts.push(`${skippedDuplicates} duplicada(s) omitida(s)`);

    onImportNotes(newEntries, extraTasks, `Google Keep importado: ${parts.join(' · ')}`);
    setParsedNotes([]);
    setSelectedIds(new Set());
    setPasteDraft('');
    setExpanded(false);
  };

  return (
    <div className={`${CARD} space-y-3 border-amber-200/80 dark:border-amber-900/60`}>
      {/* Compact Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/70 flex items-center justify-center shrink-0">
            <StickyNote className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <span>Traer notas de Google Keep</span>
              {parsedNotes.length > 0 && (
                <span className="text-[10px] font-bold bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 px-1.5 py-0.5 rounded">
                  {parsedNotes.length} listas
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              Importa tus notas y listas de verificación desde Google Takeout (.zip / .json) o pegándolas directo
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setDestDiario(dpHoy.diario);
            setDestProyecto(dpHoy.proyecto);
            setExpanded((v) => !v);
          }}
          className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/60 hover:bg-amber-100 dark:hover:bg-amber-900/60 text-amber-900 dark:text-amber-200 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
        >
          <FolderInput className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{expanded ? 'Ocultar' : 'Importar de Keep'}</span>
        </button>
      </div>

      {expanded && (
        <div className="border-t border-slate-100 dark:border-slate-800 pt-3 space-y-3">
          {/* Source Mode Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-1 bg-slate-100 dark:bg-slate-800/80 p-1 rounded-xl text-xs font-semibold">
              <button
                type="button"
                onClick={() => {
                  setMode('takeout');
                  setParseError(null);
                }}
                className={`px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 cursor-pointer ${
                  mode === 'takeout'
                    ? 'bg-white dark:bg-slate-900 text-amber-800 dark:text-amber-300 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <FileArchive className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Archivo Google Takeout (.zip / .json)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('paste');
                  setParseError(null);
                }}
                className={`px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 cursor-pointer ${
                  mode === 'paste'
                    ? 'bg-white dark:bg-slate-900 text-amber-800 dark:text-amber-300 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <ClipboardPaste className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Pegado rápido</span>
              </button>
            </div>

            <a
              href="https://takeout.google.com/settings/takeout/custom/keep"
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-semibold text-amber-800 dark:text-amber-300 hover:underline inline-flex items-center gap-1"
            >
              <span>Exportar mis notas en Google Takeout</span>
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
          </div>

          {/* Mode 1: Takeout Upload */}
          {mode === 'takeout' && (
            <div className="space-y-2.5">
              <div className="text-[11px] text-slate-600 dark:text-slate-400 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900/50 rounded-xl px-3 py-2">
                <strong>Cómo traer todas tus notas en 1 minuto:</strong> 1) Abre el enlace de Google Takeout arriba (ya viene filtrado solo a Keep) → 2) Pulsa <em>Siguiente paso → Crear exportación</em> y descarga el archivo <code>.zip</code> → 3) Súbelo aquí directamente <strong>sin descomprimir</strong> (o selecciona tus archivos <code>.json</code>/<code>.html</code>).
              </div>

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  void handleFilesSelected(e.dataTransfer.files);
                }}
                className="rounded-xl border-2 border-dashed border-amber-300/80 dark:border-amber-800/70 bg-slate-50/70 dark:bg-slate-950/50 p-5 text-center space-y-2"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".zip,.json,.html,.htm"
                  multiple
                  aria-label="Subir archivo de Google Keep"
                  className="hidden"
                  onChange={(e) => void handleFilesSelected(e.target.files)}
                />
                <Upload className="w-6 h-6 text-amber-600 dark:text-amber-400 mx-auto" aria-hidden="true" />
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Arrastra tu archivo <span className="font-mono-num">takeout-*.zip</span> o tus notas <span className="font-mono-num">.json / .html</span> aquí
                </div>
                <button
                  type="button"
                  disabled={parsing}
                  onClick={() => fileInputRef.current?.click()}
                  className="px-4 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {parsing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <FileArchive className="w-3.5 h-3.5" />
                  )}
                  <span>{parsing ? 'Leyendo notas de Keep…' : 'Seleccionar archivo(s) de Keep'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Mode 2: Quick Paste */}
          {mode === 'paste' && (
            <div className="space-y-2">
              <textarea
                rows={4}
                aria-label="Pegar notas desde Google Keep"
                className={INP}
                placeholder={`Pega aquí una o varias notas copiadas de Google Keep.\nPara importar varias a la vez, sepáralas con una línea "---".\nLas listas con "- [ ]" o "☐" también se pueden enviar a tu cola de Tareas.`}
                value={pasteDraft}
                onChange={(e) => setPasteDraft(e.target.value)}
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={!pasteDraft.trim()}
                  onClick={handleParsePaste}
                  className="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  Analizar notas pegadas
                </button>
              </div>
            </div>
          )}

          {parseError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 px-3 py-2 text-xs text-rose-800 dark:text-rose-200"
            >
              {parseError}
            </div>
          )}

          {/* Parsed Notes Preview & Destination Mapping */}
          {parsedNotes.length > 0 && (
            <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
              {/* Filter Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 flex-1">
                  <div className="relative flex-1 min-w-[180px]">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      aria-label="Buscar entre notas de Keep"
                      className={`${INP} !pl-8 !py-1.5 text-xs`}
                      placeholder="Filtrar notas de Keep…"
                      value={searchQ}
                      onChange={(e) => setSearchQ(e.target.value)}
                    />
                  </div>
                  {allLabels.length > 0 && (
                    <select
                      aria-label="Filtrar por etiqueta de Keep"
                      className={`${INP} !w-auto !py-1.5 text-xs`}
                      value={labelFilter}
                      onChange={(e) => setLabelFilter(e.target.value)}
                    >
                      <option value="">Todas las etiquetas ({allLabels.length})</option>
                      {allLabels.map((l) => (
                        <option key={l} value={l}>
                          #{l}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  <label className="inline-flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeArchived}
                      onChange={(e) => setIncludeArchived(e.target.checked)}
                    />
                    Archivadas
                  </label>
                  <label className="inline-flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeTrashed}
                      onChange={(e) => setIncludeTrashed(e.target.checked)}
                    />
                    Papelera
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const next = new Set(selectedIds);
                      const allVisibleSelected = filteredNotes.every((n) => next.has(n.id));
                      if (allVisibleSelected) {
                        filteredNotes.forEach((n) => next.delete(n.id));
                      } else {
                        filteredNotes.forEach((n) => next.add(n.id));
                      }
                      setSelectedIds(next);
                    }}
                    className="text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                  >
                    {filteredNotes.length > 0 && filteredNotes.every((n) => selectedIds.has(n.id))
                      ? 'Deseleccionar visibles'
                      : 'Seleccionar visibles'}
                  </button>
                </div>
              </div>

              {/* Selectable Notes List */}
              <div className="max-h-64 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
                {filteredNotes.map((note) => {
                  const checked = selectedIds.has(note.id);
                  const alreadyIn = isKeepNoteAlreadyInDiary(note, diaryEntries);
                  const pendingItems = note.checklist.filter((c) => !c.isChecked).length;

                  return (
                    <label
                      key={note.id}
                      className="p-2.5 flex items-start gap-2.5 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        className="mt-1 shrink-0"
                        checked={checked}
                        onChange={() => {
                          const next = new Set(selectedIds);
                          if (checked) next.delete(note.id);
                          else next.add(note.id);
                          setSelectedIds(next);
                        }}
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {note.isPinned && (
                            <Pin className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />
                          )}
                          <span
                            data-spy-sensitive="true"
                            className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate"
                          >
                            {note.title || note.textContent.split('\n')[0]?.slice(0, 60) || '(Nota sin título)'}
                          </span>
                          <span className="text-[10px] font-mono-num text-slate-400">
                            {note.isoDate}
                          </span>
                          {alreadyIn && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                              Ya existe
                            </span>
                          )}
                          {note.isArchived && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300">
                              Archivada
                            </span>
                          )}
                          {pendingItems > 0 && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-0.5">
                              <CheckSquare className="w-2.5 h-2.5" />
                              {pendingItems} pendiente(s)
                            </span>
                          )}
                        </div>
                        {(note.textContent || note.checklist.length > 0) && (
                          <p
                            data-spy-sensitive="true"
                            className="text-[11px] text-slate-600 dark:text-slate-400 line-clamp-2 whitespace-pre-line"
                          >
                            {note.textContent ||
                              note.checklist
                                .map((c) => `${c.isChecked ? '☑' : '☐'} ${c.text}`)
                                .join(' · ')}
                          </p>
                        )}
                        {note.labels.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {note.labels.map((lb) => (
                              <span
                                key={lb}
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300"
                              >
                                <Tag className="w-2.5 h-2.5" />
                                {lb}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </label>
                  );
                })}
              </div>

              {/* Destination Controls */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <select
                  aria-label="Diario destino"
                  className={`${INP} text-xs`}
                  value={destDiario}
                  onChange={(e) => setDestDiario(e.target.value)}
                >
                  {diarioMatrix.catalogoDiarios.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Proyecto destino"
                  className={`${INP} text-xs`}
                  value={destProyecto}
                  onChange={(e) => setDestProyecto(e.target.value)}
                >
                  {diarioMatrix.catalogoProyectos.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Canon destino"
                  className={`${INP} text-xs`}
                  value={destCanon}
                  onChange={(e) => setDestCanon(e.target.value)}
                >
                  {Object.keys(categorias).map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Color destino"
                  className={`${INP} text-xs`}
                  value={destColor}
                  onChange={(e) =>
                    setDestColor(
                      e.target.value as 'keep' | 'amarillo' | 'verde' | 'azul' | 'rosa'
                    )
                  }
                >
                  <option value="keep">Conservar color de Keep</option>
                  {COLORES_SUBRAYADO.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-700 dark:text-slate-300">
                  {pendingChecklistCount > 0 && (
                    <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={alsoExtractTasks}
                        onChange={(e) => setAlsoExtractTasks(e.target.checked)}
                      />
                      Enviar {pendingChecklistCount} ítem(s) de listas a Tareas
                    </label>
                  )}
                  <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={notifyInBar}
                      onChange={(e) => setNotifyInBar(e.target.checked)}
                    />
                    Mostrar en Barra de Noticias
                  </label>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setParsedNotes([]);
                      setSelectedIds(new Set());
                    }}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    Limpiar
                  </button>
                  <button
                    type="button"
                    disabled={selectedNotes.length === 0}
                    onClick={handleConfirmImport}
                    className="px-4 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    Importar {selectedNotes.length} nota(s) al Diario
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
