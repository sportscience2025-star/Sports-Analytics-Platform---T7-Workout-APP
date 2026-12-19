/**
 * tests/goniometer-task024.test.ts
 * Suite di test unitari e SSR per TASK-024 (Determinist Goniometer & Angle Extraction — FLOW-4A #04):
 * 1. Calcolo trigonometrico puro 2D: angolo retto 90°, piatto 180°, 0°, convenzione INCLUDED vs FLEXION_COMPLEMENT
 * 2. Correzione isotropica 16:9, protezione dominio IEEE-754 [-1, 1] (zero NaN) e guardie segmenti/coordinate
 * 3. Rendering SSR `JointAngleReadoutCard` (unita °, fallback --°, stato errore, zero emoji/undefined/NaN)
 * 4. Rendering SSR `DeterministGoniometerView` e `AnalysisView` in Tier 1 Consumer (isolamento Zero AI/RAG/BLE).
 */

import assert from 'node:assert';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AthleteProvider } from '../src/context/AthleteContext.tsx';
import { BleProvider } from '../src/context/BleContext.tsx';
import { TierProvider } from '../src/context/TierContext.tsx';
import {
  AnalysisView,
  DeterministGoniometerView,
  JointAngleReadoutCard,
  calculateTrigonometricAngle,
  convertAngleConvention,
  getJointPresetMeta,
} from '../src/features/analysis/index.ts';
import { TIER_LEVEL_CONSUMER } from '../src/types/tier.ts';

const ANGLE_TOLERANCE_DEG = 0.05;
const EXPECTED_RIGHT_ANGLE_DEG = 90;
const EXPECTED_STRAIGHT_ANGLE_DEG = 180;
const EXPECTED_ZERO_ANGLE_DEG = 0;
const EXPECTED_INCLUDED_120_DEG = 120;
const EXPECTED_COMPLEMENT_60_DEG = 60;
const ASPECT_RATIO_16_9 = 16 / 9;
const EMOJI_PATTERN = /\p{Extended_Pictographic}/u;

/**
 * Verifica i calcoli trigonometrici 2D, la correzione 16:9 e le guardie anti-NaN / anti-degenerazione.
 */
function testTrigonometricAngleEngine(): void {
  console.log('[1/3] Testing TrigonometricAngleEngine deterministic math and guards...');

  // 1. Angolo retto 90° su piano 1:1
  const rightAngleRes = calculateTrigonometricAngle({
    proximal: { x: 0.5, y: 0.2 },
    vertex: { x: 0.5, y: 0.5 },
    distal: { x: 0.8, y: 0.5 },
  });
  assert.strictEqual(rightAngleRes.isValid, true);
  assert.ok(Math.abs(rightAngleRes.includedAngleDeg - EXPECTED_RIGHT_ANGLE_DEG) < ANGLE_TOLERANCE_DEG);
  assert.ok(Math.abs(rightAngleRes.displayAngleDeg - EXPECTED_RIGHT_ANGLE_DEG) < ANGLE_TOLERANCE_DEG);
  assert.strictEqual(rightAngleRes.aspectCorrected, false);

  // 2. Angolo piatto 180° e protezione IEEE-754 su vettori quasi collineari
  const straightRes = calculateTrigonometricAngle({
    proximal: { x: 0.2, y: 0.5 },
    vertex: { x: 0.5, y: 0.5 },
    distal: { x: 0.8, y: 0.5 },
  });
  assert.strictEqual(straightRes.isValid, true);
  assert.ok(Math.abs(straightRes.includedAngleDeg - EXPECTED_STRAIGHT_ANGLE_DEG) < ANGLE_TOLERANCE_DEG);
  assert.ok(Number.isFinite(straightRes.displayAngleDeg));

  // 3. Angolo 0° (vettori sovrapposti nella stessa direzione con lunghezze distinte)
  const zeroRes = calculateTrigonometricAngle({
    proximal: { x: 0.5, y: 0.2 },
    vertex: { x: 0.5, y: 0.6 },
    distal: { x: 0.5, y: 0.4 },
  });
  assert.strictEqual(zeroRes.isValid, true);
  assert.ok(Math.abs(zeroRes.includedAngleDeg - EXPECTED_ZERO_ANGLE_DEG) < ANGLE_TOLERANCE_DEG);

  // 4. Convenzione FLEXION_COMPLEMENT (180° - theta)
  const complement120 = convertAngleConvention(EXPECTED_INCLUDED_120_DEG, 'FLEXION_COMPLEMENT');
  assert.ok(Math.abs(complement120 - EXPECTED_COMPLEMENT_60_DEG) < ANGLE_TOLERANCE_DEG);

  // 5. Correzione isotropica 16:9 (dx = 0.18 in 16:9 equivale a 0.18 * 16/9 = 0.32 verticale -> 90°)
  const aspect169Res = calculateTrigonometricAngle(
    {
      proximal: { x: 0.5, y: 0.2 },
      vertex: { x: 0.5, y: 0.52 },
      distal: { x: 0.68, y: 0.52 },
    },
    { aspectRatio: ASPECT_RATIO_16_9 }
  );
  assert.strictEqual(aspect169Res.isValid, true);
  assert.strictEqual(aspect169Res.aspectCorrected, true);
  assert.ok(Math.abs(aspect169Res.includedAngleDeg - EXPECTED_RIGHT_ANGLE_DEG) < ANGLE_TOLERANCE_DEG);

  // 6. Guardia segmenti degeneri (marker coincidenti)
  const degenerateRes = calculateTrigonometricAngle({
    proximal: { x: 0.5, y: 0.5 },
    vertex: { x: 0.5, y: 0.5 },
    distal: { x: 0.7, y: 0.7 },
  });
  assert.strictEqual(degenerateRes.isValid, false);
  assert.strictEqual(degenerateRes.errorCode, 'DEGENERATE_SEGMENTS');

  // 7. Guardia coordinate fuori range [0..1] o NaN
  const invalidCoordRes = calculateTrigonometricAngle({
    proximal: { x: Number.NaN, y: 0.2 },
    vertex: { x: 0.5, y: 0.5 },
    distal: { x: 0.8, y: 0.5 },
  });
  assert.strictEqual(invalidCoordRes.isValid, false);
  assert.strictEqual(invalidCoordRes.errorCode, 'INVALID_COORDINATES');

  const outOfBoundsRes = calculateTrigonometricAngle({
    proximal: { x: 1.2, y: 0.2 },
    vertex: { x: 0.5, y: 0.5 },
    distal: { x: 0.8, y: 0.5 },
  });
  assert.strictEqual(outOfBoundsRes.isValid, false);
  assert.strictEqual(outOfBoundsRes.errorCode, 'INVALID_COORDINATES');
}

