import {
  CANONES_PRECONFIGURADOS,
  CATEGORIAS_10D_DEFAULT,
  CATEGORIAS_15D_DEFAULT,
  CATEGORIAS_RANGO_LIBRE_DEFAULT,
  COSTUMBRES_HABITOS_RUTINAS_DEFAULT,
  DEFAULT_BLOQUES_DIA,
  DIARIO_MATRIX_DEFAULT,
  DIAS,
  DRIVE_BRIDGE_DEFAULT,
  FINANZAS_DEFAULT,
  MARCADORES_DEFAULT,
  NEWS_CONFIG_DEFAULT,
  NOTIFICATIONS_CONFIG_DEFAULT,
  OBJETIVOS_DIARIOS_DEFAULT,
  RANGOS_SPACES_DEFAULT,
} from '../constants/catalogs';
import type {
  DiaNombre,
  MainTab,
  NotificationScheduleKind,
  ScheduledNotificationRule,
  SnapshotSyncMeta,
  SopSnapshot,
  SyncConflictRecord,
  SyncConflictVersion,
} from '../types/sop';
import { migrateLegacyMinutesToByDateHour, migrateLegacySchedulesToByDate } from './dates';
import { normalizeDailyCalendarSyncConfig } from './googleCalendarDailySync';
import { normalizeWeeklyCalendarSyncConfig } from './googleCalendarWeeklySync';
import { summarizeSnapshotDiff, summarizeSnapshotForConflict } from './scheduledAutosave';

export type SnapshotValidationResult =
  | { ok: true; data: Partial<SopSnapshot>; migratedLegacy: boolean }
  | { ok: false; error: string };

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isSafeImageDataUrl(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(v)) return v;
  return null;
}

