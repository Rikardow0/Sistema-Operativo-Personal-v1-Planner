import { DIAS, HORAS } from '../constants/catalogs';
import type {
  CeldaHora,
  DiaNombre,
  FechaDiaInfo,
  Prioridad,
  SchedulesByDate,
} from '../types/sop';
import { compactarDia, crearCeldaHoraDefault } from './dates';

export interface SopTemplateHourRule {
  hora: number;
  categoria: string;
  actividad: string;
  prioridad: Prioridad;
  incluirDomingo: boolean;
}

export type SopWeeklyTemplate = Record<DiaNombre, SopTemplateHourRule[]>;

export interface WeekTargetSpec {
  year: number;
  monthIdx: number; // 0..11
  weekNum: number; // 1..5
}

const STORAGE_KEY_PREFIX_V1 = 'sop_custom_template_v1_';
const STORAGE_KEY_PREFIX_V2 = 'sop_weekly_template_v2_';

export function getDefaultSopTemplateRules(): SopTemplateHourRule[] {
  return HORAS.map((h) => {
    let categoria = 'Sin Asignar';
    let actividad = '';
    let prioridad: Prioridad = 'Media';
    let incluirDomingo = true;

    if (h >= 22 || h <= 3) {
      categoria = '💤 Sueño Real';
      actividad = 'Sueño Real Profundo';
      prioridad = 'Alta';
      incluirDomingo = true;
    } else if (h >= 4 && h <= 5) {
      categoria = '🌅 Costumbre Holística';
      actividad = 'Hidratación y rutina';
      prioridad = 'Alta';
      incluirDomingo = true;
    } else if (h >= 6 && h <= 11) {
      categoria = '⚡ Productividad';
      actividad = 'Trabajo Profundo';
      prioridad = 'Alta';
      incluirDomingo = false;
    } else if (h >= 12 && h <= 15) {
      categoria = '💼 Prácticas';
      actividad = 'Bloque Operativo Tarde';
      prioridad = 'Media';
      incluirDomingo = false;
    } else if (h === 16) {
      categoria = '🏃 Rutina Física';
      actividad = 'Entrenamiento';
      prioridad = 'Media';
      incluirDomingo = true;
    } else if (h >= 17 && h <= 19) {
      categoria = '📖 Costumbre de Erudición';
      actividad = 'Formación';
      prioridad = 'Alta';
      incluirDomingo = true;
    }

    return {
      hora: h,
      categoria,
      actividad,
      prioridad,
      incluirDomingo,
    };
  });
}

export function migrateLegacyRulesToWeeklyTemplate(
  rules: SopTemplateHourRule[]
): SopWeeklyTemplate {
  const normalized = normalizeDayRules(rules);
  const weekly = {} as SopWeeklyTemplate;
  for (const dia of DIAS) {
    weekly[dia] = normalized.map((r) => {
      if (dia === 'Domingo' && !r.incluirDomingo) {
        return {
          hora: r.hora,
          categoria: 'Sin Asignar',
          actividad: '',
          prioridad: 'Media',
          incluirDomingo: false,
        };
      }
      return { ...r };
    });
  }
  return weekly;
}

export function getDefaultSopWeeklyTemplate(): SopWeeklyTemplate {
  return migrateLegacyRulesToWeeklyTemplate(getDefaultSopTemplateRules());
}

export function cloneWeeklyTemplate(template: SopWeeklyTemplate): SopWeeklyTemplate {
  const copy = {} as SopWeeklyTemplate;
  for (const dia of DIAS) {
    copy[dia] = (template[dia] || []).map((r) => ({ ...r }));
  }
  return copy;
}

