import { useState } from 'react';
import {
  AlertTriangle,
  Clock3,
  Cloud,
  Coins,
  Download,
  Laptop,
  LogIn,
  LogOut,
  Newspaper,
  Paintbrush,
  ShieldCheck,
  X,
} from 'lucide-react';
import { BTN, CARD, INP, MESES } from '../constants/catalogs';
import type {
  Categoria,
  CHRItem,
  DriveBridgeConfig,
  FechaDiaInfo,
  FinanzasData,
  IngresoItem,
  NewsConfig,
  SyncConflictRecord,
  ToolsSubTab,
} from '../types/sop';
import type { CloudProfile, CloudUser, GoogleAuthMethod } from '../utils/cloudSync';
import {
  getFirestoreUpgradeUrl,
  getFirestoreWriteQuotaEstimate,
  getRecommendedGoogleAuthMethod,
  isCloudQuotaPaused,
  isEmbeddedIframe,
  isFirebaseConfigured,
} from '../utils/cloudSync';
import {
  SCHEDULED_AUTOSAVE_SLOTS,
  getNextScheduledAutosaveSlot,
} from '../utils/scheduledAutosave';

interface ToolsViewProps {
  activeTab: ToolsSubTab;
  onChangeTab: (tab: ToolsSubTab) => void;
  selectedYear: string;
  selectedMonthIdx: number;
  fechaDiaActivo: FechaDiaInfo;
  categorias: Record<string, Categoria>;
  onUpdateCategoria: (key: string, patch: Partial<Categoria>) => void;
  onDeleteCategoria: (key: string) => void;
  onCreateCategoria: (nombre: string, emoji: string, color: string, meta: number) => void;
  catalogoCHR: CHRItem[];
  onAddCHR: (item: Omit<CHRItem, 'id'>) => void;
  onDeleteCHR: (id: string) => void;
  onMarkRoutine: (id: string, delta: number) => void;
  newsConfig: NewsConfig;
  onChangeNewsConfig: (updater: (prev: NewsConfig) => NewsConfig) => void;
  finanzas: FinanzasData;
  onChangeFinanzas: (patch: Partial<FinanzasData>) => void;
  ingresos: IngresoItem[];
  onAddIngreso: (concepto: string, monto: number) => void;
  onDeleteIngreso: (id: string) => void;
  driveBridgeCfg: DriveBridgeConfig;
  onChangeDriveBridge: (patch: Partial<DriveBridgeConfig>) => void;
  onSyncDriveNow: () => void;
  cloudUser: CloudUser | null;
  cloudProfile: CloudProfile | null;
  cloudSyncStatus: string;
  cloudAuthBusy?: boolean;
  authError?: string | null;
  authSuggestRedirect?: boolean;
  onCloudSignIn: (method?: GoogleAuthMethod) => void;
  onCancelAuth?: () => void;
  onCloudSignOut: () => void;
  onOpenAuthGate?: () => void;
  onCloudPull: () => void;
  onCloudPushNow: () => void;
  onCloudExtractJson?: () => Promise<void> | void;
  onUpdateProfileName: (name: string) => void;
  onExportJSON: () => void;
  onExportXLSX: () => void;
  onImportJSON: (file: File | null) => void;
  onRequestCloseCycle: () => void;
  deviceLabel: string;
  onSaveDeviceLabel: (label: string) => void;
  lastScheduledAutosave: { slotKey: string; savedAt: string; slotLabel: string } | null;
  pendingSyncConflict: SyncConflictRecord | null;
  onOpenPendingConflict?: () => void;
  showToast: (msg: string) => void;
}