/** Valida estrictamente cualquier archivo JSON importado (actual o legado V6.x) antes de aplicarlo al estado. */
export function validarSnapshotImportado(raw: unknown): SnapshotValidationResult {
  if (!isPlainObject(raw)) {
    return { ok: false, error: 'El archivo no contiene un objeto JSON válido de S.O.P.' };
  }

  const recognizedKeys = [
    'cicloConfig',
    'categorias',
    'schedulesByDate',
    'schedulesByWeek',
    'diaryEntries',
    'tasks',
    'dailyClusters',
    'finanzas',
  ];
  const hasAnyRecognized = recognizedKeys.some((k) => k in raw);
  if (!hasAnyRecognized) {
    return {
      ok: false,
      error: 'El JSON no corresponde a un respaldo de S.O.P. V6 (faltan secciones reconocidas).',
    };
  }

  const out: Partial<SopSnapshot> = {};
  let migratedLegacy = false;

  if (raw.cicloConfig !== undefined && raw.cicloConfig !== null) {
    if (!isPlainObject(raw.cicloConfig)) {
      return { ok: false, error: 'El campo "cicloConfig" tiene un formato inválido.' };
    }
    const anio = Number(raw.cicloConfig.anioBase ?? raw.cicloConfig.anioInicio);
    if (!Number.isInteger(anio) || anio < 1970 || anio > 2200) {
      return { ok: false, error: 'El año base en "cicloConfig" debe estar entre 1970 y 2200.' };
    }
    out.cicloConfig = { anioBase: anio };
  }

  if (raw.categorias !== undefined) {
    if (!isPlainObject(raw.categorias)) {
      return { ok: false, error: 'El campo "categorias" debe ser un objeto válido.' };
    }
    out.categorias = { ...CANONES_PRECONFIGURADOS, ...(raw.categorias as SopSnapshot['categorias']) };
  }

  if (raw.bloquesDia !== undefined) {
    if (!Array.isArray(raw.bloquesDia)) {
      return { ok: false, error: 'El campo "bloquesDia" debe ser una lista.' };
    }
    const validBlocks = raw.bloquesDia.filter(
      (b): b is SopSnapshot['bloquesDia'][number] =>
        isPlainObject(b) &&
        typeof b.id === 'string' &&
        b.id.length > 0 &&
        typeof b.nombre === 'string' &&
        Number.isFinite(Number(b.horaInicio)) &&
        Number.isFinite(Number(b.horaFin))
    );
    out.bloquesDia = validBlocks.length > 0 ? validBlocks : DEFAULT_BLOQUES_DIA;
  }

  if (raw.historialBloques !== undefined && Array.isArray(raw.historialBloques)) {
    out.historialBloques = raw.historialBloques as SopSnapshot['historialBloques'];
  }

  if (raw.enfoquesMatrix !== undefined && isPlainObject(raw.enfoquesMatrix)) {
    const m = raw.enfoquesMatrix as Record<string, unknown>;
    const merged: SopSnapshot['enfoquesMatrix'] = {
      periodo: {},
      anio: {},
      semestre: {},
      trimestre: {},
      mes: {},
      semana: {},
      dia: {},
    };
    Object.entries(m).forEach(([lvl, mapVal]) => {
      if (isPlainObject(mapVal)) {
        merged[lvl] = mapVal as Record<string, string>;
      }
    });
    out.enfoquesMatrix = merged;
  }

  if (raw.catalogoCHR !== undefined) {
    if (!Array.isArray(raw.catalogoCHR)) {
      return { ok: false, error: 'El campo "catalogoCHR" debe ser una lista.' };
    }
    out.catalogoCHR = raw.catalogoCHR as SopSnapshot['catalogoCHR'];
  }

  if (raw.dailyObjectives !== undefined && Array.isArray(raw.dailyObjectives)) {
    out.dailyObjectives = raw.dailyObjectives as SopSnapshot['dailyObjectives'];
  }

  if (raw.dailyObjectiveMarks !== undefined && isPlainObject(raw.dailyObjectiveMarks)) {
    out.dailyObjectiveMarks = raw.dailyObjectiveMarks as SopSnapshot['dailyObjectiveMarks'];
  }

  // Migración automática si viene en formato antiguo `schedulesByWeek`
  if (raw.schedulesByDate !== undefined) {
    if (!isPlainObject(raw.schedulesByDate)) {
      return { ok: false, error: 'El campo "schedulesByDate" tiene un formato inválido.' };
    }
    out.schedulesByDate = raw.schedulesByDate as SopSnapshot['schedulesByDate'];
  } else if (raw.schedulesByWeek !== undefined) {
    if (!isPlainObject(raw.schedulesByWeek)) {
      return { ok: false, error: 'El campo legado "schedulesByWeek" tiene un formato inválido.' };
    }
    out.schedulesByDate = migrateLegacySchedulesToByDate(
      raw.schedulesByWeek as Record<string, Record<string, Record<number, Partial<import('../types/sop').CeldaHora>>>>
    );
    migratedLegacy = true;
  }

  if (raw.minutesByDateHour !== undefined && isPlainObject(raw.minutesByDateHour)) {
    out.minutesByDateHour = raw.minutesByDateHour as SopSnapshot['minutesByDateHour'];
  } else if (raw.minutesData !== undefined && isPlainObject(raw.minutesData)) {
    out.minutesByDateHour = migrateLegacyMinutesToByDateHour(
      raw.minutesData as Record<string, Record<number, import('../types/sop').CeldaMinuto>>
    );
    migratedLegacy = true;
  }

  if (raw.tasks !== undefined && Array.isArray(raw.tasks)) out.tasks = raw.tasks as SopSnapshot['tasks'];
  if (raw.tasks10d !== undefined && Array.isArray(raw.tasks10d)) out.tasks10d = raw.tasks10d as SopSnapshot['tasks10d'];
  if (raw.tasks15d !== undefined && Array.isArray(raw.tasks15d)) out.tasks15d = raw.tasks15d as SopSnapshot['tasks15d'];
  if (raw.customRanges !== undefined && Array.isArray(raw.customRanges)) out.customRanges = raw.customRanges as SopSnapshot['customRanges'];
  if (raw.rangosCustomSpaces !== undefined && Array.isArray(raw.rangosCustomSpaces)) {
    out.rangosCustomSpaces = raw.rangosCustomSpaces as SopSnapshot['rangosCustomSpaces'];
  }
  if (raw.categoriasRangoLibre !== undefined && Array.isArray(raw.categoriasRangoLibre)) {
    out.categoriasRangoLibre = raw.categoriasRangoLibre as string[];
  }
  if (raw.categorias10d !== undefined && Array.isArray(raw.categorias10d)) {
    out.categorias10d = raw.categorias10d as string[];
  }
  if (raw.categorias15d !== undefined && Array.isArray(raw.categorias15d)) {
    out.categorias15d = raw.categorias15d as string[];
  }
  if (raw.calendarMarkers !== undefined && Array.isArray(raw.calendarMarkers)) {
    out.calendarMarkers = raw.calendarMarkers as SopSnapshot['calendarMarkers'];
  }
  if (raw.newsConfig !== undefined && isPlainObject(raw.newsConfig)) {
    out.newsConfig = {
      ...NEWS_CONFIG_DEFAULT,
      ...(raw.newsConfig as Partial<SopSnapshot['newsConfig']>),
      fuentes: {
        ...NEWS_CONFIG_DEFAULT.fuentes,
        ...((raw.newsConfig.fuentes as Partial<SopSnapshot['newsConfig']['fuentes']>) || {}),
      },
    };
  }
  if (raw.diarioMatrix !== undefined && isPlainObject(raw.diarioMatrix)) {
    const dm = raw.diarioMatrix as Record<string, unknown>;
    out.diarioMatrix = {
      catalogoDiarios:
        Array.isArray(dm.catalogoDiarios) && dm.catalogoDiarios.length > 0
          ? dm.catalogoDiarios.map(String)
          : [...DIARIO_MATRIX_DEFAULT.catalogoDiarios],
      catalogoProyectos:
        Array.isArray(dm.catalogoProyectos) && dm.catalogoProyectos.length > 0
          ? dm.catalogoProyectos.map(String)
          : [...DIARIO_MATRIX_DEFAULT.catalogoProyectos],
      catalogoRecordatorios:
        Array.isArray(dm.catalogoRecordatorios)
          ? dm.catalogoRecordatorios
              .map((item) => String(item).trim())
              .filter(Boolean)
          : [...(DIARIO_MATRIX_DEFAULT.catalogoRecordatorios || [])],
      porSemana: isPlainObject(dm.porSemana)
        ? (dm.porSemana as SopSnapshot['diarioMatrix']['porSemana'])
        : {},
    };
  }
  if (raw.diaryEntries !== undefined) {
    if (!Array.isArray(raw.diaryEntries)) {
      return { ok: false, error: 'El campo "diaryEntries" debe ser una lista.' };
    }
    out.diaryEntries = raw.diaryEntries
      .filter(isPlainObject)
      .map((entry, idx) => ({
        id: String(entry.id || `note_${Date.now()}_${idx}`),
        fecha: String(entry.fecha || ''),
        semanaKey: String(entry.semanaKey || ''),
        diarioTipo: String(entry.diarioTipo || 'Diario Estratégico'),
        proyecto: String(entry.proyecto || 'General'),
        texto: String(entry.texto || ''),
        canon: String(entry.canon || 'Sin Asignar'),
        color: String(entry.color || 'amarillo'),
        img: isSafeImageDataUrl(entry.img),
        notificar: entry.notificar !== false,
      }));
  }
  if (raw.dailyClusters !== undefined && isPlainObject(raw.dailyClusters)) {
    out.dailyClusters = raw.dailyClusters as SopSnapshot['dailyClusters'];
  }
  if (raw.driveBridgeCfg !== undefined && isPlainObject(raw.driveBridgeCfg)) {
    const rawUrl = String(raw.driveBridgeCfg.webhookUrl || '').trim();
    const safeUrl = rawUrl === '' || rawUrl.startsWith('https://') ? rawUrl : '';
    out.driveBridgeCfg = {
      ...DRIVE_BRIDGE_DEFAULT,
      webhookUrl: safeUrl,
      token: String(raw.driveBridgeCfg.token || ''),
      autoSync: Boolean(raw.driveBridgeCfg.autoSync),
      lastSync: raw.driveBridgeCfg.lastSync ? String(raw.driveBridgeCfg.lastSync) : null,
      lastStatus: 'idle',
      lastError: null,
    };
  }
  if (raw.finanzas !== undefined && isPlainObject(raw.finanzas)) {
    out.finanzas = {
      totalDeuda: Number(raw.finanzas.totalDeuda) || 0,
      totalGanancia: Number(raw.finanzas.totalGanancia) || 0,
      totalPagado: Number(raw.finanzas.totalPagado) || 0,
      llegadoEnElMes: Number(raw.finanzas.llegadoEnElMes) || 0,
    };
  }
  if (raw.ingresos !== undefined && Array.isArray(raw.ingresos)) {
    out.ingresos = raw.ingresos as SopSnapshot['ingresos'];
  }
  if (raw.notificationsConfig !== undefined && isPlainObject(raw.notificationsConfig)) {
    const nc = raw.notificationsConfig as Record<string, unknown>;
    const validKinds = new Set<NotificationScheduleKind>(['diaria', 'semanal', 'fechaExacta', 'intervalo']);
    const validTabs = new Set<MainTab>(['agenda', 'botmatrix', 'diario', 'herramientas']);
    const validDays = new Set<string>(DIAS);
    const cleanTime = (v: unknown, fallback: string) =>
      typeof v === 'string' && /^\d{1,2}:\d{2}$/.test(v.trim()) ? v.trim().padStart(5, '0') : fallback;

    const parsedRules: ScheduledNotificationRule[] = Array.isArray(nc.rules)
      ? nc.rules
          .filter(isPlainObject)
          .slice(0, 60)
          .map((r, idx): ScheduledNotificationRule => {
            const rawKind = String(r.tipoProgramacion || 'diaria') as NotificationScheduleKind;
            const tipoProgramacion: NotificationScheduleKind = validKinds.has(rawKind) ? rawKind : 'diaria';
            const rawTab = String(r.vincularVista || 'agenda') as MainTab;
            const vincularVista: MainTab = validTabs.has(rawTab) ? rawTab : 'agenda';
            const defaultWeekdays: DiaNombre[] = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'];
            const diasSemana: DiaNombre[] = Array.isArray(r.diasSemana)
              ? r.diasSemana.filter((d): d is DiaNombre => typeof d === 'string' && validDays.has(d))
              : defaultWeekdays;

            return {
              id: String(r.id || `notif_${Date.now()}_${idx}`),
              titulo: String(r.titulo || 'Recordatorio S.O.P.').trim().slice(0, 110),
              mensaje: String(r.mensaje || '').trim().slice(0, 280),
              tipoProgramacion,
              hora: cleanTime(r.hora, '09:00'),
              diasSemana: diasSemana.length > 0 ? diasSemana : defaultWeekdays,
              fechaIso: typeof r.fechaIso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.fechaIso) ? r.fechaIso : undefined,
              intervaloMin: Math.max(5, Math.min(360, Math.trunc(Number(r.intervaloMin) || 60))),
              desdeHora: cleanTime(r.desdeHora, '08:00'),
              hastaHora: cleanTime(r.hastaHora, '20:00'),
              minutosAntes: Math.max(0, Math.min(180, Math.trunc(Number(r.minutosAntes) || 0))),
              sonido: r.sonido !== false,
              vibrar: r.vibrar !== false,
              activa: r.activa !== false,
              vincularVista,
              creadaEn: typeof r.creadaEn === 'string' && r.creadaEn ? r.creadaEn : new Date().toISOString(),
            };
          })
      : NOTIFICATIONS_CONFIG_DEFAULT.rules;

    out.notificationsConfig = {
      enabled: nc.enabled !== false,
      soundEnabled: nc.soundEnabled !== false,
      vibrateEnabled: nc.vibrateEnabled !== false,
      quietHoursEnabled: Boolean(nc.quietHoursEnabled),
      quietStart: cleanTime(nc.quietStart, NOTIFICATIONS_CONFIG_DEFAULT.quietStart),
      quietEnd: cleanTime(nc.quietEnd, NOTIFICATIONS_CONFIG_DEFAULT.quietEnd),
      agendaAlertsEnabled: nc.agendaAlertsEnabled !== false,
      agendaMinutesBefore: Math.max(
        0,
        Math.min(120, Math.trunc(Number(nc.agendaMinutesBefore ?? NOTIFICATIONS_CONFIG_DEFAULT.agendaMinutesBefore)))
      ),
      agendaOnlyAssigned: nc.agendaOnlyAssigned !== false,
      agendaOnlyPending: nc.agendaOnlyPending !== false,
      agendaOnlyHighPriority: Boolean(nc.agendaOnlyHighPriority),
      minuteSubBlocksEnabled: nc.minuteSubBlocksEnabled !== false,
      rules: parsedRules,
    };
  }
  if (raw.weeklyCalendarSync !== undefined && isPlainObject(raw.weeklyCalendarSync)) {
    out.weeklyCalendarSync = normalizeWeeklyCalendarSyncConfig(raw.weeklyCalendarSync);
  }
  if (raw.dailyCalendarSync !== undefined && isPlainObject(raw.dailyCalendarSync)) {
    out.dailyCalendarSync = normalizeDailyCalendarSyncConfig(raw.dailyCalendarSync);
  }
  if (raw.syncMeta !== undefined && isPlainObject(raw.syncMeta)) {
    const sm = raw.syncMeta;
    const validTriggers = new Set<SnapshotSyncMeta['trigger']>([
      'manual',
      'scheduled',
      'exit',
      'conflict_resolution',
      'internal_fast',
    ]);
    const rawTrigger = String(sm.trigger || 'manual') as SnapshotSyncMeta['trigger'];
    out.syncMeta = {
      deviceId: String(sm.deviceId || 'device_web').slice(0, 80),
      deviceLabel: String(sm.deviceLabel || 'Dispositivo web').slice(0, 80),
      savedAt: typeof sm.savedAt === 'string' && sm.savedAt ? sm.savedAt : new Date().toISOString(),
      contentKey: String(sm.contentKey || '').slice(0, 120),
      trigger: validTriggers.has(rawTrigger) ? rawTrigger : 'manual',
      slotLabel: typeof sm.slotLabel === 'string' && sm.slotLabel ? sm.slotLabel.slice(0, 80) : null,
    };
  }
  if (raw.syncConflict === null) {
    out.syncConflict = null;
  } else if (raw.syncConflict !== undefined && isPlainObject(raw.syncConflict)) {
    const sc = raw.syncConflict;
    const parseConflictVersion = (rawVer: unknown): SyncConflictVersion | null => {
      if (!isPlainObject(rawVer) || !isPlainObject(rawVer.snapshot)) return null;
      const strippedSnap: Record<string, unknown> = { ...rawVer.snapshot };
      delete strippedSnap.syncConflict;
      const validatedInner = validarSnapshotImportado(strippedSnap);
      if (!validatedInner.ok) return null;
      const snapData = validatedInner.data as SopSnapshot;
      const computedSummary = summarizeSnapshotForConflict(snapData);
      return {
        deviceId: String(rawVer.deviceId || 'device_previo').slice(0, 80),
        deviceLabel: String(rawVer.deviceLabel || 'Dispositivo').slice(0, 80),
        savedAt:
          typeof rawVer.savedAt === 'string' && rawVer.savedAt
            ? rawVer.savedAt
            : new Date().toISOString(),
        contentKey: String(rawVer.contentKey || '').slice(0, 120),
        slotLabel:
          typeof rawVer.slotLabel === 'string' && rawVer.slotLabel
            ? rawVer.slotLabel.slice(0, 80)
            : null,
        summary: computedSummary,
        snapshot: snapData,
      };
    };

    const existingVersion = parseConflictVersion(sc.existingVersion);
    const incomingVersion = parseConflictVersion(sc.incomingVersion);
    if (existingVersion && incomingVersion) {
      const parsedConflict: SyncConflictRecord = {
        id: String(sc.id || `conf_${Date.now()}`).slice(0, 80),
        detectedAt:
          typeof sc.detectedAt === 'string' && sc.detectedAt
            ? sc.detectedAt
            : new Date().toISOString(),
        slotLabel: String(sc.slotLabel || 'Auto-guardado programado').slice(0, 80),
        existingVersion,
        incomingVersion,
        diffHighlights: Array.isArray(sc.diffHighlights)
          ? sc.diffHighlights.map((x) => String(x)).filter(Boolean).slice(0, 10)
          : summarizeSnapshotDiff(existingVersion.snapshot, incomingVersion.snapshot),
      };
      out.syncConflict = parsedConflict;
    }
  }

  return { ok: true, data: out, migratedLegacy };
}

