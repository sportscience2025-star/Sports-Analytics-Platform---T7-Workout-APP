/**
 * tests/pro-onboarding.test.ts
 * Suite unitaria rigorosa per TASK-012 (FLOW-1B Pro Coach Onboarding - Tier 2 / Silo 1 Pro):
 * - Verifica P.IVA italiana/VIES, ATECO sportivo/sanitario, Codice SDI e INI-PEC Two-Way OTP
 * - Validazione Albi Sanitari (FNOMCEO, FNOFI, TSRM-PSTRP, FNOB) e rigetto dell'obsoleto ONB
 * - Confinamento ORCID ID (solo ricerca accademica non clinica, blocco Art. 348 c.p. HTTP 403)
 * - Enforcement cap atleti MAX_ATHLETES_TIER2 (50) su silo1_pro
 * - Stato PRO_SANDBOX vs APPROVED, persistenza sanitizzata AthleteScopedStorage e header HTTP X-Silo-Partition
 * - Smoke test SSR renderToStaticMarkup su FiscalVerificationForm, CoachAthleteContractSetup e ProOnboardingModal
 */

import assert from 'node:assert';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MAX_ATHLETES_TIER2, SILO1_PRO } from '../src/types/tier';
import {
  DEV_SIMULATION_PEC_OTP,
  ENDPOINT_PRO_VERIFY_TAX,
  evaluateClinicalEligibility,
  HEADER_SILO_PARTITION,
  HttpProOnboardingClient,
  isApiGatewayError,
  isValidItalianVat,
  isValidOrcidId,
  isValidSdiCode,
  isValidSepaIban,
  LocalProOnboardingSimulationClient,
  PRO_ERROR_ATHLETE_CAP_EXCEEDED,
  PRO_ERROR_INVALID_VAT,
  PRO_ERROR_OBSOLETE_ONB,
  PRO_ERROR_ORCID_NOT_CLINICAL,
  PRO_ERROR_PEC_OTP_WRONG,
  PRO_TRACK_ACADEMIC_ORCID,
  PRO_TRACK_HEALTHCARE,
  PRO_TRACK_SPORT_COACH,
  VALID_HEALTHCARE_REGISTERS,
  validateAthleteCapTier2,
  validateHealthcareRegisterInput,
} from '../src/services/api';
import { AthleteScopedStorageService } from '../src/services/storage/athlete-scoped-storage';
import {
  buildSanitizedProStorageRecord,
  CoachAthleteContractSetup,
  FiscalVerificationForm,
  PRO_ONBOARDING_STORAGE_KEY,
  ProOnboardingModal,
} from '../src/features/onboarding';
import { isProOnboardingHash } from '../src/App';

