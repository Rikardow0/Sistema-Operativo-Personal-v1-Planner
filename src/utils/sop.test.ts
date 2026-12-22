import test from 'node:test';
import assert from 'node:assert/strict';
import {
  construirSemanaDesdeFechas,
  crearCeldaHoraDefault,
  evaluarMarcadoresDelDia,
  evaluarRangosActivosDelDia,
  getFechaDia,
  getFechasDeSemana,
  migrateLegacyMinutesToByDateHour,
  migrateLegacySchedulesToByDate,
  sumarDiasAFechaIso,
} from './dates';
import {
  applyClusterFieldUpdate,
  calcularMetricasCumplimientoSemana,
  contarCamposCluster,
  escanearRadarVacios,
  getClusterMonthKey,
  isMonthlyClusterField,
  resolveClusterForDate,
  resolveClusterMonthlyValues,
} from './metrics';
import { construirPoolNoticias } from './news';
import { validarSnapshotImportado } from './validation';
import {
  CANONES_PRECONFIGURADOS,
  DEFAULT_BLOQUES_DIA,
  MARCADORES_DEFAULT,
  NEWS_CONFIG_DEFAULT,
  OBJETIVOS_DIARIOS_DEFAULT,
} from '../constants/catalogs';
import {
  buildCoachSnapshot,
  computeBlockPerformance,
  computeLocalCoachAlerts,
} from './coachAgent';
import type { SchedulesByDate } from '../types/sop';
import {
  DEFAULT_SAVE_DESTINATIONS,
  applySaveDestinationPreset,
  normalizeSaveDestinationsConfig,
  resolveEffectiveSaveTargets,
  shouldWriteToFirebaseOnAutoSave,
  shouldWriteToFirebaseOnExit,
} from './saveDestinations';
import {
  executeCalendarPushPlan,
  normalizeCalendarRangeIso,
  sanitizeCalendarEventPayload,
} from './googleCalendar';
import { buildConflictInspection } from './conflictInspector';

test('ISO-date schedule indexing avoids cross-month duplicate dates', () => {
  // 2026-05-01 (Viernes) appears both in April week 5 and May week 1 in a 5-week/month calendar
  const aprilW5Fri = getFechaDia(2026, 3, 5, 'Viernes');
  const mayW1Fri = getFechaDia(2026, 4, 1, 'Viernes');
  assert.equal(aprilW5Fri.isoDate, '2026-05-01');
  assert.equal(mayW1Fri.isoDate, '2026-05-01');

  const schedulesByDate: SchedulesByDate = {
    '2026-05-01': {
      8: {
        ...crearCeldaHoraDefault(),
        categoria: '⚡ Productividad',
        actividad: 'Deep Work único sin colisión',
        estado: 'Cumplido',
      },
    },
  };

  const semAbr5 = construirSemanaDesdeFechas(schedulesByDate, getFechasDeSemana(2026, 3, 5));
  const semMay1 = construirSemanaDesdeFechas(schedulesByDate, getFechasDeSemana(2026, 4, 1));

  assert.equal(semAbr5.Viernes[8].actividad, 'Deep Work único sin colisión');
  assert.equal(semMay1.Viernes[8].actividad, 'Deep Work único sin colisión');
  assert.equal(semMay1.Viernes[8].estado, 'Cumplido');
});

test('legacy schedulesByWeek and minutesData migrate losslessly to ISO date keys', () => {
  const legacySched = {
    '2026-4-1': {
      Viernes: {
        9: { categoria: '⚡ Productividad', actividad: 'Migrado desde v6.4', estado: 'Cumplido' as const },
      },
    },
  };
  const migrated = migrateLegacySchedulesToByDate(legacySched);
  assert.equal(migrated['2026-05-01']?.[9]?.actividad, 'Migrado desde v6.4');
  assert.equal(migrated['2026-05-01']?.[9]?.estado, 'Cumplido');

  const legacyMinutes = {
    '2026-4-1-Viernes-9': {
      0: { minute: 0, categoria: '⚡ Productividad', actividad: 'Sub-bloque 0', estado: 'Pendiente' as const },
    },
  };
  const migratedMin = migrateLegacyMinutesToByDateHour(legacyMinutes);
  assert.equal(migratedMin['2026-05-01-9']?.[0]?.actividad, 'Sub-bloque 0');
});

test('range tasks calculate active day count and cyclic wraparound accurately', () => {
  assert.equal(sumarDiasAFechaIso('2026-05-01', 10), '2026-05-10');
  const rangeItem = {
    id: 'r1',
    titulo: 'Sprint 10d',
    clasificacion: 'Sprint 10d',
    canon: '⚡ Productividad',
    prioridad: 'Alta' as const,
    diasRango: 10,
    fechaInicio: '2026-05-01',
    fechaFin: '2026-05-10',
    repetirCiclo: true,
    color: '#7c3aed',
    spaceId: null,
    hecha: false,
  };

  const day3 = evaluarRangosActivosDelDia({ isoDate: '2026-05-03' }, [rangeItem]);
  assert.equal(day3.length, 1);
  assert.equal(day3[0].etiquetaConteo, 'Día 3/10');
  assert.equal(day3[0].diasRestantes, 7);

  const cycleDay2 = evaluarRangosActivosDelDia({ isoDate: '2026-05-12' }, [rangeItem]);
  assert.equal(cycleDay2.length, 1);
  assert.equal(cycleDay2[0].etiquetaConteo, 'Día 2/10 (Ciclo)');
});

test('calendar markers evaluate monthly, weekday+day, and holiday rules correctly', () => {
  const friday13 = getFechaDia(2026, 1, 3, 'Viernes'); // 2026-02-13 is Friday the 13th (Week 3 of Feb 2026)
  assert.equal(friday13.isoDate, '2026-02-13');
  const hitsFri13 = evaluarMarcadoresDelDia(friday13, MARCADORES_DEFAULT);
  assert.ok(hitsFri13.some((m) => m.id === 'mk_v13'));

  const day25 = getFechaDia(2026, 4, 5, 'Lunes'); // 2026-05-25
  assert.equal(day25.diaNumero, 25);
  const hits25 = evaluarMarcadoresDelDia(day25, MARCADORES_DEFAULT);
  assert.ok(hits25.some((m) => m.id === 'mk_p25'));
});

test('dual compliance metrics compute 50/50 index and 80% optimal zone', () => {
  const fechas = getFechasDeSemana(2026, 4, 1);
  const schedulesByDate: SchedulesByDate = {};
  const marks: Record<string, Record<string, boolean>> = {};

  Object.values(fechas).forEach((f) => {
    schedulesByDate[f.isoDate] = {
      6: { ...crearCeldaHoraDefault(), categoria: '⚡ Productividad', actividad: 'Focus', estado: 'Cumplido' },
    };
    marks[f.isoDate] = {};
    OBJETIVOS_DIARIOS_DEFAULT.forEach((o) => {
      marks[f.isoDate][o.id] = true;
    });
  });

  const sched = construirSemanaDesdeFechas(schedulesByDate, fechas);
  const metrics = calcularMetricasCumplimientoSemana(
    sched,
    fechas,
    OBJETIVOS_DIARIOS_DEFAULT,
    marks,
    [],
    'asignadas'
  );
  assert.equal(metrics.pct24hSemana, 100);
  assert.equal(metrics.pctObjetivosSemana, 100);
  assert.equal(metrics.pctGlobalSemana, 100);
  assert.equal(metrics.enZonaOptima80, true);
});

test('construirPoolNoticias is deterministic (pure without Math.random)', () => {
  const fechas = getFechasDeSemana(2026, 4, 1);
  const fechaActivo = fechas.Viernes;
  const sched = construirSemanaDesdeFechas({}, fechas);
  const metrics = calcularMetricasCumplimientoSemana(sched, fechas, OBJETIVOS_DIARIOS_DEFAULT, {}, [], 'asignadas');
  const params = {
    newsConfig: NEWS_CONFIG_DEFAULT,
    fechaDiaActivo: fechaActivo,
    calendarMarkers: MARCADORES_DEFAULT,
    matrixAnalysis: {
      doneByCat: {},
      currentByCat: Object.fromEntries(Object.keys(CANONES_PRECONFIGURADOS).map((k) => [k, 0])),
      prevByCat: {},
      breakdownBuckets: [],
      totalCurrentHours: 0,
      totalPrevHours: 0,
      periodLabel: 'Semana 1',
      prevPeriodLabel: 'Semana Anterior',
    },
    metricasCumplimientoSem: metrics,
    tasks: [],
    tasks10d: [
      {
        id: 't1',
        titulo: 'Primero',
        clasificacion: 'Sprint 10d',
        canon: '⚡ Productividad',
        prioridad: 'Alta' as const,
        diasRango: 10,
        fechaInicio: '2026-05-01',
        fechaFin: '2026-05-10',
        repetirCiclo: false,
        color: '#7c3aed',
        spaceId: null,
        hecha: false,
      },
      {
        id: 't2',
        titulo: 'Segundo',
        clasificacion: 'Sprint 10d',
        canon: '⚡ Productividad',
        prioridad: 'Media' as const,
        diasRango: 10,
        fechaInicio: '2026-05-01',
        fechaFin: '2026-05-10',
        repetirCiclo: false,
        color: '#7c3aed',
        spaceId: null,
        hecha: false,
      },
    ],
    tasks15d: [],
    customRanges: [],
    rangosDiaActivo: [],
    diaryEntries: [],
    enfoquesMatrix: {},
    nivelesEnfoque: [] as Array<[string, string, string]>,
    selectedWeekNum: 1,
    info10y15Activo: { decenaLabel: 'D1 (1–10)', quincenaLabel: '15d-1 (1–15)' },
    datosManana: {
      info: { etiquetaCorta: 'Sábado 2 · May', isoDate: '2026-05-02' },
      horasVacias: [6, 7],
      clusterStats: contarCamposCluster(null),
    },
    dailyClusters: {},
    configDiarioSemanaActiva: { diario: 'Diario Estratégico', proyecto: 'S.O.P. V6', objetivo: '' },
  };

  const run1 = construirPoolNoticias(params);
  const run2 = construirPoolNoticias(params);
  assert.deepEqual(run1, run2);
});

test('validarSnapshotImportado rejects malformed payloads and sanitizes image URLs', () => {
  assert.equal(validarSnapshotImportado(null).ok, false);
  assert.equal(validarSnapshotImportado({ unrelated: 123 }).ok, false);
  assert.equal(validarSnapshotImportado({ cicloConfig: { anioBase: 1800 } }).ok, false);

  const valid = validarSnapshotImportado({
    cicloConfig: { anioBase: 2026 },
    diaryEntries: [
      {
        id: 'n1',
        fecha: '2026-05-01',
        texto: 'Nota válida',
        img: 'javascript:alert(1)',
      },
    ],
    driveBridgeCfg: {
      webhookUrl: 'http://insecure.example.com',
      token: 'secret',
    },
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.data.diaryEntries?.[0]?.img, null);
    assert.equal(valid.data.driveBridgeCfg?.webhookUrl, '');
  }
});

test('escanearRadarVacios locates nearest empty hours and incomplete cluster', () => {
  const res = escanearRadarVacios(new Date(2026, 4, 1), {}, {}, 2026, 30);
  assert.ok(res.proximoHorarioVacio);
  assert.equal(res.proximoHorarioVacio?.info.isoDate, '2026-05-01');
  assert.equal(res.proximoHorarioVacio?.horasVacias.length, 24);
  assert.equal(res.listaHuecos.length, 6);
});

test('validarSnapshotImportado normalizes partial matrices, invalid blocks, and missing diary IDs', () => {
  const res = validarSnapshotImportado({
    cicloConfig: { anioBase: 2026 },
    bloquesDia: [null, { id: 'b1', nombre: 'Mañana', horaInicio: 6, horaFin: 12 }, { bad: true }],
    enfoquesMatrix: { dia: { '2026-05-01': 'Enfoque único' } },
    diarioMatrix: { catalogoDiarios: ['Diario Propio'] },
    diaryEntries: [
      { fecha: '2026-05-01', texto: 'Primera sin ID' },
      { fecha: '2026-05-01', texto: 'Segunda sin ID' },
    ],
  });
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.data.bloquesDia?.length, 1);
    assert.equal(res.data.bloquesDia?.[0]?.id, 'b1');
    assert.deepEqual(res.data.enfoquesMatrix?.periodo, {});
    assert.equal(res.data.enfoquesMatrix?.dia?.['2026-05-01'], 'Enfoque único');
    assert.deepEqual(res.data.diarioMatrix?.porSemana, {});
    assert.ok((res.data.diarioMatrix?.catalogoProyectos?.length ?? 0) > 0);
    assert.notEqual(res.data.diaryEntries?.[0]?.id, res.data.diaryEntries?.[1]?.id);
  }
});

test('classifyAuthError maps Google popup and domain errors to actionable Spanish guidance', async () => {
  const { classifyAuthError, formatCloudErrorForUi, buildCloudStateMap } = await import('./cloudSync');

  const blocked = classifyAuthError({ code: 'auth/popup-blocked', message: 'Popup blocked' });
  assert.equal(blocked.code, 'auth/popup-blocked');
  assert.equal(blocked.suggestLocalMode, true);
  assert.match(blocked.message, /ventana emergente/i);

  const closed = classifyAuthError({ code: 'auth/popup-closed-by-user', message: 'Closed' });
  assert.equal(closed.code, 'auth/popup-closed-by-user');
  assert.equal(closed.suggestLocalMode, false);

  const domain = classifyAuthError({ code: 'auth/unauthorized-domain', message: 'Domain error' }, 'rikardow0.github.io');
  assert.equal(domain.code, 'auth/unauthorized-domain');
  assert.match(domain.message, /rikardow0\.github\.io/);
  assert.equal(domain.suggestLocalMode, true);

  const webview = classifyAuthError({ code: 'auth/operation-not-supported-in-this-environment' });
  assert.equal(webview.suggestLocalMode, true);

  assert.match(formatCloudErrorForUi(new Error('Quota exceeded for metric')), /Cuota diaria/i);
  assert.match(formatCloudErrorForUi(new Error('{"error":"Missing or insufficient permissions"}')), /Permiso denegado/i);
  assert.match(formatCloudErrorForUi(new Error('Tiempo de espera agotado')), /respaldo local/i);

  const { stateMap, trimmedDrawings } = buildCloudStateMap({
    version: 'V6.5-ISO',
    exportado: '2026-05-01T00:00:00.000Z',
    cicloConfig: { anioBase: 2026 },
    categorias: CANONES_PRECONFIGURADOS,
    bloquesDia: [],
    historialBloques: [],
    enfoquesMatrix: {},
    catalogoCHR: [],
    dailyObjectives: [],
    dailyObjectiveMarks: {},
    schedulesByDate: {},
    minutesByDateHour: {},
    tasks: [],
    tasks10d: [],
    tasks15d: [],
    customRanges: [],
    rangosCustomSpaces: [],
    categoriasRangoLibre: [],
    categorias10d: [],
    categorias15d: [],
    calendarMarkers: [],
    newsConfig: NEWS_CONFIG_DEFAULT,
    diarioMatrix: { catalogoDiarios: [], catalogoProyectos: [], porSemana: {} },
    diaryEntries: [],
    dailyClusters: {},
    driveBridgeCfg: {
      webhookUrl: 'https://script.google.com/macros/s/abc/exec',
      token: 'super_secret_token_123',
      autoSync: false,
      lastSync: null,
      lastStatus: 'idle',
      lastError: null,
    },
    finanzas: { totalGanancia: 0, totalDeuda: 0, totalPagado: 0, llegadoEnElMes: 0 },
    ingresos: [],
  });
  assert.equal(trimmedDrawings, false);
  assert.equal((stateMap.driveBridgeCfg as { token: string }).token, '');
});

test('getRecommendedGoogleAuthMethod avoids cross-origin redirect partitioning and honors iframe rules', async () => {
  const { getRecommendedGoogleAuthMethod, isSameOriginAuthDomain, cancelInFlightGoogleSignIn } =
    await import('./cloudSync');

  // Same-origin authDomain in direct tab -> zero-popup redirect
  assert.equal(getRecommendedGoogleAuthMethod(false, true), 'redirect');
  // Cross-origin host (AI Studio, GitHub Pages, localhost) -> synchronous popup (avoids 3rd-party storage partitioning)
  assert.equal(getRecommendedGoogleAuthMethod(false, false), 'popup');
  // Embedded iframe -> always synchronous popup
  assert.equal(getRecommendedGoogleAuthMethod(true, true), 'popup');
  assert.equal(getRecommendedGoogleAuthMethod(true, false), 'popup');

  assert.equal(isSameOriginAuthDomain('gen-lang-client-0773383871.firebaseapp.com'), true);
  assert.equal(isSameOriginAuthDomain('rikardow0.github.io'), false);
  assert.equal(isSameOriginAuthDomain('localhost'), false);

  // Cancelling when idle must be a safe no-op
  assert.doesNotThrow(() => cancelInFlightGoogleSignIn());
});

test('classifyAuthError flags suggestRedirect for popup-blocked, timeout, and missing-initial-state', async () => {
  const { classifyAuthError } = await import('./cloudSync');

  const blocked = classifyAuthError({ code: 'auth/popup-blocked' });
  assert.equal(blocked.suggestRedirect, true);
  assert.equal(blocked.suggestLocalMode, true);

  const timeout = classifyAuthError({ code: 'auth/timeout' });
  assert.equal(timeout.code, 'auth/timeout');
  assert.equal(timeout.suggestRedirect, true);
  assert.equal(timeout.suggestLocalMode, true);

  const missingState = classifyAuthError({ code: 'auth/missing-initial-state' });
  assert.equal(missingState.code, 'auth/missing-initial-state');
  assert.equal(missingState.suggestLocalMode, true);
});

test('selectHydrationSource deterministically prioritizes cloud, then uid local, then guest migration', async () => {
  const { selectHydrationSource } = await import('./cloudSync');

  assert.deepEqual(
    selectHydrationSource({ hasValidCloudSnapshot: true, hasUidLocalCiclo: true, hasGuestLocalCiclo: true }),
    { source: 'cloud', shouldCacheUidLocal: true, shouldSyncToCloud: false }
  );

  assert.deepEqual(
    selectHydrationSource({ hasValidCloudSnapshot: false, hasUidLocalCiclo: true, hasGuestLocalCiclo: true }),
    { source: 'uid_local', shouldCacheUidLocal: false, shouldSyncToCloud: true }
  );

  assert.deepEqual(
    selectHydrationSource({ hasValidCloudSnapshot: false, hasUidLocalCiclo: false, hasGuestLocalCiclo: true }),
    { source: 'migrate_guest_local', shouldCacheUidLocal: true, shouldSyncToCloud: true }
  );

  assert.deepEqual(
    selectHydrationSource({ hasValidCloudSnapshot: false, hasUidLocalCiclo: false, hasGuestLocalCiclo: false }),
    { source: 'empty_new_cloud', shouldCacheUidLocal: false, shouldSyncToCloud: false }
  );
});

