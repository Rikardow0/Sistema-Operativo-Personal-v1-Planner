import { DIAS, HORAS } from '../constants/catalogs';
import type {
  CeldaHora,
  DiaNombre,
  FechaDiaInfo,
  Prioridad,
  SchedulesByDate,
  TipoBloqueNota,
} from '../types/sop';
import { compactarDia, crearCeldaHoraDefault, formatIsoDate, parseIsoDate } from './dates';

export type AutoFillMatchDimension = 'hora' | 'dia' | 'accion' | 'hueco';

export interface AutoFillTemplatePatch {
  categoria: string;
  actividad: string;
  descripcion: string;
  prioridad: Prioridad;
  costumbresActivas: string[];
  tipoNota?: TipoBloqueNota | null;
  categoriaRecordatorio?: string;
}

export interface CellAutoFillSuggestion {
  id: string;
  dimension: AutoFillMatchDimension;
  badgeLabel: string;
  reason: string;
  score: number;
  patch: AutoFillTemplatePatch;
}

export interface AutoFillTargetSlot {
  isoDate: string;
  hora: number;
  diaLabel?: string;
}

export interface BatchAutoFillProposal {
  id: string;
  dimension: AutoFillMatchDimension;
  title: string;
  subtitle: string;
  mode: 'fill_empty' | 'sync_shared_action';
  targets: AutoFillTargetSlot[];
  patch: AutoFillTemplatePatch;
}

