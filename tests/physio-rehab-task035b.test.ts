/**
 * tests/physio-rehab-task035b.test.ts
 * Suite di test unitari, sicurezza Art. 348 c.p. / GDPR Art. 9, VAS/ROM red flag,
 * protocolli cli_01..cli_32, routing '#riabilitazione' e SSR per TASK-035B.
 * Conforme a Regola 01 (strict TS, zero any, zero emoji) e Regola 11.
 */

import assert from 'node:assert';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { kneeClinicalExercises } from '../src/data/exercises/clinical-knee.ts';
import { InMemoryStorageEngine } from '../src/services/storage/in-memory-storage.ts';
import { AthleteScopedStorageService } from '../src/services/storage/athlete-scoped-storage.ts';
import { ApiGatewayError } from '../src/services/api/contracts.ts';
import {
  ERR_PHYSIO_CLINICAL_ROLE_REQUIRED,
  ERR_PHYSIO_INVALID_PROTOCOL_ID,
  ERR_PHYSIO_INVALID_ROM,
  ERR_PHYSIO_INVALID_VAS,
  ERR_PHYSIO_RTP_BLOCKED,
  ERR_PHYSIO_TIER2_REQUIRED,
  createPhysioRehabClient,
  evaluateRtpAdvancementCriteria,
  isValidClinicalKneeProtocolId,
} from '../src/services/api/physio-rehab-client.ts';
import { resolveModuleFromHash } from '../src/components/layout/navigation-config.tsx';
import { TierProvider } from '../src/context/TierContext.tsx';
import { AthleteProvider } from '../src/context/AthleteContext.tsx';
import { PhysioRehabView } from '../src/features/physio/PhysioRehabView.tsx';
import { VasPainSeriesCard } from '../src/features/physio/VasPainSeriesCard.tsx';
import { RomProgressionTracker } from '../src/features/physio/RomProgressionTracker.tsx';
import { KneeProtocolPrescriptionPanel } from '../src/features/physio/KneeProtocolPrescriptionPanel.tsx';
import {
  SILO1_CONSUMER,
  SILO1_PRO,
  SILO2_CLUB_BUNKER,
  TIER_LEVEL_CONSUMER,
  TIER_LEVEL_ELITE,
  TIER_LEVEL_PRO,
} from '../src/types/tier.ts';

const EMOJI_PATTERN = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
const FORBIDDEN_UI_PATTERN =
  /\b(?:silo[123]_[a-z0-9_]*|silo\s*[123]|partizion[ei]|task-\d+|adr-\d+|flow-[a-z0-9-]+|tier[123]|cockpit)\b/i;

/**
 * Verifica routing hash e validazione di tutti i 32 protocolli clinici del ginocchio.
 */
function testRoutingAndProtocolCatalog(): void {
  assert.strictEqual(resolveModuleFromHash('#riabilitazione'), 'physio_rehab');
  assert.strictEqual(resolveModuleFromHash('#physio'), 'physio_rehab');
  assert.strictEqual(resolveModuleFromHash('#physio_rehab'), 'physio_rehab');

  assert.strictEqual(kneeClinicalExercises.length, 32);
  for (const ex of kneeClinicalExercises) {
    assert.strictEqual(isValidClinicalKneeProtocolId(ex.id), true, `ID clinico atteso valido: ${ex.id}`);
  }
  assert.strictEqual(isValidClinicalKneeProtocolId('ch_01'), false);
  assert.strictEqual(isValidClinicalKneeProtocolId('invalid_id'), false);
}

/**
 * Verifica blocco accesso Tier 1 e profili non sanitari (Art. 348 c.p. / GDPR Art. 9).
 */
