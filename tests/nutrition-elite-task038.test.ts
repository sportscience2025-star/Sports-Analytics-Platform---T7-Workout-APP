/**
 * tests/nutrition-elite-task038.test.ts
 * Suite di test unitari, guardie EA/REDs, proxy antidoping fail-safe, sync MD-X,
 * mascheramento clinico GDPR Art. 9 e SSR/Regola 11 per TASK-038 (FLOW-NUT-3C #25 — Tier 3).
 */

import assert from 'node:assert';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  STATUS_INSUFFICIENT_BASELINE,
  evaluateDynamicEnergyAvailability,
} from '../src/features/nutrition/DynamicEnergyAvailabilityEngine.ts';
import {
  ERR_DOPING_SILO2_REQUIRED,
  ERR_DOPING_TIER3_ONLY,
  createDopingBatchVerifier,
} from '../src/features/nutrition/DopingBatchVerifier.ts';
import { computeMdxCarbPeriodization } from '../src/features/nutrition/MdxNutritionSync.ts';
import { RedFlagsHumanInTheLoopModal } from '../src/features/nutrition/RedFlagsHumanInTheLoopModal.tsx';
import { NutritionalRagChatbot } from '../src/features/nutrition/NutritionalRagChatbot.tsx';
import { NutritionView } from '../src/features/nutrition/NutritionView.tsx';
import { ApiGatewayError } from '../src/services/api/contracts.ts';
import { TierProvider } from '../src/context/TierContext.tsx';
import { AthleteProvider } from '../src/context/AthleteContext.tsx';
import {
  SILO1_PRO,
  SILO2_CLUB_BUNKER,
  TIER_LEVEL_ELITE,
  TIER_LEVEL_PRO,
} from '../src/types/tier.ts';

const EMOJI_PATTERN = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
const FORBIDDEN_UI_PATTERN =
  /\b(?:silo[123]_[a-z0-9_]*|silo\s*[123]|partizion[ei]|task-\d+|adr-\d+|flow-[a-z0-9-]+|tier[123]|cockpit)\b/i;

/**
 * Verifica il motore EA/REDs con sottrazione REE, rolling 3d/7d e guardie FFM/negativi.
 */
function testDynamicEnergyAvailability(): void {
  // FFM <= 0 o < 20 -> INSUFFICIENT_BODY_COMP_BASELINE (mai NaN/Infinity)
  const zeroFfm = evaluateDynamicEnergyAvailability({
    ffmKg: 0,
    samples: [{ dateIso: '2026-12-24', energyIntakeKcal: 2500, exerciseEnergyExpenditureKcal: 600 }],
  });
  assert.strictEqual(zeroFfm.baselineStatus, STATUS_INSUFFICIENT_BASELINE);
  assert.strictEqual(zeroFfm.rolling3dEa, null);

  const lowFfm = evaluateDynamicEnergyAvailability({
    ffmKg: 15,
    samples: [{ dateIso: '2026-12-24', energyIntakeKcal: 2500, exerciseEnergyExpenditureKcal: 600 }],
  });
  assert.strictEqual(lowFfm.baselineStatus, STATUS_INSUFFICIENT_BASELINE);

  const noDexa = evaluateDynamicEnergyAvailability({
    ffmKg: 64,
    hasValidatedBodyComp: false,
    samples: [{ dateIso: '2026-12-24', energyIntakeKcal: 2500, exerciseEnergyExpenditureKcal: 600 }],
  });
  assert.strictEqual(noDexa.baselineStatus, STATUS_INSUFFICIENT_BASELINE);

  // Negativi rifiutati
  assert.throws(() =>
    evaluateDynamicEnergyAvailability({
      ffmKg: 64,
      samples: [{ dateIso: '2026-12-24', energyIntakeKcal: -100, exerciseEnergyExpenditureKcal: 400 }],
    })
  );
  assert.throws(() =>
    evaluateDynamicEnergyAvailability({
      ffmKg: 64,
      samples: [{ dateIso: '2026-12-24', energyIntakeKcal: 2500, exerciseEnergyExpenditureKcal: -50 }],
    })
  );

  // LEA (< 30.0) -> high_risk_reds + trigger Red Flag
  const leaRes = evaluateDynamicEnergyAvailability({
    ffmKg: 60,
    samples: [
      { dateIso: '2026-12-22', energyIntakeKcal: 2100, exerciseEnergyExpenditureKcal: 700, reeTrainingKcal: 100 },
      { dateIso: '2026-12-23', energyIntakeKcal: 2050, exerciseEnergyExpenditureKcal: 700, reeTrainingKcal: 100 },
      { dateIso: '2026-12-24', energyIntakeKcal: 2000, exerciseEnergyExpenditureKcal: 700, reeTrainingKcal: 100 },
    ],
  });
  assert.strictEqual(leaRes.status, 'high_risk_reds');
  assert.strictEqual(leaRes.requiresRedFlagAlert, true);
  assert.ok(leaRes.rolling3dEa !== null && leaRes.rolling3dEa < 30);

  // EEE > EI -> high_risk_reds con hasNegativeEaDay
  const negEa = evaluateDynamicEnergyAvailability({
    ffmKg: 60,
    samples: [{ dateIso: '2026-12-24', energyIntakeKcal: 1200, exerciseEnergyExpenditureKcal: 1800, reeTrainingKcal: 100 }],
  });
  assert.strictEqual(negEa.hasNegativeEaDay, true);
  assert.strictEqual(negEa.status, 'high_risk_reds');

  // Ottimale >= 45
  const optimal = evaluateDynamicEnergyAvailability({
    ffmKg: 60,
    samples: [{ dateIso: '2026-12-24', energyIntakeKcal: 3400, exerciseEnergyExpenditureKcal: 600, reeTrainingKcal: 100 }],
  });
  assert.strictEqual(optimal.status, 'optimal');
  assert.strictEqual(optimal.requiresRedFlagAlert, false);
}