function normalizeDayRules(rawList: unknown, fallback?: SopTemplateHourRule[]): SopTemplateHourRule[] {
  const defaults = fallback || getDefaultSopTemplateRules();
  if (!Array.isArray(rawList)) return defaults.map((r) => ({ ...r }));
  return HORAS.map((h) => {
    const found = rawList.find((x) => x && typeof x === 'object' && Number((x as SopTemplateHourRule).hora) === h) as
      | Partial<SopTemplateHourRule>
      | undefined;
    if (!found) {
      return {
        hora: h,
        categoria: 'Sin Asignar',
        actividad: '',
        prioridad: 'Media',
        incluirDomingo: true,
      };
    }
    return {
      hora: h,
      categoria:
        typeof found.categoria === 'string' && found.categoria.trim()
          ? found.categoria
          : 'Sin Asignar',
      actividad: typeof found.actividad === 'string' ? found.actividad.slice(0, 120) : '',
      prioridad: found.prioridad === 'Alta' || found.prioridad === 'Baja' ? found.prioridad : 'Media',
      incluirDomingo: typeof found.incluirDomingo === 'boolean' ? found.incluirDomingo : true,
    };
  });
}

export function loadSopTemplateRules(uid: string | null): SopTemplateHourRule[] {
  const defaults = getDefaultSopTemplateRules();
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(`${STORAGE_KEY_PREFIX_V1}${uid || 'local'}`);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length !== 24) return defaults;
    return normalizeDayRules(parsed, defaults);
  } catch {
    return defaults;
  }
}

export function saveSopTemplateRules(uid: string | null, rules: SopTemplateHourRule[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${STORAGE_KEY_PREFIX_V1}${uid || 'local'}`, JSON.stringify(rules));
  } catch {
    // ignore storage quota errors
  }
}

export function loadSopWeeklyTemplate(uid: string | null): SopWeeklyTemplate {
  const defaults = getDefaultSopWeeklyTemplate();
  if (typeof window === 'undefined') return defaults;
  try {
    const rawV2 = window.localStorage.getItem(`${STORAGE_KEY_PREFIX_V2}${uid || 'local'}`);
    if (rawV2) {
      const parsed = JSON.parse(rawV2) as Partial<Record<DiaNombre, unknown>>;
      if (parsed && typeof parsed === 'object') {
        const weekly = {} as SopWeeklyTemplate;
        for (const dia of DIAS) {
          weekly[dia] = normalizeDayRules(parsed[dia], defaults[dia]);
        }
        return weekly;
      }
    }
    // Fallback: migrate legacy 1-day template if present
    const rawV1 = window.localStorage.getItem(`${STORAGE_KEY_PREFIX_V1}${uid || 'local'}`);
    if (rawV1) {
      const parsedV1 = JSON.parse(rawV1);
      if (Array.isArray(parsedV1) && parsedV1.length === 24) {
        return migrateLegacyRulesToWeeklyTemplate(normalizeDayRules(parsedV1));
      }
    }
    return defaults;
  } catch {
    return defaults;
  }
}

export function saveSopWeeklyTemplate(uid: string | null, template: SopWeeklyTemplate): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${STORAGE_KEY_PREFIX_V2}${uid || 'local'}`, JSON.stringify(template));
  } catch {
    // ignore storage quota errors
  }
}

export function buildDayFromSopTemplate(
  diaNombre: DiaNombre,
  rules: SopTemplateHourRule[]
): Record<number, CeldaHora> {
  const day: Record<number, CeldaHora> = {};
  for (const rule of rules) {
    if (!rule || rule.categoria === 'Sin Asignar') continue;
    if (diaNombre === 'Domingo' && !rule.incluirDomingo) continue;
    day[rule.hora] = {
      ...crearCeldaHoraDefault(),
      categoria: rule.categoria,
      actividad: rule.actividad || '',
      prioridad: rule.prioridad,
      tipoAsignacion: 'Fija',
    };
  }
  return day;
}

export function buildDayFromWeeklyTemplate(
  diaNombre: DiaNombre,
  weeklyTemplate: SopWeeklyTemplate
): Record<number, CeldaHora> {
  const rules = weeklyTemplate[diaNombre] || [];
  const day: Record<number, CeldaHora> = {};
  for (const rule of rules) {
    if (!rule || rule.categoria === 'Sin Asignar') continue;
    day[rule.hora] = {
      ...crearCeldaHoraDefault(),
      categoria: rule.categoria,
      actividad: rule.actividad || '',
      prioridad: rule.prioridad,
      tipoAsignacion: 'Fija',
    };
  }
  return day;
}

