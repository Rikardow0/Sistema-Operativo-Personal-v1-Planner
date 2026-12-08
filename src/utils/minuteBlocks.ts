import type { Categoria, CeldaMinuto, SubBloqueMinuto } from '../types/sop';

export const MAX_MINUTE_COLORS = 4;

export interface NormalizedMinuteRange {
  desde: number;
  hasta: number;
}

export interface MinuteTileVisual {
  colors: string[];
  background: string;
  blocks: SubBloqueMinuto[];
  count: number;
  isAtCapacity: boolean;
  tooltip: string;
}

export function normalizeMinuteRange(desde: number, hasta: number): NormalizedMinuteRange {
  const a = Math.max(0, Math.min(59, Math.trunc(Number(desde) || 0)));
  const b = Math.max(0, Math.min(59, Math.trunc(Number(hasta) || 0)));
  return a <= b ? { desde: a, hasta: b } : { desde: b, hasta: a };
}

export function getSubBlocksForMinute(
  subBloques: SubBloqueMinuto[] | undefined,
  minute: number
): SubBloqueMinuto[] {
  if (!Array.isArray(subBloques) || subBloques.length === 0) return [];
  return subBloques.filter((sb) => {
    const { desde, hasta } = normalizeMinuteRange(sb.desde, sb.hasta);
    return minute >= desde && minute <= hasta;
  });
}

export function findMinutesAtCapacity(
  subBloques: SubBloqueMinuto[] | undefined,
  desde: number,
  hasta: number,
  maxColors: number = MAX_MINUTE_COLORS
): number[] {
  const range = normalizeMinuteRange(desde, hasta);
  const full: number[] = [];
  for (let m = range.desde; m <= range.hasta; m++) {
    if (getSubBlocksForMinute(subBloques, m).length >= maxColors) {
      full.push(m);
    }
  }
  return full;
}

export function formatMinuteList(minutes: number[], maxPreview = 6): string {
  if (minutes.length === 0) return '';
  const preview = minutes
    .slice(0, maxPreview)
    .map((m) => `:${String(m).padStart(2, '0')}`)
    .join(', ');
  return minutes.length > maxPreview ? `${preview} y ${minutes.length - maxPreview} más` : preview;
}

export function buildMultiColorBackground(colors: string[]): string {
  const capped = colors.slice(0, MAX_MINUTE_COLORS);
  if (capped.length === 0) return '#e2e8f0';
  if (capped.length === 1) return capped[0];

  const step = 100 / capped.length;
  const stops = capped.map((color, idx) => {
    const start = Number((idx * step).toFixed(3));
    const end = idx === capped.length - 1 ? 100 : Number(((idx + 1) * step).toFixed(3));
    return `${color} ${start}%, ${color} ${end}%`;
  });
  return `linear-gradient(90deg, ${stops.join(', ')})`;
}

export function resolveCategoryColor(
  categoria: string,
  categorias: Record<string, Categoria>
): string {
  if (!categoria || categoria === 'Sin Asignar') return '#94a3b8';
  return categorias[categoria]?.color || '#64748b';
}

export function resolveMinuteTileVisual(params: {
  minute: number;
  subBloques: SubBloqueMinuto[] | undefined;
  fallbackCell: CeldaMinuto;
  categorias: Record<string, Categoria>;
  maxColors?: number;
}): MinuteTileVisual {
  const { minute, subBloques, fallbackCell, categorias, maxColors = MAX_MINUTE_COLORS } = params;
  const covering = getSubBlocksForMinute(subBloques, minute);
  const cappedBlocks = covering.slice(0, maxColors);

  let colors: string[] = [];
  if (cappedBlocks.length > 0) {
    colors = cappedBlocks.map((sb) => resolveCategoryColor(sb.categoria, categorias));
  } else if (fallbackCell.categoria && fallbackCell.categoria !== 'Sin Asignar') {
    colors = [resolveCategoryColor(fallbackCell.categoria, categorias)];
  }

  const count = covering.length > 0 ? covering.length : colors.length;
  const labels =
    cappedBlocks.length > 0
      ? cappedBlocks.map((sb) => sb.titulo?.trim() || sb.categoria)
      : fallbackCell.categoria !== 'Sin Asignar'
        ? [fallbackCell.actividad?.trim() || fallbackCell.categoria]
        : ['Sin Asignar'];

  const minuteLabel = `:${String(minute).padStart(2, '0')}`;
  const tooltip =
    count > 0
      ? `Minuto ${minuteLabel} (${Math.min(count, maxColors)}/${maxColors}): ${labels.join(' · ')}`
      : `Minuto ${minuteLabel}: Sin Asignar`;

  return {
    colors,
    background: buildMultiColorBackground(colors),
    blocks: cappedBlocks,
    count,
    isAtCapacity: covering.length >= maxColors,
    tooltip,
  };
}

export function rebuildHourMinutesAfterRemoval(params: {
  existingMinutes: Record<number, CeldaMinuto> | undefined;
  remainingSubBloques: SubBloqueMinuto[];
  removedBlock: SubBloqueMinuto;
  fallbackActivity?: string;
}): Record<number, CeldaMinuto> {
  const { existingMinutes, remainingSubBloques, removedBlock, fallbackActivity = 'Sub-bloque' } =
    params;
  const next: Record<number, CeldaMinuto> = { ...(existingMinutes || {}) };
  const range = normalizeMinuteRange(removedBlock.desde, removedBlock.hasta);

  for (let m = range.desde; m <= range.hasta; m++) {
    const surviving = getSubBlocksForMinute(remainingSubBloques, m);
    if (surviving.length > 0) {
      const top = surviving[surviving.length - 1];
      next[m] = {
        minute: m,
        categoria: top.categoria,
        actividad: top.titulo || fallbackActivity,
        descripcion: next[m]?.descripcion || '',
        estado: next[m]?.estado || 'Pendiente',
      };
    } else {
      delete next[m];
    }
  }
  return next;
}
