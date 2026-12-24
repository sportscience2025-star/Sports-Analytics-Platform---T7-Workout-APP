/**
 * tests/nutrition-pro-task037.test.ts
 * Suite di test unitari, split legale Art. 348 c.p., plicometria Jackson-Pollock (3/7 pliche),
 * BIVA vettoriale Piccoli, curfew caffeina, guardia wearable T7, export `.xlsx` sbloccato
 * e SSR/Regola 11 per TASK-037 (FLOW-NUT-2B #24 — Tier 2).
 */

import assert from 'node:assert';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  SIRI_MAX_BODY_FAT_PCT,
  SIRI_MIN_BODY_FAT_PCT,
  BodyCompositionBiaView,
  calculateJacksonPollockBodyComp,
  calculatePiccoliBiva,
} from '../src/features/nutrition/BodyCompositionBiaView.tsx';
import {
  LegalRoleGatekeeper,
  stripGramWeightsForNonClinicalRole,
} from '../src/features/nutrition/LegalRoleGatekeeper.tsx';
import { FfmMealPlanner } from '../src/features/nutrition/FfmMealPlanner.tsx';
import {
  evaluateSupplementSafety,
  isT7BrandedWearableDevice,
} from '../src/features/nutrition/SupplementSafetyFilter.ts';
import { NutritionView } from '../src/features/nutrition/NutritionView.tsx';
import { unifiedExportService } from '../src/services/export/UnifiedExportService.ts';
import { TierProvider } from '../src/context/TierContext.tsx';
import { AthleteProvider } from '../src/context/AthleteContext.tsx';
import {
  CAFFEINE_CURFEW_HOUR_24H,
  REHYDRATION_RATIO_MAX,
  REHYDRATION_RATIO_MIN,
  type MealPlan,
} from '../src/types/nutrition.ts';
import { asKilograms } from '../src/types/physics.ts';
import { SILO1_PRO, TIER_LEVEL_PRO } from '../src/types/tier.ts';

const EMOJI_PATTERN = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
const FORBIDDEN_UI_PATTERN =
  /\b(?:silo[123]_[a-z0-9_]*|silo\s*[123]|partizion[ei]|task-\d+|adr-\d+|flow-[a-z0-9-]+|tier[123]|cockpit)\b/i;

/**
 * Verifica stripping delle grammature per ruoli non clinici (Art. 348 c.p.).
 */
function testLegalSplitAndStripping(): void {
  const samplePlan: MealPlan = {
    id: 'p1',
    athleteId: 'a1',
    title: 'Piano Test',
    date: '2026-12-24',
    dietaryPattern: 'omnivorous',
    planType: 'grammed_clinical',
    prescribedByRole: 'clinical_nutritionist',
    prescribedByUserId: 'doc_1',
    dailyEnergyTargetKcal: 2600,
    targetBodyMassKg: asKilograms(75),
    rehydrationRatioRange: [REHYDRATION_RATIO_MIN, REHYDRATION_RATIO_MAX],
    caffeineCurfewHour24h: CAFFEINE_CURFEW_HOUR_24H,
    slots: [
      {
        id: 's1',
        slotLabel: 'Pranzo',
        scheduledTime24h: '13:00',
        energyKcal: 750,
        proteinGrams: 45,
        carbohydratesGrams: 90,
        fatGrams: 22,
        fluidTargetLiters: 0.6,
        containsCaffeine: false,
        caffeineCurfewHour24h: CAFFEINE_CURFEW_HOUR_24H,
      },
    ],
  };

  const kept = stripGramWeightsForNonClinicalRole(samplePlan, true);
  assert.strictEqual(kept.dailyEnergyTargetKcal, 2600);
  assert.strictEqual(kept.slots[0].proteinGrams, 45);

  const stripped = stripGramWeightsForNonClinicalRole(samplePlan, false);
  assert.strictEqual(stripped.planType, 'educational_portions_timing');
  assert.strictEqual(stripped.dailyEnergyTargetKcal, undefined);
  assert.strictEqual(stripped.slots[0].energyKcal, undefined);
  assert.strictEqual(stripped.slots[0].proteinGrams, undefined);
  assert.strictEqual(stripped.slots[0].carbohydratesGrams, undefined);
  assert.strictEqual(stripped.slots[0].fatGrams, undefined);
  assert.strictEqual(stripped.slots[0].fluidTargetLiters, 0.6);
}

