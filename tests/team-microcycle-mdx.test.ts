/**
 * tests/team-microcycle-mdx.test.ts
 * Suite di test unitari ed SSR per TASK-022 (Team Microcycle MD-X, Coach Style Cloning & 52-Week Season):
 * - Classificazione automatica Titolari (>= 60 min) vs Riserve (< 60 min)
 * - Generazione microcicli MD-X standard (1 gara) e congestionati (2 e 3 gare) con esercizi reali
 * - Stagione virtualizzata fino a 52 settimane (clamp 1..52)
 * - Gating Tier 3 + silo2_club_bunker per Coach Style Cloning (`coach_methodology_embeddings`, `localVectorStoreUsed: false`)
 * - Avanzamento fasi RTP (6 fasi) con guardia sanitaria Art. 348 c.p. e verifica criteri clinici completi
 * - Rendering SSR di `TeamMicrocycleMDXView` in Tier 3 vs Tier 2 (`FeatureGate`), zero emoji e zero `undefined`/`NaN`.
 */

import assert from 'node:assert';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  COACH_EMBEDDINGS_COLLECTION,
  CONGESTED_THREE_MATCH_WEEK,
  CONGESTED_TWO_MATCH_WEEK,
  DEFAULT_SEASON_WEEKS,
  ERR_MDX_SILO2_REQUIRED,
  ERR_MDX_TIER3_ONLY,
  ERR_RTP_CLINICAL_ROLE_REQUIRED,
  ERR_RTP_CRITERIA_INCOMPLETE,
  MAX_SEASON_WEEKS,
  MINUTES_STARTER_THRESHOLD,
  RTP_TOTAL_PHASES,
  advanceRtpPhaseWithClinicalSignoff,
  buildTeamMicrocyclePlan,
  buildVirtual52WeekSeason,
  classifyPlayerLoadCohort,
  createInitialRtpProtocol,
  createTeamMicrocycleClient,
  syncCoachStyleCloningToBunker,
  type MdxAthleteInput,
} from '../src/services/api/team-microcycle-client';
import {
  ORTHOPEDIC_REHAB_ROLES,
  SILO2_CLUB_BUNKER,
  isBunkerStaffRole,
  isClinicalStaff,
  isOrthopedicRehabClinician,
} from '../src/types/tier';
import type { RtpPhase } from '../src/types/athlete';
import {
  createInitialVaultDualSignRecord,
  eliteVideoFeaClient,
  ELITE_VIDEO_ERROR_INVALID_SIGNER_ROLE,
} from '../src/services/api/elite-video-fea-client';
import {
  COMM_ERROR_DUAL_SIGN_ROLE_MISMATCH,
  LocalCommunicationsSimulationClient,
} from '../src/services/api/communications-client';
import { isApiGatewayError } from '../src/services/api/contracts';
import { InMemoryStorageEngine } from '../src/services/storage/in-memory-storage';
import { SyncQueueService } from '../src/services/storage/sync-queue';
import { TierProvider } from '../src/context/TierContext';
import { AthleteProvider } from '../src/context/AthleteContext';
import { TeamMicrocycleMDXView } from '../src/features/programming/TeamMicrocycleMDXView';
import { mapRtpPhaseToStageNumber } from '../src/features/programming/RtpRehabProtocolPlanner';

const EMOJI_SURROGATE_REGEX = /[\uD800-\uDBFF][\uDC00-\uDFFF]/;

const SAMPLE_ATHLETES: readonly MdxAthleteInput[] = [
  {
    athleteId: 'ath_01',
    athleteName: 'Marco Rossi',
    tacticalRole: 'striker',
    minutesPlayedLastMatch: 90,
    availabilityStatus: 'fit',
  },
  {
    athleteId: 'ath_02',
    athleteName: 'Luca Bianchi',
    tacticalRole: 'central_midfielder',
    minutesPlayedLastMatch: 60,
    availabilityStatus: 'caution',
  },
  {
    athleteId: 'ath_03',
    athleteName: 'Alessandro Esposito',
    tacticalRole: 'center_back',
    minutesPlayedLastMatch: 59,
    availabilityStatus: 'rehab',
  },
  {
    athleteId: 'ath_04',
    athleteName: 'Matteo Ferrari',
    tacticalRole: 'goalkeeper',
    minutesPlayedLastMatch: 0,
    availabilityStatus: 'injured',
  },
];

