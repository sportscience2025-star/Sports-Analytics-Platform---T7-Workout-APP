/**
 * tests/consumer-onboarding.test.ts
 * Suite unitaria rigorosa per TASK-011 (FLOW-1A Consumer Onboarding - Tier 1):
 * - Age Gate >= 18 anni (compleanno esatto, minorenne, date non valide/future)
 * - Bridge Codice Azienda Movely con isolamento strutturale GDPR Art. 9 (zero payload clinici)
 * - Triage PAR-Q+ 7 quesiti: FULL_CLEARANCE vs MEDICAL_CAUTION (Low-Impact Shield senza hard-block)
 * - Calcolo BMR Mifflin-St Jeor server-side (SRV_BMR_CALC) e limiti fisiologici
 * - Persistenza sanitizzata su AthleteScopedStorage (silo1_consumer) senza risposte PAR-Q+ grezze
 * - Smoke test SSR renderToStaticMarkup su CompanyCodeStep, ParqQuestionnaireForm, ClickwrapWaiverSection, ConsumerOnboardingModal
 */

import assert from 'node:assert';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  buildMovelyCompanyCodePayload,
  calculateAgeYears,
  computeMifflinStJeorBmr,
  ENDPOINT_MOVELY_COMPANY_CODE,
  HttpOnboardingClient,
  isAgeGateSatisfied,
  isApiGatewayError,
  LocalOnboardingSimulationClient,
  ONBOARDING_ERROR_INVALID_AGE,
  RESTRICTED_CATEGORY_AXIAL_HIGH_LOAD,
} from '../src/services/api';
import {
  AthleteScopedStorageService,
} from '../src/services/storage/athlete-scoped-storage';
import { SILO1_CONSUMER } from '../src/types/tier';
import {
  buildSanitizedOnboardingStorageRecord,
  ClickwrapWaiverSection,
  CompanyCodeStep,
  CONSUMER_ONBOARDING_STORAGE_KEY,
  ConsumerOnboardingModal,
  hasPositiveParqAnswer,
  ParqQuestionnaireForm,
} from '../src/features/onboarding';
import { isConsumerOnboardingHash } from '../src/App';