async function testClinicalAccessGuards(): Promise<void> {
  const storage = new AthleteScopedStorageService(new InMemoryStorageEngine());
  const client = createPhysioRehabClient({ storageService: storage });

  await assert.rejects(
    async () =>
      client.getWorkspace({
        tier: TIER_LEVEL_CONSUMER,
        role: 'athlete',
        siloPartition: SILO1_CONSUMER,
        athleteId: 'ath_1',
      }),
    (err: unknown) =>
      err instanceof ApiGatewayError &&
      err.status === 403 &&
      err.details?.errorCode === ERR_PHYSIO_TIER2_REQUIRED
  );

  for (const nonClinicalRole of ['athlete', 'head_coach', 'sc_coach', 'match_analyst'] as const) {
    await assert.rejects(
      async () =>
        client.getWorkspace({
          tier: TIER_LEVEL_ELITE,
          role: nonClinicalRole,
          siloPartition: SILO2_CLUB_BUNKER,
          athleteId: 'ath_1',
        }),
      (err: unknown) =>
        err instanceof ApiGatewayError &&
        err.status === 403 &&
        err.details?.errorCode === ERR_PHYSIO_CLINICAL_ROLE_REQUIRED
    );
  }
}

/**
 * Verifica serie VAS/ROM, validazione range, red flag automatica, protocolli cli_01..32 e RTP.
 */
async function testVasRomRedFlagsAndRtpWorkflow(): Promise<void> {
  const storage = new AthleteScopedStorageService(new InMemoryStorageEngine());
  const client = createPhysioRehabClient({ storageService: storage });
  const ctx = {
    tier: TIER_LEVEL_PRO,
    role: 'physiotherapist' as const,
    siloPartition: SILO1_PRO,
    athleteId: 'ath_knee_1',
    athleteName: 'Luca Rossi',
  };

  // Validazione fuori range VAS / ROM
  await assert.rejects(
    async () => client.recordVasSession({ ...ctx, vasPre: 2, vasPost: 11 }),
    (err: unknown) =>
      err instanceof ApiGatewayError && err.details?.errorCode === ERR_PHYSIO_INVALID_VAS
  );
  await assert.rejects(
    async () =>
      client.recordRomSession({
        ...ctx,
        jointLabel: 'Ginocchio',
        movementLabel: 'Flessione',
        romPreDeg: 100,
        romPostDeg: 210,
      }),
    (err: unknown) =>
      err instanceof ApiGatewayError && err.details?.errorCode === ERR_PHYSIO_INVALID_ROM
  );
  await assert.rejects(
    async () =>
      client.assignKneeProtocol({
        ...ctx,
        exerciseId: 'ch_01',
        targetSets: 3,
        targetRepsOrSec: '10',
      }),
    (err: unknown) =>
      err instanceof ApiGatewayError && err.details?.errorCode === ERR_PHYSIO_INVALID_PROTOCOL_ID
  );

  // Seduta VAS in peggioramento (+3) -> scatta red flag e blocca avanzamento RTP
  const badVas = await client.recordVasSession({ ...ctx, vasPre: 2, vasPost: 5, notes: 'Dolore acuto' });
  assert.ok(badVas.data.activeRedFlag !== null);
  assert.strictEqual(badVas.data.activeRedFlag.severity, 'hard_stop');
  assert.strictEqual(evaluateRtpAdvancementCriteria(badVas.data).canAdvance, false);

  await assert.rejects(
    async () => client.advanceRtpPhase(ctx),
    (err: unknown) =>
      err instanceof ApiGatewayError && err.details?.errorCode === ERR_PHYSIO_RTP_BLOCKED
  );

  // Seduta VAS controllata (1 -> 1) e perdita ROM (-15°) -> scatta red flag ROM
  await client.recordVasSession({ ...ctx, vasPre: 1, vasPost: 1 });
  const badRom = await client.recordRomSession({
    ...ctx,
    jointLabel: 'Ginocchio',
    movementLabel: 'Flessione ginocchio',
    romPreDeg: 120,
    romPostDeg: 105,
    source: 'goniometer',
  });
  assert.strictEqual(badRom.data.romSessions[0].deltaRomDeg, -15);
  assert.ok(badRom.data.activeRedFlag !== null);

  // Recupero ROM (+8°) -> rimuove red flag e consente avanzamento RTP
  const recovered = await client.recordRomSession({
    ...ctx,
    jointLabel: 'Ginocchio',
    movementLabel: 'Flessione ginocchio',
    romPreDeg: 112,
    romPostDeg: 120,
    source: 'goniometer',
  });
  assert.strictEqual(recovered.data.activeRedFlag, null);
  assert.strictEqual(evaluateRtpAdvancementCriteria(recovered.data).canAdvance, true);

  // Prescrizione protocollo cli_01
  const assigned = await client.assignKneeProtocol({
    ...ctx,
    exerciseId: 'cli_01',
    targetSets: 3,
    targetRepsOrSec: '30 s',
    romLimitDeg: 60,
  });
  assert.strictEqual(assigned.data.prescriptions.length, 1);
  assert.strictEqual(assigned.data.prescriptions[0].exerciseId, 'cli_01');

  // Avanzamento RTP a subacute_reconditioning
  const advanced = await client.advanceRtpPhase(ctx);
  assert.strictEqual(advanced.data.currentRtpPhase, 'subacute_reconditioning');
}