test('agendaAi builds multi-turn payloads with rich SOP context, protects occupied slots, and applies cleanly', async () => {
  const {
    buildAgendaAiPayload,
    buildAgendaSopContext,
    sanitizeAgendaAiSlots,
    applyAgendaAiSlotsToSchedules,
  } = await import('./agendaAi');

  const fechas = getFechasDeSemana(2026, 4, 1);
  const existing: SchedulesByDate = {
    [fechas.Lunes.isoDate]: {
      8: {
        ...crearCeldaHoraDefault(),
        categoria: '⚡ Productividad',
        actividad: 'Reunión fija',
        estado: 'Cumplido',
      },
    },
  };

  const ctx = buildAgendaSopContext({
    selectedDia: 'Lunes',
    selectedYear: '2026',
    selectedMonthIdx: 4,
    currentIsoWeekKey: '2026-W18',
    fechasSemanaActiva: fechas,
    configSemana: {
      diario: 'Diario Estratégico',
      proyecto: 'Lanzamiento App',
      tipoSemana: 'Trabajo Duro',
      modoSemana: 'Enfoque',
      objetivo: 'Terminar módulo de pagos',
    },
    enfoquesMatrix: {
      semana: { '2026-W18': 'Cerrar sprint clave' },
      dia: { [fechas.Lunes.isoDate]: 'Arquitectura backend' },
    },
    tasks: [
      {
        id: 't1',
        titulo: 'Revisar webhooks',
        categoria: '⚡ Productividad',
        prioridad: 'Alta',
        asignada: null,
      },
      {
        id: 't2',
        titulo: 'Tarea ya asignada',
        categoria: '⚡ Productividad',
        prioridad: 'Baja',
        asignada: 'Lunes 09:00',
      },
    ],
  });

  assert.equal(ctx.proyecto, 'Lanzamiento App');
  assert.equal(ctx.objetivoSemana, 'Terminar módulo de pagos');
  assert.equal(ctx.tareasPendientes?.length, 1);
  assert.match(ctx.tareasPendientes?.[0] ?? '', /Revisar webhooks/);
  assert.equal(ctx.enfoques?.length, 2);

  const payload = buildAgendaAiPayload({
    messages: [
      { role: 'user', content: 'Hoy trabajo en el backend de pagos.' },
      { role: 'assistant', content: '¿A qué hora prefieres concentrarte?' },
      { role: 'user', content: 'Entre 9 y 12h.' },
    ],
    scope: 'day',
    onlyEmpty: true,
    selectedDia: 'Lunes',
    weekLabel: 'Semana 1',
    fechasSemanaActiva: fechas,
    categorias: CANONES_PRECONFIGURADOS,
    currentHoursByCat: { '⚡ Productividad': 4 },
    schedulesByDate: existing,
    contextoSop: ctx,
  });

  assert.equal(payload.messages.length, 3);
  assert.equal(payload.targetDays.length, 1);
  assert.equal(payload.targetDays[0].dia, 'Lunes');
  assert.equal(payload.existingOccupied.length, 1);
  assert.equal(payload.existingOccupied[0].hora, 8);
  assert.equal(payload.contextoSop.proyecto, 'Lanzamiento App');
  assert.ok(!payload.categorias.some((c) => c.key === 'Sin Asignar'));

  const sanitized = sanitizeAgendaAiSlots(
    [
      { dia: 'Lunes', hora: 8, categoria: '⚡ Productividad', actividad: 'Intento sobrescribir' },
      { dia: 'Lunes', hora: 10, categoria: '⚡ Productividad', actividad: 'Bloque Deep Work' },
      { dia: 'Lunes', hora: 9, categoria: 'Categoría Inexistente', actividad: 'Debe filtrarse' },
      { dia: 'Martes', hora: 9, categoria: '⚡ Productividad', actividad: 'Día fuera de alcance' },
      { dia: 'Lunes', hora: 25, categoria: '⚡ Productividad', actividad: 'Hora inválida' },
    ],
    {
      allowedDays: ['Lunes'],
      allowedCategories: Object.keys(CANONES_PRECONFIGURADOS),
      occupiedKeys: new Set(['Lunes|8']),
      onlyEmpty: true,
    }
  );

  assert.equal(sanitized.length, 1);
  assert.equal(sanitized[0].hora, 10);
  assert.equal(sanitized[0].actividad, 'Bloque Deep Work');

  const merged = applyAgendaAiSlotsToSchedules(existing, fechas, sanitized);
  // Existing hour 8 preserved untouched
  assert.equal(merged[fechas.Lunes.isoDate]?.[8]?.actividad, 'Reunión fija');
  assert.equal(merged[fechas.Lunes.isoDate]?.[8]?.estado, 'Cumplido');
  // New hour 10 applied cleanly as Pendiente
  assert.equal(merged[fechas.Lunes.isoDate]?.[10]?.actividad, 'Bloque Deep Work');
  assert.equal(merged[fechas.Lunes.isoDate]?.[10]?.estado, 'Pendiente');
});

test('geminiClient validates proxy URLs, defaults to gemini-2.5-flash, and formats user/model history', async () => {
  const {
    buildGeminiContents,
    DEFAULT_GEMINI_MODEL,
    getDefaultGeminiSessionConfig,
    isGeminiConfigReady,
    validateProxyUrl,
  } = await import('./geminiClient');

  assert.equal(DEFAULT_GEMINI_MODEL, 'gemini-2.5-flash');
  const def = getDefaultGeminiSessionConfig();
  assert.equal(def.model, 'gemini-2.5-flash');
  assert.equal(def.apiKey, '');
  assert.equal(isGeminiConfigReady(def), false);

  // Proxy URL validation blocks unsafe schemes and insecure remote http
  assert.equal(validateProxyUrl('https://my-worker.workers.dev/gemini').ok, true);
  assert.equal(validateProxyUrl('http://localhost:8787/gemini').ok, true);
  assert.equal(validateProxyUrl('javascript:alert(1)').ok, false);
  assert.equal(validateProxyUrl('http://evil.example.com/proxy').ok, false);

  // History normalization drops leading assistant greeting and enforces user/model alternation
  const contents = buildGeminiContents(
    [
      { role: 'assistant', content: 'Hola inicial' },
      { role: 'user', content: 'Trabajo en mi app de 9 a 17' },
      { role: 'assistant', content: '¿A qué hora entrenas?' },
      { role: 'user', content: 'A las 7am' },
    ],
    true
  );
  assert.equal(contents.length, 3);
  assert.equal(contents[0].role, 'user');
  assert.equal(contents[1].role, 'model');
  assert.equal(contents[2].role, 'user');
  assert.match(contents[2].parts[0].text, /propuesta concreta/i);
});

test('aiPermissions normalizes allowlist keys and enforces verified admin identity', async () => {
  const {
    AI_ADMIN_EMAIL,
    emailToAllowlistKey,
    isAiAdminUser,
    isValidAllowlistEmail,
  } = await import('./aiPermissions');

  assert.equal(emailToAllowlistKey('Usuario.Test+1@Gmail.COM'), 'usuario_test_1_gmail_com');
  assert.equal(isValidAllowlistEmail('amigo@gmail.com'), true);
  assert.equal(isValidAllowlistEmail('not-an-email'), false);

  assert.equal(
    isAiAdminUser({
      uid: 'u1',
      email: AI_ADMIN_EMAIL,
      displayName: 'Admin',
      photoURL: null,
      emailVerified: true,
    }),
    true
  );
  assert.equal(
    isAiAdminUser({
      uid: 'u1',
      email: AI_ADMIN_EMAIL,
      displayName: 'Spoof',
      photoURL: null,
      emailVerified: false,
    }),
    false
  );
  assert.equal(
    isAiAdminUser({
      uid: 'u2',
      email: 'otro@gmail.com',
      displayName: 'Otro',
      photoURL: null,
      emailVerified: true,
    }),
    false
  );
});

test('whatsappDiary sanitizes phones, validates community/webhook URLs, and builds safe WhatsApp links', async () => {
  const {
    buildWhatsAppShareUrl,
    formatDiaryEntryForWhatsApp,
    getDefaultWhatsAppDiaryConfig,
    isValidWhatsAppPhone,
    sanitizeWhatsAppPhone,
    validateWhatsAppCommunityUrl,
    validateWhatsAppWebhookUrl,
  } = await import('./whatsappDiary');

  assert.equal(sanitizeWhatsAppPhone('+57 (300) 123-4567'), '573001234567');
  assert.equal(isValidWhatsAppPhone('+57 300 123 4567'), true);
  assert.equal(isValidWhatsAppPhone('1234'), false);

  assert.equal(validateWhatsAppCommunityUrl('https://chat.whatsapp.com/AbCdEfGhIjKl').ok, true);
  assert.equal(validateWhatsAppCommunityUrl('https://evil.example.com/chat').ok, false);
  assert.equal(validateWhatsAppCommunityUrl('javascript:alert(1)').ok, false);

  assert.equal(validateWhatsAppWebhookUrl('https://mi-bot.example.com/wa').ok, true);
  assert.equal(validateWhatsAppWebhookUrl('http://insecure.example.com/wa').ok, false);

  const entry = {
    fecha: 'Lunes 7 · Dic',
    diarioTipo: 'Diario Estratégico',
    proyecto: 'S.O.P. V6',
    canon: '⚡ Productividad',
    texto: 'Avancé con la comunidad hoy.',
  };

  const numCfg = { ...getDefaultWhatsAppDiaryConfig(), mode: 'numero' as const, phone: '573001234567' };
  const waDirectUrl = buildWhatsAppShareUrl(entry, numCfg);
  assert.ok(waDirectUrl.startsWith('https://wa.me/573001234567?text='));
  assert.match(decodeURIComponent(waDirectUrl), /Avancé con la comunidad hoy/);

  const commCfg = {
    ...getDefaultWhatsAppDiaryConfig(),
    mode: 'comunidad' as const,
    communityName: 'Comunidad S.O.P.',
    communityUrl: 'https://chat.whatsapp.com/AbCdEfGhIjKl',
  };
  const waCommUrl = buildWhatsAppShareUrl(entry, commCfg);
  assert.ok(waCommUrl.startsWith('https://api.whatsapp.com/send?text='));
  assert.match(formatDiaryEntryForWhatsApp(entry, commCfg), /Comunidad S\.O\.P\./);
});

test('agendaAi resolves days, weeks, months, years, and full Presidential Period horizons and replicates slots safely', async () => {
  const { applyAgendaAiSlotsToHorizon, resolveAgendaHorizon } = await import('./agendaAi');

  const h1Day = resolveAgendaHorizon({
    horizon: { unit: 'days', amount: 1 },
    startIso: '2026-05-04', // Lunes
  });
  assert.equal(h1Day.totalDays, 1);
  assert.equal(h1Day.startIso, '2026-05-04');
  assert.equal(h1Day.endIso, '2026-05-04');
  assert.equal(h1Day.templateDays.length, 1);
  assert.equal(h1Day.isMultiWeekReplication, false);

  const h5Days = resolveAgendaHorizon({
    horizon: { unit: 'days', amount: 5 },
    startIso: '2026-05-04',
  });
  assert.equal(h5Days.totalDays, 5);
  assert.equal(h5Days.endIso, '2026-05-08');
  assert.equal(h5Days.templateDays.length, 5);

  const h2Weeks = resolveAgendaHorizon({
    horizon: { unit: 'weeks', amount: 2 },
    startIso: '2026-05-04',
  });
  assert.equal(h2Weeks.totalDays, 14);
  assert.equal(h2Weeks.endIso, '2026-05-17');
  assert.equal(h2Weeks.templateDays.length, 7);
  assert.equal(h2Weeks.isMultiWeekReplication, true);

  const h3Months = resolveAgendaHorizon({
    horizon: { unit: 'months', amount: 3 },
    startIso: '2026-05-04',
  });
  assert.equal(h3Months.startIso, '2026-05-04');
  assert.equal(h3Months.endIso, '2026-08-03');
  assert.equal(h3Months.totalDays, 92);

  const h1Year = resolveAgendaHorizon({
    horizon: { unit: 'years', amount: 1 },
    startIso: '2026-05-04',
  });
  assert.equal(h1Year.startIso, '2026-05-04');
  assert.equal(h1Year.endIso, '2027-05-03');
  assert.equal(h1Year.totalDays, 365);

  // Full Presidential Period P1 (2026–2029 includes leap year 2028 = 1461 days)
  const hPeriod = resolveAgendaHorizon({
    horizon: { unit: 'period', amount: 1 },
    startIso: '2026-05-04',
    selectedPeriodo: 'P1',
    aniosDelPeriodoActivo: ['2026', '2027', '2028', '2029'],
  });
  assert.equal(hPeriod.startIso, '2026-01-01');
  assert.equal(hPeriod.endIso, '2029-12-31');
  assert.equal(hPeriod.totalDays, 1461);
  assert.equal(hPeriod.templateDays.length, 7);
  assert.equal(hPeriod.isMultiWeekReplication, true);

  // Replicate a Monday 09:00 block across full P1 while preserving an existing occupied Monday
  const existing = {
    '2026-01-05': {
      9: {
        ...crearCeldaHoraDefault(),
        categoria: '💼 Trabajo',
        actividad: 'Junta anual',
        estado: 'Cumplido' as const,
      },
    },
  };
  const applied = applyAgendaAiSlotsToHorizon({
    schedulesByDate: existing,
    horizon: hPeriod,
    slots: [{ dia: 'Lunes', hora: 9, categoria: '⚡ Productividad', actividad: 'Deep Work semanal' }],
    onlyEmpty: true,
  });

  // 2026-01-05 (Monday) must remain untouched because onlyEmpty is true
  assert.equal(applied.nextSchedules['2026-01-05']?.[9]?.actividad, 'Junta anual');
  assert.equal(applied.nextSchedules['2026-01-05']?.[9]?.estado, 'Cumplido');
  // Next Monday 2026-01-12 and last Monday 2029-12-31 must receive the replicated slot
  assert.equal(applied.nextSchedules['2026-01-12']?.[9]?.actividad, 'Deep Work semanal');
  assert.equal(applied.nextSchedules['2029-12-31']?.[9]?.actividad, 'Deep Work semanal');
  assert.ok(applied.touchedDays >= 207);
  assert.equal(applied.appliedCells, applied.touchedDays);
});

test('sopTemplate builds customizable 24h weekday and Sunday schedules accurately', async () => {
  const { buildDayFromSopTemplate, getDefaultSopTemplateRules } = await import('./sopTemplate');

  const rules = getDefaultSopTemplateRules();
  assert.equal(rules.length, 24);

  // Modify hour 10 to a custom activity that also applies on Sunday
  const edited = rules.map((r) =>
    r.hora === 10
      ? { ...r, categoria: '⚡ Productividad', actividad: 'Planificación estratégica', incluirDomingo: true }
      : r
  );

  const monday = buildDayFromSopTemplate('Lunes', edited);
  assert.equal(monday[10]?.actividad, 'Planificación estratégica');
  assert.equal(monday[6]?.categoria, '⚡ Productividad');

  const sunday = buildDayFromSopTemplate('Domingo', edited);
  // Hour 6 is excluded on Sunday by default, hour 10 is included because we enabled incluirDomingo
  assert.equal(sunday[6], undefined);
  assert.equal(sunday[10]?.actividad, 'Planificación estratégica');
});

test('minuteBlocks supports up to 4 overlapping colors per minute and preserves overlaps on delete', async () => {
  const {
    MAX_MINUTE_COLORS,
    buildMultiColorBackground,
    findMinutesAtCapacity,
    rebuildHourMinutesAfterRemoval,
    resolveMinuteTileVisual,
  } = await import('./minuteBlocks');

  const fallbackEmpty = {
    minute: 10,
    categoria: 'Sin Asignar',
    actividad: '',
    estado: 'Pendiente' as const,
  };

  const blocks = [
    { desde: 6, hasta: 20, titulo: 'Parada de manos', categoria: '🏃 Rutina Física' },
    { desde: 6, hasta: 20, titulo: 'Música', categoria: '📖 Costumbre de Erudición' },
    { desde: 10, hasta: 15, titulo: 'Flex', categoria: '🧘 Flex' },
    { desde: 10, hasta: 12, titulo: 'Enfoque', categoria: '⚡ Productividad' },
  ];

  // 0 colors
  const v0 = resolveMinuteTileVisual({
    minute: 2,
    subBloques: blocks,
    fallbackCell: fallbackEmpty,
    categorias: CANONES_PRECONFIGURADOS,
  });
  assert.equal(v0.colors.length, 0);
  assert.equal(v0.background, '#e2e8f0');

  // 2 overlapping colors on minute 6
  const v2 = resolveMinuteTileVisual({
    minute: 6,
    subBloques: blocks,
    fallbackCell: fallbackEmpty,
    categorias: CANONES_PRECONFIGURADOS,
  });
  assert.equal(v2.colors.length, 2);
  assert.ok(v2.background.startsWith('linear-gradient(90deg, '));
  assert.ok(v2.background.includes('0%') && v2.background.includes('50%') && v2.background.includes('100%'));
  assert.equal(v2.isAtCapacity, false);

  // 3 overlapping colors on minute 14
  const v3 = resolveMinuteTileVisual({
    minute: 14,
    subBloques: blocks,
    fallbackCell: fallbackEmpty,
    categorias: CANONES_PRECONFIGURADOS,
  });
  assert.equal(v3.colors.length, 3);
  assert.equal(v3.isAtCapacity, false);

  // 4 overlapping colors on minute 10 (at capacity)
  const v4 = resolveMinuteTileVisual({
    minute: 10,
    subBloques: blocks,
    fallbackCell: fallbackEmpty,
    categorias: CANONES_PRECONFIGURADOS,
  });
  assert.equal(v4.colors.length, MAX_MINUTE_COLORS);
  assert.equal(v4.isAtCapacity, true);
  assert.equal(
    v4.background,
    buildMultiColorBackground([
      CANONES_PRECONFIGURADOS['🏃 Rutina Física'].color,
      CANONES_PRECONFIGURADOS['📖 Costumbre de Erudición'].color,
      CANONES_PRECONFIGURADOS['🧘 Flex'].color,
      CANONES_PRECONFIGURADOS['⚡ Productividad'].color,
    ])
  );

  // Capacity check blocks adding a 5th block overlapping 10..12, allows 13..20
  assert.deepEqual(findMinutesAtCapacity(blocks, 8, 14), [10, 11, 12]);
  assert.deepEqual(findMinutesAtCapacity(blocks, 13, 20), []);

  // Deleting the 4th sub-block preserves the 3rd sub-block on minutes 10..12
  const rebuilt = rebuildHourMinutesAfterRemoval({
    existingMinutes: {
      10: { minute: 10, categoria: '⚡ Productividad', actividad: 'Enfoque', estado: 'Cumplido' },
      11: { minute: 11, categoria: '⚡ Productividad', actividad: 'Enfoque', estado: 'Pendiente' },
    },
    remainingSubBloques: blocks.slice(0, 3),
    removedBlock: blocks[3],
  });
  assert.equal(rebuilt[10]?.categoria, '🧘 Flex');
  assert.equal(rebuilt[10]?.actividad, 'Flex');
  assert.equal(rebuilt[10]?.estado, 'Cumplido');
  assert.equal(rebuilt[11]?.categoria, '🧘 Flex');
});

test('cloudSync detects Firestore quota errors, deduplicates unchanged snapshots, and pauses retries', async () => {
  const {
    clearCloudQuotaPause,
    computeSnapshotContentKey,
    formatCloudErrorForUi,
    getFirestoreUpgradeUrl,
    isCloudQuotaPaused,
    isFirestoreQuotaError,
    pauseCloudSyncForQuota,
  } = await import('./cloudSync');

  const quotaErr = new Error(
    "FirebaseError: [code=resource-exhausted]: Quota limit exceeded. Cause - Quota exceeded for quota metric 'Free daily write units per project (free tier database)'"
  );
  assert.equal(isFirestoreQuotaError(quotaErr), true);
  assert.match(formatCloudErrorForUi(quotaErr), /cuota diaria/i);

  const upgradeUrl = getFirestoreUpgradeUrl();
  assert.ok(
    upgradeUrl &&
      upgradeUrl.includes('console.firebase.google.com/project/') &&
      upgradeUrl.includes('openUpgradeDialog=true')
  );

  // Content key must ignore volatile export timestamps and Drive sync status
  const baseSnap = {
    version: '6.5.0',
    exportado: '2026-12-08T10:00:00.000Z',
    cicloConfig: { anioBase: 2026 },
    schedulesByDate: { '2026-12-08': { 6: { actividad: 'Enfoque' } } },
    driveBridgeCfg: { webhookUrl: '', token: 'secret', autoSync: false, lastSync: '10:00', lastStatus: 'ok' },
  };
  const sameContentDifferentMeta = {
    ...baseSnap,
    exportado: '2026-12-08T10:05:00.000Z',
    driveBridgeCfg: { webhookUrl: '', token: 'other', autoSync: false, lastSync: '10:05', lastStatus: 'error' },
  };
  const changedContent = {
    ...baseSnap,
    schedulesByDate: { '2026-12-08': { 6: { actividad: 'Nuevo bloque' } } },
  };

  assert.equal(computeSnapshotContentKey(baseSnap), computeSnapshotContentKey(sameContentDifferentMeta));
  assert.notEqual(computeSnapshotContentKey(baseSnap), computeSnapshotContentKey(changedContent));

  // Circuit breaker pauses and clears cleanly
  await clearCloudQuotaPause();
  assert.equal(isCloudQuotaPaused(), false);
  pauseCloudSyncForQuota(120_000);
  assert.equal(isCloudQuotaPaused(), true);
  await clearCloudQuotaPause();
  assert.equal(isCloudQuotaPaused(), false);
});