/**
 * Verifica plicometria Jackson-Pollock 3/7 pliche (con sex e clamp Siri [2%, 70%]) e BIVA Piccoli.
 */
function testBodyCompositionAndBiva(): void {
  const jp3m = calculateJacksonPollockBodyComp({
    skinfold: { protocol: 'jp3_male', chestMm: 10, abdomenMm: 16, thighMm: 14 },
    ageYears: 28,
    weightKg: 76,
    heightCm: 180,
  });
  assert.ok(jp3m.bodyFatPct >= SIRI_MIN_BODY_FAT_PCT && jp3m.bodyFatPct <= SIRI_MAX_BODY_FAT_PCT);
  assert.ok(jp3m.fatFreeMassKg > 0 && jp3m.ffmi > 15);

  const jp7f = calculateJacksonPollockBodyComp({
    skinfold: {
      protocol: 'jp7',
      sex: 'female',
      chestMm: 12,
      midaxillaryMm: 14,
      tricepsMm: 18,
      subscapularMm: 15,
      abdomenMm: 20,
      suprailiacMm: 16,
      thighMm: 22,
    },
    ageYears: 26,
    weightKg: 62,
    heightCm: 168,
  });
  assert.ok(jp7f.bodyFatPct > jp3m.bodyFatPct);

  // Clamp minimo Siri 2%
  const extremeLean = calculateJacksonPollockBodyComp({
    skinfold: { protocol: 'jp3_male', chestMm: 0.5, abdomenMm: 0.5, thighMm: 0.5 },
    ageYears: 20,
    weightKg: 70,
    heightCm: 180,
  });
  assert.strictEqual(extremeLean.bodyFatPct, SIRI_MIN_BODY_FAT_PCT);

  // BIVA Piccoli
  const biva = calculatePiccoliBiva({
    resistanceOhms: 520,
    reactanceOhms: 64,
    heightCm: 180,
  });
  const expectedPhase = Math.round(((Math.atan2(64, 520) * 180) / Math.PI) * 100) / 100;
  assert.strictEqual(biva.phaseAngleDegrees, expectedPhase);
  assert.ok(biva.heightNormalizedResistanceOhmsPerMeter > 200);

  // Fuori range [200, 1200] Ohm -> errore
  assert.throws(() =>
    calculatePiccoliBiva({ resistanceOhms: 150, reactanceOhms: 60, heightCm: 180 })
  );
  assert.throws(() =>
    calculatePiccoliBiva({ resistanceOhms: 1300, reactanceOhms: 60, heightCm: 180 })
  );
}

/**
 * Verifica curfew caffeina, blocco Gruppo D e filtro esclusivo wearable T7.
 */
function testSafetyFilterAndWearableGuard(): void {
  assert.strictEqual(isT7BrandedWearableDevice('T7-Pulse-Band'), true);
  assert.strictEqual(isT7BrandedWearableDevice('T7 Watch Pro'), true);
  assert.strictEqual(isT7BrandedWearableDevice('Garmin Fenix 7'), false);
  assert.strictEqual(isT7BrandedWearableDevice('Apple Watch'), false);

  const lateWarning = evaluateSupplementSafety([
    { id: 'c1', name: 'Caffeina', group: 'A', doseMg: 120, hour24h: 16, containsCaffeine: true },
  ]);
  assert.strictEqual(lateWarning.isSafe, true);
  assert.ok(lateWarning.violations.some((v) => v.code === 'CAFFEINE_CURFEW'));

  const lateBlocked = evaluateSupplementSafety([
    { id: 'c2', name: 'Caffeina', group: 'A', doseMg: 250, hour24h: 18, containsCaffeine: true },
  ]);
  assert.strictEqual(lateBlocked.isSafe, false);
  assert.ok(lateBlocked.violations.some((v) => v.code === 'CAFFEINE_LATE_HIGH_DOSE'));

  const groupDBlocked = evaluateSupplementSafety([
    { id: 'd1', name: 'SARM test', group: 'D', doseMg: 10, hour24h: 9, containsCaffeine: false },
  ]);
  assert.strictEqual(groupDBlocked.isSafe, false);
  assert.ok(groupDBlocked.violations.some((v) => v.code === 'GROUP_D_PROHIBITED'));
}

