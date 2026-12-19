/**
 * tests/kinepose-gait-task027.test.ts
 * Suite di test unitari e SSR per TASK-027 (Kinepose Kinematic Viewport & Sprint Gait Cockpit — FLOW-4C #16 Tier 3):
 * 1. Calibrazione omografica planare 3x3 (`computePlanarHomography` & `projectWorldToNormalized`):
 *    mappatura esatta dei 4 vertici a terra e rigetto (`null`) per < 4 punti o punti collineari
 * 2. Client BFF `videoBiomechanicsClient.analyzeBiomechanics`:
 *    gating Tier 3 (`ERR_BIOMECHANICS_TIER3_ONLY`), Silo 2 (`ERR_BIOMECHANICS_SILO2_REQUIRED`),
 *    `tenMeterTimeS: null` e `stepLengthM: null` se non calibrato vs valori numerici se calibrato,
 *    cap filmstrip server-side <= 20 e watermark forense
 * 3. Rendering SSR di `HeroKpiStrip` (`--` non calibrato vs calibrato), `BilateralJointMatrix` (gradi interi),
 *    `SprintProfileRadarCard`, `StrideWaveformCard`, `FilmstripTimelineScrubber` e `SprintGaitCockpitView`
 *    (Tier 3 sbloccato vs Tier 2 `FeatureGate`, zero emoji, zero undefined/NaN).
 */

import assert from 'node:assert';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AthleteProvider } from '../src/context/AthleteContext.tsx';
import { BleProvider } from '../src/context/BleContext.tsx';
import { TierProvider } from '../src/context/TierContext.tsx';
import {
  BilateralJointMatrix,
  DEFAULT_GROUND_CALIBRATION_POINTS,
  FilmstripTimelineScrubber,
  HeroKpiStrip,
  SprintGaitCockpitView,
  SprintProfileRadarCard,
  StrideWaveformCard,
  computePlanarHomography,
  projectWorldToNormalized,
} from '../src/features/analysis/video-biomechanics/index.ts';
import { ApiGatewayError } from '../src/services/api/contracts.ts';
import {
  ERR_BIOMECHANICS_SILO2_REQUIRED,
  ERR_BIOMECHANICS_TIER3_ONLY,
  MAX_SERVER_FILMSTRIP_THUMBS,
  createVideoBiomechanicsClient,
} from '../src/services/api/video-biomechanics-client.ts';
import {
  SILO1_PRO,
  SILO2_CLUB_BUNKER,
  TIER_LEVEL_ELITE,
  TIER_LEVEL_PRO,
} from '../src/types/tier.ts';

const EMOJI_PATTERN = /\p{Extended_Pictographic}/u;
const PROJECTION_TOLERANCE = 1e-4;

/**
 * 1. Verifica risolutore omografico 3x3 a 4 punti e guardie di singolarita.
 */
function testHomographySolverAndGuards(): void {
  console.log('[1/3] Testing 4-point planar homography solver and singularity guards...');

  const matrix = computePlanarHomography(DEFAULT_GROUND_CALIBRATION_POINTS);
  assert.ok(matrix !== null, 'La matrice omografica 4-punti valida non deve essere null');

  for (const pt of DEFAULT_GROUND_CALIBRATION_POINTS) {
    const projected = projectWorldToNormalized(matrix, pt.worldX, pt.worldY);
    assert.ok(projected !== null);
    assert.ok(Math.abs(projected.x - pt.imageX) < PROJECTION_TOLERANCE);
    assert.ok(Math.abs(projected.y - pt.imageY) < PROJECTION_TOLERANCE);
  }

  // Guardia < 4 punti
  assert.strictEqual(
    computePlanarHomography(DEFAULT_GROUND_CALIBRATION_POINTS.slice(0, 3)),
    null
  );

  // Guardia punti collineari (matrice singolare)
  const collinear = [
    { id: 'c1', label: 'c1', imageX: 0.1, imageY: 0.5, worldX: 0, worldY: 0 },
    { id: 'c2', label: 'c2', imageX: 0.3, imageY: 0.5, worldX: 2, worldY: 0 },
    { id: 'c3', label: 'c3', imageX: 0.6, imageY: 0.5, worldX: 6, worldY: 0 },
    { id: 'c4', label: 'c4', imageX: 0.9, imageY: 0.5, worldX: 10, worldY: 0 },
  ];
  assert.strictEqual(computePlanarHomography(collinear), null);
}