/**
 * Verifica proxy antidoping fail-safe PENDING_VERIFICATION e guardie Tier 3 / Silo 2.
 */
async function testDopingBatchProxy(): Promise<void> {
  const verifier = createDopingBatchVerifier({ cloudEnabled: false });

  await assert.rejects(
    async () =>
      verifier.verifyBatch({
        tier: TIER_LEVEL_PRO,
        siloPartition: SILO1_PRO,
        clubId: 'c1',
        supplementName: 'Creatina',
        batchNumber: 'LOT-IS-2026-001',
      }),
    (err: unknown) =>
      err instanceof ApiGatewayError && err.details?.reasonCode === ERR_DOPING_TIER3_ONLY
  );

  await assert.rejects(
    async () =>
      verifier.verifyBatch({
        tier: TIER_LEVEL_ELITE,
        siloPartition: SILO1_PRO,
        clubId: 'c1',
        supplementName: 'Creatina',
        batchNumber: 'LOT-IS-2026-001',
      }),
    (err: unknown) =>
      err instanceof ApiGatewayError && err.details?.reasonCode === ERR_DOPING_SILO2_REQUIRED
  );

  const clean = await verifier.verifyBatch({
    tier: TIER_LEVEL_ELITE,
    siloPartition: SILO2_CLUB_BUNKER,
    clubId: 'c1',
    supplementName: 'Creatina',
    batchNumber: 'LOT-IS-2026-001',
  });
  assert.strictEqual(clean.data.status, 'CERTIFIED_CLEAN');

  // Lotto sconosciuto -> fail-safe PENDING_VERIFICATION
  const unknown = await verifier.verifyBatch({
    tier: TIER_LEVEL_ELITE,
    siloPartition: SILO2_CLUB_BUNKER,
    clubId: 'c1',
    supplementName: 'Proteine',
    batchNumber: 'LOT-UNKNOWN-123',
  });
  assert.strictEqual(unknown.data.status, 'PENDING_VERIFICATION');

  // Offline -> fail-safe PENDING_VERIFICATION
  const offline = await verifier.verifyBatch({
    tier: TIER_LEVEL_ELITE,
    siloPartition: SILO2_CLUB_BUNKER,
    clubId: 'c1',
    supplementName: 'Creatina',
    batchNumber: 'LOT-IS-2026-001',
    simulateOffline: true,
  });
  assert.strictEqual(offline.data.status, 'PENDING_VERIFICATION');
}