/**
 * Marca tutti i criteri della fase corrente del protocollo RTP come soddisfatti (`met: true`).
 *
 * @param protocol - Protocollo RTP di ingresso
 * @returns Protocollo con criteri della fase corrente completati
 */
function markCurrentPhaseCriteriaMet(
  protocol: ReturnType<typeof createInitialRtpProtocol>
): ReturnType<typeof createInitialRtpProtocol> {
  return {
    ...protocol,
    phases: protocol.phases.map((phase) =>
      phase.stage === protocol.currentStage
        ? {
            ...phase,
            criteria: phase.criteria.map((c) => ({ ...c, met: true })),
          }
        : phase
    ),
  };
}

/**
 * Verifica che il markup SSR non contenga emoji, `undefined` o `NaN`.
 *
 * @param html - Output HTML prodotto da `renderToStaticMarkup`
 * @param label - Nome vista per diagnostica assert
 */
function assertCleanSsrHtml(html: string, label: string): void {
  assert.ok(html.length > 0, `${label}: markup SSR vuoto`);
  assert.strictEqual(
    EMOJI_SURROGATE_REGEX.test(html),
    false,
    `${label}: rilevate emoji non consentite nel markup SSR`
  );
  assert.strictEqual(
    /\bundefined\b/.test(html),
    false,
    `${label}: rilevata stringa "undefined" nel markup SSR`
  );
  assert.strictEqual(
    /\bNaN\b/.test(html),
    false,
    `${label}: rilevata stringa "NaN" nel markup SSR`
  );
}