/**
 * Verifica export Excel `.xlsx` sbloccato (`protected: false`, Regola 05) su `silo1_pro`.
 */
async function testUnlockedXlsxExport(): Promise<void> {
  const res = await unifiedExportService.export({
    format: 'xlsx',
    filename: 'test_pro_nutrition',
    tier: TIER_LEVEL_PRO,
    siloPartition: SILO1_PRO,
    title: 'Piano Nutrizione Pro',
    headers: ['Pasto', 'Orario', 'Liquidi'],
    rows: [['Pranzo', '13:00', '0.6 L']],
    autoDownload: false,
  });
  assert.strictEqual(res.ok, true);
  assert.strictEqual(res.format, 'xlsx');
  assert.strictEqual(res.protected, false);
}

/**
 * Verifica SSR e conformità Regola 01 / Regola 11.
 */
function testSsrAndRule11(): void {
  const clinicalHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: TIER_LEVEL_PRO, defaultRole: 'clinical_nutritionist', defaultClinicalLicense: true, persistState: false },
      React.createElement(
        LegalRoleGatekeeper,
        {
          clinicalView: React.createElement('div', null, 'VISTA_CLINICA'),
          coachEducationalView: React.createElement('div', null, 'VISTA_COACH'),
        }
      )
    )
  );
  assert.ok(clinicalHtml.includes('VISTA_CLINICA'));
  assert.ok(clinicalHtml.includes('Profilo sanitario abilitato'));

  const coachHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: TIER_LEVEL_PRO, defaultRole: 'head_coach', defaultClinicalLicense: false, persistState: false },
      React.createElement(
        LegalRoleGatekeeper,
        {
          clinicalView: React.createElement('div', null, 'VISTA_CLINICA'),
          coachEducationalView: React.createElement('div', null, 'VISTA_COACH'),
        }
      )
    )
  );
  assert.ok(coachHtml.includes('VISTA_COACH'));
  assert.ok(coachHtml.includes('Modalità educativa per coach'));

  const biaHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: TIER_LEVEL_PRO, defaultRole: 'clinical_nutritionist', defaultClinicalLicense: true, persistState: false },
      React.createElement(BodyCompositionBiaView)
    )
  );
  assert.ok(biaHtml.includes('Jackson-Pollock'));
  assert.ok(biaHtml.includes('BIVA vettoriale'));

  const plannerHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: TIER_LEVEL_PRO, defaultRole: 'head_coach', persistState: false },
      React.createElement(FfmMealPlanner)
    )
  );
  assert.ok(plannerHtml.includes('Esporta Excel (.xlsx)'));

  const nutViewPro = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: TIER_LEVEL_PRO, defaultRole: 'head_coach', persistState: false },
      React.createElement(AthleteProvider, null, React.createElement(NutritionView))
    )
  );
  assert.ok(nutViewPro.includes('Composizione BIA'));
  assert.ok(nutViewPro.includes('Pianificatore Pro'));

  for (const html of [clinicalHtml, coachHtml, biaHtml, plannerHtml, nutViewPro]) {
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
  testLegalSplitAndStripping();
  testBodyCompositionAndBiva();
  testSafetyFilterAndWearableGuard();
  await testUnlockedXlsxExport();
  testSsrAndRule11();
  console.log('OK: tutti i test di TASK-037 sono stati superati.');
}

runAll().catch((err: unknown) => {
  console.error('FAIL: test TASK-037 fallito:', err);
  process.exit(1);
});