/**
 * Verifica periodizzazione glucidica MD-X e payload sync FFM.
 */
function testMdxSync(): void {
  const mdMinus1 = computeMdxCarbPeriodization({
    athleteId: 'ath_1',
    mdxDay: 'MD-1',
    bodyMassKg: 75,
    ffmKg: 64,
    totalDistanceM: 4000,
    highSpeedRunningM: 200,
  });
  const mdPlus2 = computeMdxCarbPeriodization({
    athleteId: 'ath_1',
    mdxDay: 'MD+2',
    bodyMassKg: 75,
    ffmKg: 64,
    totalDistanceM: 4000,
    highSpeedRunningM: 200,
  });
  assert.ok(mdMinus1.dailyCarbsGrams > mdPlus2.dailyCarbsGrams);
  assert.strictEqual(mdMinus1.ffmSyncPayload.targetModule, 'data_analysis');
}

/**
 * Verifica mascheramento GDPR Art. 9 nella modale Red Flags e conformità SSR / Regola 11.
 */
function testSsrAndRule11(): void {
  const payload = {
    id: 'rf_1',
    athleteName: 'Giulia Verdi',
    severity: 'hard_stop' as const,
    rtpColor: 'red' as const,
    operationalSummary: 'Allerta energetica sotto soglia.',
    motorLimitations: ['Rivalutazione richiesta.'],
    authorizingClinicianLabel: 'Staff Sanitario',
    restrictedClinicalDetail: 'Dettaglio ormonale riservato',
  };

  const coachModal = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: TIER_LEVEL_ELITE, defaultRole: 'head_coach', persistState: false },
      React.createElement(RedFlagsHumanInTheLoopModal, {
        isOpen: true,
        payload,
        sensitiveClinicalTriggers: ['Indicatore amenorrea riservato'],
        onClose: () => undefined,
        onConfirmClinicalOverride: () => undefined,
      })
    )
  );
  assert.ok(!coachModal.includes('Indicatore amenorrea riservato'));
  assert.ok(!coachModal.includes('Conferma sblocco clinico'));

  const doctorModal = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: TIER_LEVEL_ELITE, defaultRole: 'team_doctor', defaultClinicalLicense: true, persistState: false },
      React.createElement(RedFlagsHumanInTheLoopModal, {
        isOpen: true,
        payload,
        sensitiveClinicalTriggers: ['Indicatore amenorrea riservato'],
        onClose: () => undefined,
        onConfirmClinicalOverride: () => undefined,
      })
    )
  );
  assert.ok(doctorModal.includes('Indicatore amenorrea riservato'));
  assert.ok(doctorModal.includes('Conferma sblocco clinico'));

  const ragHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: TIER_LEVEL_ELITE, defaultRole: 'head_coach', persistState: false },
      React.createElement(NutritionalRagChatbot)
    )
  );
  assert.ok(ragHtml.includes('Assistente nutrizionale del club'));

  const nutViewElite = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: TIER_LEVEL_ELITE, defaultRole: 'head_coach', persistState: false },
      React.createElement(AthleteProvider, null, React.createElement(NutritionView))
    )
  );
  assert.ok(nutViewElite.includes('Nutrizione Club'));

  for (const html of [coachModal, doctorModal, ragHtml, nutViewElite]) {
    assert.strictEqual(EMOJI_PATTERN.test(html), false, 'Rilevata emoji non autorizzata in SSR');
    const textOnly = html.replace(/<[^>]+>/g, ' ');
    assert.strictEqual(
      FORBIDDEN_UI_PATTERN.test(textOnly),
      false,
      `Rilevato termine interno vietato da Regola 11: ${textOnly.match(FORBIDDEN_UI_PATTERN)?.[0] ?? ''}`
    );
  }
}

async function runAll(): Promise<void> {
  testDynamicEnergyAvailability();
  await testDopingBatchProxy();
  testMdxSync();
  testSsrAndRule11();
  console.log('OK: tutti i test di TASK-038 sono stati superati.');
}

runAll().catch((err: unknown) => {
  console.error('FAIL: test TASK-038 fallito:', err);
  process.exit(1);
});