test('cloudSync tracks estimated daily Firestore write units, remaining saves, and Pacific midnight reset', async () => {
  const {
    FIRESTORE_FREE_DAILY_WRITE_UNITS,
    clearCloudQuotaPause,
    estimateWriteUnitsForPayload,
    formatCompactWriteCount,
    getFirestoreWriteQuotaEstimate,
    markFirestoreWriteQuotaExhausted,
    recordFirestoreWriteUsage,
    resetFirestoreWriteMeterForTests,
  } = await import('./cloudSync');

  await clearCloudQuotaPause();
  resetFirestoreWriteMeterForTests();

  const day1 = new Date('2026-12-09T18:00:00Z'); // 10:00 AM Pacific on 2026-12-09
  const day2 = new Date('2026-12-10T09:00:00Z'); // 01:00 AM Pacific on 2026-12-10

  // 20 KiB payload -> 20 + 2 metadata units = 22 write units
  assert.equal(estimateWriteUnitsForPayload(20 * 1024, 10 * 1024), 22);
  assert.equal(formatCompactWriteCount(40000), '40k');
  assert.equal(formatCompactWriteCount(39500), '39.5k');
  assert.equal(formatCompactWriteCount(850), '850');

  const initial = getFirestoreWriteQuotaEstimate(undefined, day1);
  assert.equal(initial.remainingUnits, FIRESTORE_FREE_DAILY_WRITE_UNITS);
  assert.equal(initial.savesToday, 0);

  const afterSave = recordFirestoreWriteUsage(100, 98, day1);
  assert.equal(afterSave.usedUnits, 100);
  assert.equal(afterSave.remainingUnits, FIRESTORE_FREE_DAILY_WRITE_UNITS - 100);
  assert.equal(afterSave.savesToday, 1);
  assert.equal(afterSave.estimatedRemainingSaves, Math.floor((FIRESTORE_FREE_DAILY_WRITE_UNITS - 100) / 100));

  const exhausted = markFirestoreWriteQuotaExhausted(day1);
  assert.equal(exhausted.remainingUnits, 0);
  assert.equal(exhausted.quotaExhausted, true);

  // Next Pacific day resets automatically to 40,000 remaining units
  const nextDay = getFirestoreWriteQuotaEstimate(undefined, day2);
  assert.equal(nextDay.remainingUnits, FIRESTORE_FREE_DAILY_WRITE_UNITS);
  assert.equal(nextDay.savesToday, 0);
  assert.equal(nextDay.quotaExhausted, false);

  resetFirestoreWriteMeterForTests();
});

test('cluster skill panel keeps Section 1 per-day and configures Sections 2 & 3 per-month', () => {
  assert.equal(isMonthlyClusterField('tema'), false);
  assert.equal(isMonthlyClusterField('logro'), false);
  assert.equal(isMonthlyClusterField('pildoras'), true);
  assert.equal(isMonthlyClusterField('podcast'), true);
  assert.equal(isMonthlyClusterField('audiolibro'), true);
  assert.equal(isMonthlyClusterField('libro'), true);
  assert.equal(isMonthlyClusterField('cursos'), true);
  assert.equal(isMonthlyClusterField('documental'), true);
  assert.equal(isMonthlyClusterField('teoria'), true);
  assert.equal(getClusterMonthKey('2026-12-09'), '2026-12');
  assert.equal(getClusterMonthKey('2026-12'), '2026-12');

  let clusters = {};
  // Section 1 saved per day
  clusters = applyClusterFieldUpdate(clusters, '2026-12-09', 'tema', 'Arquitectura del Día');
  clusters = applyClusterFieldUpdate(clusters, '2026-12-09', 'logro', 'Cerrar sprint');

  // Sections 2 & 3 saved for the month (works with either YYYY-MM or YYYY-MM-DD)
  clusters = applyClusterFieldUpdate(clusters, '2026-12', 'pildoras', 'Cápsulas de síntesis');
  clusters = applyClusterFieldUpdate(clusters, '2026-12', 'podcast', 'Podcast Estoico');
  clusters = applyClusterFieldUpdate(clusters, '2026-12', 'audiolibro', 'Hábitos Atómicos');
  clusters = applyClusterFieldUpdate(clusters, '2026-12-09', 'libro', 'Meditaciones');
  clusters = applyClusterFieldUpdate(clusters, '2026-12', 'cursos', 'Curso de Sistemas');
  clusters = applyClusterFieldUpdate(clusters, '2026-12', 'documental', 'Cosmos');
  clusters = applyClusterFieldUpdate(clusters, '2026-12', 'teoria', 'Principio de Pareto');

  // Day 2026-12-09 has 2 daily + 7 monthly = 9/9 completo
  const dec09 = resolveClusterForDate(clusters, '2026-12-09');
  const dec09Stats = contarCamposCluster(dec09);
  assert.equal(dec09Stats.llenos, 9);
  assert.equal(dec09Stats.dailyLlenos, 2);
  assert.equal(dec09Stats.dailyTotal, 2);
  assert.equal(dec09Stats.monthlyLlenos, 7);
  assert.equal(dec09Stats.monthlyTotal, 7);
  assert.equal(dec09Stats.completo, true);
  assert.equal(dec09.tema, 'Arquitectura del Día');
  assert.equal(dec09.libro, 'Meditaciones');

  // Another day in the same month inherits all 7 monthly fields, but Section 1 stays isolated per day
  const dec10 = resolveClusterForDate(clusters, '2026-12-10');
  const dec10Stats = contarCamposCluster(dec10);
  assert.equal(dec10Stats.llenos, 7);
  assert.equal(dec10Stats.dailyLlenos, 0);
  assert.equal(dec10Stats.monthlyLlenos, 7);
  assert.equal(dec10Stats.dailyCompleto, false);
  assert.equal(dec10Stats.monthlyCompleto, true);
  assert.equal(dec10Stats.completo, false);
  assert.deepEqual(dec10Stats.faltantes, ['Tema', 'Logro']);
  assert.equal(dec10.tema, undefined);
  assert.equal(dec10.podcast, 'Podcast Estoico');
  assert.equal(dec10.teoria, 'Principio de Pareto');

  // Next month stays completely clean (no bleed across months)
  const jan01 = resolveClusterForDate(clusters, '2027-01-01');
  assert.equal(contarCamposCluster(jan01).llenos, 0);

  // Legacy per-day monthly field fallback + clean clearing
  const legacyClusters = {
    '2026-11-15': { tema: 'Día legado', podcast: 'Podcast legado' },
  };
  assert.equal(resolveClusterForDate(legacyClusters, '2026-11-15').podcast, 'Podcast legado');
  assert.equal(
    resolveClusterMonthlyValues(legacyClusters, '2026-11', '2026-11-15').podcast,
    'Podcast legado'
  );
  const clearedLegacy = applyClusterFieldUpdate(legacyClusters, '2026-11', 'podcast', '');
  assert.equal(resolveClusterForDate(clearedLegacy, '2026-11-15').podcast, undefined);
  assert.equal(resolveClusterForDate(clearedLegacy, '2026-11-15').tema, 'Día legado');
});

test('antiSpy defaults, document title masking, and safe storage fallback behave deterministically', async () => {
  const {
    DEFAULT_ANTI_SPY_SETTINGS,
    getDocumentTitleForAntiSpy,
    loadAntiSpySettings,
  } = await import('./antiSpy');

  assert.equal(DEFAULT_ANTI_SPY_SETTINGS.enabled, false);
  assert.equal(DEFAULT_ANTI_SPY_SETTINGS.blurSensitive, true);
  assert.equal(DEFAULT_ANTI_SPY_SETTINGS.mutedColors, true);
  assert.equal(DEFAULT_ANTI_SPY_SETTINGS.spotlight, false);
  assert.equal(DEFAULT_ANTI_SPY_SETTINGS.autoCamouflageOnBlur, false);

  // Normal mode title
  assert.equal(
    getDocumentTitleForAntiSpy(DEFAULT_ANTI_SPY_SETTINGS, false),
    'Sistema Operativo Planificador'
  );
  // Anti-Spy active title
  assert.equal(
    getDocumentTitleForAntiSpy({ ...DEFAULT_ANTI_SPY_SETTINGS, enabled: true }, false),
    'Panel de Operaciones'
  );
  // Camouflage screen overrides title regardless of enabled flag
  assert.equal(
    getDocumentTitleForAntiSpy(DEFAULT_ANTI_SPY_SETTINGS, true),
    'Control de Operaciones · Matriz Q4'
  );
  assert.equal(
    getDocumentTitleForAntiSpy({ ...DEFAULT_ANTI_SPY_SETTINGS, enabled: true }, true),
    'Control de Operaciones · Matriz Q4'
  );

  // Node environment without localStorage returns clean defaults
  assert.deepEqual(loadAntiSpySettings(), DEFAULT_ANTI_SPY_SETTINGS);
});

test('weekly 7x24 template configures days independently, copies any week of the month, and applies only to chosen target week', async () => {
  const {
    applyWeeklyTemplateToFechas,
    extractWeeklyTemplateFromSchedule,
    getDefaultSopWeeklyTemplate,
    getNextWeekTarget,
  } = await import('./sopTemplate');

  const tpl = getDefaultSopWeeklyTemplate();
  // Modify Monday 09:00 independently from Tuesday 09:00
  tpl.Lunes[9] = {
    hora: 9,
    categoria: '⚡ Productividad',
    actividad: 'Revisión Lunes exclusiva',
    prioridad: 'Alta',
    incluirDomingo: true,
  };
  tpl.Martes[9] = {
    hora: 9,
    categoria: '💼 Prácticas',
    actividad: 'Práctica Martes exclusiva',
    prioridad: 'Media',
    incluirDomingo: true,
  };
  assert.notEqual(tpl.Lunes[9].actividad, tpl.Martes[9].actividad);

  // Next week rolls cleanly +7 calendar days across weeks and year boundary (Dec Sem 5 is Dec 28–Jan 3, so next week is Jan 4–10 = Jan Sem 2)
  assert.deepEqual(getNextWeekTarget(2026, 11, 2), { year: 2026, monthIdx: 11, weekNum: 3 });
  assert.deepEqual(getNextWeekTarget(2026, 11, 5), { year: 2027, monthIdx: 0, weekNum: 2 });
  assert.equal(getFechasDeSemana(2027, 0, 2).Lunes.isoDate, '2027-01-04');

  // Apply to target Week 3 without touching Week 2
  const fechasSem2 = getFechasDeSemana(2026, 11, 2);
  const fechasSem3 = getFechasDeSemana(2026, 11, 3);
  const initialSchedules: SchedulesByDate = {
    [fechasSem2.Lunes.isoDate]: {
      9: {
        ...crearCeldaHoraDefault(),
        categoria: '🏃 Rutina Física',
        actividad: 'Semana 2 intacta',
      },
    },
  };

  const applied = applyWeeklyTemplateToFechas(initialSchedules, fechasSem3, tpl, { onlyEmpty: false });
  // Week 2 remains completely untouched
  assert.equal(applied.nextSchedules[fechasSem2.Lunes.isoDate]?.[9]?.actividad, 'Semana 2 intacta');
  // Week 3 receives independent Monday and Tuesday rules
  assert.equal(applied.nextSchedules[fechasSem3.Lunes.isoDate]?.[9]?.actividad, 'Revisión Lunes exclusiva');
  assert.equal(applied.nextSchedules[fechasSem3.Martes.isoDate]?.[9]?.actividad, 'Práctica Martes exclusiva');

  // Extracting Week 3 back into a 7x24 template preserves per-day entries
  const copiedFromSem3 = extractWeeklyTemplateFromSchedule(fechasSem3, applied.nextSchedules);
  assert.equal(copiedFromSem3.Lunes[9].actividad, 'Revisión Lunes exclusiva');
  assert.equal(copiedFromSem3.Martes[9].actividad, 'Práctica Martes exclusiva');
});

test('resolverFechasNoPasadas clamps past selected dates to real today and tomorrow without showing passed days', async () => {
  const { resolverFechasNoPasadas } = await import('./dates');

  const realNow = new Date(2026, 11, 11, 11, 20, 0); // Viernes 11 Dic 2026

  // Past selected day (Lunes 7 Dic 2026) must NEVER display Martes 8 Dic as "Mañana"
  const pastRes = resolverFechasNoPasadas(new Date(2026, 11, 7), realNow, 2026);
  assert.equal(pastRes.esDiaPasado, true);
  assert.equal(pastRes.diaReferenciaInfo.isoDate, '2026-12-11');
  assert.equal(pastRes.diaSiguienteInfo.isoDate, '2026-12-12');
  assert.equal(pastRes.etiquetaDiaReferencia, 'Hoy (Viernes 11 · Dic)');
  assert.equal(pastRes.etiquetaDiaSiguiente, 'Mañana (Sábado 12 · Dic)');

  // Exact real today (Viernes 11 Dic 2026)
  const todayRes = resolverFechasNoPasadas(new Date(2026, 11, 11), realNow, 2026);
  assert.equal(todayRes.esDiaPasado, false);
  assert.equal(todayRes.esFuturo, false);
  assert.equal(todayRes.diaReferenciaInfo.isoDate, '2026-12-11');
  assert.equal(todayRes.diaSiguienteInfo.isoDate, '2026-12-12');
  assert.equal(todayRes.etiquetaDiaSiguiente, 'Mañana (Sábado 12 · Dic)');

  // Future selected day (Martes 15 Dic 2026) keeps future target and labels cleanly
  const futureRes = resolverFechasNoPasadas(new Date(2026, 11, 15), realNow, 2026);
  assert.equal(futureRes.esDiaPasado, false);
  assert.equal(futureRes.esFuturo, true);
  assert.equal(futureRes.diaReferenciaInfo.isoDate, '2026-12-15');
  assert.equal(futureRes.diaSiguienteInfo.isoDate, '2026-12-16');
  assert.equal(futureRes.etiquetaDiaReferencia, 'Día (Martes 15 · Dic)');
  assert.equal(futureRes.etiquetaDiaSiguiente, 'Día siguiente (Miércoles 16 · Dic)');
});

test('googleCalendar parses all 8 specialist tags, accented aliases, [Procesado]/[ERROR], #Drive tags, and Docs URLs', async () => {
  const {
    SPECIALIST_TAGS,
    appendDriveTagToDescription,
    buildSpecialistEventTitle,
    findInformeCalendar,
    formatDriveTag,
    parseCalendarEventSpecialistInfo,
    stripErrorPrefixForRetry,
  } = await import('./googleCalendar');

  assert.equal(SPECIALIST_TAGS.length, 8);

  // Accented & alias tags
  const analisis = parseCalendarEventSpecialistInfo('[ANÁLISIS] Estrategia Cloud 2026');
  assert.equal(analisis.status, 'pendiente');
  assert.equal(analisis.tagSpec?.key, 'ANALISIS');
  assert.equal(analisis.tagSpec?.tokenLimit, 2000);
  assert.equal(analisis.cleanTitle, 'Estrategia Cloud 2026');

  const mercado = parseCalendarEventSpecialistInfo('[ESTUDIO DE MERCADO] SaaS inmobiliario');
  assert.equal(mercado.tagSpec?.key, 'MERCADO');
  assert.equal(mercado.tagSpec?.tokenLimit, 2500);

  const reputacion = parseCalendarEventSpecialistInfo('[REPUTACIÓN] Auditoría fuente X');
  assert.equal(reputacion.tagSpec?.key, 'REPUTACION');
  assert.equal(reputacion.tagSpec?.tokenLimit, 1500);

  // [Procesado] with Google Doc URL and #Drive tags
  const procesado = parseCalendarEventSpecialistInfo(
    '[Procesado] [INFORME] Automatización de mantenimiento',
    'Notas clave #Contexto_2026 #PlanMaestro\nInforme generado: https://docs.google.com/document/d/abc123XYZ/edit.'
  );
  assert.equal(procesado.status, 'procesado');
  assert.equal(procesado.tagSpec?.key, 'INFORME');
  assert.deepEqual(procesado.driveTags, ['#Contexto_2026', '#PlanMaestro']);
  assert.equal(procesado.docUrl, 'https://docs.google.com/document/d/abc123XYZ/edit');

  // [ERROR] detection and retry prefix stripping
  const errored = parseCalendarEventSpecialistInfo('[ERROR] [FRAMEWORK] Dashboard modular');
  assert.equal(errored.status, 'error');
  assert.equal(errored.tagSpec?.key, 'FRAMEWORK');
  assert.equal(
    stripErrorPrefixForRetry('[ERROR] [FRAMEWORK] Dashboard modular'),
    '[FRAMEWORK] Dashboard modular'
  );

  // Title builder swaps existing specialist tags cleanly
  assert.equal(
    buildSpecialistEventTitle('EDUCATIVO', '[MERCADO] Firestore NoSQL'),
    '[EDUCATIVO] Firestore NoSQL'
  );
  assert.equal(formatDriveTag('Mi Contexto 2026!'), '#Mi_Contexto_2026');
  assert.equal(
    appendDriveTagToDescription('Objetivo comercial', 'Mi Contexto 2026'),
    'Objetivo comercial\n#Mi_Contexto_2026'
  );

  // Calendar matcher prioritizes exact "Informe" calendar
  const cal = findInformeCalendar([
    { id: 'primary', summary: 'Personal', primary: true },
    { id: 'cal-informe', summary: 'Informe' },
  ]);
  assert.equal(cal?.id, 'cal-informe');
});

test('googleCalendar validates 15-30 min spacing, 7,000-token rolling cycles, loop protection, and bidirectional sync', async () => {
  const {
    applyPulledCalendarEventsToSchedules,
    buildLocalIsoDateTime,
    planPushWeekToCalendar,
    validateSpecialistBatchSpacing,
  } = await import('./googleCalendar');

  const t0 = Date.parse('2026-12-14T09:00:00Z');
  // Too close (5 min apart) + exceeds 7,000 tokens (3000 + 3000 + 2500 = 8500)
  const overloaded = validateSpecialistBatchSpacing([
    { startMs: t0, summary: '[EDUCATIVO] Bloque A' },
    { startMs: t0 + 5 * 60_000, summary: '[FRAMEWORK] Bloque B' },
    { startMs: t0 + 30 * 60_000, summary: '[MERCADO] Bloque C' },
  ]);
  assert.equal(overloaded.valid, false);
  assert.equal(overloaded.totalTokensInWindow, 8500);
  assert.ok(overloaded.warnings.some((w) => w.kind === 'spacing'));
  assert.ok(overloaded.warnings.some((w) => w.kind === 'tokens'));

  // Properly spaced 30 min apart within 7,000 tokens (2500 + 2000 = 4500)
  const healthy = validateSpecialistBatchSpacing([
    { startMs: t0, summary: '[INFORME] Reporte A' },
    { startMs: t0 + 30 * 60_000, summary: '[ANALISIS] Decisión B' },
  ]);
  assert.equal(healthy.valid, true);
  assert.equal(healthy.totalTokensInWindow, 4500);

  // Bidirectional push plan protects [Procesado] events and pushes pending specialist slots
  const fechas = getFechasDeSemana(2026, 11, 3);
  const monIso = fechas.Lunes.isoDate;
  const schedules: SchedulesByDate = {
    [monIso]: {
      9: {
        ...crearCeldaHoraDefault(),
        categoria: '⚡ Productividad',
        actividad: '[INFORME] Reporte ya procesado',
        descripcion: 'Contexto',
        gcalEventId: 'ev-done',
      },
      11: {
        ...crearCeldaHoraDefault(),
        categoria: '💼 Prácticas',
        actividad: '[MERCADO] Nuevo nicho SaaS',
        descripcion: 'Objetivo: validar demanda #Brief_2026',
      },
    },
  };

  const existingRemote = [
    {
      id: 'ev-done',
      summary: '[Procesado] [INFORME] Reporte ya procesado',
      description: 'https://docs.google.com/document/d/done123/edit',
      start: { dateTime: buildLocalIsoDateTime(monIso, 9, 0) },
      end: { dateTime: buildLocalIsoDateTime(monIso, 9, 30) },
      extendedProperties: { private: { sopSlotKey: `${monIso}|9` } },
    },
  ];

  const plan = planPushWeekToCalendar({
    fechasSemana: fechas,
    schedulesByDate: schedules,
    existingEvents: existingRemote,
    onlySpecialistTags: true,
  });
  assert.equal(plan.skippedProtectedCount, 1);
  assert.equal(plan.items.length, 1);
  assert.equal(plan.items[0].action, 'create');
  assert.equal(plan.items[0].hora, 11);

  // Pull applies [Procesado] status, Cumplido mark, and Google Doc URL back into S.O.P.
  const pulled = applyPulledCalendarEventsToSchedules({
    schedulesByDate: schedules,
    events: [
      ...existingRemote,
      {
        id: 'ev-new-remote',
        summary: '[NOTICIA] Regulación IA LATAM',
        description: 'Titulares recientes',
        start: { dateTime: buildLocalIsoDateTime(monIso, 15, 0) },
        end: { dateTime: buildLocalIsoDateTime(monIso, 15, 30) },
      },
    ],
    calendarId: 'cal-informe',
    availableCategories: Object.keys(CANONES_PRECONFIGURADOS),
  });
  assert.equal(pulled.processedReportsCount, 1);
  assert.equal(pulled.updatedCount, 1);
  assert.equal(pulled.importedCount, 1);
  assert.equal(pulled.nextSchedules[monIso]?.[9]?.estado, 'Cumplido');
  assert.equal(pulled.nextSchedules[monIso]?.[9]?.gcalStatus, 'procesado');
  assert.equal(
    pulled.nextSchedules[monIso]?.[9]?.gcalDocUrl,
    'https://docs.google.com/document/d/done123/edit'
  );
  assert.equal(pulled.nextSchedules[monIso]?.[15]?.actividad, '[NOTICIA] Regulación IA LATAM');
});

