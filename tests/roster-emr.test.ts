/**
 * tests/roster-emr.test.ts
 * Suite unitaria rigorosa per TASK-014 (Roster Management, Cartella Clinica EMR & Semaforo RTP):
 * - Mapping deterministico 4 stati `AthleticAvailabilityStatus` -> 3 colori semaforo RTP
 * - Proiezione pubblica roster: cap Tier 2 `MAX_ATHLETES_TIER2` (50) su `silo1_pro` vs illimitato su `silo2_club_bunker`
 * - Segregazione ermetica GDPR Art. 9 & Art. 348 c.p.: blocco HTTP 403 per ruoli non clinici o senza licenza
 * - Delega triage carichi via `LocalSimulationAdapter.analyzeClinicalRisk` (zero import `risk-analyzer` in UI)
 * - Smoke test SSR `renderToStaticMarkup` su `RtpStatusTrafficLight`, `InjuryRegisterTable`,
 *   `AthleteMedicalRecordDrawer` e `RosterListView` (Tier 1 bloccato vs Tier 2/3 sbloccato)
 */

import assert from 'node:assert';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { asKilograms } from '../src/types/physics';
import {
  type Athlete,
  AVAILABILITY_CAUTION,
  AVAILABILITY_FIT,
  AVAILABILITY_INJURED,
  AVAILABILITY_REHAB,
} from '../src/types/athlete';
import {
  MAX_ATHLETES_TIER2,
  SENSITIVITY_STANDARD,
  SILO1_PRO,
  SILO2_CLUB_BUNKER,
} from '../src/types/tier';
import {
  canAccessMedicalRecord,
  HEADER_SILO_PARTITION,
  HttpRosterEmrClient,
  isApiGatewayError,
  LocalRosterEmrSimulationClient,
  LocalSimulationAdapter,
  projectAthletesToPublicRoster,
  ROSTER_ERROR_EMR_DENIED,
} from '../src/services/api';
import { AthleteProvider, TierProvider } from '../src/context';
import {
  AthleteMedicalRecordDrawer,
  EMR_GDPR_DENIED_MESSAGE,
  InjuryRegisterTable,
  mapAvailabilityToTrafficLight,
  RosterListView,
  RtpStatusTrafficLight,
} from '../src/features/roster';
import { isRosterHash } from '../src/App';

function buildSyntheticRoster(count: number): Athlete[] {
  const list: Athlete[] = [];
  for (let i = 1; i <= count; i += 1) {
    list.push({
      id: `ath_syn_${i}`,
      name: `Atleta`,
      surname: `Numero_${i}`,
      tier: 'tier2',
      siloPartition: SILO1_PRO,
      sensitivityClass: SENSITIVITY_STANDARD,
      tacticalRole: 'central_midfielder',
      availabilityStatus: i % 4 === 0 ? 'injured' : i % 3 === 0 ? 'rehab' : i % 2 === 0 ? 'caution' : 'fit',
      currentWeightKg: asKilograms(75),
      optInResearchWarehouse: false,
    });
  }
  return list;
}

