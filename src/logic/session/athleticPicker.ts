/**
 * src/logic/session/athleticPicker.ts
 * Scopo: Selezione biomeccanica degli esercizi atletici fondamentali e accessori
 *        in base al focus muscolare della giornata e all'attrezzatura disponibile.
 * Usato da: src/logic/session/sessionBuilder.ts.
 * Dipende da: src/types/exercise,
 *             src/logic/session/constants.
 */

import type { Exercise } from '../../types/exercise';
import {
  DEFAULT_EXERCISES_PER_SESSION,
  MAIN_EXERCISE_SLOTS,
  isEquipmentCompatible,
} from './constants';

/**
 * Seleziona esercizi compatibili dal catalogo sicuro in base al focus muscolare e all'attrezzatura.
 * Gestisce sia 'Corpo Libero' sia 'A corpo libero' e protegge da cataloghi vuoti (zero NaN).
 *
 * @param catalog - Pool di esercizi disponibili (gia depurato da eventuali esclusioni)
 * @param focus - Focus muscolare o metabolico della giornata
 * @param userEquipment - Attrezzatura disponibile dell'utente
 * @param count - Numero target di esercizi da selezionare
 * @param dayOffset - Indice di rotazione deterministica per giorno
 * @returns Array di esercizi bilanciati tra multiarticolari e isolamento
 */
export function pickExercisesForFocus(
  catalog: Exercise[],
  focus: string,
  userEquipment: string = '',
  count: number = DEFAULT_EXERCISES_PER_SESSION,
  dayOffset: number = 0
): Exercise[] {
  if (catalog.length === 0) {
    return [];
  }

  const normalizedFocus = focus.toLowerCase();

  const equipmentCompatible = catalog.filter((ex) => isEquipmentCompatible(ex, userEquipment));
  const baseCatalog = equipmentCompatible.length > 0 ? equipmentCompatible : catalog;

  const matched = baseCatalog.filter((ex) => {
    const pm = ex.primaryMuscle.toLowerCase();

    if (normalizedFocus.includes('spinta') || normalizedFocus.includes('push') || normalizedFocus.includes('petto')) {
      return pm.includes('petto') || pm.includes('deltoide') || pm.includes('tricipite');
    }

    if (normalizedFocus.includes('tirata') || normalizedFocus.includes('pull') || normalizedFocus.includes('dorso')) {
      return pm.includes('dorsale') || pm.includes('trapezio') || pm.includes('bicipite');
    }

    if (normalizedFocus.includes('lower') || normalizedFocus.includes('gambe') || normalizedFocus.includes('squat')) {
      return (
        pm.includes('vasto') ||
        pm.includes('quadricipit') ||
        pm.includes('gluteo') ||
        pm.includes('femorale') ||
        pm.includes('ischiocrurali') ||
        pm.includes('gastrocnemio')
      );
    }

    if (normalizedFocus.includes('potenza')) {
      return ex.type === 'Multiarticolare' && (ex.quality === 'Potenza' || ex.quality === 'Forza');
    }

    return true;
  });

  const pool = matched.length >= count ? matched : baseCatalog;
  if (pool.length === 0) {
    return [];
  }

  const multi = pool.filter((ex) => ex.type === 'Multiarticolare');
  const iso = pool.filter((ex) => ex.type === 'Isolamento' || ex.type === 'Isometrico');

  const selected: Exercise[] = [];
  const multiStart = multi.length > 0 ? (dayOffset * MAIN_EXERCISE_SLOTS) % multi.length : 0;
  const isoStart = iso.length > 0 ? (dayOffset * MAIN_EXERCISE_SLOTS) % iso.length : 0;

  if (multi.length > 0) {
    selected.push(multi[multiStart]);
  }
  if (multi.length > 1) {
    selected.push(multi[(multiStart + 1) % multi.length]);
  }
  if (iso.length > 0 && !selected.some((s) => s.id === iso[isoStart].id)) {
    selected.push(iso[isoStart]);
  }
  if (iso.length > 1) {
    const secondIso = iso[(isoStart + 1) % iso.length];
    if (!selected.some((s) => s.id === secondIso.id)) {
      selected.push(secondIso);
    }
  }

  let fallbackIdx = (dayOffset * count) % pool.length;
  let attempts = 0;
  while (selected.length < count && selected.length < pool.length && attempts < pool.length) {
    const candidate = pool[fallbackIdx % pool.length];
    if (!selected.some((s) => s.id === candidate.id)) {
      selected.push(candidate);
    }
    fallbackIdx++;
    attempts++;
  }

  return selected;
}