test('googleTasks formats due dates, deduplicates push plans, and merges remote tasks into S.O.P. cleanly', async () => {
  const {
    formatDueDateForGoogleTasks,
    mergeGoogleTasksIntoSopTasks,
    parseDueDateFromGoogleTasks,
    planPushSopTasksToGoogleTasks,
  } = await import('./googleTasks');
  const { GOOGLE_WORKSPACE_SCOPES, trackAnalyticsEvent } = await import('./cloudSync');

  // Workspace scopes must preserve Calendar scopes AND include Tasks scope
  assert.ok(GOOGLE_WORKSPACE_SCOPES.includes('https://www.googleapis.com/auth/calendar.events'));
  assert.ok(GOOGLE_WORKSPACE_SCOPES.includes('https://www.googleapis.com/auth/tasks'));

  // Analytics event logger must never throw in non-browser / blocked environments
  assert.doesNotThrow(() => trackAnalyticsEvent('app_abierta', { origen: 'Tetascomoplanes' }));

  assert.equal(formatDueDateForGoogleTasks('2026-12-20'), '2026-12-20T00:00:00.000Z');
  assert.equal(parseDueDateFromGoogleTasks('2026-12-20T00:00:00.000Z'), '2026-12-20');

  const sopTasks = [
    {
      id: 't1',
      titulo: 'Revisar métricas semanales',
      prioridad: 'Alta' as const,
      categoria: '⚡ Productividad',
      asignada: null,
      gtaskId: 'gt_1',
    },
    {
      id: 't2',
      titulo: 'Enviar propuesta comercial',
      prioridad: 'Media' as const,
      categoria: '💼 Prácticas',
      asignada: null,
    },
  ];

  const remoteTasks = [
    {
      id: 'gt_1',
      title: 'Revisar métricas semanales',
      status: 'completed' as const,
      due: '2026-12-18T00:00:00.000Z',
    },
    {
      id: 'gt_2',
      title: 'Preparar presentación trimestral',
      notes: 'Incluir gráficas de avance',
      status: 'needsAction' as const,
      due: '2026-12-22T00:00:00.000Z',
    },
    {
      id: 'gt_3',
      title: 'Tarea vieja ya completada',
      status: 'completed' as const,
    },
  ];

  // Push plan should create t2 (missing remotely) and update t1 (status diff)
  const pushPlan = planPushSopTasksToGoogleTasks({
    sopTasks,
    existingRemoteTasks: remoteTasks,
  });
  assert.equal(pushPlan.items.length, 2);
  assert.equal(pushPlan.items.find((i) => i.sopTaskId === 't1')?.action, 'update');
  assert.equal(pushPlan.items.find((i) => i.sopTaskId === 't2')?.action, 'create');

  // Pull merge updates linked t1 to completed, imports pending gt_2, and skips unlinked completed gt_3
  const merged = mergeGoogleTasksIntoSopTasks({
    sopTasks,
    remoteTasks,
    taskListId: 'list_default',
    defaultCategory: '⚡ Productividad',
  });
  assert.equal(merged.updatedCount, 1);
  assert.equal(merged.importedCount, 1);
  assert.equal(merged.skippedCompletedCount, 1);
  assert.equal(merged.nextTasks.find((t) => t.id === 't1')?.gtaskStatus, 'completed');
  assert.equal(merged.nextTasks.find((t) => t.gtaskId === 'gt_2')?.gtaskDue, '2026-12-22');
});

test('googleKeepImport extracts Takeout ZIP/JSON/HTML and pasted notes, prevents duplicates, and extracts checklist tasks', async () => {
  const JSZip = (await import('jszip')).default;
  const {
    convertKeepNotesToDiaryEntries,
    extractKeepNotesFromZip,
    extractPendingChecklistTasksFromKeepNotes,
    parseGoogleKeepHtml,
    parsePastedKeepText,
  } = await import('./googleKeepImport');

  // Build an authentic Google Takeout Keep .zip containing matching .json + .html (must deduplicate!)
  const zip = new JSZip();
  const sampleJson = JSON.stringify({
    title: 'Ideas de Producto',
    listContent: [
      { text: 'Validar precios Q1', isChecked: false },
      { text: 'Comprar dominio', isChecked: true },
    ],
    labels: [{ name: 'Estrategia' }],
    color: 'GREEN',
    isArchived: false,
    isTrashed: false,
    isPinned: true,
    userEditedTimestampUsec: Date.UTC(2026, 11, 10, 14, 0, 0) * 1000,
  });
  zip.file('Takeout/Keep/Ideas_de_Producto.json', sampleJson);
  zip.file('Takeout/Keep/Ideas_de_Producto.html', '<div class="note"><div class="title">Ideas de Producto</div></div>');
  zip.file(
    'Takeout/Keep/Solo_HTML.html',
    '<div class="note BLUE"><div class="title">Nota HTML</div><div class="content">Texto desde HTML<br>Segunda línea</div><span class="label-name">Lectura</span></div>'
  );

  const zipBuf = await zip.generateAsync({ type: 'uint8array' });
  const extracted = await extractKeepNotesFromZip(zipBuf, '2026-12-12');
  assert.equal(extracted.length, 2);
  assert.equal(extracted[0].title, 'Ideas de Producto');
  assert.equal(extracted[0].colorId, 'verde');
  assert.equal(extracted[0].isoDate, '2026-12-10');
  assert.equal(extracted[0].checklist.length, 2);
  assert.equal(extracted[1].title, 'Nota HTML');
  assert.equal(extracted[1].colorId, 'azul');

  // HTML standalone checklist parser
  const htmlChecklist = parseGoogleKeepHtml(
    '<div class="note"><div class="title">Lista</div><ul><li class="listitem"><span class="text">Pendiente A</span></li><li class="listitem checked"><span class="text">Hecha B</span></li></ul></div>',
    'lista.html',
    '2026-12-12'
  );
  assert.equal(htmlChecklist?.checklist.length, 2);
  assert.equal(htmlChecklist?.checklist[0].isChecked, false);
  assert.equal(htmlChecklist?.checklist[1].isChecked, true);

  // Direct paste with separator `---`
  const pasted = parsePastedKeepText('Compras\n- [ ] Café\n- [x] Agua\n---\nIdea suelta\nDetalles clave', '2026-12-12');
  assert.equal(pasted.length, 2);
  assert.equal(pasted[0].checklist.length, 2);
  assert.equal(pasted[1].title, 'Idea suelta');

  // Convert to DiaryEntry[] and verify re-import deduplication
  const firstImport = convertKeepNotesToDiaryEntries({
    notes: extracted,
    existingEntries: [],
    diarioTipo: 'Diario Estratégico',
    proyecto: 'S.O.P. V6',
    canon: '⚡ Productividad',
    colorMode: 'keep',
    notificar: false,
  });
  assert.equal(firstImport.newEntries.length, 2);
  assert.equal(firstImport.skippedDuplicates, 0);

  const secondImport = convertKeepNotesToDiaryEntries({
    notes: extracted,
    existingEntries: firstImport.newEntries,
    diarioTipo: 'Diario Estratégico',
    proyecto: 'S.O.P. V6',
    canon: '⚡ Productividad',
    colorMode: 'keep',
    notificar: false,
  });
  assert.equal(secondImport.newEntries.length, 0);
  assert.equal(secondImport.skippedDuplicates, 2);

  // Extract only unchecked checklist items into Tasks
  const pendingTasks = extractPendingChecklistTasksFromKeepNotes({
    notes: extracted,
    existingTasks: [],
    defaultCategory: '⚡ Productividad',
  });
  assert.equal(pendingTasks.length, 1);
  assert.equal(pendingTasks[0].titulo, 'Ideas de Producto: Validar precios Q1');
});

test('programmable notification engine evaluates daily, weekly, exact-date, interval, agenda, quiet hours, templates, and ICS export accurately', async () => {
  const {
    buildIcsForNotificationRule,
    computeDueNotifications,
    computeUpcomingNotifications,
    createNotificationRule,
    expandNotificationTemplate,
    isWithinQuietHours,
  } = await import('./notifications');
  const { NOTIFICATIONS_CONFIG_DEFAULT } = await import('../constants/catalogs');

  // 1. Quiet hours wrapping midnight (22:30 -> 06:30)
  assert.equal(
    isWithinQuietHours(new Date(2026, 11, 12, 23, 15, 0), {
      quietHoursEnabled: true,
      quietStart: '22:30',
      quietEnd: '06:30',
    }),
    true
  );
  assert.equal(
    isWithinQuietHours(new Date(2026, 11, 12, 5, 45, 0), {
      quietHoursEnabled: true,
      quietStart: '22:30',
      quietEnd: '06:30',
    }),
    true
  );
  assert.equal(
    isWithinQuietHours(new Date(2026, 11, 12, 10, 0, 0), {
      quietHoursEnabled: true,
      quietStart: '22:30',
      quietEnd: '06:30',
    }),
    false
  );

  // 2. Dynamic template expansion
  const expanded = expandNotificationTemplate(
    'Tienes {pendientes} tareas · Siguiente: {siguiente_bloque} · Avance {cumplimiento}',
    { pendingTasksCount: 4, nextBlockLabel: '10:00 · Deep Work', compliancePct: 84.6 },
    new Date(2026, 11, 12, 9, 50, 0)
  );
  assert.equal(expanded, 'Tienes 4 tareas · Siguiente: 10:00 · Deep Work · Avance 85%');

  // 3. Evaluate agenda 10-min lead alert + exact-date rule + interval rule + deduplication
  // Saturday 2026-12-12 09:50:30 local time
  const now = new Date(2026, 11, 12, 9, 50, 30);
  const schedules: SchedulesByDate = {
    '2026-12-12': {
      10: {
        ...crearCeldaHoraDefault(),
        categoria: '⚡ Productividad',
        actividad: 'Sprint arquitectura notificaciones',
        prioridad: 'Alta',
        estado: 'Pendiente',
      },
      9: {
        ...crearCeldaHoraDefault(),
        categoria: '⚡ Productividad',
        actividad: 'Bloque actual',
        subBloquesMinutos: [
          { desde: 50, hasta: 59, titulo: 'Revisión rápida', categoria: '⚡ Productividad' },
        ],
      },
    },
  };

  const exactRule = createNotificationRule({
    id: 'rule_exact',
    titulo: 'Llamada clave',
    mensaje: 'Pendientes: {pendientes}',
    tipoProgramacion: 'fechaExacta',
    fechaIso: '2026-12-12',
    hora: '10:00',
    minutosAntes: 10,
    vincularVista: 'agenda',
  });

  const intervalRule = createNotificationRule({
    id: 'rule_interval',
    titulo: 'Pausa activa',
    mensaje: 'Toma agua y estira',
    tipoProgramacion: 'intervalo',
    diasSemana: ['Sábado'],
    intervaloMin: 30,
    desdeHora: '08:50',
    hastaHora: '18:00',
  });

  const cfg = {
    ...NOTIFICATIONS_CONFIG_DEFAULT,
    enabled: true,
    quietHoursEnabled: true,
    quietStart: '22:30',
    quietEnd: '06:30',
    agendaAlertsEnabled: true,
    agendaMinutesBefore: 10,
    minuteSubBlocksEnabled: true,
    rules: [exactRule, intervalRule],
  };

  const firedKeys: Record<string, number> = {};
  const due = computeDueNotifications({
    now,
    config: cfg,
    schedulesByDate: schedules,
    tasks: [
      { id: 't1', titulo: 'Probar alertas', prioridad: 'Alta', categoria: '⚡ Productividad', asignada: null },
    ],
    firedKeys,
    compliancePct: 90,
  });

  assert.equal(due.length, 4);
  assert.ok(due.some((d) => d.source === 'agenda' && d.titulo.includes('10:00')));
  assert.ok(due.some((d) => d.source === 'subbloque' && d.titulo.includes('Revisión rápida')));
  assert.ok(due.some((d) => d.ruleId === 'rule_exact' && d.mensaje.includes('Pendientes: 1')));
  assert.ok(due.some((d) => d.ruleId === 'rule_interval'));

  // Marking all firedKeys prevents duplicate firing on next tick
  for (const d of due) firedKeys[d.occurrenceKey] = now.getTime();
  const secondTick = computeDueNotifications({
    now: new Date(2026, 11, 12, 9, 50, 45),
    config: cfg,
    schedulesByDate: schedules,
    tasks: [],
    firedKeys,
  });
  assert.equal(secondTick.length, 0);

  // Upcoming preview returns future alerts ordered chronologically
  const upcoming = computeUpcomingNotifications({
    now: new Date(2026, 11, 12, 9, 0, 0),
    config: cfg,
    schedulesByDate: schedules,
    tasks: [],
    limit: 6,
  });
  assert.ok(upcoming.length >= 2);
  for (let i = 1; i < upcoming.length; i++) {
    assert.ok(upcoming[i].triggerAtMs >= upcoming[i - 1].triggerAtMs);
  }

  // ICS calendar export includes VALARM and TRIGGER
  const ics = buildIcsForNotificationRule(exactRule, now);
  assert.ok(ics.includes('BEGIN:VCALENDAR'));
  assert.ok(ics.includes('BEGIN:VALARM'));
  assert.ok(ics.includes('TRIGGER:-PT10M'));
  assert.ok(ics.includes('SUMMARY:Llamada clave'));

  // Snapshot validation preserves notificationsConfig cleanly
  const snapVal = validarSnapshotImportado({
    cicloConfig: { anioBase: 2026 },
    notificationsConfig: cfg,
  });
  assert.equal(snapVal.ok, true);
  if (snapVal.ok) {
    assert.equal(snapVal.data.notificationsConfig?.rules.length, 2);
    assert.equal(snapVal.data.notificationsConfig?.agendaMinutesBefore, 10);
  }
});

test('parseIsoDate preserves exact local calendar date for YYYY-MM-DD and full ISO timestamps', async () => {
  const { formatIsoDate, parseIsoDate } = await import('./dates');

  const fromDateOnly = parseIsoDate('2026-12-14');
  assert.equal(formatIsoDate(fromDateOnly), '2026-12-14');
  assert.equal(fromDateOnly.getFullYear(), 2026);
  assert.equal(fromDateOnly.getMonth(), 11);
  assert.equal(fromDateOnly.getDate(), 14);

  const fromUtcTimestamp = parseIsoDate('2026-12-14T00:00:00.000Z');
  assert.equal(formatIsoDate(fromUtcTimestamp), '2026-12-14');
  assert.equal(fromUtcTimestamp.getDate(), 14);

  const fromOffsetTimestamp = parseIsoDate('2026-04-09T23:59:59-05:00');
  assert.equal(formatIsoDate(fromOffsetTimestamp), '2026-04-09');
  assert.equal(fromOffsetTimestamp.getDate(), 9);
});

test('mapearDateObjACalendarioSOP roundtrips cleanly through getFechaDia for every day across 2026-2028', async () => {
  const { formatIsoDate, mapearDateObjACalendarioSOP } = await import('./dates');

  const cursor = new Date(2026, 0, 1);
  const end = new Date(2028, 11, 31);
  let checkedDays = 0;

  while (cursor <= end) {
    const expectedIso = formatIsoDate(cursor);
    const mapped = mapearDateObjACalendarioSOP(cursor, 2026);
    const resolved = getFechaDia(mapped.anio, mapped.mesIdx, mapped.semanaNum, mapped.diaNombre);
    assert.equal(
      resolved.isoDate,
      expectedIso,
      `Mismatch on ${expectedIso}: mapped=${JSON.stringify({
        anio: mapped.anio,
        mesIdx: mapped.mesIdx,
        semanaNum: mapped.semanaNum,
        diaNombre: mapped.diaNombre,
      })} resolved=${resolved.isoDate}`
    );
    cursor.setDate(cursor.getDate() + 1);
    checkedDays++;
  }

  assert.equal(checkedDays, 365 + 365 + 366);
});

test('cluster month helpers format and shift strictly by month without weekday labels', async () => {
  const { formatClusterMonthLabel, shiftClusterMonthKey } = await import('../components/ClusterSkillPanel');

  assert.equal(formatClusterMonthLabel('2026-12'), 'Diciembre 2026');
  assert.equal(formatClusterMonthLabel('2027-01'), 'Enero 2027');
  assert.equal(shiftClusterMonthKey('2026-12', 1), '2027-01');
  assert.equal(shiftClusterMonthKey('2026-01', -1), '2025-12');
});

test('dispatchSystemNotification reports blocked when device permission is unavailable (never in-app-only)', async () => {
  const { dispatchSystemNotification } = await import('./notifications');

  const res = await dispatchSystemNotification({
    titulo: 'Alerta de prueba',
    mensaje: 'Solo dispositivo',
    tag: 'test-device-only',
  });
  assert.equal(res.deliveredVia, 'blocked');
  assert.ok(res.error && res.error.length > 0);
});

test('exitSave guards beforeunload strictly for unsaved changes or active save and suppresses after save', async () => {
  const { hasSnapshotChanged, shouldWarnOnPageUnload } = await import('./exitSave');

  // Clean state does not warn
  assert.equal(
    shouldWarnOnPageUnload({ hasUnsavedChanges: false, isExitSaving: false, allowImmediateUnload: false }),
    false
  );
  // Unsaved changes warn
  assert.equal(
    shouldWarnOnPageUnload({ hasUnsavedChanges: true, isExitSaving: false, allowImmediateUnload: false }),
    true
  );
  // Active exit-save warns while flushing
  assert.equal(
    shouldWarnOnPageUnload({ hasUnsavedChanges: false, isExitSaving: true, allowImmediateUnload: false }),
    true
  );
  // Once allowImmediateUnload is enabled (after save finishes or user accepts close), never warn
  assert.equal(
    shouldWarnOnPageUnload({ hasUnsavedChanges: true, isExitSaving: true, allowImmediateUnload: true }),
    false
  );

  // Dirty-state detector avoids false positives before baseline is ready
  assert.equal(hasSnapshotChanged('key-1', '', false), false);
  assert.equal(hasSnapshotChanged('key-1', 'key-1', false), false);
  assert.equal(hasSnapshotChanged('key-1', 'key-1', true), false);
  assert.equal(hasSnapshotChanged('key-2', 'key-1', true), true);
});