async function main(): Promise<void> {
  const simClient = new LocalProOnboardingSimulationClient();

  // 1. Validatori fiscali P.IVA / SDI / IBAN / ORCID
  assert.strictEqual(isValidItalianVat('IT12345678903'), true);
  assert.strictEqual(isValidItalianVat('12345678903'), true);
  assert.strictEqual(isValidItalianVat('IT12345678901'), false);
  assert.strictEqual(isValidItalianVat('00000000000'), false);
  assert.strictEqual(isValidSdiCode('M5UXCR1'), true);
  assert.strictEqual(isValidSdiCode('ABC'), false);
  assert.strictEqual(isValidSepaIban('IT60 X054 2811 1010 0000 0123 456'), true);
  assert.strictEqual(isValidOrcidId('0000-0002-1825-0097'), true);

  // 2. Verifica P.IVA fallita + INI-PEC Two-Way OTP valida vs errata
  await assert.rejects(
    async () =>
      simClient.verifyTaxAndSendPecOtp({
        vatNumber: 'IT12345678901',
        atecoCode: '85.51.00',
        sdiRecipientCode: 'M5UXCR1',
        certifiedPecEmail: 'coach@pec.it',
        businessName: 'Studio Test',
        professionalTrack: PRO_TRACK_SPORT_COACH,
      }),
    (error: unknown) =>
      isApiGatewayError(error) &&
      error.status === 422 &&
      error.details?.internalCode === PRO_ERROR_INVALID_VAT
  );

  const taxResult = await simClient.verifyTaxAndSendPecOtp({
    vatNumber: 'IT12345678903',
    atecoCode: '86.90.21',
    sdiRecipientCode: 'M5UXCR1',
    certifiedPecEmail: 'fisio.rossi@pec.it',
    businessName: 'Studio Fisioterapia Rossi',
    professionalTrack: PRO_TRACK_HEALTHCARE,
    healthcareRegister: 'FNOFI',
    registerEnrollmentNumber: 'MI-18492',
    claimClinicalPrivileges: true,
  });
  assert.strictEqual(taxResult.data.valid, true);
  assert.strictEqual(taxResult.data.atecoCategory, 'HEALTHCARE');
  assert.strictEqual(taxResult.data.pecOtpSent, true);
  assert.strictEqual(taxResult.data.siloPartition, SILO1_PRO);

  await assert.rejects(
    async () =>
      simClient.confirmPecOtp({
        challengeId: taxResult.data.pecOtpChallengeId,
        otpCode: '000000',
      }),
    (error: unknown) =>
      isApiGatewayError(error) &&
      error.status === 401 &&
      error.details?.internalCode === PRO_ERROR_PEC_OTP_WRONG
  );

  const otpConfirm = await simClient.confirmPecOtp({
    challengeId: taxResult.data.pecOtpChallengeId,
    otpCode: DEV_SIMULATION_PEC_OTP,
  });
  assert.strictEqual(otpConfirm.data.verified, true);

  // 3. Albi Sanitari (FNOMCEO, FNOFI, TSRM-PSTRP, FNOB) e rigetto obsoleto ONB
  assert.deepStrictEqual(VALID_HEALTHCARE_REGISTERS, [
    'FNOMCEO',
    'FNOFI',
    'TSRM-PSTRP',
    'FNOB',
  ]);
  for (const reg of VALID_HEALTHCARE_REGISTERS) {
    assert.strictEqual(validateHealthcareRegisterInput(reg), reg);
  }
  assert.throws(
    () => validateHealthcareRegisterInput('ONB'),
    (error: unknown) =>
      isApiGatewayError(error) &&
      error.status === 422 &&
      error.details?.internalCode === PRO_ERROR_OBSOLETE_ONB
  );

  // 4. Confinamento ORCID ID (Art. 348 c.p.)
  assert.strictEqual(
    evaluateClinicalEligibility({
      professionalTrack: PRO_TRACK_ACADEMIC_ORCID,
      orcidId: '0000-0002-1825-0097',
    }),
    false
  );

  assert.throws(
    () =>
      evaluateClinicalEligibility({
        professionalTrack: PRO_TRACK_ACADEMIC_ORCID,
        orcidId: '0000-0002-1825-0097',
        claimClinicalPrivileges: true,
      }),
    (error: unknown) =>
      isApiGatewayError(error) &&
      error.status === 403 &&
      error.details?.internalCode === PRO_ERROR_ORCID_NOT_CLINICAL
  );

  assert.throws(
    () =>
      evaluateClinicalEligibility({
        professionalTrack: PRO_TRACK_HEALTHCARE,
        orcidId: '0000-0002-1825-0097',
      }),
    (error: unknown) =>
      isApiGatewayError(error) &&
      error.status === 403 &&
      error.details?.internalCode === PRO_ERROR_ORCID_NOT_CLINICAL
  );

  // 5. Enforcement cap Tier 2 (MAX_ATHLETES_TIER2 = 50)
  assert.strictEqual(validateAthleteCapTier2(MAX_ATHLETES_TIER2), 50);
  assert.throws(
    () => validateAthleteCapTier2(MAX_ATHLETES_TIER2 + 1),
    (error: unknown) =>
      isApiGatewayError(error) &&
      error.status === 422 &&
      error.details?.internalCode === PRO_ERROR_ATHLETE_CAP_EXCEEDED
  );

  // 6. Completamento KYC PRO_SANDBOX vs APPROVED + Storage sanitizzato su silo1_pro
  const sandboxResult = await simClient.submitProKycAndContract({
    vatNumber: 'IT12345678903',
    professionalTrack: PRO_TRACK_SPORT_COACH,
    stripeIdentitySessionId: 'stripe_id_live_3d_ok',
    stripeConnectIban: 'IT60X0542811101000000123456',
    insurancePolicyNumber: 'POL-RC-2026-100',
    pecVerified: true,
    requestManualReviewSandbox: true,
    contractConfig: {
      studioDisplayName: 'Coach Studio Sandbox',
      plannedAthleteSlots: 25,
      monthlyFeeEur: 120,
      cancellationNoticeHours: 24,
      includeClinicalDisclaimer: true,
      gdprControllerNoticeAccepted: true,
      contractAccepted: true,
    },
  });
  assert.strictEqual(sandboxResult.data.kycStatus, 'PRO_SANDBOX');
  assert.strictEqual(sandboxResult.data.sandboxMode, true);
  assert.strictEqual(sandboxResult.data.verifiedBadge, false);
  assert.strictEqual(sandboxResult.data.canPerformClinicalActs, false);
  assert.strictEqual(sandboxResult.data.maxAthletesCap, MAX_ATHLETES_TIER2);
  assert.strictEqual(sandboxResult.data.siloPartition, SILO1_PRO);

  const approvedClinical = await simClient.submitProKycAndContract({
    vatNumber: 'IT12345678903',
    professionalTrack: PRO_TRACK_HEALTHCARE,
    healthcareRegister: 'FNOB',
    registerEnrollmentNumber: 'FNOB-9921',
    claimClinicalPrivileges: true,
    stripeIdentitySessionId: 'stripe_id_live_3d_ok',
    stripeConnectIban: 'IT60X0542811101000000123456',
    insurancePolicyNumber: 'POL-RC-2026-200',
    pecVerified: true,
    requestManualReviewSandbox: false,
    contractConfig: {
      studioDisplayName: 'Studio Nutrizione Clinica',
      plannedAthleteSlots: MAX_ATHLETES_TIER2,
      monthlyFeeEur: 180,
      cancellationNoticeHours: 24,
      includeClinicalDisclaimer: true,
      gdprControllerNoticeAccepted: true,
      contractAccepted: true,
    },
  });
  assert.strictEqual(approvedClinical.data.kycStatus, 'APPROVED');
  assert.strictEqual(approvedClinical.data.verifiedBadge, true);
  assert.strictEqual(approvedClinical.data.canPerformClinicalActs, true);
  assert.strictEqual(approvedClinical.data.siloPartition, SILO1_PRO);
  assert.ok(/^[0-9a-f]{64}$/.test(approvedClinical.data.contractTemplateHashSha256));

  const sanitizedPro = buildSanitizedProStorageRecord({
    proProfileId: approvedClinical.data.proProfileId,
    kycStatus: approvedClinical.data.kycStatus,
    sandboxMode: approvedClinical.data.sandboxMode,
    verifiedBadge: approvedClinical.data.verifiedBadge,
    professionalTrack: PRO_TRACK_HEALTHCARE,
    healthcareRegister: 'FNOB',
    canPerformClinicalActs: approvedClinical.data.canPerformClinicalActs,
    maxAthletesCap: approvedClinical.data.maxAthletesCap,
    plannedAthleteSlots: MAX_ATHLETES_TIER2,
    contractTemplateHashSha256: approvedClinical.data.contractTemplateHashSha256,
    completedAtUtc: approvedClinical.data.completedAtUtc,
  });

  const storedKeys = Object.keys(sanitizedPro);
  assert.ok(!storedKeys.includes('stripeConnectIban'));
  assert.ok(!storedKeys.includes('insurancePolicyNumber'));
  assert.ok(!storedKeys.includes('vatNumber'));

  const storage = new AthleteScopedStorageService();
  await storage.setScopedValue(
    { athleteId: approvedClinical.data.proProfileId, siloPartition: SILO1_PRO },
    PRO_ONBOARDING_STORAGE_KEY,
    sanitizedPro
  );
  const readBack = await storage.getScopedValue<typeof sanitizedPro>(
    { athleteId: approvedClinical.data.proProfileId, siloPartition: SILO1_PRO },
    PRO_ONBOARDING_STORAGE_KEY
  );
  assert.strictEqual(readBack?.siloPartition, SILO1_PRO);
  assert.strictEqual(readBack?.healthcareRegister, 'FNOB');

  // 7. Verifica header HTTP X-Silo-Partition: silo1_pro
  let capturedSiloHeader = '';
  let capturedEndpoint = '';
  const httpProClient = new HttpProOnboardingClient({
    baseUrl: 'https://api.t7workout.local',
    fetchFn: async (input: string, init?: RequestInit): Promise<Response> => {
      capturedEndpoint = input;
      const hdrs = init?.headers as Record<string, string> | undefined;
      capturedSiloHeader = hdrs?.[HEADER_SILO_PARTITION] ?? '';
      return new Response(JSON.stringify(taxResult.data), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    },
  });

  await httpProClient.verifyTaxAndSendPecOtp({
    vatNumber: 'IT12345678903',
    atecoCode: '85.51.00',
    sdiRecipientCode: 'M5UXCR1',
    certifiedPecEmail: 'coach@pec.it',
    businessName: 'Studio Pro HTTP',
    professionalTrack: PRO_TRACK_SPORT_COACH,
  });
  assert.ok(capturedEndpoint.endsWith(ENDPOINT_PRO_VERIFY_TAX));
  assert.strictEqual(capturedSiloHeader, SILO1_PRO);

  // 8. Smoke test routing hash & rendering SSR
  assert.strictEqual(isProOnboardingHash('#onboarding-pro'), true);
  assert.strictEqual(isProOnboardingHash('#pro-onboarding'), true);
  assert.strictEqual(isProOnboardingHash('#onboarding'), false);

  const fiscalHtml = renderToStaticMarkup(
    React.createElement(FiscalVerificationForm, {
      professionalTrack: PRO_TRACK_HEALTHCARE,
      businessName: 'Studio Test',
      vatNumber: 'IT12345678903',
      atecoCode: '86.90.29',
      sdiRecipientCode: 'M5UXCR1',
      certifiedPecEmail: 'test@pec.it',
      healthcareRegister: 'FNOB',
      registerEnrollmentNumber: 'FNOB-101',
      orcidId: '',
      taxVerified: false,
      pecOtpInput: '',
      pecVerified: false,
      stripeIdentitySessionId: 'stripe_ok',
      stripeConnectIban: '',
      insurancePolicyNumber: '',
      requestManualReviewSandbox: false,
      isSubmitting: false,
      errorMessage: null,
      onTrackChange: () => {},
      onBusinessNameChange: () => {},
      onVatChange: () => {},
      onAtecoChange: () => {},
      onSdiChange: () => {},
      onPecEmailChange: () => {},
      onHealthcareRegisterChange: () => {},
      onEnrollmentNumberChange: () => {},
      onOrcidChange: () => {},
      onPecOtpChange: () => {},
      onStripeSessionChange: () => {},
      onIbanChange: () => {},
      onInsuranceChange: () => {},
      onSandboxToggle: () => {},
      onVerifyTax: async () => true,
      onVerifyOtp: async () => true,
      onContinue: () => {},
    })
  );
  assert.ok(fiscalHtml.includes('FNOMCEO'));
  assert.ok(fiscalHtml.includes('FNOFI'));
  assert.ok(fiscalHtml.includes('TSRM-PSTRP'));
  assert.ok(fiscalHtml.includes('FNOB'));
  assert.ok(fiscalHtml.includes('Art. 348 c.p.'));

  const contractHtml = renderToStaticMarkup(
    React.createElement(CoachAthleteContractSetup, {
      studioDisplayName: 'Studio Pro Test',
      plannedAthleteSlots: 50,
      monthlyFeeEur: 149,
      cancellationNoticeHours: 24,
      includeClinicalDisclaimer: true,
      gdprControllerNoticeAccepted: true,
      contractAccepted: true,
      athleteCapExceeded: false,
      isSubmitting: false,
      errorMessage: null,
      onStudioNameChange: () => {},
      onAthleteSlotsChange: () => {},
      onMonthlyFeeChange: () => {},
      onCancellationHoursChange: () => {},
      onClinicalDisclaimerChange: () => {},
      onGdprNoticeChange: () => {},
      onContractAcceptedChange: () => {},
      onBack: () => {},
      onSubmit: () => {},
    })
  );
  assert.ok(contractHtml.includes('50'));
  assert.ok(contractHtml.includes('area professionale riservata'));

  const modalHtml = renderToStaticMarkup(
    React.createElement(ProOnboardingModal, {
      isOpen: true,
      onClose: () => {},
      client: simClient,
    })
  );
  assert.ok(modalHtml.includes('role="dialog"'));
  assert.ok(modalHtml.includes('Configurazione Studio Professionale (Piano Professionisti)'));
  assert.ok(modalHtml.includes('Avanzamento Onboarding Pro'));

  console.log('pro-onboarding.test.ts: ALL ASSERTIONS PASSED');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