/**
 * Verifica il rendering SSR di JointAngleReadoutCard nei vari stati (valido, null, errore).
 */
function testJointAngleReadoutCardSsr(): void {
  console.log('[2/3] Testing JointAngleReadoutCard SSR states...');
  const kneeMeta = getJointPresetMeta('KNEE');

  const validResult = calculateTrigonometricAngle(
    {
      proximal: { x: 0.5, y: 0.2 },
      vertex: { x: 0.5, y: 0.5 },
      distal: { x: 0.8, y: 0.5 },
    },
    { convention: 'INCLUDED_ANGLE' }
  );

  const validHtml = renderToStaticMarkup(
    React.createElement(JointAngleReadoutCard, {
      jointMeta: kneeMeta,
      convention: 'INCLUDED_ANGLE',
      angleResult: validResult,
      placedPointsCount: 3,
      savedMeasurements: [],
    })
  );
  assert.ok(validHtml.includes('Ginocchio'));
  assert.ok(validHtml.includes('90,0°'));
  assert.ok(validHtml.includes('eseguito interamente in locale sul dispositivo'));
  assert.strictEqual(EMOJI_PATTERN.test(validHtml), false);
  assert.strictEqual(/\bundefined\b|\bNaN\b/.test(validHtml), false);

  const emptyHtml = renderToStaticMarkup(
    React.createElement(JointAngleReadoutCard, {
      jointMeta: kneeMeta,
      convention: 'INCLUDED_ANGLE',
      angleResult: null,
      placedPointsCount: 1,
      savedMeasurements: [],
    })
  );
  assert.ok(emptyHtml.includes('--°'));
  assert.ok(emptyHtml.includes('Marker posizionati: 1 / 3'));

  const errorResult = calculateTrigonometricAngle({
    proximal: { x: 0.5, y: 0.5 },
    vertex: { x: 0.5, y: 0.5 },
    distal: { x: 0.8, y: 0.5 },
  });
  const errorHtml = renderToStaticMarkup(
    React.createElement(JointAngleReadoutCard, {
      jointMeta: kneeMeta,
      convention: 'INCLUDED_ANGLE',
      angleResult: errorResult,
      placedPointsCount: 3,
      savedMeasurements: [],
    })
  );
  assert.ok(errorHtml.includes('role="alert"'));
  assert.ok(errorHtml.includes('distanzia i marker'));
}

/**
 * Verifica il rendering SSR di DeterministGoniometerView e AnalysisView in Tier 1 Consumer.
 */
function testTier1AnalysisAndGoniometerSsr(): void {
  console.log('[3/3] Testing DeterministGoniometerView and Tier 1 AnalysisView SSR...');

  const goniometerHtml = renderToStaticMarkup(
    React.createElement(
      AthleteProvider,
      null,
      React.createElement(DeterministGoniometerView)
    )
  );
  assert.ok(goniometerHtml.includes('Goniometro video'));
  assert.ok(goniometerHtml.includes('Carica Video o Foto Locale'));
  assert.ok(goniometerHtml.includes('Seleziona articolazione'));
  assert.strictEqual(EMOJI_PATTERN.test(goniometerHtml), false);
  assert.strictEqual(/\bundefined\b|\bNaN\b/.test(goniometerHtml), false);

  const tier1AnalysisHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      {
        defaultTier: TIER_LEVEL_CONSUMER,
        defaultRole: 'athlete',
        persistState: false,
        simulatorEnabled: false,
      },
      React.createElement(
        AthleteProvider,
        null,
        React.createElement(
          BleProvider,
          null,
          React.createElement(AnalysisView)
        )
      )
    )
  );
  assert.ok(tier1AnalysisHtml.includes('Revisione Biomeccanica Angoli Principali'));
  assert.ok(tier1AnalysisHtml.includes('Trigonometria deterministica'));
  assert.ok(tier1AnalysisHtml.includes('LETTURA GONIOMETRICA'));
  assert.strictEqual(tier1AnalysisHtml.includes('Samozino'), false);
  assert.strictEqual(EMOJI_PATTERN.test(tier1AnalysisHtml), false);
  assert.strictEqual(/\bundefined\b|\bNaN\b/.test(tier1AnalysisHtml), false);
}

function main(): void {
  console.log('=== RUNNING TASK-024 DETERMINISTIC GONIOMETER TEST SUITE ===');
  testTrigonometricAngleEngine();
  testJointAngleReadoutCardSsr();
  testTier1AnalysisAndGoniometerSsr();
  console.log('ALL TASK-024 DETERMINISTIC GONIOMETER TESTS PASSED.');
}

main();