test('day mini report cluster edits stay strictly isolated to the selected day without modifying Matrix', async () => {
  const { applyDayReportClusterFieldUpdate, resolveClusterForDayReport } = await import('./metrics');

  // Seed Matrix monthly values + day synthesis
  let clusters = applyClusterFieldUpdate({}, '2026-12', 'audiolibro', 'Cero');
  clusters = applyClusterFieldUpdate(clusters, '2026-12', 'podcast', 'Psi Mamuliti');
  clusters = applyClusterFieldUpdate(clusters, '2026-12-16', 'tema', 'Tema original');

  // Edit audiolibro and tema inside the Mini Informe for 2026-12-16 only
  clusters = applyDayReportClusterFieldUpdate(clusters, '2026-12-16', 'audiolibro', 'Audiolibro solo hoy');
  clusters = applyDayReportClusterFieldUpdate(clusters, '2026-12-16', 'tema', 'Tema solo informe');

  // Selected day Mini Informe reflects the isolated edits
  const report16 = resolveClusterForDayReport(clusters, '2026-12-16');
  assert.equal(report16.audiolibro, 'Audiolibro solo hoy');
  assert.equal(report16.tema, 'Tema solo informe');
  assert.equal(report16.podcast, 'Psi Mamuliti');

  // Matrix (Clúster Mensual) remains 100% untouched!
  const matrixDec = resolveClusterMonthlyValues(clusters, '2026-12');
  assert.equal(matrixDec.audiolibro, 'Cero');
  assert.equal(matrixDec.podcast, 'Psi Mamuliti');

  // Day Synthesis outside Mini Informe remains untouched!
  assert.equal(resolveClusterForDate(clusters, '2026-12-16').tema, 'Tema original');
  assert.equal(resolveClusterForDate(clusters, '2026-12-16').audiolibro, 'Cero');

  // Another day in the same month remains untouched!
  const report17 = resolveClusterForDayReport(clusters, '2026-12-17');
  assert.equal(report17.audiolibro, 'Cero');

  // Clearing a field to empty in Mini Informe blanks only that single day without pulling Matrix back
  clusters = applyDayReportClusterFieldUpdate(clusters, '2026-12-16', 'podcast', '');
  assert.equal(resolveClusterForDayReport(clusters, '2026-12-16').podcast, undefined);
  assert.equal(resolveClusterMonthlyValues(clusters, '2026-12').podcast, 'Psi Mamuliti');
  assert.equal(resolveClusterForDayReport(clusters, '2026-12-17').podcast, 'Psi Mamuliti');

  // Subsequent Matrix edits do NOT wipe out the isolated day override on 2026-12-16
  clusters = applyClusterFieldUpdate(clusters, '2026-12', 'audiolibro', 'Nuevo valor mensual');
  assert.equal(resolveClusterForDayReport(clusters, '2026-12-16').audiolibro, 'Audiolibro solo hoy');
  assert.equal(resolveClusterForDayReport(clusters, '2026-12-17').audiolibro, 'Nuevo valor mensual');
});

test('toggleDailyLogroConseguido and toggleDayReportLogroConseguido mark daily achievements cleanly and preserve isolation', async () => {
  const {
    resolveClusterForDayReport,
    toggleDailyLogroConseguido,
    toggleDayReportLogroConseguido,
  } = await import('./metrics');

  let clusters = applyClusterFieldUpdate({}, '2026-12-16', 'logro', 'Cerrar sprint');
  assert.equal(Boolean(resolveClusterForDate(clusters, '2026-12-16').logroConseguido), false);

  // Toggle ON for 2026-12-16
  clusters = toggleDailyLogroConseguido(clusters, '2026-12-16');
  assert.equal(resolveClusterForDate(clusters, '2026-12-16').logroConseguido, true);
  assert.equal(resolveClusterForDate(clusters, '2026-12-16').logro, 'Cerrar sprint');
  // Other day unaffected
  assert.equal(Boolean(resolveClusterForDate(clusters, '2026-12-17').logroConseguido), false);

  // Mini Informe inherits true when no override exists yet, then toggles independently
  assert.equal(resolveClusterForDayReport(clusters, '2026-12-16').logroConseguido, true);
  clusters = toggleDayReportLogroConseguido(clusters, '2026-12-16');
  assert.equal(Boolean(resolveClusterForDayReport(clusters, '2026-12-16').logroConseguido), false);
  // Main day synthesis remains true
  assert.equal(resolveClusterForDate(clusters, '2026-12-16').logroConseguido, true);

  // Toggle OFF on main day
  clusters = toggleDailyLogroConseguido(clusters, '2026-12-16');
  assert.equal(Boolean(resolveClusterForDate(clusters, '2026-12-16').logroConseguido), false);
  assert.equal(resolveClusterForDate(clusters, '2026-12-16').logro, 'Cerrar sprint');
});

test('copyOrMoveWeekSchedule copies and moves full weeks including variable hours, minute blocks, and resets completion state', async () => {
  const { copyOrMoveWeekSchedule, countAssignedHoursInFechas } = await import('./sopTemplate');

  const sem3 = getFechasDeSemana(2026, 11, 3); // Dec 14–20
  const sem4 = getFechasDeSemana(2026, 11, 4); // Dec 21–27

  const schedules: SchedulesByDate = {
    [sem3.Miércoles.isoDate]: {
      10: {
        ...crearCeldaHoraDefault(),
        categoria: '⚡ Productividad',
        actividad: 'Bloque Variable',
        tipoAsignacion: 'Variable',
        estado: 'Cumplido',
      },
    },
  };
  const minutes = {
    [`${sem3.Jueves.isoDate}-11`]: {
      15: {
        minute: 15,
        categoria: '🏃 Rutina Física',
        actividad: 'Estiramiento',
        estado: 'Cumplido' as const,
      },
    },
  };

  // Both regular hours and minute-only hours are counted so Copy button is never falsely disabled
  assert.equal(countAssignedHoursInFechas(sem3, schedules, minutes), 2);

  // Copy preserves source week, resets estado to Pendiente, and transfers minute blocks
  const copied = copyOrMoveWeekSchedule({
    schedulesByDate: schedules,
    minutesByDateHour: minutes,
    sourceFechas: sem3,
    targetFechas: sem4,
    mode: 'copy',
  });
  assert.equal(copied.sameWeek, false);
  assert.equal(copied.copiedHours, 1);
  assert.equal(copied.copiedMinuteHours, 1);
  assert.equal(copied.nextSchedules[sem3.Miércoles.isoDate]?.[10]?.actividad, 'Bloque Variable');
  assert.equal(copied.nextSchedules[sem4.Miércoles.isoDate]?.[10]?.actividad, 'Bloque Variable');
  assert.equal(copied.nextSchedules[sem4.Miércoles.isoDate]?.[10]?.estado, 'Pendiente');
  assert.equal(copied.nextMinutes[`${sem4.Jueves.isoDate}-11`]?.[15]?.actividad, 'Estiramiento');
  assert.equal(copied.nextMinutes[`${sem4.Jueves.isoDate}-11`]?.[15]?.estado, 'Pendiente');

  // Move transfers to target AND clears source week
  const moved = copyOrMoveWeekSchedule({
    schedulesByDate: schedules,
    minutesByDateHour: minutes,
    sourceFechas: sem3,
    targetFechas: sem4,
    mode: 'move',
  });
  assert.equal(moved.nextSchedules[sem3.Miércoles.isoDate], undefined);
  assert.equal(moved.nextMinutes[`${sem3.Jueves.isoDate}-11`], undefined);
  assert.equal(moved.nextSchedules[sem4.Miércoles.isoDate]?.[10]?.actividad, 'Bloque Variable');
  assert.equal(moved.nextMinutes[`${sem4.Jueves.isoDate}-11`]?.[15]?.actividad, 'Estiramiento');

  // Self-transfer guard prevents wiping out own week
  const selfGuard = copyOrMoveWeekSchedule({
    schedulesByDate: schedules,
    minutesByDateHour: minutes,
    sourceFechas: sem3,
    targetFechas: sem3,
    mode: 'move',
  });
  assert.equal(selfGuard.sameWeek, true);
  assert.equal(selfGuard.nextSchedules[sem3.Miércoles.isoDate]?.[10]?.actividad, 'Bloque Variable');
});

test('weeklyCalendarSync scheduler detects due window, next-week target, dismissal, and rollover accurately', async () => {
  const {
    computeWeeklySyncDueState,
    getDefaultWeeklyCalendarSyncConfig,
    getTargetWeekFechasForWeeklySync,
    normalizeWeeklyCalendarSyncConfig,
  } = await import('./googleCalendarWeeklySync');

  // Thursday Dec 17, 2026 at 14:30 local time (ISO week 2026-W51, Mon Dec 14 – Sun Dec 20)
  const thursday1430 = new Date(2026, 11, 17, 14, 30, 0);
  const currentFechas = getTargetWeekFechasForWeeklySync(thursday1430, 'current');
  assert.equal(currentFechas.Lunes.isoDate, '2026-12-14');
  assert.equal(currentFechas.Domingo.isoDate, '2026-12-20');

  const nextFechas = getTargetWeekFechasForWeeklySync(thursday1430, 'next');
  assert.equal(nextFechas.Lunes.isoDate, '2026-12-21');
  assert.equal(nextFechas.Domingo.isoDate, '2026-12-27');

  const schedules: SchedulesByDate = {
    '2026-12-16': {
      9: {
        ...crearCeldaHoraDefault(),
        categoria: '⚡ Productividad',
        actividad: '', // categorized-only cell (e.g. painted with brush)
      },
      10: {
        ...crearCeldaHoraDefault(),
        categoria: '📖 Costumbre de Erudición',
        actividad: '[INFORME] Revisión trimestral',
      },
    },
    '2026-12-22': {
      8: {
        ...crearCeldaHoraDefault(),
        categoria: '🏃 Rutina Física',
        actividad: 'Entrenamiento',
      },
    },
  };

  // Disabled by default -> not due
  const defCfg = getDefaultWeeklyCalendarSyncConfig();
  const disabledRes = computeWeeklySyncDueState({
    config: defCfg,
    now: thursday1430,
    schedulesByDate: schedules,
  });
  assert.equal(disabledRes.isDue, false);
  assert.equal(disabledRes.reason, 'disabled');
  assert.equal(disabledRes.eligibleHoursCount, 2);

  // Enabled for Sunday 20:00 -> on Thursday 14:30 still before_schedule
  const sundayCfg = { ...defCfg, enabled: true, dayOfWeek: 'Domingo' as const, hour: 20 };
  const beforeRes = computeWeeklySyncDueState({
    config: sundayCfg,
    now: thursday1430,
    schedulesByDate: schedules,
  });
  assert.equal(beforeRes.isDue, false);
  assert.equal(beforeRes.reason, 'before_schedule');

  // Enabled for Thursday 14:00 -> at Thursday 14:30 it IS due
  const dueCfg = { ...defCfg, enabled: true, dayOfWeek: 'Jueves' as const, hour: 14 };
  const dueRes = computeWeeklySyncDueState({
    config: dueCfg,
    now: thursday1430,
    schedulesByDate: schedules,
  });
  assert.equal(dueRes.isDue, true);
  assert.equal(dueRes.reason, 'due');
  assert.equal(dueRes.eligibleHoursCount, 2);
  assert.equal(dueRes.currentRunWeekKey, '2026-W51');

  // Specialist-only scope counts only [INFORME] cell
  const specRes = computeWeeklySyncDueState({
    config: { ...dueCfg, scope: 'specialist_only' },
    now: thursday1430,
    schedulesByDate: schedules,
  });
  assert.equal(specRes.isDue, true);
  assert.equal(specRes.eligibleHoursCount, 1);

  // Already uploaded for this week -> not due
  const doneRes = computeWeeklySyncDueState({
    config: { ...dueCfg, lastUploadedWeekKey: '2026-W51' },
    now: thursday1430,
    schedulesByDate: schedules,
  });
  assert.equal(doneRes.isDue, false);
  assert.equal(doneRes.reason, 'already_uploaded');

  // Dismissed for this week -> not due
  const dismissedRes = computeWeeklySyncDueState({
    config: { ...dueCfg, dismissedWeekKey: '2026-W51' },
    now: thursday1430,
    schedulesByDate: schedules,
  });
  assert.equal(dismissedRes.isDue, false);
  assert.equal(dismissedRes.reason, 'dismissed');

  // Next week rollover (Thursday Dec 24, 2026 at 14:30 -> ISO week 2026-W52) becomes due again!
  const nextThursday = new Date(2026, 11, 24, 14, 30, 0);
  const rolloverRes = computeWeeklySyncDueState({
    config: { ...dueCfg, lastUploadedWeekKey: '2026-W51', dismissedWeekKey: '2026-W51' },
    now: nextThursday,
    schedulesByDate: schedules,
  });
  assert.equal(rolloverRes.isDue, true);
  assert.equal(rolloverRes.currentRunWeekKey, '2026-W52');
  assert.equal(rolloverRes.eligibleHoursCount, 1); // 2026-12-22 hour 8

  // Empty target week -> no_events
  const emptyRes = computeWeeklySyncDueState({
    config: dueCfg,
    now: thursday1430,
    schedulesByDate: {},
  });
  assert.equal(emptyRes.isDue, false);
  assert.equal(emptyRes.reason, 'no_events');

  // Normalization clamps invalid values cleanly
  const normalized = normalizeWeeklyCalendarSyncConfig({
    enabled: true,
    dayOfWeek: 'Invalido',
    hour: 99,
    durationMinutes: 45,
    scope: 'bogus',
    weekTarget: 'next',
    lastUploadedWeekKey: 'bad-key',
  });
  assert.equal(normalized.enabled, true);
  assert.equal(normalized.dayOfWeek, 'Domingo');
  assert.equal(normalized.hour, 23);
  assert.equal(normalized.durationMinutes, 60);
  assert.equal(normalized.scope, 'all_assigned');
  assert.equal(normalized.weekTarget, 'next');
  assert.equal(normalized.lastUploadedWeekKey, null);
});

test('planPushWeekToCalendar includes category-only hours in full-agenda mode and preserves [Procesado] protection', async () => {
  const { planPushWeekToCalendar } = await import('./googleCalendar');

  const fechas = getFechasDeSemana(2026, 11, 3); // Dec 14–20
  const schedules: SchedulesByDate = {
    [fechas.Lunes.isoDate]: {
      7: {
        ...crearCeldaHoraDefault(),
        categoria: '⚡ Productividad',
        actividad: '', // painted block with no custom text
      },
      8: {
        ...crearCeldaHoraDefault(),
        categoria: 'Sin Asignar',
        actividad: '',
      },
      9: {
        ...crearCeldaHoraDefault(),
        categoria: '📖 Costumbre de Erudición',
        actividad: '[INFORME] Análisis de mercado',
      },
    },
  };

  // Full agenda mode includes hour 7 (using category label) and hour 9
  const fullPlan = planPushWeekToCalendar({
    fechasSemana: fechas,
    schedulesByDate: schedules,
    existingEvents: [],
    onlySpecialistTags: false,
    durationMinutes: 60,
  });
  assert.equal(fullPlan.items.length, 2);
  assert.equal(fullPlan.items[0].hora, 7);
  assert.equal(fullPlan.items[0].draft.summary, '⚡ Productividad');
  assert.equal(fullPlan.items[1].hora, 9);
  assert.equal(fullPlan.items[1].draft.summary, '[INFORME] Análisis de mercado');

  // Specialist-only mode skips category-only hour 7 and keeps only hour 9
  const specPlan = planPushWeekToCalendar({
    fechasSemana: fechas,
    schedulesByDate: schedules,
    existingEvents: [
      {
        id: 'ev_done',
        summary: '[Procesado] [INFORME] Análisis de mercado',
        description: 'https://docs.google.com/document/d/abc',
        start: { dateTime: '2026-12-14T09:00:00-05:00' },
        end: { dateTime: '2026-12-14T10:00:00-05:00' },
        extendedProperties: { private: { sopSlotKey: `${fechas.Lunes.isoDate}|9` } },
      },
    ],
    onlySpecialistTags: true,
    durationMinutes: 60,
  });
  assert.equal(specPlan.items.length, 0);
  assert.equal(specPlan.skippedProtectedCount, 1);
});

test('mergeWeeklyCalendarSyncConfigs preserves newer local postpone and upload telemetry without dirtying snapshot key', async () => {
  const { getDefaultWeeklyCalendarSyncConfig, mergeWeeklyCalendarSyncConfigs } = await import(
    './googleCalendarWeeklySync'
  );
  const { computeSnapshotContentKey } = await import('./cloudSync');

  const snapshotCfg = {
    ...getDefaultWeeklyCalendarSyncConfig(),
    enabled: true,
    dayOfWeek: 'Lunes' as const,
    hour: 0,
    dismissedWeekKey: null,
    updatedAt: '2026-12-17T10:00:00.000Z',
  };

  // User clicks "Posponer" locally without clicking "Guardar cambios"
  const localPostponed = {
    ...snapshotCfg,
    dismissedWeekKey: '2026-W51',
    updatedAt: '2026-12-17T10:05:00.000Z',
  };

  const merged = mergeWeeklyCalendarSyncConfigs(localPostponed, snapshotCfg);
  assert.equal(merged.dismissedWeekKey, '2026-W51');
  assert.equal(merged.enabled, true);

  // Content key stays identical so reloading does NOT trigger unsaved-changes beforeunload dialog
  const snapA = { version: '6.5.0', cicloConfig: { anioBase: 2026 }, weeklyCalendarSync: snapshotCfg };
  const snapB = { version: '6.5.0', cicloConfig: { anioBase: 2026 }, weeklyCalendarSync: localPostponed };
  assert.equal(computeSnapshotContentKey(snapA), computeSnapshotContentKey(snapB));

  // Later, user clicks "Reactivar aviso de esta semana" locally (clears dismissedWeekKey with newer timestamp)
  const localReactivated = {
    ...localPostponed,
    dismissedWeekKey: null,
    updatedAt: '2026-12-17T10:10:00.000Z',
  };
  const mergedReactivated = mergeWeeklyCalendarSyncConfigs(localReactivated, {
    ...snapshotCfg,
    dismissedWeekKey: '2026-W51',
    updatedAt: '2026-12-17T10:05:00.000Z',
  });
  assert.equal(mergedReactivated.dismissedWeekKey, null);
});