export function crearSnapshotInicial(cicloAnioBase: number | null = null): SopSnapshot {
  return {
    version: 'V6.5-ISO',
    exportado: new Date().toISOString(),
    cicloConfig: cicloAnioBase ? { anioBase: cicloAnioBase } : null,
    categorias: { ...CANONES_PRECONFIGURADOS },
    bloquesDia: [...DEFAULT_BLOQUES_DIA],
    historialBloques: [],
    enfoquesMatrix: { periodo: {}, anio: {}, semestre: {}, trimestre: {}, mes: {}, semana: {}, dia: {} },
    catalogoCHR: [...COSTUMBRES_HABITOS_RUTINAS_DEFAULT],
    dailyObjectives: [...OBJETIVOS_DIARIOS_DEFAULT],
    dailyObjectiveMarks: {},
    schedulesByDate: {},
    minutesByDateHour: {},
    tasks: [],
    tasks10d: [],
    tasks15d: [],
    customRanges: [],
    rangosCustomSpaces: [...RANGOS_SPACES_DEFAULT],
    categoriasRangoLibre: [...CATEGORIAS_RANGO_LIBRE_DEFAULT],
    categorias10d: [...CATEGORIAS_10D_DEFAULT],
    categorias15d: [...CATEGORIAS_15D_DEFAULT],
    calendarMarkers: [...MARCADORES_DEFAULT],
    newsConfig: { ...NEWS_CONFIG_DEFAULT },
    diarioMatrix: { ...DIARIO_MATRIX_DEFAULT },
    diaryEntries: [],
    dailyClusters: {},
    driveBridgeCfg: { ...DRIVE_BRIDGE_DEFAULT },
    finanzas: { ...FINANZAS_DEFAULT },
    ingresos: [],
  };
}