function normalizeActionKey(text: string | undefined | null): string {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

function isAssignedCell(cell: CeldaHora | undefined | null): cell is CeldaHora {
  if (!cell) return false;
  return Boolean(
    (cell.categoria && cell.categoria !== 'Sin Asignar') ||
      (cell.actividad && cell.actividad.trim() !== '')
  );
}

function extractPatchFromCell(cell: CeldaHora): AutoFillTemplatePatch {
  return {
    categoria: cell.categoria || 'Sin Asignar',
    actividad: (cell.actividad || '').trim(),
    descripcion: (cell.descripcion || '').trim(),
    prioridad: cell.prioridad || 'Media',
    costumbresActivas: Array.isArray(cell.costumbresActivas) ? [...cell.costumbresActivas] : [],
    tipoNota: cell.tipoNota ?? null,
    categoriaRecordatorio: cell.categoriaRecordatorio || '',
  };
}

function signatureOfPatch(p: AutoFillTemplatePatch): string {
  return `${p.categoria}::${normalizeActionKey(p.actividad)}`;
}

/**
 * Sugiere con qué rellenar la celda actual `(targetIsoDate, targetDia, targetHora)`
 * buscando patrones en bloques que comparten la misma hora, el mismo día/día de semana o la misma acción.
 */
export function computeCellAutoFillSuggestions(params: {
  schedulesByDate: SchedulesByDate;
  fechasSemanaActiva: Record<DiaNombre, FechaDiaInfo>;
  targetIsoDate: string;
  targetDia: DiaNombre;
  targetHora: number;
  draftActividad?: string;
  draftCategoria?: string;
  maxResults?: number;
}): CellAutoFillSuggestion[] {
  const {
    schedulesByDate,
    fechasSemanaActiva,
    targetIsoDate,
    targetDia,
    targetHora,
    draftActividad = '',
    draftCategoria = '',
    maxResults = 5,
  } = params;

  const currentCell = schedulesByDate[targetIsoDate]?.[targetHora];
  const currentSig = isAssignedCell(currentCell)
    ? `${currentCell.categoria}::${normalizeActionKey(currentCell.actividad)}`
    : '';

  const draftNorm = normalizeActionKey(draftActividad);
  const bySig = new Map<
    string,
    {
      patch: AutoFillTemplatePatch;
      dimension: AutoFillMatchDimension;
      badgeLabel: string;
      reasons: string[];
      score: number;
    }
  >();

  const registerCandidate = (
    cell: CeldaHora,
    dimension: AutoFillMatchDimension,
    badgeLabel: string,
    reason: string,
    weight: number
  ) => {
    const patch = extractPatchFromCell(cell);
    if (!patch.actividad && patch.categoria === 'Sin Asignar') return;
    const sig = signatureOfPatch(patch);
    // Si ya es exactamente idéntico en actividad, categoría, descripción y hábitos a la celda actual, omitir
    if (
      sig === currentSig &&
      currentCell &&
      (currentCell.descripcion || '').trim() === patch.descripcion &&
      (currentCell.costumbresActivas || []).length >= patch.costumbresActivas.length
    ) {
      return;
    }

    const existing = bySig.get(sig);
    if (!existing) {
      bySig.set(sig, {
        patch,
        dimension,
        badgeLabel,
        reasons: [reason],
        score: weight,
      });
    } else {
      existing.score += weight;
      if (!existing.reasons.includes(reason) && existing.reasons.length < 3) {
        existing.reasons.push(reason);
      }
      // Enriquecer con descripción o hábitos si este bloque tiene más detalle
      if (!existing.patch.descripcion && patch.descripcion) {
        existing.patch.descripcion = patch.descripcion;
      }
      if (patch.costumbresActivas.length > existing.patch.costumbresActivas.length) {
        existing.patch.costumbresActivas = [...patch.costumbresActivas];
      }
    }
  };

  // 1. Misma HORA en otros días de la semana activa
  for (const dia of DIAS) {
    const iso = fechasSemanaActiva[dia]?.isoDate;
    if (!iso || iso === targetIsoDate) continue;
    const cell = schedulesByDate[iso]?.[targetHora];
    if (isAssignedCell(cell)) {
      registerCandidate(
        cell,
        'hora',
        `Misma hora (${String(targetHora).padStart(2, '0')}:00)`,
        `${dia.slice(0, 3)} ${String(targetHora).padStart(2, '0')}:00`,
        30
      );
    }
  }

  // 2. Mismo DÍA DE SEMANA en las 3 semanas anteriores (ej. Lunes pasados a esta misma hora)
  const baseDt = parseIsoDate(targetIsoDate);
  for (let w = 1; w <= 3; w++) {
    const prevDt = new Date(baseDt.getFullYear(), baseDt.getMonth(), baseDt.getDate() - w * 7);
    const prevIso = formatIsoDate(prevDt);
    const prevCell = schedulesByDate[prevIso]?.[targetHora];
    if (isAssignedCell(prevCell)) {
      registerCandidate(
        prevCell,
        'dia',
        `Mismo día (${targetDia})`,
        `${targetDia} hace ${w} sem`,
        24 - w * 3
      );
    }
  }

  // 3. Mismo DÍA en horas contiguas (extensión natural de bloque)
  for (const adjH of [targetHora - 1, targetHora + 1]) {
    if (adjH < 0 || adjH > 23) continue;
    const adjCell = schedulesByDate[targetIsoDate]?.[adjH];
    if (isAssignedCell(adjCell)) {
      registerCandidate(
        adjCell,
        'dia',
        'Hora contigua hoy',
        `Hoy ${String(adjH).padStart(2, '0')}:00`,
        18
      );
    }
  }

  // 4. Misma ACCIÓN o CATEGORÍA en fechas recientes del historial (autocompletado inteligente)
  const allIsos = Object.keys(schedulesByDate).sort().slice(-28);
  for (const iso of allIsos) {
    const dayMap = schedulesByDate[iso];
    if (!dayMap) continue;
    for (const hStr of Object.keys(dayMap)) {
      const h = Number(hStr);
      if (iso === targetIsoDate && h === targetHora) continue;
      const cell = dayMap[h];
      if (!isAssignedCell(cell)) continue;

      const actNorm = normalizeActionKey(cell.actividad);
      if (draftNorm.length >= 2 && actNorm && actNorm.includes(draftNorm)) {
        registerCandidate(
          cell,
          'accion',
          'Comparte acción',
          `Coincide con "${cell.actividad.trim().slice(0, 28)}"`,
          38
        );
      } else if (
        draftNorm.length === 0 &&
        draftCategoria &&
        draftCategoria !== 'Sin Asignar' &&
        cell.categoria === draftCategoria &&
        actNorm
      ) {
        registerCandidate(
          cell,
          'accion',
          `Frecuente en ${draftCategoria}`,
          `${iso} · ${String(h).padStart(2, '0')}:00`,
          10
        );
      }
    }
  }

  return Array.from(bySig.entries())
    .sort((a, b) => b[1].score - a[1].score)
    .slice(0, maxResults)
    .map(([sig, entry], idx) => ({
      id: `sug_${idx}_${sig}`,
      dimension: entry.dimension,
      badgeLabel: entry.badgeLabel,
      reason: entry.reasons.join(' · '),
      score: entry.score,
      patch: entry.patch,
    }));
}

/**
 * Cuando la celda actual YA tiene contenido, calcula propuestas de rellenado automático
 * hacia otros bloques que comparten su misma hora, día o acción.
 */
export function computeRelatedBlocksToAutoFill(params: {
  schedulesByDate: SchedulesByDate;
  fechasSemanaActiva: Record<DiaNombre, FechaDiaInfo>;
  sourceIsoDate: string;
  sourceDia: DiaNombre;
  sourceHora: number;
  cell: CeldaHora;
}): BatchAutoFillProposal[] {
  const { schedulesByDate, fechasSemanaActiva, sourceIsoDate, sourceDia, sourceHora, cell } = params;
  if (!isAssignedCell(cell)) return [];

  const patch = extractPatchFromCell(cell);
  const proposals: BatchAutoFillProposal[] = [];
  const hh = `${String(sourceHora).padStart(2, '0')}:00`;
  const labelAct = patch.actividad || patch.categoria;

  // A. Rellenar la misma hora en los días libres de la semana activa (Lunes–Viernes o toda la semana)
  const freeSameHourWeek: AutoFillTargetSlot[] = [];
  for (const dia of DIAS) {
    const iso = fechasSemanaActiva[dia]?.isoDate;
    if (!iso || iso === sourceIsoDate) continue;
    if (!isAssignedCell(schedulesByDate[iso]?.[sourceHora])) {
      freeSameHourWeek.push({ isoDate: iso, hora: sourceHora, diaLabel: dia.slice(0, 3) });
    }
  }
  if (freeSameHourWeek.length > 0) {
    const daysTxt = freeSameHourWeek.map((t) => t.diaLabel).join(', ');
    proposals.push({
      id: `prop_same_hour_${sourceIsoDate}_${sourceHora}`,
      dimension: 'hora',
      title: `Rellenar ${hh} en ${freeSameHourWeek.length} día(s) libre(s)`,
      subtitle: `Aplicar "${labelAct}" en: ${daysTxt}`,
      mode: 'fill_empty',
      targets: freeSameHourWeek,
      patch,
    });
  }

  // B. Extender a la siguiente hora libre en este mismo día
  if (sourceHora < 23 && !isAssignedCell(schedulesByDate[sourceIsoDate]?.[sourceHora + 1])) {
    const nextHh = `${String(sourceHora + 1).padStart(2, '0')}:00`;
    proposals.push({
      id: `prop_next_hour_${sourceIsoDate}_${sourceHora}`,
      dimension: 'dia',
      title: `Extender a las ${nextHh} de ${sourceDia}`,
      subtitle: `Continuar "${labelAct}" en la hora contigua libre`,
      mode: 'fill_empty',
      targets: [{ isoDate: sourceIsoDate, hora: sourceHora + 1, diaLabel: sourceDia.slice(0, 3) }],
      patch,
    });
  }

  // C. Repetir en los próximos mismos días de la semana (ej. próximos 3 Lunes libres a esta misma hora)
  const baseDt = parseIsoDate(sourceIsoDate);
  const futureSameWeekday: AutoFillTargetSlot[] = [];
  for (let w = 1; w <= 4; w++) {
    const nextDt = new Date(baseDt.getFullYear(), baseDt.getMonth(), baseDt.getDate() + w * 7);
    const nextIso = formatIsoDate(nextDt);
    if (!isAssignedCell(schedulesByDate[nextIso]?.[sourceHora])) {
      futureSameWeekday.push({ isoDate: nextIso, hora: sourceHora, diaLabel: nextIso });
    }
  }
  if (futureSameWeekday.length > 0) {
    proposals.push({
      id: `prop_weekday_${sourceIsoDate}_${sourceHora}`,
      dimension: 'dia',
      title: `Repetir próximos ${futureSameWeekday.length} ${sourceDia} (${hh})`,
      subtitle: `Rellenar huecos futuros del mismo día y hora`,
      mode: 'fill_empty',
      targets: futureSameWeekday,
      patch,
    });
  }

  // D. Unificar otros bloques de la semana que YA comparten esta misma acción pero les faltan detalles/hábitos
  const normAct = normalizeActionKey(patch.actividad);
  if (normAct.length >= 3) {
    const sharedActionTargets: AutoFillTargetSlot[] = [];
    for (const dia of DIAS) {
      const iso = fechasSemanaActiva[dia]?.isoDate;
      if (!iso) continue;
      for (const h of HORAS) {
        if (iso === sourceIsoDate && h === sourceHora) continue;
        const other = schedulesByDate[iso]?.[h];
        if (!isAssignedCell(other)) continue;
        if (normalizeActionKey(other.actividad) !== normAct) continue;

        const needsSync =
          other.categoria !== patch.categoria ||
          (!other.descripcion.trim() && Boolean(patch.descripcion)) ||
          patch.costumbresActivas.some((hab) => !(other.costumbresActivas || []).includes(hab));

        if (needsSync) {
          sharedActionTargets.push({
            isoDate: iso,
            hora: h,
            diaLabel: `${dia.slice(0, 3)} ${String(h).padStart(2, '0')}:00`,
          });
        }
      }
    }

    if (sharedActionTargets.length > 0) {
      proposals.push({
        id: `prop_sync_action_${normAct}`,
        dimension: 'accion',
        title: `Unificar ${sharedActionTargets.length} bloque(s) con "${patch.actividad}"`,
        subtitle: `Sincronizar categoría, descripción y hábitos en ${sharedActionTargets
          .map((t) => t.diaLabel)
          .slice(0, 4)
          .join(', ')}`,
        mode: 'sync_shared_action',
        targets: sharedActionTargets,
        patch,
      });
    }
  }

  return proposals;
}

/**
 * Escanea la semana activa para mostrar sugerencias proactivas de rellenado automático
 * cuando detecta patrones repetidos por hora, huecos intermedios del mismo bloque o acciones compartidas.
 */
export function detectProactiveWeekAutoFillSuggestions(params: {
  schedulesByDate: SchedulesByDate;
  fechasSemanaActiva: Record<DiaNombre, FechaDiaInfo>;
  dismissedIds?: Set<string>;
  maxResults?: number;
}): BatchAutoFillProposal[] {
  const {
    schedulesByDate,
    fechasSemanaActiva,
    dismissedIds = new Set<string>(),
    maxResults = 4,
  } = params;

  const proposals: BatchAutoFillProposal[] = [];

  // 1. Patrón por HORA compartida: misma acción/categoría en >= 2 días de la semana a la hora H, con días libres restantes
  for (const h of HORAS) {
    const counts = new Map<
      string,
      { count: number; patch: AutoFillTemplatePatch; daysWithIt: DiaNombre[] }
    >();
    const freeDays: AutoFillTargetSlot[] = [];

    for (const dia of DIAS) {
      const iso = fechasSemanaActiva[dia]?.isoDate;
      if (!iso) continue;
      const cell = schedulesByDate[iso]?.[h];
      if (!isAssignedCell(cell)) {
        freeDays.push({ isoDate: iso, hora: h, diaLabel: dia.slice(0, 3) });
        continue;
      }
      const patch = extractPatchFromCell(cell);
      const sig = signatureOfPatch(patch);
      const cur = counts.get(sig);
      if (!cur) {
        counts.set(sig, { count: 1, patch, daysWithIt: [dia] });
      } else {
        cur.count += 1;
        cur.daysWithIt.push(dia);
        if (!cur.patch.descripcion && patch.descripcion) cur.patch.descripcion = patch.descripcion;
        if (patch.costumbresActivas.length > cur.patch.costumbresActivas.length) {
          cur.patch.costumbresActivas = [...patch.costumbresActivas];
        }
      }
    }

    if (freeDays.length > 0) {
      const best = Array.from(counts.values()).sort((a, b) => b.count - a.count)[0];
      if (best && best.count >= 2) {
        const id = `week_hour_${fechasSemanaActiva.Lunes.isoDate}_${h}_${signatureOfPatch(best.patch)}`;
        if (!dismissedIds.has(id)) {
          const hh = `${String(h).padStart(2, '0')}:00`;
          const actLabel = best.patch.actividad || best.patch.categoria;
          proposals.push({
            id,
            dimension: 'hora',
            title: `${hh} · "${actLabel}" (${best.daysWithIt.map((d) => d.slice(0, 3)).join(', ')})`,
            subtitle: `Rellenar ${freeDays.length} día(s) libre(s) a las ${hh}: ${freeDays
              .map((f) => f.diaLabel)
              .join(', ')}`,
            mode: 'fill_empty',
            targets: freeDays,
            patch: best.patch,
          });
        }
      }
    }
  }

  // 2. Patrón de HUECO intermedio en el mismo día (ej. 09:00 y 11:00 tienen la misma acción y 10:00 está libre)
  for (const dia of DIAS) {
    const iso = fechasSemanaActiva[dia]?.isoDate;
    if (!iso) continue;
    const dayMap = schedulesByDate[iso];
    if (!dayMap) continue;
    for (let h = 1; h <= 22; h++) {
      if (isAssignedCell(dayMap[h])) continue;
      const prev = dayMap[h - 1];
      const next = dayMap[h + 1];
      if (!isAssignedCell(prev) || !isAssignedCell(next)) continue;
      const pPatch = extractPatchFromCell(prev);
      const nPatch = extractPatchFromCell(next);
      if (signatureOfPatch(pPatch) === signatureOfPatch(nPatch)) {
        const id = `week_gap_${iso}_${h}_${signatureOfPatch(pPatch)}`;
        if (!dismissedIds.has(id)) {
          const hh = `${String(h).padStart(2, '0')}:00`;
          const actLabel = pPatch.actividad || pPatch.categoria;
          proposals.push({
            id,
            dimension: 'hueco',
            title: `Hueco intermedio en ${dia} ${hh}`,
            subtitle: `Completar "${actLabel}" entre ${String(h - 1).padStart(2, '0')}:00 y ${String(
              h + 1
            ).padStart(2, '0')}:00`,
            mode: 'fill_empty',
            targets: [{ isoDate: iso, hora: h, diaLabel: `${dia.slice(0, 3)} ${hh}` }],
            patch: pPatch,
          });
        }
      }
    }
  }

  // 3. Patrón de ACCIÓN compartida con metadatos/hábitos desalineados en la semana
  const byAction = new Map<
    string,
    Array<{ isoDate: string; dia: DiaNombre; hora: number; cell: CeldaHora }>
  >();
  for (const dia of DIAS) {
    const iso = fechasSemanaActiva[dia]?.isoDate;
    if (!iso) continue;
    for (const h of HORAS) {
      const c = schedulesByDate[iso]?.[h];
      if (!isAssignedCell(c)) continue;
      const k = normalizeActionKey(c.actividad);
      if (k.length < 3) continue;
      const list = byAction.get(k) || [];
      list.push({ isoDate: iso, dia, hora: h, cell: c });
      byAction.set(k, list);
    }
  }

  for (const [actKey, occurrences] of byAction.entries()) {
    if (occurrences.length < 2) continue;
    // Elegir la ocurrencia más rica (con más hábitos y descripción) como referencia
    const richest = [...occurrences].sort((a, b) => {
      const scoreA =
        (a.cell.costumbresActivas?.length || 0) * 3 + (a.cell.descripcion?.trim() ? 2 : 0);
      const scoreB =
        (b.cell.costumbresActivas?.length || 0) * 3 + (b.cell.descripcion?.trim() ? 2 : 0);
      return scoreB - scoreA;
    })[0];

    const richPatch = extractPatchFromCell(richest.cell);
    if (!richPatch.descripcion && richPatch.costumbresActivas.length === 0) continue;

    const incompleteTargets: AutoFillTargetSlot[] = occurrences
      .filter((occ) => {
        const missingDesc = Boolean(richPatch.descripcion) && !occ.cell.descripcion?.trim();
        const missingHabits = richPatch.costumbresActivas.some(
          (hab) => !(occ.cell.costumbresActivas || []).includes(hab)
        );
        return missingDesc || missingHabits;
      })
      .map((occ) => ({
        isoDate: occ.isoDate,
        hora: occ.hora,
        diaLabel: `${occ.dia.slice(0, 3)} ${String(occ.hora).padStart(2, '0')}:00`,
      }));

    if (incompleteTargets.length > 0) {
      const id = `week_action_${fechasSemanaActiva.Lunes.isoDate}_${actKey}`;
      if (!dismissedIds.has(id)) {
        proposals.push({
          id,
          dimension: 'accion',
          title: `Unificar "${richPatch.actividad}" (${incompleteTargets.length} bloque(s))`,
          subtitle: `Rellenar hábitos/descripción compartidos en ${incompleteTargets
            .map((t) => t.diaLabel)
            .slice(0, 3)
            .join(', ')}`,
          mode: 'sync_shared_action',
          targets: incompleteTargets,
          patch: richPatch,
        });
      }
    }
  }

  return proposals.slice(0, maxResults);
}

/**
 * Aplica de forma inmutable una propuesta de rellenado automático sobre `schedulesByDate`.
 */
export function applyAutoFillProposalToSchedules(
  schedulesByDate: SchedulesByDate,
  proposal: BatchAutoFillProposal
): { nextSchedules: SchedulesByDate; updatedCount: number } {
  const next: SchedulesByDate = { ...schedulesByDate };
  let updatedCount = 0;

  for (const target of proposal.targets) {
    const curDay = { ...(next[target.isoDate] || {}) };
    const existing = curDay[target.hora];
    const base = existing ? { ...crearCeldaHoraDefault(), ...existing } : crearCeldaHoraDefault();

    if (proposal.mode === 'fill_empty') {
      if (isAssignedCell(existing)) continue;
      curDay[target.hora] = {
        ...base,
        categoria: proposal.patch.categoria,
        actividad: proposal.patch.actividad,
        descripcion: proposal.patch.descripcion,
        prioridad: proposal.patch.prioridad,
        costumbresActivas: [...proposal.patch.costumbresActivas],
        tipoNota: proposal.patch.tipoNota ?? null,
        categoriaRecordatorio: proposal.patch.categoriaRecordatorio || '',
      };
      updatedCount++;
    } else {
      const mergedHabits = Array.from(
        new Set([...(base.costumbresActivas || []), ...proposal.patch.costumbresActivas])
      );
      curDay[target.hora] = {
        ...base,
        categoria:
          proposal.patch.categoria !== 'Sin Asignar' ? proposal.patch.categoria : base.categoria,
        descripcion: base.descripcion?.trim() ? base.descripcion : proposal.patch.descripcion,
        costumbresActivas: mergedHabits,
      };
      updatedCount++;
    }

    const comp = compactarDia(curDay);
    if (comp) next[target.isoDate] = comp;
  }

  return {
    nextSchedules: updatedCount > 0 ? next : schedulesByDate,
    updatedCount,
  };
}