/**
 * Verifica SSR dei componenti e rispetto di Regola 01 e Regola 11.
 */
function testSsrAndRule11(): void {
  const blockedCoach = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: TIER_LEVEL_PRO, defaultRole: 'head_coach', persistState: false },
      React.createElement(AthleteProvider, null, React.createElement(PhysioRehabView))
    )
  );
  assert.ok(blockedCoach.includes('Accesso riservato al personale sanitario'));

  const allowedPhysio = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: TIER_LEVEL_PRO, defaultRole: 'physiotherapist', persistState: false },
      React.createElement(AthleteProvider, null, React.createElement(PhysioRehabView))
    )
  );
  assert.ok(allowedPhysio.includes('Riabilitazione fisioterapica'));
  assert.ok(allowedPhysio.includes('Scala VAS'));
  assert.ok(allowedPhysio.includes('Escursione articolare (ROM)'));

  const vasHtml = renderToStaticMarkup(
    React.createElement(VasPainSeriesCard, {
      sessions: [
        { sessionId: 'v1', dateIso: '2026-12-24', vasPre: 2, vasPost: 1, deltaVas: -1 },
      ],
      onRecordSession: () => undefined,
    })
  );
  const romHtml = renderToStaticMarkup(
    React.createElement(RomProgressionTracker, {
      sessions: [
        {
          sessionId: 'r1',
          dateIso: '2026-12-24',
          jointLabel: 'Ginocchio',
          movementLabel: 'Flessione ginocchio',
          romPreDeg: 110,
          romPostDeg: 118,
          deltaRomDeg: 8,
          source: 'goniometer',
        },
      ],
      onRecordRom: () => undefined,
    })
  );
  const protocolHtml = renderToStaticMarkup(
    React.createElement(KneeProtocolPrescriptionPanel, {
      currentRtpPhase: 'acute_protection',
      rtpEvaluation: { canAdvance: true, nextPhase: 'subacute_reconditioning', blockingReasons: [] },
      prescriptions: [],
      onAssignProtocol: () => undefined,
      onRemoveProtocol: () => undefined,
      onAdvanceRtpPhase: () => undefined,
    })
  );

  for (const html of [blockedCoach, allowedPhysio, vasHtml, romHtml, protocolHtml]) {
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
  testRoutingAndProtocolCatalog();
  await testClinicalAccessGuards();
  await testVasRomRedFlagsAndRtpWorkflow();
  testSsrAndRule11();
  console.log('OK: tutti i test di TASK-035B sono stati superati.');
}

runAll().catch((err: unknown) => {
  console.error('FAIL: test TASK-035B fallito:', err);
  process.exit(1);
});