test('blockReminders applies weekly reminders across all 7 days, marks pending/tasks, and manages reminder category catalog', async () => {
  const {
    addReminderCategory,
    applyBlockAsPending,
    applyBlockAsTask,
    applyBlockAsWeeklyReminder,
    buildWeeklyReminderNotificationRule,
    clearWeeklyReminderFromWeek,
    getReminderCatalog,
    removeReminderCategory,
  } = await import('./blockReminders');
  const { DIAS } = await import('../constants/catalogs');

  // Reminder category catalog add/dedup/remove
  const initialCat = getReminderCatalog(undefined);
  assert.ok(initialCat.includes('Urgente'));
  const added = addReminderCategory(initialCat, 'Inversión clave');
  assert.ok(added.includes('Inversión clave'));
  const dedup = addReminderCategory(added, 'inversión clave');
  assert.equal(dedup.length, added.length);
  const removed = removeReminderCategory(dedup, 'Inversión clave');
  assert.ok(!removed.includes('Inversión clave'));

  // Weekly reminder applied across all 7 days without destroying existing activities on other days
  const fechas = getFechasDeSemana(2026, 11, 3); // Dec 14-20, 2026
  const existingTuesday = {
    ...crearCeldaHoraDefault(),
    categoria: '💼 Prácticas Laborales',
    actividad: 'Reunión con equipo',
  };
  const baseSchedules: SchedulesByDate = {
    [fechas.Martes.isoDate]: { 9: existingTuesday },
  };
  const sourceCell = {
    ...crearCeldaHoraDefault(),
    categoria: '⚡ Productividad',
    actividad: 'Revisar KPIs semanales',
  };

  const applied = applyBlockAsWeeklyReminder({
    schedulesByDate: baseSchedules,
    fechasSemana: fechas,
    sourceDia: 'Lunes',
    hora: 9,
    cell: sourceCell,
    categoriaRecordatorio: 'Seguimiento',
  });
  assert.equal(applied.appliedDays, 7);
  for (const d of DIAS) {
    const c = applied.nextSchedules[fechas[d].isoDate]?.[9];
    assert.ok(c, `Expected cell on ${d}`);
    assert.equal(c.tipoNota, 'recordatorio');
    assert.equal(c.recordatorioSemanal, true);
    assert.equal(c.categoriaRecordatorio, 'Seguimiento');
  }
  // Tuesday preserved its own activity & category!
  assert.equal(applied.nextSchedules[fechas.Martes.isoDate][9].actividad, 'Reunión con equipo');
  assert.equal(applied.nextSchedules[fechas.Martes.isoDate][9].categoria, '💼 Prácticas Laborales');
  // Wednesday inherited the reminder activity
  assert.equal(applied.nextSchedules[fechas.Miércoles.isoDate][9].actividad, 'Revisar KPIs semanales');

  // Weekly notification rule builds cleanly
  const rule = buildWeeklyReminderNotificationRule({
    hora: 9,
    cell: sourceCell,
    categoriaRecordatorio: 'Seguimiento',
  });
  assert.equal(rule.id, 'rem_week_h_9');
  assert.equal(rule.tipoProgramacion, 'semanal');
  assert.equal(rule.hora, '09:00');
  assert.equal(rule.diasSemana.length, 7);
  assert.match(rule.titulo, /Seguimiento/);

  // Clear weekly reminder removes weekly mark across week while keeping Tuesday's activity
  const cleared = clearWeeklyReminderFromWeek({
    schedulesByDate: applied.nextSchedules,
    fechasSemana: fechas,
    hora: 9,
  });
  assert.equal(cleared[fechas.Martes.isoDate][9].tipoNota, null);
  assert.equal(cleared[fechas.Martes.isoDate][9].actividad, 'Reunión con equipo');

  // Pending classification forces Pendiente state and clears weekly flag
  const pendingCell = applyBlockAsPending(
    { ...sourceCell, estado: 'Cumplido', recordatorioSemanal: true },
    'Urgente'
  );
  assert.equal(pendingCell.tipoNota, 'pendiente');
  assert.equal(pendingCell.estado, 'Pendiente');
  assert.equal(pendingCell.recordatorioSemanal, false);
  assert.equal(pendingCell.categoriaRecordatorio, 'Urgente');

  // Task classification creates linked TaskItem once and deduplicates on repeat click
  const taskRes1 = applyBlockAsTask({
    cell: { ...crearCeldaHoraDefault(), actividad: 'Enviar propuesta' },
    categoriaRecordatorio: 'Entrega / Revisión',
    isoDate: fechas.Miércoles.isoDate,
    hora: 11,
    existingTasks: [],
    nowId: 'task_test_1',
  });
  assert.equal(taskRes1.nextCell.tipoNota, 'tarea');
  assert.equal(taskRes1.nextCell.aceptaTareas, true);
  assert.ok(taskRes1.createdTask);
  assert.equal(taskRes1.createdTask.titulo, '[Entrega / Revisión] Enviar propuesta');
  assert.equal(taskRes1.createdTask.asignada, `${fechas.Miércoles.isoDate}|11`);

  const taskRes2 = applyBlockAsTask({
    cell: taskRes1.nextCell,
    categoriaRecordatorio: 'Entrega / Revisión',
    isoDate: fechas.Miércoles.isoDate,
    hora: 11,
    existingTasks: [taskRes1.createdTask],
  });
  assert.equal(taskRes2.createdTask, null);

  // Snapshot validation preserves custom catalogoRecordatorios
  const validated = validarSnapshotImportado({
    cicloConfig: { anioBase: 2026 },
    diarioMatrix: {
      catalogoDiarios: ['Diario Estratégico'],
      catalogoProyectos: ['General'],
      catalogoRecordatorios: ['Urgente', 'Inversión clave'],
      porSemana: {},
    },
  });
  assert.equal(validated.ok, true);
  if (validated.ok) {
    assert.deepEqual(validated.data.diarioMatrix?.catalogoRecordatorios, ['Urgente', 'Inversión clave']);
  }
});

test('scheduled auto-save runs at 8:00 a.m., 6:00 p.m., and 11:59 p.m., deduplicates per slot, and computes next slot accurately', async () => {
  const {
    SCHEDULED_AUTOSAVE_SLOTS,
    buildSlotRunKey,
    evaluateScheduledAutosaveSlot,
    getNextScheduledAutosaveSlot,
  } = await import('./scheduledAutosave');

  assert.deepEqual(
    SCHEDULED_AUTOSAVE_SLOTS.map((s) => ({ id: s.id, h: s.hour, m: s.minute, label: s.label })),
    [
      { id: '08:00', h: 8, m: 0, label: '8:00 a.m.' },
      { id: '18:00', h: 18, m: 0, label: '6:00 p.m.' },
      { id: '23:59', h: 23, m: 59, label: '11:59 p.m.' },
    ]
  );

  // Exact match at 08:00, 18:00, 23:59 + grace window (e.g. 08:03)
  const executed = new Set<string>();
  const due8am = evaluateScheduledAutosaveSlot({
    now: new Date(2026, 11, 21, 8, 0, 10),
    executedSlotKeys: executed,
  });
  assert.ok(due8am);
  assert.equal(due8am.slot.id, '08:00');
  assert.equal(due8am.slotKey, buildSlotRunKey('2026-12-21', '08:00'));

  // Marking executed prevents duplicate triggers within grace window
  executed.add(due8am.slotKey);
  assert.equal(
    evaluateScheduledAutosaveSlot({
      now: new Date(2026, 11, 21, 8, 2, 0),
      executedSlotKeys: executed,
    }),
    null
  );

  // Outside grace window (08:10) does not trigger
  assert.equal(
    evaluateScheduledAutosaveSlot({
      now: new Date(2026, 11, 21, 8, 10, 0),
      executedSlotKeys: new Set(),
    }),
    null
  );

  // 6:00 p.m. and 11:59 p.m. match accurately
  const due6pm = evaluateScheduledAutosaveSlot({
    now: new Date(2026, 11, 21, 18, 1, 0),
    executedSlotKeys: executed,
  });
  assert.equal(due6pm?.slot.id, '18:00');

  const due1159pm = evaluateScheduledAutosaveSlot({
    now: new Date(2026, 11, 21, 23, 59, 5),
    executedSlotKeys: executed,
  });
  assert.equal(due1159pm?.slot.id, '23:59');

  // Next slot progression across the day and midnight rollover
  assert.equal(getNextScheduledAutosaveSlot(new Date(2026, 11, 21, 7, 30, 0)).label, 'Hoy 8:00 a.m.');
  assert.equal(getNextScheduledAutosaveSlot(new Date(2026, 11, 21, 9, 15, 0)).label, 'Hoy 6:00 p.m.');
  assert.equal(getNextScheduledAutosaveSlot(new Date(2026, 11, 21, 19, 0, 0)).label, 'Hoy 11:59 p.m.');
  const afterMidnight = getNextScheduledAutosaveSlot(new Date(2026, 11, 21, 23, 59, 30));
  assert.equal(afterMidnight.isTomorrow, true);
  assert.equal(afterMidnight.label, 'Mañana 8:00 a.m.');
});

test('overlap conflict detection preserves both versions without recursion and excludes syncMeta/syncConflict from content hash', async () => {
  const {
    buildSyncConflictRecord,
    detectSnapshotOverlapConflict,
    stripNestedConflictFromSnapshot,
  } = await import('./scheduledAutosave');
  const { computeSnapshotContentKey } = await import('./cloudSync');
  const { crearSnapshotInicial } = await import('./validation');

  // Linear fast-forward (existing === base) -> no conflict
  assert.equal(
    detectSnapshotOverlapConflict({
      baseContentKey: 'k_base',
      existingContentKey: 'k_base',
      incomingContentKey: 'k_new',
    }),
    false
  );
  // Identical content -> no conflict
  assert.equal(
    detectSnapshotOverlapConflict({
      baseContentKey: 'k_base',
      existingContentKey: 'k_same',
      incomingContentKey: 'k_same',
    }),
    false
  );
  // Incoming unchanged from base -> no conflict
  assert.equal(
    detectSnapshotOverlapConflict({
      baseContentKey: 'k_base',
      existingContentKey: 'k_other',
      incomingContentKey: 'k_base',
    }),
    false
  );
  // True divergence (both changed since base) -> CONFLICT!
  assert.equal(
    detectSnapshotOverlapConflict({
      baseContentKey: 'k_base',
      existingContentKey: 'k_device_a',
      incomingContentKey: 'k_device_b',
    }),
    true
  );

  // Build two diverging snapshots and verify conflict record + validation + contentKey stability
  const snapA = crearSnapshotInicial(2026);
  snapA.schedulesByDate = {
    '2026-12-21': {
      9: { ...crearCeldaHoraDefault(), categoria: '⚡ Productividad', actividad: 'Plan desde PC Oficina' },
    },
  };
  const snapB = crearSnapshotInicial(2026);
  snapB.schedulesByDate = {
    '2026-12-21': {
      9: { ...crearCeldaHoraDefault(), categoria: '💼 Prácticas Laborales', actividad: 'Plan desde Celular' },
    },
  };
  snapB.tasks = [
    {
      id: 't_conf_1',
      titulo: 'Revisar entrega',
      categoria: '⚡ Productividad',
      prioridad: 'Alta',
      asignada: null,
    },
  ];

  const keyA = computeSnapshotContentKey(snapA);
  const keyB = computeSnapshotContentKey(snapB);
  assert.notEqual(keyA, keyB);

  const conflict = buildSyncConflictRecord({
    slotLabel: 'Auto-guardado 8:00 a.m.',
    existingSnapshot: snapA,
    existingContentKey: keyA,
    existingMeta: {
      deviceId: 'dev_pc',
      deviceLabel: 'PC Oficina',
      savedAt: '2026-12-21T08:00:01.000Z',
      slotLabel: 'Auto-guardado 8:00 a.m.',
    },
    incomingSnapshot: snapB,
    incomingContentKey: keyB,
    incomingMeta: {
      deviceId: 'dev_mobile',
      deviceLabel: 'Celular Personal',
      savedAt: '2026-12-21T08:00:03.000Z',
      slotLabel: 'Auto-guardado 8:00 a.m.',
    },
  });

  assert.equal(conflict.existingVersion.deviceLabel, 'PC Oficina');
  assert.equal(conflict.incomingVersion.deviceLabel, 'Celular Personal');
  assert.equal(conflict.existingVersion.summary.scheduledHoursCount, 1);
  assert.equal(conflict.incomingVersion.summary.tasksCount, 1);
  assert.ok(conflict.diffHighlights.some((d) => d.includes('Agenda:')));
  assert.ok(conflict.diffHighlights.some((d) => d.includes('Tareas:')));

  // Adding syncMeta & syncConflict MUST NOT change computeSnapshotContentKey!
  const snapWithMetaAndConflict = {
    ...snapA,
    syncMeta: {
      deviceId: 'dev_pc',
      deviceLabel: 'PC Oficina',
      savedAt: '2026-12-21T08:00:01.000Z',
      contentKey: keyA,
      trigger: 'scheduled' as const,
      slotLabel: 'Auto-guardado 8:00 a.m.',
    },
    syncConflict: conflict,
  };
  assert.equal(computeSnapshotContentKey(snapWithMetaAndConflict), keyA);

  // stripNestedConflictFromSnapshot removes syncConflict cleanly
  const stripped = stripNestedConflictFromSnapshot(snapWithMetaAndConflict);
  assert.equal(stripped.syncConflict, undefined);

  // validarSnapshotImportado preserves syncMeta and syncConflict cleanly
  const validated = validarSnapshotImportado(snapWithMetaAndConflict);
  assert.equal(validated.ok, true);
  if (validated.ok) {
    assert.equal(validated.data.syncMeta?.deviceLabel, 'PC Oficina');
    assert.ok(validated.data.syncConflict);
    assert.equal(validated.data.syncConflict.existingVersion.deviceLabel, 'PC Oficina');
    assert.equal(validated.data.syncConflict.incomingVersion.deviceLabel, 'Celular Personal');
    assert.equal(validated.data.syncConflict.incomingVersion.snapshot.syncConflict, undefined);
  }
});

test('buildCurrentCalendarPosition and shouldAutoSnapCalendarToToday continuously track week, period, semester, and trimester rollovers', async () => {
  const {
    buildCurrentCalendarPosition,
    isCalendarPositionSyncedWithDate,
    shouldAutoSnapCalendarToToday,
  } = await import('./dates');

  // Week rollover: Sunday Dec 20 (Sem 3) -> Monday Dec 21, 2026 (Sem 4, P1, S2, Q4)
  const sunDec20 = buildCurrentCalendarPosition(new Date(2026, 11, 20, 23, 55), 2026);
  const monDec21 = buildCurrentCalendarPosition(new Date(2026, 11, 21, 0, 1), 2026);
  assert.equal(sunDec20.selectedPeriodo, 'P1');
  assert.equal(sunDec20.selectedSemester, 2);
  assert.equal(sunDec20.selectedTrimester, 4);
  assert.equal(sunDec20.selectedWeekNum, 3);

  assert.equal(monDec21.selectedPeriodo, 'P1');
  assert.equal(monDec21.selectedSemester, 2);
  assert.equal(monDec21.selectedTrimester, 4);
  assert.equal(monDec21.selectedWeekNum, 4);
  assert.equal(monDec21.selectedDia, 'Lunes');

  // Year/Semester/Trimester rollover: Jan 1, 2027 -> P1, S1, Q1, Enero, Sem 1
  const jan1_2027 = buildCurrentCalendarPosition(new Date(2027, 0, 1, 8, 0), 2026);
  assert.equal(jan1_2027.selectedPeriodo, 'P1');
  assert.equal(jan1_2027.selectedYear, '2027');
  assert.equal(jan1_2027.selectedSemester, 1);
  assert.equal(jan1_2027.selectedTrimester, 1);
  assert.equal(jan1_2027.selectedMonthIdx, 0);
  assert.equal(jan1_2027.selectedWeekNum, 1);

  // Period rollover: April 15, 2030 (with anioBase 2026) -> P2, S1, Q2
  const apr2030 = buildCurrentCalendarPosition(new Date(2030, 3, 15, 10, 0), 2026);
  assert.equal(apr2030.selectedPeriodo, 'P2');
  assert.equal(apr2030.selectedYear, '2030');
  assert.equal(apr2030.selectedSemester, 1);
  assert.equal(apr2030.selectedTrimester, 2);

  // Sync detection catches stale week / stale semester / stale period
  assert.equal(isCalendarPositionSyncedWithDate(sunDec20, new Date(2026, 11, 21, 9, 0), 2026), false);
  assert.equal(isCalendarPositionSyncedWithDate(monDec21, new Date(2026, 11, 21, 9, 0), 2026), true);

  const nowMon = new Date(2026, 11, 21, 9, 0, 0);
  // Hydration & day/week rollover ALWAYS snap even if there was a recent manual nav
  assert.equal(
    shouldAutoSnapCalendarToToday({
      trigger: 'hydration',
      autoSyncHoy: true,
      current: sunDec20,
      now: nowMon,
      anioBase: 2026,
      lastManualNavAtMs: nowMon.getTime() - 10_000,
    }),
    true
  );
  assert.equal(
    shouldAutoSnapCalendarToToday({
      trigger: 'day_or_week_rollover',
      autoSyncHoy: true,
      current: sunDec20,
      now: nowMon,
      anioBase: 2026,
      lastManualNavAtMs: nowMon.getTime() - 10_000,
    }),
    true
  );

  // During short manual browsing (< 2 min), periodic tick respects manual inspection
  assert.equal(
    shouldAutoSnapCalendarToToday({
      trigger: 'periodic_tick',
      autoSyncHoy: true,
      current: sunDec20,
      now: nowMon,
      anioBase: 2026,
      lastManualNavAtMs: nowMon.getTime() - 30_000,
    }),
    false
  );

  // After manual hold expires (>= 2 min), periodic tick / focus automatically re-centers to real current week
  assert.equal(
    shouldAutoSnapCalendarToToday({
      trigger: 'periodic_tick',
      autoSyncHoy: true,
      current: sunDec20,
      now: nowMon,
      anioBase: 2026,
      lastManualNavAtMs: nowMon.getTime() - 125_000,
    }),
    true
  );

  // Already synced -> returns false (no redundant state updates)
  assert.equal(
    shouldAutoSnapCalendarToToday({
      trigger: 'focus_or_visibility',
      autoSyncHoy: true,
      current: monDec21,
      now: nowMon,
      anioBase: 2026,
      lastManualNavAtMs: null,
    }),
    false
  );
});

test('computeBlockPerformance aggregates hourly compliance per block including midnight wraparound', () => {
  const fechas = getFechasDeSemana(2026, 4, 1);
  const monIso = fechas.Lunes.isoDate;
  const schedulesByDate: SchedulesByDate = {
    [monIso]: {
      8: {
        ...crearCeldaHoraDefault(),
        categoria: '⚡ Productividad',
        actividad: 'Deep Work',
        estado: 'Cumplido',
      },
      9: {
        ...crearCeldaHoraDefault(),
        categoria: '⚡ Productividad',
        actividad: 'Revisión código',
        estado: 'Pendiente',
      },
      23: {
        ...crearCeldaHoraDefault(),
        categoria: '🌙 Descanso',
        actividad: 'Lectura nocturna',
        estado: 'Cumplido',
      },
      1: {
        ...crearCeldaHoraDefault(),
        categoria: '🌙 Descanso',
        actividad: 'Sueño',
        estado: 'Pendiente',
      },
    },
  };

  const weekSched = construirSemanaDesdeFechas(schedulesByDate, fechas);
  const blocks = [
    { ...DEFAULT_BLOQUES_DIA[0], id: 'am', nombre: 'Mañana', horaInicio: 6, horaFin: 11 },
    { ...DEFAULT_BLOQUES_DIA[0], id: 'night', nombre: 'Noche Wrap', horaInicio: 22, horaFin: 3 },
  ];

  const perf = computeBlockPerformance(weekSched, blocks);
  const am = perf.find((b) => b.id === 'am');
  const night = perf.find((b) => b.id === 'night');

  assert.ok(am);
  assert.equal(am.asignadas, 2);
  assert.equal(am.cumplidas, 1);
  assert.equal(am.pendientes, 1);
  assert.equal(am.pct, 50);

  assert.ok(night);
  assert.equal(night.asignadas, 2);
  assert.equal(night.cumplidas, 1);
  assert.equal(night.pendientes, 1);
  assert.equal(night.pct, 50);
});