async function main(): Promise<void> {
  // 1. Classificazione soglia minutaggio Titolari (>= 60) vs Riserve (< 60)
  assert.strictEqual(MINUTES_STARTER_THRESHOLD, 60);
  assert.strictEqual(classifyPlayerLoadCohort(0), 'substitute_reserve');
  assert.strictEqual(classifyPlayerLoadCohort(32), 'substitute_reserve');
  assert.strictEqual(classifyPlayerLoadCohort(59), 'substitute_reserve');
  assert.strictEqual(classifyPlayerLoadCohort(Number.NaN), 'substitute_reserve');
  assert.strictEqual(classifyPlayerLoadCohort(60), 'starter');
  assert.strictEqual(classifyPlayerLoadCohort(90), 'starter');

  // 2. Microciclo MD-X su 1 gara standard, 2 gare e 3 gare congestionate
  const standardPlan = buildTeamMicrocyclePlan({
    teamId: 'team_pro_01',
    clubId: 'T7-CLUB-BUNKER',
    seasonWeekNumber: 7,
    congestionMode: 'standard_1_match',
    athletes: SAMPLE_ATHLETES,
  });
  assert.strictEqual(standardPlan.matchCount, 1);
  assert.strictEqual(standardPlan.siloPartition, 'silo2_club_bunker');
  assert.strictEqual(standardPlan.days.filter((d) => d.dayCode === 'MD').length, 1);
  assert.strictEqual(standardPlan.athleteSplits[0].cohort, 'starter');
  assert.strictEqual(standardPlan.athleteSplits[1].cohort, 'starter');
  assert.strictEqual(standardPlan.athleteSplits[2].cohort, 'substitute_reserve');
  assert.strictEqual(standardPlan.athleteSplits[3].cohort, 'substitute_reserve');
  assert.ok(standardPlan.days[0].starterExercises.length > 0);
  assert.ok(standardPlan.days[0].starterExercises[0].exerciseRef !== undefined);

  const congestedTwoPlan = buildTeamMicrocyclePlan({
    teamId: 'team_pro_01',
    clubId: 'T7-CLUB-BUNKER',
    seasonWeekNumber: 8,
    congestionMode: 'congested_2_matches',
    athletes: SAMPLE_ATHLETES,
  });
  assert.strictEqual(congestedTwoPlan.matchCount, CONGESTED_TWO_MATCH_WEEK);
  assert.strictEqual(congestedTwoPlan.days.filter((d) => d.dayCode === 'MD').length, 2);

  const congestedThreePlan = buildTeamMicrocyclePlan({
    teamId: 'team_pro_01',
    clubId: 'T7-CLUB-BUNKER',
    seasonWeekNumber: 9,
    congestionMode: 'congested_3_matches',
    athletes: SAMPLE_ATHLETES,
  });
  assert.strictEqual(congestedThreePlan.matchCount, CONGESTED_THREE_MATCH_WEEK);
  assert.strictEqual(congestedThreePlan.days.filter((d) => d.dayCode === 'MD').length, 3);

  // 3. Stagione virtualizzata fino a 52 settimane (MAX_SEASON_WEEKS = 52)
  assert.strictEqual(MAX_SEASON_WEEKS, 52);
  const season52 = buildVirtual52WeekSeason(MAX_SEASON_WEEKS, [8, 12, 16, 24, 32, 40]);
  assert.strictEqual(season52.length, 52);
  assert.strictEqual(season52[0].weekNumber, 1);
  assert.strictEqual(season52[51].weekNumber, 52);
  assert.strictEqual(season52[7].phase, 'in_season_congested');
  assert.ok(season52[7].matchCount >= CONGESTED_TWO_MATCH_WEEK);
  assert.strictEqual(buildVirtual52WeekSeason().length, DEFAULT_SEASON_WEEKS);
  assert.strictEqual(buildVirtual52WeekSeason(99).length, 52);
  assert.strictEqual(buildVirtual52WeekSeason(0).length, 1);

  // Nota deload -40% coerente con DELOAD_VOLUME_FACTOR = 0.6 e propagazione scarico al microciclo MD-X
  const standardDeloadWeek = season52.find((w) => w.isDeloadWeek && w.phase === 'in_season_standard');
  assert.ok(standardDeloadWeek, 'Stagione 52w deve includere settimane standard di scarico');
  assert.ok(
    standardDeloadWeek.notes.includes('-40% volume (DELOAD_VOLUME_FACTOR = 0.6)'),
    'Nota deload deve riportare -40% volume (DELOAD_VOLUME_FACTOR = 0.6)'
  );
  assert.strictEqual(standardDeloadWeek.notes.includes('-30% volume'), false);

  const deloadMdxPlan = buildTeamMicrocyclePlan({
    teamId: 'team_pro_01',
    clubId: 'T7-CLUB-BUNKER',
    seasonWeekNumber: standardDeloadWeek.weekNumber,
    congestionMode: standardDeloadWeek.congestionMode,
    isDeloadWeek: true,
    targetWeeklyLoadPct: standardDeloadWeek.targetWeeklyLoadPct,
    athletes: SAMPLE_ATHLETES,
  });
  assert.strictEqual(deloadMdxPlan.isDeloadWeek, true);
  assert.strictEqual(deloadMdxPlan.targetWeeklyLoadPct, standardDeloadWeek.targetWeeklyLoadPct);
  const standardWeekSets = standardPlan.days[2].starterExercises.reduce((acc, ex) => acc + ex.sets, 0);
  const deloadWeekSets = deloadMdxPlan.days[2].starterExercises.reduce((acc, ex) => acc + ex.sets, 0);
  assert.ok(deloadWeekSets < standardWeekSets, 'Settimana di scarico MD-X deve ridurre le serie prescritte');
  assert.ok(deloadMdxPlan.days[2].starterVolumePct < standardPlan.days[2].starterVolumePct);

  // 4. Coach Style Cloning: gating Tier 3 + silo2_club_bunker + zero vector-store locale
  const storage = new InMemoryStorageEngine();
  const syncQueue = new SyncQueueService(storage);
  const client = createTeamMicrocycleClient({ syncQueue, cloudEnabled: false });

  await assert.rejects(
    async () =>
      client.syncCoachStyleCloningToBunker({
        tier: 'tier2',
        siloPartition: 'silo2_club_bunker',
        clubId: 'T7-CLUB-BUNKER',
        coachName: 'Mister Conti',
        lexiconTags: ['Riaggressione'],
        methodologyPrinciples: ['Intensita specifica'],
        preferredFormations: ['4-3-3'],
      }),
    (err: unknown) =>
      isApiGatewayError(err) &&
      err.status === 403 &&
      err.details?.errorCode === ERR_MDX_TIER3_ONLY
  );

  await assert.rejects(
    async () =>
      client.syncCoachStyleCloningToBunker({
        tier: 'tier3',
        siloPartition: 'silo1_pro',
        clubId: 'T7-CLUB-BUNKER',
        coachName: 'Mister Conti',
        lexiconTags: ['Riaggressione'],
        methodologyPrinciples: ['Intensita specifica'],
        preferredFormations: ['4-3-3'],
      }),
    (err: unknown) =>
      isApiGatewayError(err) &&
      err.status === 403 &&
      err.details?.errorCode === ERR_MDX_SILO2_REQUIRED
  );

  const syncedProfile = await client.syncCoachStyleCloningToBunker({
    tier: 'tier3',
    siloPartition: 'silo2_club_bunker',
    clubId: 'T7-CLUB-BUNKER',
    coachName: 'Mister Andrea Conti',
    lexiconTags: ['Riaggressione 5s', 'Ampiezza'],
    methodologyPrinciples: ['Protezione Titolari >60 min'],
    preferredFormations: ['4-3-3', '3-4-2-1'],
    simulateOffline: true,
  });

  assert.strictEqual(syncedProfile.embeddingTarget, COACH_EMBEDDINGS_COLLECTION);
  assert.strictEqual(syncedProfile.embeddingTarget, 'coach_methodology_embeddings');
  assert.strictEqual(syncedProfile.siloPartition, 'silo2_club_bunker');
  assert.strictEqual(syncedProfile.localVectorStoreUsed, false);

  const pendingTx = await syncQueue.peekPending(10, {
    siloPartition: 'silo2_club_bunker',
    clubId: 'T7-CLUB-BUNKER',
  });
  assert.ok(pendingTx.length >= 1);

  const standaloneProfile = await syncCoachStyleCloningToBunker({
    tier: 'tier3',
    siloPartition: 'silo2_club_bunker',
    clubId: 'T7-CLUB-BUNKER',
    coachName: 'Mister Rossi',
    lexiconTags: ['Pressing Alto'],
    methodologyPrinciples: ['Compensazione Riserve MD+1'],
    preferredFormations: ['4-2-3-1'],
  });
  assert.strictEqual(standaloneProfile.localVectorStoreUsed, false);
  assert.strictEqual(standaloneProfile.embeddingTarget, 'coach_methodology_embeddings');

  // 5. Protocolli RTP 6 Fasi + Art. 348 c.p. + completezza criteri + allineamento RtpPhase & RBAC ortopedico
  assert.strictEqual(RTP_TOTAL_PHASES, 6);
  assert.deepStrictEqual(ORTHOPEDIC_REHAB_ROLES, ['team_doctor', 'sports_doctor', 'physiotherapist']);
  assert.strictEqual(isClinicalStaff('clinical_nutritionist'), true);
  assert.strictEqual(isOrthopedicRehabClinician('clinical_nutritionist'), false);
  assert.strictEqual(isOrthopedicRehabClinician('dietitian'), false);
  assert.strictEqual(isOrthopedicRehabClinician('physiotherapist'), true);
  assert.strictEqual(isBunkerStaffRole('athlete'), false);
  assert.strictEqual(isBunkerStaffRole('researcher'), false);
  assert.strictEqual(isBunkerStaffRole('head_coach'), true);
  assert.strictEqual(isBunkerStaffRole('clinical_nutritionist'), true);

  const orderedRtpPhases: readonly RtpPhase[] = [
    'acute_protection',
    'subacute_reconditioning',
    'basic_strength_eccentric',
    'return_to_run',
    'return_to_training',
    'return_to_competition',
  ];
  orderedRtpPhases.forEach((phase, idx) => {
    assert.strictEqual(mapRtpPhaseToStageNumber(phase), idx + 1);
  });

  const initialRtp = createInitialRtpProtocol('ath_03', 'Alessandro Esposito');
  assert.strictEqual(initialRtp.phases.length, 6);
  assert.strictEqual(initialRtp.currentStage, 1);

  // Blocco sc_coach (anche con licenza true) -> 403 ERR_RTP_CLINICAL_ROLE_REQUIRED
  assert.throws(
    () =>
      advanceRtpPhaseWithClinicalSignoff({
        protocol: markCurrentPhaseCriteriaMet(initialRtp),
        role: 'sc_coach',
        hasClinicalLicense: true,
      }),
    (err: unknown) =>
      isApiGatewayError(err) &&
      err.status === 403 &&
      err.details?.errorCode === ERR_RTP_CLINICAL_ROLE_REQUIRED
  );

  // Blocco clinical_nutritionist / dietitian su RTP, Secret Vault & DualSign medico (Art. 348 c.p.)
  for (const nutritionRole of ['clinical_nutritionist', 'dietitian'] as const) {
    assert.throws(
      () =>
        advanceRtpPhaseWithClinicalSignoff({
          protocol: markCurrentPhaseCriteriaMet(initialRtp),
          role: nutritionRole,
          hasClinicalLicense: true,
        }),
      (err: unknown) =>
        isApiGatewayError(err) &&
        err.status === 403 &&
        err.details?.errorCode === ERR_RTP_CLINICAL_ROLE_REQUIRED
    );

    const vaultRecord = createInitialVaultDualSignRecord('cli_01', 'Squat Bunker 4K');
    await assert.rejects(
      async () =>
        eliteVideoFeaClient.signSecretVaultExercise({
          tier: 'tier3',
          siloPartition: SILO2_CLUB_BUNKER,
          currentRecord: vaultRecord,
          slot: 'team_doctor',
          signerAccountId: 'acc_nut_01',
          signerName: 'Nutrizionista',
          signerRole: nutritionRole,
          signerHasClinicalLicense: true,
          fido2AssertionToken: 'fido2-nut-01',
        }),
      (err: unknown) =>
        isApiGatewayError(err) &&
        err.status === 403 &&
        err.details?.errorCode === ELITE_VIDEO_ERROR_INVALID_SIGNER_ROLE
    );

    const commClient = new LocalCommunicationsSimulationClient();
    const pendingApproval = commClient.getSeededApprovals(SILO2_CLUB_BUNKER)[0];
    await assert.rejects(
      async () =>
        commClient.signApprovalRequest(pendingApproval, {
          approvalId: pendingApproval.id,
          slot: 'doctor',
          signerAccountId: 'acc_nut_01',
          signerLabel: 'Nutrizionista',
          signerRole: nutritionRole,
          signerHasClinicalLicense: true,
          siloPartition: SILO2_CLUB_BUNKER,
        }),
      (err: unknown) =>
        isApiGatewayError(err) &&
        err.status === 403 &&
        err.details?.internalCode === COMM_ERROR_DUAL_SIGN_ROLE_MISMATCH
    );
  }

  // Blocco team_doctor senza licenza clinica -> 403 ERR_RTP_CLINICAL_ROLE_REQUIRED
  assert.throws(
    () =>
      advanceRtpPhaseWithClinicalSignoff({
        protocol: markCurrentPhaseCriteriaMet(initialRtp),
        role: 'team_doctor',
        hasClinicalLicense: false,
      }),
    (err: unknown) =>
      isApiGatewayError(err) &&
      err.status === 403 &&
      err.details?.errorCode === ERR_RTP_CLINICAL_ROLE_REQUIRED
  );

  // Blocco criteri incompleti con team_doctor abilitato -> 422 ERR_RTP_CRITERIA_INCOMPLETE
  assert.throws(
    () =>
      advanceRtpPhaseWithClinicalSignoff({
        protocol: initialRtp,
        role: 'team_doctor',
        hasClinicalLicense: true,
      }),
    (err: unknown) =>
      isApiGatewayError(err) &&
      err.status === 422 &&
      err.details?.errorCode === ERR_RTP_CRITERIA_INCOMPLETE
  );

  // Successo con team_doctor + licenza e physiotherapist + licenza
  const rtpStage2 = advanceRtpPhaseWithClinicalSignoff({
    protocol: markCurrentPhaseCriteriaMet(initialRtp),
    role: 'team_doctor',
    hasClinicalLicense: true,
    approverName: 'Dr. Bianchi',
  });
  assert.strictEqual(rtpStage2.currentStage, 2);
  assert.strictEqual(rtpStage2.phases[0].approvedByRole, 'team_doctor');
  assert.strictEqual(rtpStage2.phases[0].approvedByName, 'Dr. Bianchi');

  const rtpStage3 = advanceRtpPhaseWithClinicalSignoff({
    protocol: markCurrentPhaseCriteriaMet(rtpStage2),
    role: 'physiotherapist',
    hasClinicalLicense: true,
    approverName: 'Ft. Verdi',
  });
  assert.strictEqual(rtpStage3.currentStage, 3);
  assert.strictEqual(rtpStage3.phases[1].approvedByRole, 'physiotherapist');

  // 6. Verifica SSR TeamMicrocycleMDXView in Tier 3 vs Tier 2 (FeatureGate)
  const tier3MdxHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: 'tier3', defaultRole: 'head_coach', persistState: false },
      React.createElement(
        AthleteProvider,
        { persistState: false },
        React.createElement(TeamMicrocycleMDXView, { initialTab: 'mdx' })
      )
    )
  );
  assertCleanSsrHtml(tier3MdxHtml, 'TeamMicrocycleMDXView Tier 3 MD-X');
  assert.ok(tier3MdxHtml.includes('data-team-microcycle-view="tier3"'));
  assert.ok(tier3MdxHtml.includes('#analisi'));
  assert.ok(tier3MdxHtml.includes('#roster'));
  assert.ok(tier3MdxHtml.includes('#catalog-elite-4k?exercise='));
  assert.ok(tier3MdxHtml.includes('role="tabpanel"'));
  assert.ok(tier3MdxHtml.includes('Avvia Seduta nel Workout Player'));
  assert.strictEqual(tier3MdxHtml.includes('t7-feature-gate-lock'), false);

  // Atleta 'injured' (ath_04) o 'rehab' (ath_03): blocco lancio seduta standard nel Player + bottone RTP 6 fasi
  const injuredBlockedHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: 'tier3', defaultRole: 'head_coach', persistState: false },
      React.createElement(
        AthleteProvider,
        { persistState: false, defaultAthleteId: 'ath_04' },
        React.createElement(TeamMicrocycleMDXView, {
          initialTab: 'mdx',
          onLaunchSessionInPlayer: () => undefined,
        })
      )
    )
  );
  assertCleanSsrHtml(injuredBlockedHtml, 'TeamMicrocycleMDXView Injured Blocked');
  assert.ok(injuredBlockedHtml.includes('data-rtp-launch-blocked="true"'));
  assert.ok(injuredBlockedHtml.includes('data-open-rtp-tab="true"'));
  assert.ok(injuredBlockedHtml.includes('Apri Protocolli RTP (6 Fasi)'));

  const rehabRtpStageHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: 'tier3', defaultRole: 'physiotherapist', defaultClinicalLicense: true, persistState: false },
      React.createElement(
        AthleteProvider,
        { persistState: false, defaultAthleteId: 'ath_03' },
        React.createElement(TeamMicrocycleMDXView, { initialTab: 'rtp_6_phases' })
      )
    )
  );
  assertCleanSsrHtml(rehabRtpStageHtml, 'TeamMicrocycleMDXView Rehab RTP Stage Init');
  assert.ok(rehabRtpStageHtml.includes('data-rtp-current-stage="5"'));

  const tier3SeasonHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: 'tier3', defaultRole: 'head_coach', persistState: false },
      React.createElement(
        AthleteProvider,
        { persistState: false },
        React.createElement(TeamMicrocycleMDXView, { initialTab: 'season_52' })
      )
    )
  );
  assertCleanSsrHtml(tier3SeasonHtml, 'TeamMicrocycleMDXView Tier 3 Season 52');
  assert.ok(tier3SeasonHtml.includes('data-season-planner="52-weeks"'));
  assert.ok(tier3SeasonHtml.includes('#calendario'));

  const tier3StyleHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: 'tier3', defaultRole: 'head_coach', persistState: false },
      React.createElement(
        AthleteProvider,
        { persistState: false },
        React.createElement(TeamMicrocycleMDXView, { initialTab: 'coach_style' })
      )
    )
  );
  assertCleanSsrHtml(tier3StyleHtml, 'TeamMicrocycleMDXView Tier 3 Coach Style');
  assert.ok(
    tier3StyleHtml.includes(
      'Preferenze di allenamento • Archivio Club Protetto'
    )
  );

  const tier3RtpHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: 'tier3', defaultRole: 'sc_coach', defaultClinicalLicense: false, persistState: false },
      React.createElement(
        AthleteProvider,
        { persistState: false },
        React.createElement(TeamMicrocycleMDXView, { initialTab: 'rtp_6_phases' })
      )
    )
  );
  assertCleanSsrHtml(tier3RtpHtml, 'TeamMicrocycleMDXView Tier 3 RTP');
  assert.ok(tier3RtpHtml.includes('data-rtp-total-phases="6"'));
  assert.ok(tier3RtpHtml.includes('t7-clinical-red-flag-alert'));
  assert.strictEqual(tier3RtpHtml.includes('TierGatedAdBanner'), false);

  const tier2LockedHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: 'tier2', defaultRole: 'head_coach', persistState: false },
      React.createElement(
        AthleteProvider,
        { persistState: false },
        React.createElement(TeamMicrocycleMDXView, { initialTab: 'mdx' })
      )
    )
  );
  assertCleanSsrHtml(tier2LockedHtml, 'TeamMicrocycleMDXView Tier 2 Locked');
  assert.ok(tier2LockedHtml.includes('t7-feature-gate-lock'));
  assert.ok(tier2LockedHtml.includes('data-gated-tier="tier3"'));
  assert.strictEqual(tier2LockedHtml.includes('data-team-microcycle-view="tier3"'), false);

  console.log('[TASK-022] Tutti i test unitari ed SSR team-microcycle-mdx superati con successo.');
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
