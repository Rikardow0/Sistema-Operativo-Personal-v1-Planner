import { HORAS } from '../constants/catalogs';
import type { CeldaHora, DiaNombre, Prioridad } from '../types/sop';
import { crearCeldaHoraDefault } from './dates';

export interface SopTemplateHourRule {
  hora: number;
  categoria: string;
  actividad: string;
  prioridad: Prioridad;
  incluirDomingo: boolean;
}

const STORAGE_KEY_PREFIX = 'sop_custom_template_v1_';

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

export function loadSopTemplateRules(uid: string | null): SopTemplateHourRule[] {
  const defaults = getDefaultSopTemplateRules();
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(`${STORAGE_KEY_PREFIX}${uid || 'local'}`);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length !== 24) return defaults;
    return HORAS.map((h) => {
      const found = parsed.find((x) => x && Number(x.hora) === h);
      if (!found || typeof found !== 'object') return defaults[h];
      return {
        hora: h,
        categoria: typeof found.categoria === 'string' && found.categoria.trim() ? found.categoria : 'Sin Asignar',
        actividad: typeof found.actividad === 'string' ? found.actividad.slice(0, 120) : '',
        prioridad: found.prioridad === 'Alta' || found.prioridad === 'Baja' ? found.prioridad : 'Media',
        incluirDomingo: typeof found.incluirDomingo === 'boolean' ? found.incluirDomingo : true,
      };
    });
  } catch {
    return defaults;
  }
}

export function saveSopTemplateRules(uid: string | null, rules: SopTemplateHourRule[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${STORAGE_KEY_PREFIX}${uid || 'local'}`, JSON.stringify(rules));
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