test('buildCoachSnapshot and computeLocalCoachAlerts detect bottlenecks, lagging objectives, diary entries, and optimal zone', () => {
  const fechas = getFechasDeSemana(2026, 4, 1);
  const monIso = fechas.Lunes.isoDate;
  const schedulesByDate: SchedulesByDate = {
    [monIso]: {
      8: {
        ...crearCeldaHoraDefault(),
        categoria: '⚡ Productividad',
        actividad: 'Sprint principal',
        estado: 'Cumplido',
        prioridad: 'Alta',
      },
      14: {
        ...crearCeldaHoraDefault(),
        categoria: '⚡ Productividad',
        actividad: 'Bloque tarde 1',
        estado: 'Pendiente',
        prioridad: 'Alta',
      },
      15: {
        ...crearCeldaHoraDefault(),
        categoria: '⚡ Productividad',
        actividad: 'Bloque tarde 2',
        estado: 'Pendiente',
        prioridad: 'Media',
      },
    },
  };

  const currentSchedule = construirSemanaDesdeFechas(schedulesByDate, fechas);
  const metricas = calcularMetricasCumplimientoSemana(
    currentSchedule,
    fechas,
    OBJETIVOS_DIARIOS_DEFAULT.slice(0, 2),
    {},
    [],
    'asignadas'
  );

  const snapshot = buildCoachSnapshot({
    selectedDia: 'Lunes',
    selectedYear: '2026',
    selectedMonthIdx: 4,
    selectedWeekNum: 1,
    currentIsoWeekKey: fechas.Lunes.isoWeekKey,
    fechasSemanaActiva: fechas,
    currentSchedule,
    bloquesDia: DEFAULT_BLOQUES_DIA,
    categorias: CANONES_PRECONFIGURADOS,
    matrixAnalysis: {
      doneByCat: { '⚡ Productividad': 60 },
      currentByCat: { '⚡ Productividad': 180 },
      prevByCat: { '⚡ Productividad': 240 },
      breakdownBuckets: [],
      totalCurrentHours: 3,
      totalPrevHours: 4,
      periodLabel: 'Semana 1',
      prevPeriodLabel: 'Semana Anterior',
    },
    metricasCumplimientoSem: metricas,
    dailyObjectives: OBJETIVOS_DIARIOS_DEFAULT.slice(0, 2),
    diaryEntries: [
      {
        id: 'd1',
        fecha: monIso,
        semanaKey: fechas.Lunes.isoWeekKey,
        diarioTipo: 'Diario Estratégico',
        proyecto: 'S.O.P. V6',
        texto: 'Sentí fatiga después de almuerzo y pospuse dos bloques.',
        canon: '⚡ Productividad',
        color: '#4f46e5',
        img: null,
        notificar: false,
      },
    ],
    tasks: [
      {
        id: 't1',
        titulo: 'Cerrar informe semanal',
        prioridad: 'Alta',
        categoria: '⚡ Productividad',
        asignada: null,
      },
    ],
    enfoquesMatrix: { semana: { [fechas.Lunes.isoWeekKey]: 'Consolidar disciplina vespertina' } },
    clusterDiaActivo: { tema: 'Enfoque profundo', logro: 'Entregar informe', logroConseguido: false },
    horasVaciasManana: 12,
    configSemana: {
      diario: 'Diario Estratégico',
      proyecto: 'S.O.P. V6',
      tipoSemana: 'Construcción',
      modoSemana: 'Enfoque',
      objetivo: 'Superar 80% de cumplimiento',
    },
  });

  assert.equal(snapshot.diaActivo, 'Lunes');
  assert.equal(snapshot.fechaActivaIso, monIso);
  assert.equal(snapshot.agendaDiaActivo.length, 3);
  assert.equal(snapshot.notasDiarioRecientes.length, 1);
  assert.equal(snapshot.tareasPendientes.length, 1);
  assert.equal(snapshot.cumplimiento.enZonaOptima80, false);
  assert.ok(snapshot.alertasLocales.some((a) => a.area === 'cumplimiento'));
  assert.ok(snapshot.alertasLocales.some((a) => a.area === 'tareas'));

  // Verify optimal zone alert flips to info when >= 80%
  const optimalAlerts = computeLocalCoachAlerts({
    cumplimiento: {
      pctGlobalSemana: 86,
      pct24hSemana: 88,
      pctObjetivosSemana: 84,
      enZonaOptima80: true,
      totalHorasAsignadasSem: 40,
      totalHorasCumplidasSem: 35,
      totalObjCumplidosSem: 12,
      totalObjPosiblesSem: 14,
    },
    bloquesRendimiento: [],
    categoriasResumen: [],
    objetivosResumen: [],
    notasDiarioRecientes: [{ fecha: monIso, tipo: 'Diario', proyecto: 'SOP', canon: 'Prod', texto: 'Buen día' }],
    tareasAltaPendientes: 0,
    horasVaciasManana: 2,
    clusterDia: { tema: 'Foco', logro: 'Meta', logroConseguido: true, llenos: 9, total: 9, faltantes: [] },
  });
  assert.equal(optimalAlerts.length, 1);
  assert.equal(optimalAlerts[0].nivel, 'info');
  assert.match(optimalAlerts[0].titulo, /Zona Óptima/);
});

test('buildFirestoreExtractionPayload produces structured authenticated Firestore extract without undefined fields', async () => {
  const { buildFirestoreExtractionPayload } = await import('./cloudSync');
  const payload = buildFirestoreExtractionPayload({
    projectId: 'gen-lang-client-0773383871',
    databaseId: 'ai-studio-sopv6sistemaoper-ff24b523-3b91-4be3-abc3-14837035b1a5',
    uid: 'uid123',
    profile: {
      ownerId: 'uid123',
      displayName: 'Ricardo',
      email: 'ricardo.lab0n0@gmail.com',
      photoURL: '',
      anioBase: 2026,
    },
    rawDoc: {
      ownerId: 'uid123',
      version: '6.5.0',
      anioBase: 2026,
      state: {
        version: 'V6.5-ISO',
        schedulesByDate: { '2026-12-21': { 8: { actividad: 'Sprint', extra: undefined } } },
      },
    },
    now: new Date('2026-12-21T20:00:00.000Z'),
  });

  assert.equal(payload.documentPath, 'users/uid123/sop/estado');
  assert.equal(payload.metadata.hasCloudState, true);
  assert.equal(payload.metadata.version, '6.5.0');
  assert.equal(payload.metadata.anioBase, 2026);
  assert.equal(payload.extractedAt, '2026-12-21T20:00:00.000Z');
  assert.ok(payload.state);
  const slot = ((payload.state as Record<string, unknown>).schedulesByDate as Record<string, Record<string, Record<string, unknown>>>)['2026-12-21']['8'];
  assert.equal(slot.actividad, 'Sprint');
  assert.equal('extra' in slot, false);
});