/**
 * 2. Verifica gating Tier 3 / Silo 2 e gating metrico sulla calibrazione omografica.
 */
async function testVideoBiomechanicsClientAndCalibrationGate(): Promise<void> {
  console.log('[2/3] Testing VideoBiomechanicsClient Tier 3 / Silo 2 gating and calibration gate...');
  const client = createVideoBiomechanicsClient({ cloudEnabled: false });

  let tierRejected = false;
  try {
    await client.analyzeBiomechanics({
      tier: TIER_LEVEL_PRO,
      siloPartition: SILO2_CLUB_BUNKER,
      clubId: 'CLUB_01',
      athleteId: 'ath_01',
      fps: 60,
      isCalibrated: false,
    });
  } catch (err: unknown) {
    tierRejected =
      err instanceof ApiGatewayError &&
      err.status === 403 &&
      err.details?.errorCode === ERR_BIOMECHANICS_TIER3_ONLY;
  }
  assert.strictEqual(tierRejected, true, 'Tier 2 deve ricevere 403 ERR_BIOMECHANICS_TIER3_ONLY');

  let siloRejected = false;
  try {
    await client.analyzeBiomechanics({
      tier: TIER_LEVEL_ELITE,
      siloPartition: SILO1_PRO,
      clubId: 'CLUB_01',
      athleteId: 'ath_01',
      fps: 60,
      isCalibrated: false,
    });
  } catch (err: unknown) {
    siloRejected =
      err instanceof ApiGatewayError &&
      err.status === 403 &&
      err.details?.errorCode === ERR_BIOMECHANICS_SILO2_REQUIRED;
  }
  assert.strictEqual(siloRejected, true, 'Silo diverso da Silo 2 deve ricevere 403 ERR_BIOMECHANICS_SILO2_REQUIRED');

  const uncalibratedRes = await client.analyzeBiomechanics({
    tier: TIER_LEVEL_ELITE,
    siloPartition: SILO2_CLUB_BUNKER,
    clubId: 'CLUB_01',
    athleteId: 'ath_01',
    fps: 120,
    isCalibrated: false,
    homographyMatrix: null,
  });
  assert.strictEqual(uncalibratedRes.data.isCalibrated, false);
  assert.strictEqual(uncalibratedRes.data.kpis.tenMeterTimeS, null);
  assert.strictEqual(uncalibratedRes.data.kpis.stepLengthM, null);
  assert.ok(uncalibratedRes.data.filmstripThumbnails.length <= MAX_SERVER_FILMSTRIP_THUMBS);
  assert.ok(uncalibratedRes.data.forensicWatermark.includes('T7-ELITE'));

  const matrix = computePlanarHomography(DEFAULT_GROUND_CALIBRATION_POINTS);
  const calibratedRes = await client.analyzeBiomechanics({
    tier: TIER_LEVEL_ELITE,
    siloPartition: SILO2_CLUB_BUNKER,
    clubId: 'CLUB_01',
    athleteId: 'ath_01',
    fps: 60,
    isCalibrated: true,
    calibrationPoints: DEFAULT_GROUND_CALIBRATION_POINTS,
    homographyMatrix: matrix,
  });
  assert.strictEqual(calibratedRes.data.isCalibrated, true);
  assert.strictEqual(calibratedRes.data.kpis.tenMeterTimeS, 1.36);
  assert.strictEqual(calibratedRes.data.kpis.stepLengthM, 2.3);
}

/**
 * 3. Verifica rendering SSR delle 5 fasce Kinepose e gating Tier 3 vs Tier 2.
 */