async function main(): Promise<void> {
  const simClient = new LocalRosterEmrSimulationClient();

  // 1. Mapping deterministico 4 stati -> 3 colori semaforo RTP
  assert.strictEqual(mapAvailabilityToTrafficLight(AVAILABILITY_FIT).color, 'green');
  assert.strictEqual(mapAvailabilityToTrafficLight(AVAILABILITY_FIT).colorLabel, 'VERDE');
  assert.strictEqual(mapAvailabilityToTrafficLight(AVAILABILITY_CAUTION).color, 'yellow');
  assert.strictEqual(mapAvailabilityToTrafficLight(AVAILABILITY_CAUTION).colorLabel, 'GIALLO');
  assert.strictEqual(mapAvailabilityToTrafficLight(AVAILABILITY_REHAB).color, 'yellow');
  assert.strictEqual(mapAvailabilityToTrafficLight(AVAILABILITY_REHAB).colorLabel, 'GIALLO');
  assert.strictEqual(mapAvailabilityToTrafficLight(AVAILABILITY_INJURED).color, 'red');
  assert.strictEqual(mapAvailabilityToTrafficLight(AVAILABILITY_INJURED).colorLabel, 'ROSSO');

  // 2. Cap Tier 2 Pro (MAX_ATHLETES_TIER2 = 50) vs Tier 3 Bunker
  const athletes55 = buildSyntheticRoster(55);
  const tier2Cap50 = projectAthletesToPublicRoster(
    athletes55.slice(0, MAX_ATHLETES_TIER2),
    'tier2',
    SILO1_PRO
  );
  assert.strictEqual(tier2Cap50.items.length, 50);
  assert.strictEqual(tier2Cap50.capExceeded, false);
  assert.strictEqual(tier2Cap50.maxAllowed, MAX_ATHLETES_TIER2);

  const tier2Overflow = projectAthletesToPublicRoster(athletes55, 'tier2', SILO1_PRO);
  assert.strictEqual(tier2Overflow.items.length, MAX_ATHLETES_TIER2);
  assert.strictEqual(tier2Overflow.totalCount, 55);
  assert.strictEqual(tier2Overflow.capExceeded, true);
  assert.strictEqual(tier2Overflow.items[0].siloPartition, SILO1_PRO);

  const tier3Unlimited = projectAthletesToPublicRoster(athletes55, 'tier3', SILO2_CLUB_BUNKER);
  assert.strictEqual(tier3Unlimited.items.length, 55);
  assert.strictEqual(tier3Unlimited.capExceeded, false);
  assert.strictEqual(tier3Unlimited.maxAllowed, null);
  assert.strictEqual(tier3Unlimited.items[0].siloPartition, SILO2_CLUB_BUNKER);

  // Assenza di campi clinici diagnostici nella proiezione pubblica
  const publicKeys = Object.keys(tier2Cap50.items[0]);
  assert.ok(!publicKeys.includes('activeDiagnoses'));
  assert.ok(!publicKeys.includes('injuries'));

  // 3. Segregazione ermetica GDPR Art. 9 & Art. 348 c.p.
  assert.strictEqual(canAccessMedicalRecord('head_coach', true), false);
  assert.strictEqual(canAccessMedicalRecord('sc_coach', true), false);
  assert.strictEqual(canAccessMedicalRecord('admin', true), false);
  assert.strictEqual(canAccessMedicalRecord('team_doctor', false), false);
  assert.strictEqual(canAccessMedicalRecord('team_doctor', true), true);
  assert.strictEqual(canAccessMedicalRecord('physiotherapist', true), true);
  assert.strictEqual(canAccessMedicalRecord('clinical_nutritionist', true), true);

  await assert.rejects(
    async () =>
      simClient.fetchRestrictedMedicalRecord('ath_02', {
        role: 'head_coach',
        hasClinicalLicense: true,
        tier: 'tier3',
        siloPartition: SILO2_CLUB_BUNKER,
      }),
    (error: unknown) =>
      isApiGatewayError(error) &&
      error.status === 403 &&
      error.details?.internalCode === ROSTER_ERROR_EMR_DENIED
  );

  await assert.rejects(
    async () =>
      simClient.fetchRestrictedMedicalRecord('ath_02', {
        role: 'team_doctor',
        hasClinicalLicense: false,
        tier: 'tier3',
        siloPartition: SILO2_CLUB_BUNKER,
      }),
    (error: unknown) =>
      isApiGatewayError(error) &&
      error.status === 403 &&
      error.details?.internalCode === ROSTER_ERROR_EMR_DENIED
  );

  const emrDoctor = await simClient.fetchRestrictedMedicalRecord('ath_02', {
    role: 'team_doctor',
    hasClinicalLicense: true,
    tier: 'tier3',
    siloPartition: SILO2_CLUB_BUNKER,
  });
  assert.strictEqual(emrDoctor.data.athleteId, 'ath_02');
  assert.ok(emrDoctor.data.activeDiagnoses.length >= 1);
  assert.ok(emrDoctor.data.injuries.length >= 1);

  const createdInjury = await simClient.recordInjuryEvent(
    {
      athleteId: 'ath_02',
      injuryType: 'Distorsione caviglia',
      anatomicalSite: 'Caviglia destra',
      eventDateIso: '2026-12-08',
      diagnosisSummary: 'Lesione legamentosa lieve grado I',
      therapyPlan: 'Crioterapia + carico progressivo',
      conditionId: 'ankle_sprain',
      status: 'rehab',
    },
    {
      role: 'physiotherapist',
      hasClinicalLicense: true,
      tier: 'tier2',
      siloPartition: SILO1_PRO,
    }
  );
  assert.strictEqual(createdInjury.data.recordedByRole, 'physiotherapist');

  // 4. Triage clinico delegato via EngineAdapter (ADR-01) e header HTTP Silo
  const engineAdapter = new LocalSimulationAdapter();
  const triage = await engineAdapter.analyzeClinicalRisk({
    athleteId: 'ath_02',
    selectedConditionIds: ['patellar_tendinopathy'],
    siloPartition: SILO2_CLUB_BUNKER,
  });
  assert.ok(triage.data.riskProfile.score >= 0);

  let capturedEmrSilo = '';
  const httpRoster = new HttpRosterEmrClient({
    baseUrl: 'https://api.t7workout.local',
    fetchFn: async (_input: string, init?: RequestInit): Promise<Response> => {
      const hdrs = init?.headers as Record<string, string> | undefined;
      capturedEmrSilo = hdrs?.[HEADER_SILO_PARTITION] ?? '';
      return new Response(JSON.stringify(emrDoctor.data), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    },
  });
  await httpRoster.fetchRestrictedMedicalRecord('ath_02', {
    role: 'team_doctor',
    hasClinicalLicense: true,
    tier: 'tier3',
    siloPartition: SILO2_CLUB_BUNKER,
  });
  assert.strictEqual(capturedEmrSilo, SILO2_CLUB_BUNKER);

  // 5. Hash route & Smoke test SSR renderToStaticMarkup
  assert.strictEqual(isRosterHash('#roster'), true);
  assert.strictEqual(isRosterHash('#cockpit'), false);

  const ledHtml = renderToStaticMarkup(
    React.createElement(RtpStatusTrafficLight, { status: 'rehab' })
  );
  assert.ok(ledHtml.includes('GIALLO'));
  assert.ok(ledHtml.includes('data-rtp-color="yellow"'));

  const injuryTableHtml = renderToStaticMarkup(
    React.createElement(InjuryRegisterTable, {
      athleteId: 'ath_02',
      siloPartition: SILO2_CLUB_BUNKER,
      injuries: emrDoctor.data.injuries,
    })
  );
  assert.ok(injuryTableHtml.includes('Tendinopatia rotulea destra'));
  assert.ok(injuryTableHtml.includes('POST /clinical/triage-impact'));

  const drawerBlockedHtml = renderToStaticMarkup(
    React.createElement(AthleteMedicalRecordDrawer, {
      isOpen: true,
      athleteSummary: tier2Cap50.items[0],
      client: simClient,
      roleOverride: 'head_coach',
      hasClinicalLicenseOverride: true,
      onClose: () => {},
    })
  );
  assert.ok(drawerBlockedHtml.includes(EMR_GDPR_DENIED_MESSAGE));
  assert.ok(!drawerBlockedHtml.includes('Tendinopatia rotulea'));

  const rosterTier2CoachHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      {
        simulatorEnabled: true,
        defaultTier: 'tier2',
        defaultRole: 'sc_coach',
        defaultClinicalLicense: false,
        persistState: false,
      },
      React.createElement(
        AthleteProvider,
        { enforceSingleAthlete: false },
        React.createElement(RosterListView, { clientOverride: simClient })
      )
    )
  );
  assert.ok(rosterTier2CoachHtml.includes('Capacita Tier 2 Pro'));
  assert.ok(rosterTier2CoachHtml.includes('EMR Riservato Staff Sanitario'));
  assert.ok(!rosterTier2CoachHtml.includes('Apri Cartella Clinica EMR'));

  const rosterTier3DoctorHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      {
        simulatorEnabled: true,
        defaultTier: 'tier3',
        defaultRole: 'team_doctor',
        defaultClinicalLicense: true,
        persistState: false,
      },
      React.createElement(
        AthleteProvider,
        { enforceSingleAthlete: false },
        React.createElement(RosterListView, { clientOverride: simClient })
      )
    )
  );
  assert.ok(rosterTier3DoctorHtml.includes('Rosa Enterprise Bunker'));
  assert.ok(rosterTier3DoctorHtml.includes('Apri Cartella Clinica EMR'));

  console.log('roster-emr.test.ts: ALL ASSERTIONS PASSED');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