test('formatHourDetailsForCalendar serializes every hour detail and compacts minute-by-minute ranges without duplicating metadata', async () => {
  const {
    compactMinuteCellsToRanges,
    formatHourDetailsForCalendar,
    stripGeneratedSopDetailsBlock,
  } = await import('./googleCalendar');

  const minuteCells = {
    0: { minute: 0, categoria: '⚡ Productividad', actividad: 'Plan diario', descripcion: 'Checklist', estado: 'Cumplido' as const },
    1: { minute: 1, categoria: '⚡ Productividad', actividad: 'Plan diario', descripcion: 'Checklist', estado: 'Cumplido' as const },
    2: { minute: 2, categoria: '⚡ Productividad', actividad: 'Plan diario', descripcion: 'Checklist', estado: 'Cumplido' as const },
    15: { minute: 15, categoria: '📖 Costumbre de Erudición', actividad: 'Lectura técnica', descripcion: 'Cap. 4', estado: 'Pendiente' as const },
    16: { minute: 16, categoria: '📖 Costumbre de Erudición', actividad: 'Lectura técnica', descripcion: 'Cap. 4', estado: 'Pendiente' as const },
  };

  const ranges = compactMinuteCellsToRanges(8, minuteCells);
  assert.equal(ranges.length, 2);
  assert.equal(ranges[0].startLabel, '08:00');
  assert.equal(ranges[0].endLabel, '08:03');
  assert.equal(ranges[1].startLabel, '08:15');
  assert.equal(ranges[1].endLabel, '08:17');

  const rich = formatHourDetailsForCalendar({
    cell: {
      ...crearCeldaHoraDefault(),
      categoria: '⚡ Productividad',
      actividad: 'Bloque estratégico',
      descripcion: 'Revisar KPIs #InformeQ4',
      prioridad: 'Alta',
      estado: 'Cumplido',
      tipoAsignacion: 'Fija',
      alcanceFijo: 'semana',
      aceptaTareas: true,
      costumbresActivas: ['Foco profundo', 'Postura'],
      seleccionesAcompanantes: ['Equipo producto'],
      archivos: ['https://docs.google.com/document/d/abc'],
      subBloquesMinutos: [{ desde: 0, hasta: 30, titulo: 'Auditoría', categoria: '⚡ Productividad' }],
      tipoNota: 'recordatorio',
      categoriaRecordatorio: 'Seguimiento semanal',
      recordatorioSemanal: true,
    },
    dia: 'Lunes',
    isoDate: '2026-12-21',
    hora: 8,
    minuteCells,
    assignedTasks: [
      { id: 't1', titulo: 'Cerrar entregable', prioridad: 'Alta', categoria: '⚡ Productividad', asignada: 'Lunes 21 · Dic 2026 · 08:00' },
    ],
  });

  assert.equal(rich.summary, '[Recordatorio] Bloque estratégico');
  assert.equal(rich.minuteRangeCount, 2);
  assert.equal(rich.subBlockCount, 1);
  assert.match(rich.description, /^Revisar KPIs #InformeQ4/);
  assert.match(rich.description, /Categoría: ⚡ Productividad/);
  assert.match(rich.description, /Estado: Cumplido · Prioridad: Alta · Asignación: Fija \(Semana\)/);
  assert.match(rich.description, /Clasificación: Recordatorio · Cat\.: Seguimiento semanal · Aplicado en la semana/);
  assert.match(rich.description, /Acepta tareas: Sí/);
  assert.match(rich.description, /Costumbres activas: Foco profundo, Postura/);
  assert.match(rich.description, /Acompañantes \/ selecciones: Equipo producto/);
  assert.match(rich.description, /https:\/\/docs\.google\.com\/document\/d\/abc/);
  assert.match(rich.description, /Cerrar entregable \(Alta · ⚡ Productividad\)/);
  assert.match(rich.description, /08:00–08:30 · Auditoría/);
  assert.match(rich.description, /08:00–08:03 · Plan diario .* \[Cumplido\] — Checklist/);
  assert.match(rich.description, /08:15–08:17 · Lectura técnica .* — Cap\. 4/);

  // Stripping & reformatting never duplicates --- Detalles S.O.P. ---
  assert.equal(stripGeneratedSopDetailsBlock(rich.description), 'Revisar KPIs #InformeQ4');
  const secondPass = formatHourDetailsForCalendar({
    cell: {
      ...crearCeldaHoraDefault(),
      categoria: '⚡ Productividad',
      actividad: 'Bloque estratégico',
      descripcion: rich.description,
      prioridad: 'Alta',
      estado: 'Cumplido',
      tipoAsignacion: 'Fija',
      alcanceFijo: 'semana',
      aceptaTareas: true,
      costumbresActivas: ['Foco profundo', 'Postura'],
      seleccionesAcompanantes: ['Equipo producto'],
      archivos: ['https://docs.google.com/document/d/abc'],
      subBloquesMinutos: [{ desde: 0, hasta: 30, titulo: 'Auditoría', categoria: '⚡ Productividad' }],
      tipoNota: 'recordatorio',
      categoriaRecordatorio: 'Seguimiento semanal',
      recordatorioSemanal: true,
    },
    dia: 'Lunes',
    isoDate: '2026-12-21',
    hora: 8,
    minuteCells,
    assignedTasks: [
      { id: 't1', titulo: 'Cerrar entregable', prioridad: 'Alta', categoria: '⚡ Productividad', asignada: 'Lunes 21 · Dic 2026 · 08:00' },
    ],
  });
  assert.equal(secondPass.description, rich.description);
});

test('planPushWeekToCalendar includes minute-only hours, detects unchanged events, updates modified details, and preserves syncOnSavePrompt', async () => {
  const {
    buildLocalWeekCalendarPreview,
    planPushWeekToCalendar,
  } = await import('./googleCalendar');
  const { normalizeWeeklyCalendarSyncConfig } = await import('./googleCalendarWeeklySync');
  const { getFechasDeSemana } = await import('./dates');

  const fechasSemana = getFechasDeSemana('2026', 11, 3);
  const monIso = fechasSemana.Lunes.isoDate;
  const tueIso = fechasSemana.Martes.isoDate;

  const schedulesByDate: SchedulesByDate = {
    [monIso]: {
      9: {
        ...crearCeldaHoraDefault(),
        categoria: '⚡ Productividad',
        actividad: 'Deep Work',
        descripcion: 'Módulo de pagos',
        prioridad: 'Alta',
      },
      10: {
        ...crearCeldaHoraDefault(),
        categoria: '📖 Costumbre de Erudición',
        actividad: '[INFORME] Mercado 2027',
        descripcion: 'Fuentes clave',
      },
    },
  };

  // Tuesday 14:00 has ONLY minute blocks and no CeldaHora entry in schedulesByDate
  const minutesByDateHour = {
    [`${tueIso}-14`]: {
      0: { minute: 0, categoria: '💼 Prácticas', actividad: 'Llamada cliente', descripcion: 'Contrato', estado: 'Pendiente' as const },
      1: { minute: 1, categoria: '💼 Prácticas', actividad: 'Llamada cliente', descripcion: 'Contrato', estado: 'Pendiente' as const },
    },
  };

  const localPreview = buildLocalWeekCalendarPreview({
    fechasSemana,
    schedulesByDate,
    minutesByDateHour,
    durationMinutes: 60,
  });
  assert.equal(localPreview.items.length, 3);
  const minuteOnlyItem = localPreview.items.find((it) => it.isoDate === tueIso && it.hora === 14);
  assert.ok(minuteOnlyItem);
  assert.equal(minuteOnlyItem.draft.summary, 'Llamada cliente');
  assert.match(minuteOnlyItem.draft.description, /14:00–14:02 · Llamada cliente/);

  // Simulate remote calendar where Monday 09:00 is already identical, Monday 10:00 is [Procesado], and Tuesday 14:00 has stale description
  const mon9Item = localPreview.items.find((it) => it.isoDate === monIso && it.hora === 9)!;
  const diffPlan = planPushWeekToCalendar({
    fechasSemana,
    schedulesByDate,
    minutesByDateHour,
    onlySpecialistTags: false,
    durationMinutes: 60,
    existingEvents: [
      {
        id: 'ev_mon9',
        summary: mon9Item.draft.summary,
        description: mon9Item.draft.description,
        start: { dateTime: mon9Item.draft.startDateTime },
        end: { dateTime: mon9Item.draft.endDateTime },
        extendedProperties: { private: { sopSlotKey: `${monIso}|9` } },
      },
      {
        id: 'ev_mon10',
        summary: '[Procesado] [INFORME] Mercado 2027',
        description: 'https://docs.google.com/document/d/done',
        start: { dateTime: `${monIso}T10:00:00` },
        end: { dateTime: `${monIso}T11:00:00` },
        extendedProperties: { private: { sopSlotKey: `${monIso}|10` } },
      },
      {
        id: 'ev_tue14',
        summary: 'Llamada cliente',
        description: 'Descripción anterior sin minutos',
        start: { dateTime: `${tueIso}T14:00:00` },
        end: { dateTime: `${tueIso}T15:00:00` },
        extendedProperties: { private: { sopSlotKey: `${tueIso}|14` } },
      },
    ],
  });

  assert.equal(diffPlan.unchangedCount, 1);
  assert.equal(diffPlan.skippedProtectedCount, 1);
  assert.equal(diffPlan.items.length, 1);
  assert.equal(diffPlan.items[0].action, 'update');
  assert.equal(diffPlan.items[0].existingEventId, 'ev_tue14');
  assert.equal(diffPlan.totalMinuteRanges, 1);

  assert.equal(normalizeWeeklyCalendarSyncConfig({}).syncOnSavePrompt, true);
  assert.equal(normalizeWeeklyCalendarSyncConfig({ syncOnSavePrompt: false }).syncOnSavePrompt, false);
});

test('saveDestinations protects Firebase quota by default and resolves effective targets', () => {
  assert.equal(DEFAULT_SAVE_DESTINATIONS.local, true);
  assert.equal(DEFAULT_SAVE_DESTINATIONS.googleCalendar, true);
  assert.equal(DEFAULT_SAVE_DESTINATIONS.firebase, false);
  assert.equal(DEFAULT_SAVE_DESTINATIONS.drive, false);
  assert.equal(DEFAULT_SAVE_DESTINATIONS.jsonFile, false);
  assert.equal(DEFAULT_SAVE_DESTINATIONS.askEveryTime, true);
  assert.equal(DEFAULT_SAVE_DESTINATIONS.allowAutomaticFirebaseWrites, false);

  // Automatic autosaves and exit saves do not write to Firebase by default
  assert.equal(shouldWriteToFirebaseOnAutoSave(DEFAULT_SAVE_DESTINATIONS, true), false);
  assert.equal(shouldWriteToFirebaseOnExit(DEFAULT_SAVE_DESTINATIONS, true), false);

  // Never allows 0 active destinations (falls back to local)
  const normalizedEmpty = normalizeSaveDestinationsConfig({
    local: false,
    firebase: false,
    drive: false,
    googleCalendar: false,
    jsonFile: false,
  });
  assert.equal(normalizedEmpty.local, true);
  assert.equal(normalizedEmpty.firebase, false);

  // Local + Calendar + JSON + Drive consumes 0 Firebase writes
  const noFirebaseTargets = resolveEffectiveSaveTargets(
    {
      ...DEFAULT_SAVE_DESTINATIONS,
      local: true,
      googleCalendar: true,
      jsonFile: true,
      drive: true,
      firebase: false,
    },
    { hasCloudUser: true, hasDriveBridge: true }
  );
  assert.equal(noFirebaseTargets.consumesFirebaseQuota, false);
  assert.equal(noFirebaseTargets.firebase, false);
  assert.equal(noFirebaseTargets.selectedCount, 4);

  // Firebase consumes quota ONLY when explicitly enabled AND cloud user exists
  const withFirebaseNoUser = resolveEffectiveSaveTargets(
    applySaveDestinationPreset(DEFAULT_SAVE_DESTINATIONS, 'include_firebase', true),
    { hasCloudUser: false, hasDriveBridge: false }
  );
  assert.equal(withFirebaseNoUser.consumesFirebaseQuota, false);

  const withFirebaseAndUser = resolveEffectiveSaveTargets(
    applySaveDestinationPreset(DEFAULT_SAVE_DESTINATIONS, 'include_firebase', true),
    { hasCloudUser: true, hasDriveBridge: false }
  );
  assert.equal(withFirebaseAndUser.consumesFirebaseQuota, true);
  assert.equal(withFirebaseAndUser.firebase, true);
  assert.equal(shouldWriteToFirebaseOnExit({ ...DEFAULT_SAVE_DESTINATIONS, firebase: true }, true), true);
  assert.equal(
    shouldWriteToFirebaseOnAutoSave(
      { ...DEFAULT_SAVE_DESTINATIONS, allowAutomaticFirebaseWrites: true },
      true
    ),
    true
  );

  // Presets keep Firebase off
  const localOnly = applySaveDestinationPreset(withFirebaseAndUser as unknown as typeof DEFAULT_SAVE_DESTINATIONS, 'local_only', true);
  assert.equal(localOnly.local, true);
  assert.equal(localOnly.firebase, false);
  assert.equal(localOnly.googleCalendar, false);
});

test('googleCalendar normalizes bare dates and sanitizes payloads before upload', () => {
  const startIso = normalizeCalendarRangeIso('2026-12-21', 'start');
  const endIso = normalizeCalendarRangeIso('2026-12-27', 'end');
  assert.match(startIso, /^2026-12-21T00:00:00([+-]\d{2}:\d{2}|Z)$/);
  assert.match(endIso, /^2026-12-28T00:00:00([+-]\d{2}:\d{2}|Z)$/);

  // Already-RFC3339 strings pass through untouched
  assert.equal(normalizeCalendarRangeIso('2026-12-21T08:00:00Z', 'start'), '2026-12-21T08:00:00Z');

  // Sanitizes control characters, empty summary, huge descriptions, invalid timezone, and end <= start
  const hugeDesc = `Nota\u0000\u0007 válida ${'X'.repeat(9000)}`;
  const safe = sanitizeCalendarEventPayload({
    summary: '\u0000   ',
    description: hugeDesc,
    startDateTime: '2026-12-22T10:00:00-05:00',
    endDateTime: '2026-12-22T09:00:00-05:00',
    timeZone: 'Etc/Unknown_Invalid_Zone',
    sopSlotKey: '2026-12-22|10',
  });
  assert.equal(safe.summary, 'Bloque S.O.P.');
  assert.ok(!safe.description.includes('\u0000'));
  assert.ok(safe.description.length <= 7500);
  assert.ok(new Date(safe.endDateTime).getTime() > new Date(safe.startDateTime).getTime());
  assert.equal(safe.timeZone, undefined);
});

test('executeCalendarPushPlan recovers from 404 update, retries 403 rateLimitExceeded, and preserves partial success', async () => {
  const originalFetch = globalThis.fetch;
  let rateLimitAttempts = 0;
  let sawPostFallbackForDeletedUpdate = false;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method || 'GET').toUpperCase();

    // Item 1: PATCH returns 404 (event deleted remotely) -> must fallback to POST create
    if (method === 'PATCH' && url.includes('/events/deleted_ev_1')) {
      return new Response(
        JSON.stringify({ error: { code: 404, message: 'Not Found' } }),
        { status: 404, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (method === 'POST' && url.endsWith('/events')) {
      const body = JSON.parse(String(init?.body || '{}'));
      const slotKey = body?.extendedProperties?.private?.sopSlotKey;

      if (slotKey === '2026-12-22|8') {
        sawPostFallbackForDeletedUpdate = true;
        return new Response(
          JSON.stringify({
            id: 'recreated_ev_1',
            summary: body.summary,
            description: body.description,
            start: body.start,
            end: body.end,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (slotKey === '2026-12-22|9') {
        rateLimitAttempts++;
        if (rateLimitAttempts === 1) {
          return new Response(
            JSON.stringify({
              error: {
                code: 403,
                message: 'Rate Limit Exceeded',
                errors: [{ reason: 'userRateLimitExceeded', message: 'Rate Limit Exceeded' }],
              },
            }),
            { status: 403, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(
          JSON.stringify({
            id: 'created_ev_2',
            summary: body.summary,
            description: body.description,
            start: body.start,
            end: body.end,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      // Item 3: deterministic 400 Bad Request -> reported in failedItems without losing items 1 & 2
      if (slotKey === '2026-12-22|10') {
        return new Response(
          JSON.stringify({
            error: {
              code: 400,
              message: 'Invalid time range',
              errors: [{ reason: 'invalid', message: 'Invalid time range' }],
            },
          }),
          { status: 400, headers: { 'Content-Type': 'application/json' } }
        );
      }
    }

    return new Response(JSON.stringify({ error: { message: 'Unexpected test route' } }), { status: 500 });
  }) as typeof fetch;

  try {
    const schedulesByDate: SchedulesByDate = {
      '2026-12-22': {
        8: { ...crearCeldaHoraDefault(), categoria: '⚡ Productividad', actividad: 'Bloque 8am', gcalEventId: 'deleted_ev_1' },
        9: { ...crearCeldaHoraDefault(), categoria: '⚡ Productividad', actividad: 'Bloque 9am' },
        10: { ...crearCeldaHoraDefault(), categoria: '⚡ Productividad', actividad: 'Bloque 10am' },
      },
    };

    const result = await executeCalendarPushPlan({
      accessToken: 'fake-token',
      calendarId: 'primary',
      paceDelayMs: 0,
      schedulesByDate,
      plan: {
        items: [
          {
            slotKey: '2026-12-22|8',
            isoDate: '2026-12-22',
            dia: 'Martes',
            hora: 8,
            action: 'update',
            existingEventId: 'deleted_ev_1',
            draft: {
              summary: 'Bloque 8am',
              description: 'Detalle 8am',
              startDateTime: '2026-12-22T08:00:00-05:00',
              endDateTime: '2026-12-22T09:00:00-05:00',
              sopSlotKey: '2026-12-22|8',
            },
            isSpecialist: false,
            minuteRangeCount: 0,
            subBlockCount: 0,
            detailCount: 1,
            categoria: '⚡ Productividad',
            estado: 'Pendiente',
            prioridad: 'Media',
            tipoNota: null,
            categoriaRecordatorio: '',
          },
          {
            slotKey: '2026-12-22|9',
            isoDate: '2026-12-22',
            dia: 'Martes',
            hora: 9,
            action: 'create',
            draft: {
              summary: 'Bloque 9am',
              description: 'Detalle 9am',
              startDateTime: '2026-12-22T09:00:00-05:00',
              endDateTime: '2026-12-22T10:00:00-05:00',
              sopSlotKey: '2026-12-22|9',
            },
            isSpecialist: false,
            minuteRangeCount: 0,
            subBlockCount: 0,
            detailCount: 1,
            categoria: '⚡ Productividad',
            estado: 'Pendiente',
            prioridad: 'Media',
            tipoNota: null,
            categoriaRecordatorio: '',
          },
          {
            slotKey: '2026-12-22|10',
            isoDate: '2026-12-22',
            dia: 'Martes',
            hora: 10,
            action: 'create',
            draft: {
              summary: 'Bloque 10am',
              description: 'Detalle 10am',
              startDateTime: '2026-12-22T10:00:00-05:00',
              endDateTime: '2026-12-22T11:00:00-05:00',
              sopSlotKey: '2026-12-22|10',
            },
            isSpecialist: false,
            minuteRangeCount: 0,
            subBlockCount: 0,
            detailCount: 1,
            categoria: '⚡ Productividad',
            estado: 'Pendiente',
            prioridad: 'Media',
            tipoNota: null,
            categoriaRecordatorio: '',
          },
        ],
        skippedProtectedCount: 0,
        unchangedCount: 0,
        totalMinuteRanges: 0,
        validation: {
          valid: true,
          totalTokensInWindow: 0,
          warnings: [],
        },
      },
    });

    assert.equal(sawPostFallbackForDeletedUpdate, true);
    assert.equal(rateLimitAttempts, 2);
    assert.equal(result.createdCount, 2);
    assert.equal(result.updatedCount, 0);
    assert.equal(result.failedItems.length, 1);
    assert.equal(result.failedItems[0].slotKey, '2026-12-22|10');
    assert.equal(result.nextSchedules['2026-12-22']?.[8]?.gcalEventId, 'recreated_ev_1');
    assert.equal(result.nextSchedules['2026-12-22']?.[9]?.gcalEventId, 'created_ev_2');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('buildConflictInspection extracts full untruncated content and exact diffs across all sections', () => {
  const longDiaryText = `Reflexión extensa de cierre semanal sin truncar: ${'aprendizaje profundo '.repeat(25)}FIN_EXACTO`;

  const snapA = {
    schedulesByDate: {
      '2026-12-22': {
        8: {
          ...crearCeldaHoraDefault(),
          categoria: '⚡ Productividad',
          actividad: 'Revisión estratégica versión A',
          descripcion: 'Notas detalladas completas A',
          estado: 'Cumplido' as const,
          tipoNota: 'recordatorio' as const,
          categoriaRecordatorio: 'Seguimiento',
          recordatorioSemanal: true,
        },
        10: {
          ...crearCeldaHoraDefault(),
          categoria: '📖 Costumbre de Erudición',
          actividad: 'Bloque solo en A',
          estado: 'Pendiente' as const,
        },
      },
    },
    minutesByDateHour: {
      '2026-12-22-8': {
        0: { minute: 0, categoria: '⚡ Productividad', actividad: 'Arranque minuto 0', descripcion: 'Checklist A', estado: 'Cumplido' as const },
        1: { minute: 1, categoria: '⚡ Productividad', actividad: 'Arranque minuto 0', descripcion: 'Checklist A', estado: 'Cumplido' as const },
      },
    },
    tasks: [
      { id: 't1', titulo: 'Entregar informe', prioridad: 'Alta' as const, categoria: '⚡ Productividad', asignada: null },
      { id: 't2', titulo: 'Solo en A', prioridad: 'Media' as const, categoria: '💼 Prácticas', asignada: null },
    ],
    diaryEntries: [
      {
        id: 'd1',
        fecha: '2026-12-22',
        semanaKey: '2026-11-4',
        diarioTipo: 'Reflexión',
        proyecto: 'SOP',
        canon: '⚡ Productividad',
        texto: longDiaryText,
        color: '#2563eb',
        img: null,
        notificar: false,
      },
    ],
    dailyClusters: {
      '2026-12-22': {
        tema: 'Arquitectura local',
        logro: 'Ahorro cuota Firebase',
        logroConseguido: true,
        pildoras: '',
        podcast: '',
        audiolibro: '',
        libro: '',
        cursos: '',
        documental: '',
        teoria: '',
      },
    },
    enfoquesMatrix: {
      semana: { '2026-12-W4': 'Cerrar pendientes clave A' },
    },
    finanzas: { totalDeuda: 100, totalGanancia: 500, totalPagado: 50, llegadoEnElMes: 200 },
    ingresos: [{ id: 'ing1', anio: '2026', mes: 11, fecha: '2026-12-22', concepto: 'Consultoría', monto: 200, tipo: 'Ingreso' as const }],
  };

  const snapB = {
    schedulesByDate: {
      '2026-12-22': {
        8: {
          ...crearCeldaHoraDefault(),
          categoria: '⚡ Productividad',
          actividad: 'Revisión estratégica versión B',
          descripcion: 'Notas detalladas completas B',
          estado: 'Pendiente' as const,
        },
        14: {
          ...crearCeldaHoraDefault(),
          categoria: '💼 Prácticas',
          actividad: 'Bloque solo en B',
          estado: 'Cumplido' as const,
        },
      },
    },
    tasks: [
      { id: 't1', titulo: 'Entregar informe', prioridad: 'Alta' as const, categoria: '⚡ Productividad', asignada: null },
      { id: 't3', titulo: 'Solo en B', prioridad: 'Alta' as const, categoria: '⚡ Productividad', asignada: '2026-12-22 14:00' },
    ],
    diaryEntries: [
      {
        id: 'd1',
        fecha: '2026-12-22',
        semanaKey: '2026-11-4',
        diarioTipo: 'Reflexión',
        proyecto: 'SOP',
        canon: '⚡ Productividad',
        texto: 'Versión B del diario',
        color: '#2563eb',
        img: null,
        notificar: false,
      },
    ],
    dailyClusters: {
      '2026-12-22': {
        tema: 'Arquitectura local',
        logro: 'Ahorro cuota Firebase',
        logroConseguido: true,
        pildoras: '',
        podcast: '',
        audiolibro: '',
        libro: '',
        cursos: '',
        documental: '',
        teoria: '',
      },
    },
    enfoquesMatrix: {
      semana: { '2026-12-W4': 'Cerrar pendientes clave B' },
    },
    finanzas: { totalDeuda: 80, totalGanancia: 500, totalPagado: 70, llegadoEnElMes: 200 },
    ingresos: [{ id: 'ing1', anio: '2026', mes: 11, fecha: '2026-12-22', concepto: 'Consultoría', monto: 200, tipo: 'Ingreso' as const }],
  };

  const inspection = buildConflictInspection(snapA, snapB);
  assert.equal(inspection.counts.agendaTotal, 3);
  assert.equal(inspection.counts.agendaDiff, 3);

  const row8 = inspection.scheduleRows.find((r) => r.hora === 8)!;
  assert.equal(row8.status, 'modified');
  assert.equal(row8.a?.minuteRanges.length, 1);
  assert.equal(row8.a?.recordatorioSemanal, true);
  assert.equal(row8.b?.minuteRanges.length, 0);

  const row10 = inspection.scheduleRows.find((r) => r.hora === 10)!;
  assert.equal(row10.status, 'only_a');

  const row14 = inspection.scheduleRows.find((r) => r.hora === 14)!;
  assert.equal(row14.status, 'only_b');

  assert.equal(inspection.counts.tasksTotal, 3);
  assert.equal(inspection.counts.tasksDiff, 2); // t1 same, t2 only_a, t3 only_b

  assert.equal(inspection.counts.diaryTotal, 1);
  assert.equal(inspection.counts.diaryDiff, 1);
  assert.equal(inspection.diaryRows[0].a?.texto, longDiaryText);
  assert.ok(inspection.diaryRows[0].a?.texto.endsWith('FIN_EXACTO'));

  assert.equal(inspection.counts.clustersTotal, 1);
  assert.equal(inspection.counts.clustersDiff, 0);
  assert.equal(inspection.finances.changed, true);
  assert.equal(inspection.counts.strategyDiff, 2); // 1 enfoque diff + finances changed
});

test('listUserCalendarsWithFallback falls back to primary on 403 or empty list but throws on 401', async () => {
  const {
    GoogleCalendarApiError,
    PRIMARY_FALLBACK_CALENDAR,
    listUserCalendarsWithFallback,
  } = await import('./googleCalendar');

  const originalFetch = globalThis.fetch;
  try {
    // Case 1: 403 insufficientPermissions on calendarList -> clean fallback to primary
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          error: {
            code: 403,
            message: 'Request had insufficient authentication scopes.',
            errors: [{ reason: 'insufficientPermissions', message: 'Insufficient Permission' }],
          },
        }),
        { status: 403, headers: { 'Content-Type': 'application/json' } }
      )) as typeof fetch;

    const res403 = await listUserCalendarsWithFallback('test-token');
    assert.equal(res403.usedPrimaryFallback, true);
    assert.equal(res403.calendars.length, 1);
    assert.equal(res403.calendars[0].id, PRIMARY_FALLBACK_CALENDAR.id);

    // Case 2: 200 with empty items -> fallback to primary
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ items: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch;

    const resEmpty = await listUserCalendarsWithFallback('test-token');
    assert.equal(resEmpty.usedPrimaryFallback, true);
    assert.equal(resEmpty.calendars[0].id, 'primary');

    // Case 3: 401 unauthorized -> must still throw auth error so user reconnects
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({ error: { code: 401, message: 'Invalid Credentials' } }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      )) as typeof fetch;

    await assert.rejects(
      () => listUserCalendarsWithFallback('expired-token'),
      (err: unknown) => err instanceof GoogleCalendarApiError && err.isAuthError === true
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('executeCalendarPushPlan + verifyUploadedCalendarEvents validates v3 payloads, tracks uploadedItems, and verifies readback', async () => {
  const {
    executeCalendarPushPlan,
    updateCalendarEvent,
    verifyUploadedCalendarEvents,
  } = await import('./googleCalendar');

  const originalFetch = globalThis.fetch;
  const persistedRemoteEvents = new Map<string, Record<string, unknown>>();
  let patchedEndGreaterThanStart = false;

  try {
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method || 'GET').toUpperCase();

      // POST create event
      if (method === 'POST' && url.includes('/calendars/primary/events')) {
        const body = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
        const startObj = body.start as { dateTime?: string; timeZone?: string };
        const endObj = body.end as { dateTime?: string; timeZone?: string };
        assert.ok(startObj?.dateTime && endObj?.dateTime);
        assert.ok(Date.parse(endObj.dateTime) > Date.parse(startObj.dateTime));
        const ev = {
          id: 'gcal_created_900',
          summary: body.summary,
          description: body.description,
          status: 'confirmed',
          htmlLink: 'https://www.google.com/calendar/event?eid=gcal_created_900',
          start: body.start,
          end: body.end,
          extendedProperties: body.extendedProperties,
        };
        persistedRemoteEvents.set(ev.id, ev);
        return new Response(JSON.stringify(ev), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      // PATCH update event
      if (method === 'PATCH' && url.includes('/calendars/primary/events/')) {
        const eventId = decodeURIComponent(url.split('/events/')[1].split('?')[0]);
        const body = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
        const startObj = body.start as { dateTime?: string } | undefined;
        const endObj = body.end as { dateTime?: string } | undefined;
        if (startObj?.dateTime && endObj?.dateTime) {
          patchedEndGreaterThanStart = Date.parse(endObj.dateTime) > Date.parse(startObj.dateTime);
        }
        const ev = {
          id: eventId,
          summary: body.summary,
          description: body.description,
          status: 'confirmed',
          htmlLink: `https://www.google.com/calendar/event?eid=${eventId}`,
          start: body.start,
          end: body.end,
          extendedProperties: body.extendedProperties,
        };
        persistedRemoteEvents.set(eventId, ev);
        return new Response(JSON.stringify(ev), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      // GET list events for readback verification
      if (method === 'GET' && url.includes('/calendars/primary/events')) {
        return new Response(
          JSON.stringify({ items: Array.from(persistedRemoteEvents.values()) }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return new Response(JSON.stringify({ error: { message: `Unhandled ${method} ${url}` } }), {
        status: 500,
      });
    }) as typeof fetch;

    // 1. Direct updateCalendarEvent guard against invalid endDateTime <= startDateTime
    await updateCalendarEvent('test-token', 'primary', 'gcal_existing_800', {
      summary: 'Bloque 8am actualizado',
      startDateTime: '2026-12-22T08:00:00-05:00',
      endDateTime: '2026-12-22T08:00:00-05:00', // equal to start -> must auto-adjust to +30 min
    });
    assert.equal(patchedEndGreaterThanStart, true);

    // 2. Full push plan (1 create + 1 update)
    const schedules: SchedulesByDate = {
      '2026-12-22': {
        8: {
          ...crearCeldaHoraDefault(),
          categoria: '⚡ Productividad',
          actividad: 'Revisión estratégica',
          gcalEventId: 'gcal_existing_800',
        },
        9: {
          ...crearCeldaHoraDefault(),
          categoria: '💼 Prácticas',
          actividad: 'Sesión técnica',
        },
      },
    };

    const pushRes = await executeCalendarPushPlan({
      accessToken: 'test-token',
      calendarId: 'primary',
      schedulesByDate: schedules,
      plan: {
        items: [
          {
            slotKey: '2026-12-22|8',
            isoDate: '2026-12-22',
            dia: 'Martes',
            hora: 8,
            action: 'update',
            existingEventId: 'gcal_existing_800',
            draft: {
              summary: 'Revisión estratégica',
              description: 'Notas detalladas de las 8am',
              startDateTime: '2026-12-22T08:00:00-05:00',
              endDateTime: '2026-12-22T09:00:00-05:00',
              sopSlotKey: '2026-12-22|8',
            },
            isSpecialist: false,
            minuteRangeCount: 0,
            subBlockCount: 0,
            detailCount: 2,
            categoria: '⚡ Productividad',
            estado: 'Pendiente',
            prioridad: 'Alta',
            tipoNota: null,
            categoriaRecordatorio: '',
          },
          {
            slotKey: '2026-12-22|9',
            isoDate: '2026-12-22',
            dia: 'Martes',
            hora: 9,
            action: 'create',
            draft: {
              summary: 'Sesión técnica',
              description: 'Detalles de las 9am',
              startDateTime: '2026-12-22T09:00:00-05:00',
              endDateTime: '2026-12-22T10:00:00-05:00',
              sopSlotKey: '2026-12-22|9',
            },
            isSpecialist: false,
            minuteRangeCount: 0,
            subBlockCount: 0,
            detailCount: 1,
            categoria: '💼 Prácticas',
            estado: 'Pendiente',
            prioridad: 'Media',
            tipoNota: null,
            categoriaRecordatorio: '',
          },
        ],
        skippedProtectedCount: 0,
        unchangedCount: 0,
        totalMinuteRanges: 0,
        validation: { valid: true, totalTokensInWindow: 0, warnings: [] },
      },
    });

    assert.equal(pushRes.createdCount, 1);
    assert.equal(pushRes.updatedCount, 1);
    assert.equal(pushRes.failedItems.length, 0);
    assert.equal(pushRes.uploadedItems.length, 2);
    assert.equal(pushRes.uploadedItems[0].eventId, 'gcal_existing_800');
    assert.equal(pushRes.uploadedItems[1].eventId, 'gcal_created_900');

    // 3. Verify readback confirms 2/2 events
    const verifiedAll = await verifyUploadedCalendarEvents({
      accessToken: 'test-token',
      calendarId: 'primary',
      timeMinIso: '2026-12-21T00:00:00-05:00',
      timeMaxIso: '2026-12-28T00:00:00-05:00',
      expectedEventIds: pushRes.uploadedItems.map((u) => u.eventId),
    });
    assert.equal(verifiedAll.allVerified, true);
    assert.equal(verifiedAll.verifiedCount, 2);
    assert.equal(verifiedAll.missingIds.length, 0);
    assert.equal(
      verifiedAll.verifiedById['gcal_created_900']?.htmlLink,
      'https://www.google.com/calendar/event?eid=gcal_created_900'
    );

    // 4. Verify readback catches missing or cancelled events
    persistedRemoteEvents.set('gcal_created_900', {
      ...persistedRemoteEvents.get('gcal_created_900'),
      status: 'cancelled',
    });
    const verifiedPartial = await verifyUploadedCalendarEvents({
      accessToken: 'test-token',
      calendarId: 'primary',
      timeMinIso: '2026-12-21T00:00:00-05:00',
      timeMaxIso: '2026-12-28T00:00:00-05:00',
      expectedEventIds: ['gcal_existing_800', 'gcal_created_900', 'never_created_id'],
    });
    assert.equal(verifiedPartial.allVerified, false);
    assert.equal(verifiedPartial.verifiedCount, 1);
    assert.deepEqual(verifiedPartial.missingIds, ['gcal_created_900', 'never_created_id']);
  } finally {
    globalThis.fetch = originalFetch;
  }
});