async function testSsrKineposeComponentsAndTierGate(): Promise<void> {
  console.log('[3/3] Testing SSR rendering of TASK-027 Kinepose bands and Tier 3 FeatureGate...');
  const client = createVideoBiomechanicsClient({ cloudEnabled: false });
  const matrix = computePlanarHomography(DEFAULT_GROUND_CALIBRATION_POINTS);
  const calibratedRes = await client.analyzeBiomechanics({
    tier: TIER_LEVEL_ELITE,
    siloPartition: SILO2_CLUB_BUNKER,
    clubId: 'CLUB_01',
    athleteId: 'ath_01',
    fps: 60,
    isCalibrated: true,
    homographyMatrix: matrix,
  });

  const uncalStripHtml = renderToStaticMarkup(
    React.createElement(HeroKpiStrip, {
      kpis: {
        tenMeterTimeS: null,
        contactGctMs: 133,
        flightTimeMs: 167,
        stepLengthM: null,
        temporalUncertaintyMs: 16.7,
      },
      isCalibrated: false,
    })
  );
  assert.ok(uncalStripHtml.includes('--'));
  assert.ok(uncalStripHtml.includes('Calibrazione 4 punti richiesta'));

  const calStripHtml = renderToStaticMarkup(
    React.createElement(HeroKpiStrip, {
      kpis: calibratedRes.data.kpis,
      isCalibrated: true,
    })
  );
  assert.ok(calStripHtml.includes('1,36') || calStripHtml.includes('1.36'));
  assert.ok(calStripHtml.includes('2,30') || calStripHtml.includes('2.30'));

  const matrixHtml = renderToStaticMarkup(
    React.createElement(BilateralJointMatrix, {
      angles: calibratedRes.data.frames[0].jointAngles,
    })
  );
  assert.ok(matrixHtml.includes('Ginocchio'));
  assert.ok(matrixHtml.includes('Gomito'));
  assert.ok(matrixHtml.includes('°'));

  const radarHtml = renderToStaticMarkup(
    React.createElement(SprintProfileRadarCard, {
      profile: calibratedRes.data.sprintProfile,
    })
  );
  assert.ok(radarHtml.includes('DRIVER'));
  assert.ok(radarHtml.includes('44% a terra'));

  const strideHtml = renderToStaticMarkup(
    React.createElement(StrideWaveformCard, {
      waveform: calibratedRes.data.strideWaveform,
    })
  );
  assert.ok(strideHtml.includes('107° destra, media'));
  assert.ok(strideHtml.includes('102° sinistra, media'));

  const scrubberHtml = renderToStaticMarkup(
    React.createElement(FilmstripTimelineScrubber, {
      thumbnails: calibratedRes.data.filmstripThumbnails,
      durationSec: calibratedRes.data.durationSec,
      currentFrameIndex: 0,
      totalFrames: calibratedRes.data.frames.length,
      currentTimeSec: 0,
      playbackRate: 0.5,
      events: calibratedRes.data.events,
      showGrid: true,
      isCalibrating: false,
      isCalibrated: true,
      onSelectFrameIndex: () => undefined,
      onChangePlaybackRate: () => undefined,
      onToggleGrid: () => undefined,
      onToggleCalibration: () => undefined,
      onExportSnapshot: () => undefined,
    })
  );
  assert.ok(scrubberHtml.includes('Salva immagine PNG'));

  const tier3Html = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: TIER_LEVEL_ELITE, defaultRole: 'sc_coach', persistState: false },
      React.createElement(
        AthleteProvider,
        null,
        React.createElement(
          BleProvider,
          { allowedTier: TIER_LEVEL_ELITE },
          React.createElement(SprintGaitCockpitView)
        )
      )
    )
  );
  assert.ok(tier3Html.includes('kinepose-cockpit-root'));
  assert.ok(tier3Html.includes('Non calibrato (10 m e passo non disponibili)'));
  assert.strictEqual(EMOJI_PATTERN.test(tier3Html), false);
  assert.strictEqual(/\bundefined\b|\bNaN\b/.test(tier3Html), false);

  const tier2LockedHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: TIER_LEVEL_PRO, defaultRole: 'sc_coach', persistState: false },
      React.createElement(
        AthleteProvider,
        null,
        React.createElement(
          BleProvider,
          { allowedTier: TIER_LEVEL_PRO },
          React.createElement(SprintGaitCockpitView)
        )
      )
    )
  );
  assert.ok(tier2LockedHtml.includes('Piano Elite'));
  assert.strictEqual(tier2LockedHtml.includes('kinepose-cockpit-root'), false);
}

async function main(): Promise<void> {
  console.log('=== RUNNING TASK-027 KINEPOSE GAIT COCKPIT TEST SUITE ===');
  testHomographySolverAndGuards();
  await testVideoBiomechanicsClientAndCalibrationGate();
  await testSsrKineposeComponentsAndTierGate();
  console.log('ALL TASK-027 KINEPOSE GAIT COCKPIT TESTS PASSED.');
}

main().catch((err: unknown) => {
  console.error('TASK-027 TEST SUITE FAILED:', err);
  process.exit(1);
});
