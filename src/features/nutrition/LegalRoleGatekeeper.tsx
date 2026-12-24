/**
 * src/features/nutrition/LegalRoleGatekeeper.tsx
 * Gatekeeper UI puramente presentazionale guidato dai claim JWT/Tier per lo split legale:
 * - Dieta clinica grammata (Medico FNOMCEO, Biologo Nutrizionista FNOB, Dietista TSRM-PSTRP)
 * - Modalità educativa Coach (porzioni e timing, zero grammature — Art. 348 c.p. / Legge 3/2018)
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02 e Regola 11.
 */

import React from 'react';
import { useTier } from '../../hooks/useTier';
import type { MealPlan, MealSlot } from '../../types/nutrition';
import { canPrescribeNutrition, type UserRole } from '../../types/tier';

export interface LegalRoleGatekeeperProps {
  /** Override opzionale ruolo per collaudi isolati. */
  readonly roleOverride?: UserRole;
  /** Override opzionale licenza clinica per collaudi isolati. */
  readonly hasClinicalLicenseOverride?: boolean;
  /** Contenuto completo riservato a professionisti sanitari abilitati. */
  readonly clinicalView: React.ReactNode;
  /** Contenuto educativo senza grammature riservato a coach e non clinici. */
  readonly coachEducationalView: React.ReactNode;
}

/**
 * Rimuove in modo deterministico ogni grammatura e target calorico dai piani alimentari
 * destinati a profili non clinici (mirror client-side dello stripping server-side Art. 348 c.p.).
 */
export function stripGramWeightsForNonClinicalRole(
  plan: MealPlan,
  canPrescribeDiet: boolean
): MealPlan {
  if (canPrescribeDiet) {
    return plan;
  }

  const sanitizedSlots: MealSlot[] = plan.slots.map((slot) => ({
    id: slot.id,
    slotLabel: slot.slotLabel,
    scheduledTime24h: slot.scheduledTime24h,
    fluidTargetLiters: slot.fluidTargetLiters,
    rehydrationRatioApplied: slot.rehydrationRatioApplied,
    containsCaffeine: slot.containsCaffeine,
    caffeineCurfewHour24h: slot.caffeineCurfewHour24h,
    notes: slot.notes,
  }));

  return {
    ...plan,
    planType: 'educational_portions_timing',
    dailyEnergyTargetKcal: undefined,
    slots: sanitizedSlots,
  };
}

/**
 * Instrada la UI tra vista clinica prescrizione grammata e vista educativa coach
 * in base ai permessi verificati (`canPrescribeNutrition`).
 */
export const LegalRoleGatekeeper: React.FC<LegalRoleGatekeeperProps> = ({
  roleOverride,
  hasClinicalLicenseOverride,
  clinicalView,
  coachEducationalView,
}) => {
  const { role, hasClinicalLicense, canPrescribeDiet } = useTier();

  const resolvedAllowed =
    roleOverride !== undefined || hasClinicalLicenseOverride !== undefined
      ? canPrescribeNutrition(
          roleOverride ?? role,
          hasClinicalLicenseOverride ?? hasClinicalLicense
        )
      : canPrescribeDiet;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div
        role="note"
        aria-label="Inquadramento legale nutrizione"
        style={{
          padding: '0.8rem 1rem',
          borderRadius: '0.65rem',
          border: resolvedAllowed
            ? '1px solid rgba(16, 185, 129, 0.42)'
            : '1px solid rgba(245, 158, 11, 0.42)',
          background: resolvedAllowed
            ? 'rgba(16, 185, 129, 0.1)'
            : 'rgba(245, 158, 11, 0.1)',
          color: resolvedAllowed ? '#d1fae5' : '#fef3c7',
          fontSize: '0.8rem',
          lineHeight: 1.45,
        }}
      >
        {resolvedAllowed ? (
          <>
            <strong style={{ color: '#6ee7b7' }}>Profilo sanitario abilitato:</strong> accesso attivo alla pianificazione nutrizionale clinica con grammature personalizzate (FNOMCEO, FNOB o TSRM-PSTRP).
          </>
        ) : (
          <>
            <strong style={{ color: '#fcd34d' }}>Modalità educativa per coach:</strong> grammature e prescrizioni dietetiche sono riservate al personale sanitario abilitato (Art. 348 c.p. e Legge 3/2018). Puoi gestire porzioni orientative, timing peri-workout e idratazione.
          </>
        )}
      </div>

      {resolvedAllowed ? clinicalView : coachEducationalView}
    </div>
  );
};
