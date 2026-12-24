/**
 * tests/nutrition-consumer-task036.test.ts
 * Suite di test unitari, guardie matematiche BMR/TDEE e sudorazione, export PDF statico
 * e rendering SSR/Regola 11 per TASK-036 (FLOW-NUT-1A #23 — Tier 1).
 * Conforme a Regola 01 (strict TS, zero any, zero emoji) e Regola 11.
 */

import assert from 'node:assert';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  calculateBmrAndTdee,
  calculateHarrisBenedictBmr,
  calculateMifflinStJeorBmr,
} from '../src/features/nutrition/BmrCaloricCalculator.ts';
import { calculateHydrationSweatRate } from '../src/features/nutrition/HydrationSweatCalculator.ts';
import { BodyMetricsTracker, computeBmi } from '../src/features/nutrition/BodyMetricsTracker.tsx';
import { NutritionalGuideCard } from '../src/features/nutrition/NutritionalGuideCard.tsx';
import { SupplementsEvidenceGuide } from '../src/features/nutrition/SupplementsEvidenceGuide.tsx';
import { NutritionView } from '../src/features/nutrition/NutritionView.tsx';
import { unifiedExportService } from '../src/services/export/UnifiedExportService.ts';
import { TierProvider } from '../src/context/TierContext.tsx';
import { AthleteProvider } from '../src/context/AthleteContext.tsx';
import { SILO1_CONSUMER, TIER_LEVEL_CONSUMER } from '../src/types/tier.ts';
import { asKilograms } from '../src/types/physics.ts';

const EMOJI_PATTERN = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
const FORBIDDEN_UI_PATTERN =
  /\b(?:silo[123]_[a-z0-9_]*|silo\s*[123]|partizion[ei]|task-\d+|adr-\d+|flow-[a-z0-9-]+|tier[123]|cockpit)\b/i;

/**
 * Verifica equazioni BMR (Mifflin-St Jeor & Harris-Benedict), TDEE e guardie input.
 */
function testBmrCalculator(): void {
  const maleMifflin = calculateMifflinStJeorBmr({
    sex: 'male',
    weightKg: 75,
    heightCm: 180,
    ageYears: 30,
  });
  // 10*75 + 6.25*180 - 5*30 + 5 = 750 + 1125 - 150 + 5 = 1730
  assert.strictEqual(maleMifflin, 1730);

  const femaleMifflin = calculateMifflinStJeorBmr({
    sex: 'female',
    weightKg: 60,
    heightCm: 165,
    ageYears: 25,
  });
  // 10*60 + 6.25*165 - 5*25 - 161 = 600 + 1031.25 - 125 - 161 = 1345.25 -> 1345
  assert.strictEqual(femaleMifflin, 1345);

  const hbMale = calculateHarrisBenedictBmr({
    sex: 'male',
    weightKg: 75,
    heightCm: 180,
    ageYears: 30,
  });
  assert.ok(hbMale > 1700 && hbMale < 1850);

  const tdeeRes = calculateBmrAndTdee({
    sex: 'male',
    weightKg: 75,
    heightCm: 180,
    ageYears: 30,
    activityLevel: 'moderate',
  });
  assert.strictEqual(tdeeRes.activityFactor, 1.55);
  assert.strictEqual(tdeeRes.tdeeMifflinKcal, Math.round(1730 * 1.55));

  assert.throws(() =>
    calculateBmrAndTdee({ sex: 'male', weightKg: 0, heightCm: 180, ageYears: 30 })
  );
  assert.throws(() =>
    calculateBmrAndTdee({ sex: 'male', weightKg: 75, heightCm: -10, ageYears: 30 })
  );
  assert.throws(() =>
    calculateBmrAndTdee({ sex: 'female', weightKg: 60, heightCm: 165, ageYears: 0 })
  );
}

/**
 * Verifica formula Murray & Armstrong, range 1.2x-1.5x e guardie matematiche.
 */