async function main(): Promise<void> {
  // 1. Age Gate >= 18 anni
  const refDate = new Date(Date.UTC(2026, 11, 8)); // 2026-12-08
  assert.strictEqual(calculateAgeYears('2008-12-08', refDate), 18);
  assert.strictEqual(isAgeGateSatisfied('2008-12-08', refDate), true);
  assert.strictEqual(calculateAgeYears('2008-12-09', refDate), 17);
  assert.strictEqual(isAgeGateSatisfied('2008-12-09', refDate), false);
  assert.strictEqual(calculateAgeYears('2001-02-29', refDate), null); // 2001 non bisestile
  assert.strictEqual(calculateAgeYears('2030-01-01', refDate), null); // data futura
  assert.strictEqual(isAgeGateSatisfied('2030-01-01', refDate), false);

  const simClient = new LocalOnboardingSimulationClient();

  await assert.rejects(
    async () => {
      await simClient.registerConsumer({
        email: 'minore@example.com',
        birthDate: '2012-06-15',
        biologicalSex: 'MALE',
        heightCm: 170,
        weightKg: 60,
        gdprArt6Accepted: true,
        gdprArt9Accepted: true,
        optInResearchWarehouse: false,
      });
    },
    (error: unknown) =>
      isApiGatewayError(error) &&
      error.status === 422 &&
      error.details?.internalCode === ONBOARDING_ERROR_INVALID_AGE
  );

  // 2. Codice Azienda Movely & Segregazione GDPR Art. 9 verso HR
  const isolatedPayload = buildMovelyCompanyCodePayload('  movely-acme2026  ');
  assert.deepStrictEqual(Object.keys(isolatedPayload), ['companyCode']);
  assert.strictEqual(isolatedPayload.companyCode, 'MOVELY-ACME2026');

  const companyResult = await simClient.validateCompanyCode('MOVELY-ACME2026');
  assert.strictEqual(companyResult.data.valid, true);
  assert.strictEqual(companyResult.data.movelyBridgeEnabled, true);
  assert.strictEqual(companyResult.data.guidedLandingMode, 'MOVELY_WELFARE_PHASE1');
  assert.strictEqual(companyResult.data.hrClinicalPayloadShared, false);

  await assert.rejects(
    async () => simClient.validateCompanyCode('INVALID-CODE'),
    (error: unknown) => isApiGatewayError(error) && error.status === 422
  );

  let capturedMovelyBody = '';
  let capturedMovelyEndpoint = '';
  const mockHttpClient = new HttpOnboardingClient({
    baseUrl: 'https://api.t7workout.local',
    fetchFn: async (input: string, init?: RequestInit): Promise<Response> => {
      capturedMovelyEndpoint = input;
      capturedMovelyBody = typeof init?.body === 'string' ? init.body : '';
      return new Response(
        JSON.stringify({
          valid: true,
          organizationId: 'mov_org_movely-acme2026',
          organizationName: 'ACME Welfare Italia S.r.l.',
          movelyBridgeEnabled: true,
          guidedLandingMode: 'MOVELY_WELFARE_PHASE1',
          hrClinicalPayloadShared: false,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    },
  });

  await mockHttpClient.validateCompanyCode('MOVELY-ACME2026');
  assert.ok(capturedMovelyEndpoint.endsWith(ENDPOINT_MOVELY_COMPANY_CODE));
  const parsedSent = JSON.parse(capturedMovelyBody) as Record<string, unknown>;
  assert.deepStrictEqual(Object.keys(parsedSent), ['companyCode']);

  // 3. Calcolo BMR Mifflin-St Jeor (SRV_BMR_CALC) e limiti fisiologici
  // Uomo 79.5 kg, 182 cm, 32 anni => 10*79.5 + 6.25*182 - 5*32 + 5 = 795 + 1137.5 - 160 + 5 = 1777.5
  assert.strictEqual(computeMifflinStJeorBmr(79.5, 182, 32, 'MALE'), 1777.5);
  // Donna 60 kg, 165 cm, 30 anni => 10*60 + 6.25*165 - 5*30 - 161 = 600 + 1031.25 - 150 - 161 = 1320.25 -> 1320.3
  assert.strictEqual(computeMifflinStJeorBmr(60, 165, 30, 'FEMALE'), 1320.3);

  assert.throws(
    () => computeMifflinStJeorBmr(20, 175, 25, 'MALE'),
    (error: unknown) => isApiGatewayError(error) && error.status === 422
  );

  // 4. Triage PAR-Q+: FULL_CLEARANCE vs MEDICAL_CAUTION (nessun blocco rigido account)
  const regOk = await simClient.registerConsumer({
    email: 'mario.rossi@example.com',
    birthDate: '1994-05-18',
    biologicalSex: 'MALE',
    heightCm: 182,
    weightKg: 79.5,
    companyCode: 'MOVELY-ACME2026',
    gdprArt6Accepted: true,
    gdprArt9Accepted: true,
    optInResearchWarehouse: false,
  });
  assert.strictEqual(regOk.data.status, 'success');
  assert.strictEqual(regOk.data.siloPartition, SILO1_CONSUMER);
  assert.strictEqual(regOk.data.nextStep, 'PARQ_SCREENING');

  const clearParq = await simClient.submitParqWaiver({
    athleteId: regOk.data.athleteId,
    answers: [false, false, false, false, false, false, false],
    waiverSigned: true,
    clientTimestampUtc: '2026-12-08T09:00:00Z',
    gdprArt6Accepted: true,
    gdprArt9Accepted: true,
    optInResearchWarehouse: false,
    weightKg: 79.5,
    heightCm: 182,
    ageYears: 32,
    biologicalSex: 'MALE',
    jointPainAreas: [],
  });
  assert.strictEqual(clearParq.data.triageStatus, 'FULL_CLEARANCE');
  assert.strictEqual(clearParq.data.cautionMode, false);
  assert.strictEqual(clearParq.data.lowImpactShieldActive, false);
  assert.deepStrictEqual(clearParq.data.restrictedCategories, []);
  assert.strictEqual(clearParq.data.calculatedBmrKcal, 1777.5);
  assert.ok(/^[0-9a-f]{64}$/.test(clearParq.data.waiverHashSha256));

  const cautionParq = await simClient.submitParqWaiver({
    athleteId: regOk.data.athleteId,
    answers: [false, false, false, false, false, true, false],
    waiverSigned: true,
    clientTimestampUtc: '2026-12-08T09:05:00Z',
    gdprArt6Accepted: true,
    gdprArt9Accepted: true,
    optInResearchWarehouse: false,
    weightKg: 79.5,
    heightCm: 182,
    ageYears: 32,
    biologicalSex: 'MALE',
    jointPainAreas: ['lower_back', 'knee'],
  });
  assert.strictEqual(cautionParq.data.triageStatus, 'MEDICAL_CAUTION');
  assert.strictEqual(cautionParq.data.cautionMode, true);
  assert.strictEqual(cautionParq.data.lowImpactShieldActive, true);
  assert.ok(cautionParq.data.restrictedCategories.includes(RESTRICTED_CATEGORY_AXIAL_HIGH_LOAD));
  assert.strictEqual(cautionParq.data.siloPartition, SILO1_CONSUMER);
  assert.ok(/^[0-9a-f]{64}$/.test(cautionParq.data.waiverHashSha256));

  // 5. Persistenza sanitizzata su AthleteScopedStorage (zero PAR-Q+ o dolori grezzi salvati in chiaro)
  assert.strictEqual(
    hasPositiveParqAnswer([false, false, false, false, false, false, false]),
    false
  );
  assert.strictEqual(
    hasPositiveParqAnswer([false, false, false, false, false, true, false]),
    true
  );

  const sanitizedRecord = buildSanitizedOnboardingStorageRecord({
    athleteId: regOk.data.athleteId,
    triageStatus: cautionParq.data.triageStatus,
    cautionMode: cautionParq.data.cautionMode,
    lowImpactShieldActive: cautionParq.data.lowImpactShieldActive,
    restrictedCategories: cautionParq.data.restrictedCategories,
    calculatedBmrKcal: cautionParq.data.calculatedBmrKcal,
    waiverHashSha256: cautionParq.data.waiverHashSha256,
    optInResearchWarehouse: false,
    movelyOrganizationId: regOk.data.movelyOrganizationId ?? null,
    completedAtUtc: cautionParq.data.completedAtUtc,
  });

  const recordKeys = Object.keys(sanitizedRecord);
  assert.ok(!recordKeys.includes('answers'));
  assert.ok(!recordKeys.includes('jointPainAreas'));

  const scopedStorage = new AthleteScopedStorageService();
  await scopedStorage.setScopedValue(
    { athleteId: regOk.data.athleteId, siloPartition: SILO1_CONSUMER },
    CONSUMER_ONBOARDING_STORAGE_KEY,
    sanitizedRecord
  );
  const loadedRecord = await scopedStorage.getScopedValue<typeof sanitizedRecord>(
    { athleteId: regOk.data.athleteId, siloPartition: SILO1_CONSUMER },
    CONSUMER_ONBOARDING_STORAGE_KEY
  );
  assert.strictEqual(loadedRecord?.triageStatus, 'MEDICAL_CAUTION');
  assert.strictEqual(loadedRecord?.siloPartition, SILO1_CONSUMER);

  // 6. Smoke test routing hash e rendering SSR componenti TASK-011
  assert.strictEqual(isConsumerOnboardingHash('#onboarding'), true);
  assert.strictEqual(isConsumerOnboardingHash('#onboarding-consumer'), true);
  assert.strictEqual(isConsumerOnboardingHash('#cockpit'), false);

  const companyHtml = renderToStaticMarkup(
    React.createElement(CompanyCodeStep, {
      companyCodeInput: 'MOVELY-ACME2026',
      verifiedCompany: companyResult.data,
      isSubmitting: false,
      errorMessage: null,
      onCodeChange: () => {},
      onValidateCode: async () => true,
      onClearCode: () => {},
      onContinue: () => {},
      onSkipToStandard: () => {},
    })
  );
  assert.ok(companyHtml.includes('ACME Welfare Italia S.r.l.'));
  assert.ok(companyHtml.includes('DISABILITATA'));

  const parqHtml = renderToStaticMarkup(
    React.createElement(ParqQuestionnaireForm, {
      answers: [false, true, false, false, false, false, false],
      onAnswerChange: () => {},
      onBack: () => {},
      onContinue: () => {},
    })
  );
  assert.ok(parqHtml.includes('MEDICAL_CAUTION'));
  assert.ok(parqHtml.includes('AXIAL_HIGH_LOAD'));

  const waiverHtml = renderToStaticMarkup(
    React.createElement(ClickwrapWaiverSection, {
      gdprArt6Accepted: true,
      gdprArt9Accepted: true,
      optInResearchWarehouse: false,
      waiverSigned: true,
      cautionModeActive: true,
      isSubmitting: false,
      errorMessage: null,
      onGdprArt6Change: () => {},
      onGdprArt9Change: () => {},
      onOptInResearchChange: () => {},
      onWaiverSignedChange: () => {},
      onBack: () => {},
      onSubmit: () => {},
    })
  );
  assert.ok(waiverHtml.includes('GDPR Art. 6'));
  assert.ok(waiverHtml.includes('GDPR Art. 9'));
  assert.ok(waiverHtml.includes('Contributo Ricerca Scientifica (Dati Pseudonimizzati)'));

  const modalHtml = renderToStaticMarkup(
    React.createElement(ConsumerOnboardingModal, {
      isOpen: true,
      onClose: () => {},
      client: simClient,
    })
  );
  assert.ok(modalHtml.includes('role="dialog"'));
  assert.ok(modalHtml.includes('Configurazione Profilo Personale (Piano Individuale)'));
  assert.ok(modalHtml.includes('Codice Azienda Movely'));

  console.log('consumer-onboarding.test.ts: ALL ASSERTIONS PASSED');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