export function ToolsView(props: ToolsViewProps) {
  const { activeTab, onChangeTab } = props;

  const [cNombre, setCNombre] = useState('');
  const [cEmoji, setCEmoji] = useState('⭐');
  const [cColor, setCColor] = useState('#4f46e5');
  const [cMeta, setCMeta] = useState(5);

  const [chrInputs, setChrInputs] = useState({ Costumbre: '', Hábito: '', Rutina: '' });
  const [rCant, setRCant] = useState(10);
  const [rUni, setRUni] = useState<'rep' | 'seg'>('rep');
  const [rVeces, setRVeces] = useState(1);

  const [nuevoMsgNews, setNuevoMsgNews] = useState('');
  const [ingConcepto, setIngConcepto] = useState('');
  const [ingMonto, setIngMonto] = useState('');
  const [profileNameDraft, setProfileNameDraft] = useState('');
  const [extractingCloud, setExtractingCloud] = useState(false);
  const [deviceLabelDraft, setDeviceLabelDraft] = useState(props.deviceLabel);

  const tabs: Array<{ id: ToolsSubTab; label: string; Icon: typeof Paintbrush }> = [
    { id: 'pinceles', label: 'Pinceles y Catálogo', Icon: Paintbrush },
    { id: 'noticias', label: 'Barra de Noticias', Icon: Newspaper },
    { id: 'finanzas', label: 'Finanzas', Icon: Coins },
    { id: 'respaldo', label: 'Respaldo y Nube', Icon: Cloud },
  ];

  const balance = (Number(props.finanzas.totalGanancia) || 0) - (Number(props.finanzas.totalDeuda) || 0);
  const ingresosMes = props.ingresos.filter(
    (i) => String(i.anio) === String(props.selectedYear) && Number(i.mes) === Number(props.selectedMonthIdx)
  );
  const totalIngMes = ingresosMes.reduce((a, i) => a + (Number(i.monto) || 0), 0);
  const firebaseEnabled = isFirebaseConfigured();

  const renderCHRCard = (tipo: CHRItem['tipo']) => {
    const items = props.catalogoCHR.filter((x) => x.tipo === tipo);
    const dia = props.fechaDiaActivo.isoDate;
    return (
      <div key={tipo} className={`${CARD} space-y-2.5`}>
        <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200">{tipo}s</h3>
        {items.length === 0 && (
          <p className="text-xs text-slate-500 dark:text-slate-400">Aún no hay {tipo.toLowerCase()}s registradas.</p>
        )}
        {items.map((x) => {
          const meta = x.vecesDia || 1;
          const hecho = Number((x.cumplimiento || {})[dia]) || 0;
          return (
            <div
              key={x.id}
              className="text-xs bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded-xl px-3 py-2 space-y-1.5"
            >
              <div className="flex justify-between items-center gap-2 font-semibold">
                <span data-spy-sensitive="true">
                  {x.nombre}
                  {tipo === 'Rutina' && x.cantidad
                    ? ` · ${x.cantidad} ${x.unidad === 'seg' ? 'seg' : 'reps'} × ${meta}/día`
                    : ''}
                </span>
                <button
                  type="button"
                  aria-label={`Eliminar ${x.nombre}`}
                  className="text-rose-600 dark:text-rose-400 font-bold cursor-pointer"
                  onClick={() => props.onDeleteCHR(x.id)}
                >
                  ✕
                </button>
              </div>
              {tipo === 'Rutina' && (
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className={`font-mono-num font-bold ${hecho >= meta ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-600 dark:text-slate-300'}`}>
                      {dia}: {hecho}/{meta} {hecho >= meta ? '(cumplida)' : ''}
                    </span>
                    <button type="button" className={BTN} onClick={() => props.onMarkRoutine(x.id, 1)}>
                      + Hecha
                    </button>
                    <button
                      type="button"
                      aria-label={`Restar cumplimiento de ${x.nombre}`}
                      className="bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-100 font-bold text-xs px-2.5 py-1.5 rounded-lg cursor-pointer"
                      onClick={() => props.onMarkRoutine(x.id, -1)}
                    >
                      −
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            const nom = chrInputs[tipo].trim();
            if (!nom) {
              props.showToast('Escribe un nombre');
              return;
            }
            if (tipo === 'Rutina' && (!(rCant > 0) || !(rVeces > 0))) {
              props.showToast('Indica cantidad y veces por día mayores a 0');
              return;
            }
            props.onAddCHR(
              tipo === 'Rutina'
                ? { tipo, nombre: nom, cantidad: rCant, unidad: rUni, vecesDia: rVeces, cumplimiento: {} }
                : { tipo, nombre: nom }
            );
            setChrInputs((prev) => ({ ...prev, [tipo]: '' }));
          }}
          className="flex gap-2 flex-wrap"
        >
          <input
            aria-label={`Añadir ${tipo.toLowerCase()}`}
            className={`${INP} flex-1 min-w-[8rem]`}
            placeholder={`Añadir ${tipo.toLowerCase()}…`}
            value={chrInputs[tipo]}
            onChange={(e) => setChrInputs((prev) => ({ ...prev, [tipo]: e.target.value }))}
          />
          {tipo === 'Rutina' && (
            <>
              <input
                type="number"
                aria-label="Cantidad o segundos"
                min={1}
                className={`${INP} !w-16`}
                value={rCant}
                onChange={(e) => setRCant(Number(e.target.value))}
              />
              <select
                aria-label="Unidad"
                className={`${INP} !w-20`}
                value={rUni}
                onChange={(e) => setRUni(e.target.value as 'rep' | 'seg')}
              >
                <option value="rep">reps</option>
                <option value="seg">seg</option>
              </select>
              <input
                type="number"
                aria-label="Veces por día"
                min={1}
                className={`${INP} !w-16`}
                value={rVeces}
                onChange={(e) => setRVeces(Number(e.target.value))}
              />
            </>
          )}
          <button type="submit" className={BTN}>
            Agregar
          </button>
        </form>
      </div>
    );
  };

  return (
    <div className="space-y-4 animate-fade-in">
      <div role="tablist" aria-label="Herramientas del S.O.P." className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800/80 p-1.5 rounded-xl border border-slate-200 dark:border-slate-700 overflow-x-auto no-scrollbar">
        {tabs.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            onClick={() => onChangeTab(id)}
            className={`shrink-0 flex-1 px-3 py-2 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
              activeTab === id
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200/80 dark:border-slate-700'
            }`}
          >
            <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {activeTab === 'pinceles' && (
        <div className="space-y-4">
          <div className={`${CARD} space-y-2`}>
            <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200 mb-2">Cánones y metas semanales (horas)</h3>
            {Object.keys(props.categorias).map((k) => {
              const c = props.categorias[k];
              return (
                <div key={k} className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                  <input
                    type="color"
                    aria-label={`Color de ${c.nombre}`}
                    value={c.color}
                    onChange={(e) => props.onUpdateCategoria(k, { color: e.target.value })}
                    className="w-7 h-7 rounded cursor-pointer border border-slate-200 dark:border-slate-700"
                  />
                  <span className="flex-1 truncate">{c.nombre}</span>
                  <input
                    type="number"
                    aria-label={`Meta semanal en horas de ${c.nombre}`}
                    className={`${INP} !w-20 font-mono-num`}
                    value={c.meta}
                    onChange={(e) => props.onUpdateCategoria(k, { meta: Number(e.target.value) || 0 })}
                  />
                  <span className="text-slate-500 dark:text-slate-400">h</span>
                  {k !== 'Sin Asignar' ? (
                    <button
                      type="button"
                      aria-label={`Eliminar canon ${c.nombre}`}
                      className="text-rose-600 dark:text-rose-400 font-bold w-6 text-center cursor-pointer"
                      onClick={() => props.onDeleteCategoria(k)}
                    >
                      ✕
                    </button>
                  ) : (
                    <span className="w-6 inline-block" aria-hidden="true" />
                  )}
                </div>
              );
            })}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!cNombre.trim()) return;
              props.onCreateCategoria(cNombre.trim(), cEmoji, cColor, cMeta);
              setCNombre('');
            }}
            className={`${CARD} grid grid-cols-2 sm:grid-cols-4 gap-2`}
          >
            <input
              aria-label="Nombre del nuevo canon"
              className={`${INP} sm:col-span-2`}
              placeholder="Nombre del nuevo canon"
              value={cNombre}
              onChange={(e) => setCNombre(e.target.value)}
            />
            <input
              aria-label="Emoji del canon"
              className={INP}
              placeholder="Emoji"
              value={cEmoji}
              onChange={(e) => setCEmoji(e.target.value)}
            />
            <div className="flex gap-2">
              <input
                type="color"
                aria-label="Color del nuevo canon"
                className="w-9 h-8 rounded border border-slate-200 cursor-pointer"
                value={cColor}
                onChange={(e) => setCColor(e.target.value)}
              />
              <input
                type="number"
                aria-label="Meta en horas"
                className={`${INP} font-mono-num`}
                value={cMeta}
                onChange={(e) => setCMeta(Number(e.target.value))}
              />
            </div>
            <button type="submit" className={`${BTN} col-span-2 sm:col-span-4`}>
              Crear canon
            </button>
          </form>

          {renderCHRCard('Costumbre')}
          {renderCHRCard('Hábito')}
          {renderCHRCard('Rutina')}
        </div>
      )}

      {activeTab === 'noticias' && (
        <div className="space-y-4">
          <div className={`${CARD} space-y-3`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-slate-800 dark:text-slate-100">Configuración de la Barra de Noticias</h3>
              <label className="text-xs font-semibold flex items-center gap-2 text-indigo-700 dark:text-indigo-300">
                <input
                  type="checkbox"
                  checked={!!props.newsConfig.mostrarBarra}
                  onChange={(e) =>
                    props.onChangeNewsConfig((prev) => ({ ...prev, mostrarBarra: e.target.checked }))
                  }
                />
                Mostrar barra superior
              </label>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Modo de selección
                <select
                  className={`${INP} mt-1`}
                  value={props.newsConfig.modoRandom ? 'random' : 'orden'}
                  onChange={(e) =>
                    props.onChangeNewsConfig((prev) => ({ ...prev, modoRandom: e.target.value === 'random' }))
                  }
                >
                  <option value="random">Aleatorio al avanzar</option>
                  <option value="orden">Secuencial en orden</option>
                </select>
              </label>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Velocidad base (seg)
                <input
                  type="number"
                  min={4}
                  max={120}
                  className={`${INP} mt-1 font-mono-num`}
                  value={props.newsConfig.intervaloSeg}
                  onChange={(e) =>
                    props.onChangeNewsConfig((prev) => ({
                      ...prev,
                      intervaloSeg: Number(e.target.value) || 14,
                    }))
                  }
                />
              </label>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Ventana de eventos próximos (días)
                <input
                  type="number"
                  min={1}
                  max={90}
                  className={`${INP} mt-1 font-mono-num`}
                  value={props.newsConfig.diasAvisoEventos}
                  onChange={(e) =>
                    props.onChangeNewsConfig((prev) => ({
                      ...prev,
                      diasAvisoEventos: Number(e.target.value) || 15,
                    }))
                  }
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 text-xs font-medium pt-1">
              {(
                [
                  ['proximoEvento', 'Próximos eventos exactos'],
                  ['festivos', 'Días festivos cercanos'],
                  ['cumpleanos', 'Cumpleaños cercanos'],
                  ['reglasNumeros', 'Reglas de días (Día 25, Viernes 13)'],
                  ['analisisDatos', 'Análisis semanal de horas'],
                  ['tareasPendientes', 'Tareas pendientes por asignar'],
                  ['tareas10y15', 'Rangos de tiempo (10d, 15d y N días)'],
                  ['notasDiario', 'Notas del Diario notificables'],
                  ['enfoques', 'Enfoques activos de la Matrix'],
                  ['cumplimientoSemanal', 'Cumplimiento semanal (24h + X)'],
                  ['horasVaciasManana', 'Horas vacías del día siguiente'],
                  ['clusterDia', 'Estado del Clúster de Habilidad'],
                  ['mensajesCustom', 'Avisos personalizados'],
                ] as const
              ).map(([k, label]) => (
                <label
                  key={k}
                  className="flex items-center gap-2 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl p-2 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={!!props.newsConfig.fuentes[k]}
                    onChange={(e) =>
                      props.onChangeNewsConfig((prev) => ({
                        ...prev,
                        fuentes: { ...prev.fuentes, [k]: e.target.checked },
                      }))
                    }
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </div>

          <div className={`${CARD} space-y-2.5`}>
            <h4 className="text-xs font-bold text-slate-700 dark:text-slate-200">Avisos personalizados</h4>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const txt = nuevoMsgNews.trim();
                if (!txt) return;
                props.onChangeNewsConfig((prev) => ({
                  ...prev,
                  mensajesCustom: [{ id: `msg_${Date.now()}`, texto: txt, activo: true }, ...prev.mensajesCustom],
                }));
                setNuevoMsgNews('');
              }}
              className="flex gap-2"
            >
              <input
                aria-label="Nuevo aviso personalizado"
                className={INP}
                placeholder="Escribe un recordatorio para rotar en la barra..."
                value={nuevoMsgNews}
                onChange={(e) => setNuevoMsgNews(e.target.value)}
              />
              <button type="submit" className={BTN}>
                Añadir
              </button>
            </form>
            {props.newsConfig.mensajesCustom.map((m) => (
              <div
                key={m.id}
                className="flex items-center justify-between text-xs font-medium bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded-lg px-3 py-1.5"
              >
                <span data-spy-sensitive="true">{m.texto}</span>
                <button
                  type="button"
                  aria-label={`Eliminar aviso ${m.texto}`}
                  className="text-rose-600 dark:text-rose-400 font-bold cursor-pointer"
                  onClick={() =>
                    props.onChangeNewsConfig((prev) => ({
                      ...prev,
                      mensajesCustom: prev.mensajesCustom.filter((x) => x.id !== m.id),
                    }))
                  }
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'finanzas' && (
        <div className="space-y-4">
          <div className={`${CARD} grid grid-cols-1 sm:grid-cols-2 gap-3`}>
            {(
              [
                ['totalDeuda', 'Deuda Total'],
                ['totalGanancia', 'Ganancia Total'],
                ['totalPagado', 'Total Pagado'],
                ['llegadoEnElMes', 'Llegado en el Mes'],
              ] as const
            ).map(([k, n]) => (
              <label key={k} className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                {n}
                <input
                  type="number"
                  className={`${INP} mt-1 font-mono-num`}
                  value={props.finanzas[k]}
                  onChange={(e) => props.onChangeFinanzas({ [k]: Number(e.target.value) || 0 })}
                />
              </label>
            ))}
            <div
              data-spy-sensitive="true"
              className={`sm:col-span-2 rounded-xl p-3 text-center font-bold font-mono-num border ${
                balance >= 0
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800/70'
                  : 'bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200 border-rose-200 dark:border-rose-800/70'
              }`}
            >
              Balance Neto: {balance.toLocaleString('es-CO')}
            </div>
          </div>

          <div className={`${CARD} space-y-3`}>
            <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200">
              Ingresos de {MESES[props.selectedMonthIdx]} {props.selectedYear}
            </h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const monto = Number(ingMonto);
                if (!ingConcepto.trim() || !(monto > 0)) {
                  props.showToast('Escribe el concepto y un monto mayor a 0');
                  return;
                }
                props.onAddIngreso(ingConcepto.trim(), monto);
                setIngConcepto('');
                setIngMonto('');
              }}
              className="grid grid-cols-3 gap-2"
            >
              <input
                aria-label="Concepto del ingreso"
                className={`${INP} col-span-2`}
                placeholder="Concepto del ingreso"
                value={ingConcepto}
                onChange={(e) => setIngConcepto(e.target.value)}
              />
              <input
                type="number"
                aria-label="Monto del ingreso"
                min={0}
                className={`${INP} font-mono-num`}
                placeholder="Monto"
                value={ingMonto}
                onChange={(e) => setIngMonto(e.target.value)}
              />
              <button type="submit" className={`${BTN} col-span-3`}>
                Guardar ingreso
              </button>
            </form>

            {ingresosMes.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">Sin ingresos registrados en este mes.</p>
            ) : (
              ingresosMes.map((i) => (
                <div
                  key={i.id}
                  data-spy-sensitive="true"
                  className="flex justify-between items-center text-xs font-semibold bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded-lg px-3 py-2"
                >
                  <span>
                    {i.fecha} · {i.concepto}
                  </span>
                  <span className="font-mono-num flex items-center gap-2">
                    {Number(i.monto).toLocaleString('es-CO')}
                    <button
                      type="button"
                      aria-label={`Eliminar ingreso ${i.concepto}`}
                      className="text-rose-600 dark:text-rose-400 font-bold cursor-pointer"
                      onClick={() => props.onDeleteIngreso(i.id)}
                    >
                      ✕
                    </button>
                  </span>
                </div>
              ))
            )}
            <div data-spy-sensitive="true" className="text-right text-xs font-bold font-mono-num text-emerald-700 dark:text-emerald-400">
              Total del mes: {totalIngMes.toLocaleString('es-CO')}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'respaldo' && (
        <div className="space-y-4">
          {/* Auto-guardado programado multi-pestaña y protección contra sobreposición */}
          <div className={`${CARD} space-y-3`}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                <Clock3
                  className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Auto-guardado programado (todas las pestañas abiertas)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Guarda automáticamente en local y en la nube en los 3 horarios diarios fijos.
                    Si detecta datos sobrepuestos, conserva ambas versiones para decidir en el
                    siguiente dispositivo que abras.
                  </p>
                </div>
              </div>
              <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 px-2.5 py-1 rounded-lg whitespace-nowrap">
                Próximo: {getNextScheduledAutosaveSlot(new Date()).label}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {SCHEDULED_AUTOSAVE_SLOTS.map((slot) => (
                <div
                  key={slot.id}
                  className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-center"
                >
                  <div className="font-mono-num text-sm font-bold text-slate-900 dark:text-slate-100">
                    {slot.label}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Diario · Activo
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2">
              <span className="text-slate-600 dark:text-slate-300">
                Último auto-guardado programado:
              </span>
              <span className="font-mono-num font-semibold text-slate-900 dark:text-slate-100">
                {props.lastScheduledAutosave
                  ? `${props.lastScheduledAutosave.slotLabel} · ${new Date(
                      props.lastScheduledAutosave.savedAt
                    ).toLocaleString('es-CO', {
                      day: '2-digit',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}`
                  : 'Pendiente del próximo horario'}
              </span>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                props.onSaveDeviceLabel(deviceLabelDraft);
              }}
              className="flex flex-wrap items-center gap-2 pt-1"
            >
              <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 shrink-0">
                <Laptop className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Nombre de este dispositivo</span>
              </label>
              <input
                type="text"
                maxLength={60}
                aria-label="Nombre de este dispositivo"
                value={deviceLabelDraft}
                onChange={(e) => setDeviceLabelDraft(e.target.value)}
                placeholder="Ej. Portátil Oficina, Celular Personal…"
                className={`${INP} flex-1 min-w-[180px]`}
              />
              <button
                type="submit"
                className="bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-500 text-white font-semibold text-xs px-3 py-2 rounded-lg cursor-pointer"
              >
                Guardar nombre
              </button>
            </form>

            {props.pendingSyncConflict && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-2 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 rounded-xl p-3 text-xs text-amber-900 dark:text-amber-200"
              >
                <div className="flex items-center gap-2 font-semibold">
                  <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>
                    Hay un conflicto de datos sobrepuestos pendiente de decisión (
                    {props.pendingSyncConflict.slotLabel}).
                  </span>
                </div>
                {props.onOpenPendingConflict && (
                  <button
                    type="button"
                    onClick={props.onOpenPendingConflict}
                    className="bg-amber-600 hover:bg-amber-700 text-white font-bold px-3 py-1.5 rounded-lg cursor-pointer"
                  >
                    Decidir versión
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Firebase Auth + Firestore (opcional por .env) */}
          <div className={`${CARD} space-y-3`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" aria-hidden="true" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Respaldo en Firebase (Autenticado por usuario)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Sincronización privada protegida para tu cuenta.
                  </p>
                </div>
              </div>
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">{props.cloudSyncStatus}</span>
            </div>

            {firebaseEnabled && (() => {
              const q = getFirestoreWriteQuotaEstimate();
              const pctRemaining = Math.round((q.remainingUnits / q.dailyLimitUnits) * 100);
              return (
                <div className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl p-3 text-xs space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      Escritos diarios estimados restantes (Firestore)
                    </span>
                    <span className="font-mono-num font-bold text-slate-900 dark:text-slate-100">
                      ~{q.remainingUnits.toLocaleString('es-CO')} / {q.dailyLimitUnits.toLocaleString('es-CO')} uds
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        q.quotaExhausted
                          ? 'bg-rose-500'
                          : pctRemaining < 20
                            ? 'bg-amber-500'
                            : 'bg-emerald-500'
                      }`}
                      style={{ width: `${Math.max(0, Math.min(100, pctRemaining))}%` }}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                    <span>
                      Guardados hoy: <strong className="font-mono-num text-slate-700 dark:text-slate-200">{q.savesToday}</strong>
                      {q.estimatedRemainingSaves !== null
                        ? ` · ~${q.estimatedRemainingSaves.toLocaleString('es-CO')} guardados aprox. (${q.lastWriteKiB} KiB c/u)`
                        : ''}
                    </span>
                    <span>Reinicio diario: medianoche Pacífico</span>
                  </div>
                </div>
              );
            })()}

            {(isCloudQuotaPaused() || props.cloudSyncStatus.toLowerCase().includes('cuota')) && (
              <div className="bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 rounded-xl p-3 text-xs text-amber-900 dark:text-amber-200 space-y-1.5">
                <div className="font-bold">
                  Cuota diaria gratuita de escrituras de Firestore alcanzada
                </div>
                <p className="leading-relaxed">
                  Todos tus cambios se guardan en este navegador.
                  La cuota gratuita se reinicia mañana a medianoche (hora del Pacífico) y puedes
                  reintentar con <span className="font-semibold">Guardar ahora</span> o ampliar el
                  plan de tu base de datos.
                </p>
                <div className="flex flex-wrap gap-3 pt-0.5">
                  {getFirestoreUpgradeUrl() && (
                    <a
                      href={getFirestoreUpgradeUrl() || '#'}
                      target="_blank"
                      rel="noreferrer"
                      className="font-semibold text-indigo-700 dark:text-indigo-300 hover:underline"
                    >
                      Abrir opciones de actualización en Firebase Console ↗
                    </a>
                  )}
                  <a
                    href="https://firebase.google.com/pricing#cloud-firestore"
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold text-amber-800 dark:text-amber-300 hover:underline"
                  >
                    Ver límites del plan Spark (Enterprise) ↗
                  </a>
                </div>
              </div>
            )}

            {!firebaseEnabled ? (
              <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl p-3">
                Modo local activo en este navegador.
              </p>
            ) : props.cloudUser ? (
              <div className="space-y-3 bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 rounded-xl p-3.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    {props.cloudUser.photoURL ? (
                      <img
                        src={props.cloudUser.photoURL}
                        alt={props.cloudProfile?.displayName || props.cloudUser.displayName || 'Perfil'}
                        referrerPolicy="no-referrer"
                        className="w-9 h-9 rounded-full border border-emerald-300 object-cover"
                      />
                    ) : (
                      <div className="w-9 h-9 rounded-full bg-indigo-600 text-white font-bold flex items-center justify-center">
                        {(props.cloudProfile?.displayName || props.cloudUser.displayName || props.cloudUser.email || 'U')
                          .slice(0, 1)
                          .toUpperCase()}
                      </div>
                    )}
                    <div data-spy-sensitive="true">
                      <div className="font-bold text-slate-900 dark:text-slate-100">
                        {props.cloudProfile?.displayName || props.cloudUser.displayName || 'Perfil S.O.P.'}
                      </div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-400">{props.cloudUser.email}</div>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={props.onCloudPushNow}
                      className="bg-indigo-600 hover:bg-indigo-700 text-white font-semibold px-3 py-1.5 rounded-lg cursor-pointer"
                    >
                      Guardar ahora
                    </button>
                    <button
                      type="button"
                      onClick={props.onCloudPull}
                      className="bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300 font-semibold px-3 py-1.5 rounded-lg cursor-pointer"
                    >
                      Restaurar desde nube
                    </button>
                    {props.onCloudExtractJson && (
                      <button
                        type="button"
                        disabled={extractingCloud}
                        onClick={async () => {
                          setExtractingCloud(true);
                          try {
                            await props.onCloudExtractJson?.();
                          } finally {
                            setExtractingCloud(false);
                          }
                        }}
                        title="Descargar directamente en JSON el respaldo almacenado en Firestore con tu sesión autenticada"
                        className="bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 border border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 font-semibold px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{extractingCloud ? 'Extrayendo…' : 'Extraer de Firestore (JSON)'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={props.onCloudSignOut}
                      className="bg-slate-800 hover:bg-slate-900 text-white font-semibold px-3 py-1.5 rounded-lg flex items-center gap-1 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Salir</span>
                    </button>
                  </div>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const trimmed = profileNameDraft.trim();
                    if (!trimmed) return;
                    props.onUpdateProfileName(trimmed.slice(0, 120));
                    setProfileNameDraft('');
                  }}
                  className="flex flex-wrap items-center gap-2 pt-2 border-t border-emerald-200/80 dark:border-emerald-800/60"
                >
                  <input
                    type="text"
                    maxLength={120}
                    aria-label="Nombre del perfil en la nube"
                    placeholder={`Cambiar nombre del perfil (${props.cloudProfile?.displayName || props.cloudUser.displayName || 'Actual'})`}
                    value={profileNameDraft}
                    onChange={(e) => setProfileNameDraft(e.target.value)}
                    className={`${INP} flex-1 min-w-[200px]`}
                  />
                  <button
                    type="submit"
                    className="bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 font-semibold px-3 py-2 rounded-lg cursor-pointer"
                  >
                    Actualizar nombre
                  </button>
                </form>
              </div>
            ) : (
              <div className="space-y-2.5">
                {props.authError && (
                  <div
                    role="alert"
                    className="text-xs font-medium text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 rounded-xl p-2.5 space-y-2"
                  >
                    <p>{props.authError}</p>
                    {props.authSuggestRedirect && !isEmbeddedIframe() && (
                      <button
                        type="button"
                        onClick={() => props.onCloudSignIn('redirect')}
                        className="bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold px-2.5 py-1.5 rounded-lg cursor-pointer"
                      >
                        Ingresar en esta pestaña (sin ventana emergente)
                      </button>
                    )}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={props.cloudAuthBusy}
                    onClick={() => props.onCloudSignIn(getRecommendedGoogleAuthMethod())}
                    className={`${BTN} flex items-center gap-1.5 disabled:opacity-60`}
                  >
                    <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      {props.cloudAuthBusy
                        ? 'Verificando con Google…'
                        : 'Vincular cuenta de Google (Nube)'}
                    </span>
                  </button>
                  {!isEmbeddedIframe() && !props.cloudAuthBusy && (
                    <button
                      type="button"
                      onClick={() =>
                        props.onCloudSignIn(getRecommendedGoogleAuthMethod() === 'popup' ? 'redirect' : 'popup')
                      }
                      className="text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 px-3 py-2 rounded-lg cursor-pointer"
                    >
                      {getRecommendedGoogleAuthMethod() === 'popup'
                        ? 'En esta pestaña (sin ventana)'
                        : 'Usar ventana rápida'}
                    </button>
                  )}
                  {props.cloudAuthBusy && props.onCancelAuth && (
                    <button
                      type="button"
                      onClick={props.onCancelAuth}
                      className="text-xs font-semibold bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Cancelar</span>
                    </button>
                  )}
                  {props.onOpenAuthGate && (
                    <button
                      type="button"
                      onClick={props.onOpenAuthGate}
                      className="text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 underline px-2 py-1.5 cursor-pointer"
                    >
                      Volver a pantalla de acceso
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Google Apps Script con Token Secreto */}
          <div className={`${CARD} space-y-3`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Sincronización con Google Sheets (Apps Script con Token)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Conecta tu hoja de cálculo externa usando tu URL y token secreto.
                </p>
              </div>
              {props.driveBridgeCfg.lastSync && (
                <span className="text-xs font-mono-num text-emerald-700 dark:text-emerald-400 font-semibold">
                  Última sinc: {props.driveBridgeCfg.lastSync}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                URL de la Web App (HTTPS)
                <input
                  type="url"
                  className={`${INP} mt-1`}
                  placeholder="https://script.google.com/macros/s/.../exec"
                  value={props.driveBridgeCfg.webhookUrl}
                  onChange={(e) => props.onChangeDriveBridge({ webhookUrl: e.target.value })}
                />
              </label>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Token Secreto (mín. 12 caracteres)
                <input
                  type="password"
                  className={`${INP} mt-1`}
                  placeholder="Tu token secreto"
                  value={props.driveBridgeCfg.token}
                  onChange={(e) => props.onChangeDriveBridge({ token: e.target.value })}
                />
              </label>
            </div>

            {props.driveBridgeCfg.lastStatus === 'error' && props.driveBridgeCfg.lastError && (
              <div role="alert" className="text-xs font-semibold text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 rounded-xl p-2.5">
                {props.driveBridgeCfg.lastError}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={!!props.driveBridgeCfg.autoSync}
                  onChange={(e) => props.onChangeDriveBridge({ autoSync: e.target.checked })}
                />
                Sincronizar automáticamente al guardar cambios
              </label>
              <button
                type="button"
                onClick={props.onSyncDriveNow}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs px-3.5 py-2 rounded-lg cursor-pointer"
              >
                Sincronizar ahora con Sheets
              </button>
            </div>
          </div>

          {/* Exportación / Importación validada / Cierre de ciclo */}
          <div className={`${CARD} space-y-3`}>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Respaldos locales y cierre de ciclo</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button type="button" className={BTN} onClick={props.onExportJSON}>
                Descargar respaldo .json
              </button>
              <button type="button" className={BTN} onClick={props.onExportXLSX}>
                Descargar Excel .xlsx (9 hojas)
              </button>
            </div>

            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl p-3">
              Importar respaldo .json
              <input
                type="file"
                accept=".json,application/json"
                className="block mt-2 text-xs"
                onChange={(e) => {
                  props.onImportJSON(e.target.files?.[0] || null);
                  e.target.value = '';
                }}
              />
            </label>

            <button
              type="button"
              className="w-full bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs px-3.5 py-2.5 rounded-lg cursor-pointer"
              onClick={props.onRequestCloseCycle}
            >
              Cierre de Ciclo (exportar JSON + Excel y reiniciar)
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