function testHydrationSweatCalculator(): void {
  const res = calculateHydrationSweatRate({
    weightPreKg: 75,
    weightPostKg: 74,
    fluidIntakeLiters: 0.5,
    urineLossLiters: 0.1,
    durationMinutes: 60,
  });
  // (75 - 74 + 0.5 - 0.1) / 1 = 1.4 L/h
  assert.strictEqual(res.netFluidLossLiters, 1.4);
  assert.strictEqual(res.sweatRateLitersPerHour, 1.4);
  assert.strictEqual(res.rehydrationMinLiters, 1.2);
  assert.strictEqual(res.rehydrationMaxLiters, 1.5);
  assert.strictEqual(res.overhydrated, false);

  // Iperidratazione: peso post > peso pre -> reintegro non negativo + avviso
  const over = calculateHydrationSweatRate({
    weightPreKg: 70,
    weightPostKg: 70.6,
    fluidIntakeLiters: 1.0,
    urineLossLiters: 0,
    durationMinutes: 60,
  });
  assert.strictEqual(over.overhydrated, true);
  assert.strictEqual(over.rehydrationMinLiters, 0);
  assert.strictEqual(over.rehydrationMaxLiters, 0);
  assert.ok(over.warningMessage && over.warningMessage.length > 10);

  assert.throws(() =>
    calculateHydrationSweatRate({ weightPreKg: 75, weightPostKg: 74, durationMinutes: 0 })
  );
  assert.throws(() =>
    calculateHydrationSweatRate({ weightPreKg: 0, weightPostKg: 74, durationMinutes: 60 })
  );
  assert.throws(() =>
    calculateHydrationSweatRate({
      weightPreKg: 75,
      weightPostKg: 74,
      fluidIntakeLiters: -0.2,
      durationMinutes: 60,
    })
  );
}

/**
 * Verifica l'esportazione PDF statica in sola lettura tramite UnifiedExportService.
 */
async function testReadOnlyPdfExport(): Promise<void> {
  const result = await unifiedExportService.export({
    format: 'pdf',
    filename: 'test_nutrition_diary',
    tier: TIER_LEVEL_CONSUMER,
    siloPartition: SILO1_CONSUMER,
    title: 'Diario Nutrizione Test',
    headers: ['Data', 'Peso'],
    rows: [['2026-12-24', '74 kg']],
    autoDownload: false,
  });
  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.format, 'pdf');
}

/**
 * Verifica SSR dei componenti e conformità Regola 01 / Regola 11.
 */
function testSsrAndRule11(): void {
  assert.strictEqual(computeBmi(75, 175), 24.5);

  const metricsHtml = renderToStaticMarkup(
    React.createElement(BodyMetricsTracker, {
      entries: [
        {
          id: 'bm_1',
          athleteId: 'ath_1',
          date: '2026-12-24',
          sex: 'male',
          ageYears: 28,
          weightKg: asKilograms(74),
          heightCm: 178,
          bmi: 23.4,
        },
      ],
      onAddEntry: () => undefined,
      onDeleteEntry: () => undefined,
    })
  );
  assert.ok(metricsHtml.includes('Peso corporeo e circonferenze'));
  assert.ok(metricsHtml.includes('28 anni'));

  const guidesHtml = renderToStaticMarkup(React.createElement(NutritionalGuideCard));
  assert.ok(guidesHtml.includes('Onnivoro'));
  assert.ok(guidesHtml.includes('Vegano'));

  const suppHtml = renderToStaticMarkup(React.createElement(SupplementsEvidenceGuide));
  assert.ok(suppHtml.includes('Creatina monoidrato'));
  assert.ok(suppHtml.includes('Gruppo A'));
  assert.ok(suppHtml.includes('Gruppo D'));

  const viewHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: TIER_LEVEL_CONSUMER, defaultRole: 'athlete', persistState: false },
      React.createElement(AthleteProvider, null, React.createElement(NutritionView))
    )
  );
  assert.ok(viewHtml.includes('Diario nutrizione e stile di vita'));
  assert.ok(viewHtml.includes('Esporta diario PDF'));

  for (const html of [metricsHtml, guidesHtml, suppHtml, viewHtml]) {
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
  testBmrCalculator();
  testHydrationSweatCalculator();
  await testReadOnlyPdfExport();
  testSsrAndRule11();
  console.log('OK: tutti i test di TASK-036 sono stati superati.');
}

runAll().catch((err: unknown) => {
  console.error('FAIL: test TASK-036 fallito:', err);
  process.exit(1);
});