export function extractWeeklyTemplateFromSchedule(
  fechasSemana: Record<DiaNombre, FechaDiaInfo>,
  schedulesByDate: SchedulesByDate
): SopWeeklyTemplate {
  const weekly = {} as SopWeeklyTemplate;
  for (const dia of DIAS) {
    const iso = fechasSemana[dia].isoDate;
    const dayData = schedulesByDate[iso] || {};
    weekly[dia] = HORAS.map((h) => {
      const cell = dayData[h];
      if (!cell || !cell.categoria || cell.categoria === 'Sin Asignar') {
        return {
          hora: h,
          categoria: 'Sin Asignar',
          actividad: '',
          prioridad: 'Media',
          incluirDomingo: dia === 'Domingo',
        };
      }
      return {
        hora: h,
        categoria: cell.categoria,
        actividad: (cell.actividad || '').slice(0, 120),
        prioridad: cell.prioridad === 'Alta' || cell.prioridad === 'Baja' ? cell.prioridad : 'Media',
        incluirDomingo: true,
      };
    });
  }
  return weekly;
}

export function countAssignedHoursInFechas(
  fechasSemana: Record<DiaNombre, FechaDiaInfo>,
  schedulesByDate: SchedulesByDate
): number {
  let count = 0;
  for (const dia of DIAS) {
    const dayData = schedulesByDate[fechasSemana[dia].isoDate];
    if (!dayData) continue;
    for (const h of HORAS) {
      const cell = dayData[h];
      if (cell && cell.categoria && cell.categoria !== 'Sin Asignar') {
        count++;
      }
    }
  }
  return count;
}

export function countAssignedHoursInWeeklyTemplate(template: SopWeeklyTemplate): number {
  let count = 0;
  for (const dia of DIAS) {
    for (const rule of template[dia] || []) {
      if (rule && rule.categoria && rule.categoria !== 'Sin Asignar') count++;
    }
  }
  return count;
}

export function applyWeeklyTemplateToFechas(
  schedulesByDate: SchedulesByDate,
  targetFechas: Record<DiaNombre, FechaDiaInfo>,
  weeklyTemplate: SopWeeklyTemplate,
  opts?: { onlyEmpty?: boolean }
): { nextSchedules: SchedulesByDate; appliedCells: number } {
  const onlyEmpty = Boolean(opts?.onlyEmpty);
  const next: SchedulesByDate = { ...schedulesByDate };
  let appliedCells = 0;

  for (const dia of DIAS) {
    const iso = targetFechas[dia].isoDate;
    const tplDay = buildDayFromWeeklyTemplate(dia, weeklyTemplate);
    if (!onlyEmpty) {
      const comp = compactarDia(tplDay);
      if (comp) {
        next[iso] = comp;
        appliedCells += Object.keys(comp).length;
      } else {
        delete next[iso];
      }
    } else {
      const mergedDay: Record<number, CeldaHora> = { ...(next[iso] || {}) };
      for (const h of HORAS) {
        const cur = mergedDay[h];
        const occupied = Boolean(cur && cur.categoria && cur.categoria !== 'Sin Asignar');
        if (!occupied && tplDay[h]) {
          mergedDay[h] = tplDay[h];
          appliedCells++;
        }
      }
      const comp = compactarDia(mergedDay);
      if (comp) next[iso] = comp;
      else delete next[iso];
    }
  }

  return { nextSchedules: next, appliedCells };
}

export function getNextWeekTarget(year: number, monthIdx: number, weekNum: number): WeekTargetSpec {
  if (weekNum < 5) {
    return { year, monthIdx, weekNum: weekNum + 1 };
  }
  if (monthIdx < 11) {
    return { year, monthIdx: monthIdx + 1, weekNum: 1 };
  }
  return { year: year + 1, monthIdx: 0, weekNum: 1 };
}
