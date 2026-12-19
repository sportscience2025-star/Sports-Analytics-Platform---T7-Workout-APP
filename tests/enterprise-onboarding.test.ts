/**
 * tests/enterprise-onboarding.test.ts
 * Suite unitaria rigorosa per TASK-013 (FLOW-1C Enterprise Bunker Onboarding - Tier 3 / Silo 2):
 * - Verifica KYB societaria (REA, UBO, Visura) e marcatura esplicita SIMULATED_LOCAL_PREVIEW (ADR-04)
 * - Parsing censimento organico CSV (riuso src/parser/) con 9 ruoli club e optInResearchWarehouse (Silo 3)
 * - Segregazione ermetica EMR (GDPR Art. 9): blocco HTTP 403 se HEAD_COACH / ADMIN / non-sanitari richiedono EMR
 * - Provisioning Bunker Silo 2 KMS, log WORM SHA-256 e header HTTP X-Silo-Partition / X-Club-Tenant-ID
 * - Smoke test routing hash (#onboarding-enterprise) e rendering SSR
 */

import assert from 'node:assert';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SILO2_CLUB_BUNKER } from '../src/types/tier';
import {
  assertHermeticEmrSegregation,
  CLUB_ORGANIGRAM_ROLES,
  createDefaultRbacMatrix,
  ENDPOINT_ENTERPRISE_BUNKER_PROVISION,
  ENTERPRISE_ERROR_EMR_SEGREGATION,
  ENTERPRISE_ERROR_KYB_REJECTED,
  ENTERPRISE_PREVIEW_TAG,
  HEADER_CLUB_TENANT_ID,
  HEADER_SILO_PARTITION,
  HttpEnterpriseOnboardingClient,
  isApiGatewayError,
  isClinicalClubRole,
  isValidReaNumber,
  LocalEnterpriseOnboardingSimulationClient,
  parseRosterCensusCsv,
} from '../src/services/api';
import { AthleteScopedStorageService } from '../src/services/storage/athlete-scoped-storage';
import {
  buildSanitizedEnterpriseStorageRecord,
  BunkerSecurityAuditView,
  DEMO_ORGANIGRAM_CSV,
  ENTERPRISE_ONBOARDING_STORAGE_KEY,
  EnterpriseOnboardingModal,
  MultiStaffRbacMatrix,
  RosterCensusImportTable,
} from '../src/features/onboarding';
import { isEnterpriseOnboardingHash } from '../src/App';

async function main(): Promise<void> {
  const simClient = new LocalEnterpriseOnboardingSimulationClient();

  // 1. Verifica KYB societaria & marcatura SIMULATED_LOCAL_PREVIEW
  assert.strictEqual(isValidReaNumber('MI-2145902'), true);
  assert.strictEqual(isValidReaNumber('INVALID'), false);

  await assert.rejects(
    async () =>
      simClient.verifyCorporateKyb({
        clubLegalName: 'Club Test',
        reaNumber: 'BAD-REA',
        uboFullName: 'Mario Rossi',
        visuraCameraleRef: 'VISURA-1',
        samlProvider: 'OKTA',
        ssoMetadataUrl: 'https://club.okta.com/metadata.xml',
        requireFido2HardwareKey: true,
        requireMtlsCertificate: true,
      }),
    (error: unknown) =>
      isApiGatewayError(error) &&
      error.status === 422 &&
      error.details?.internalCode === ENTERPRISE_ERROR_KYB_REJECTED
  );

  const kybResult = await simClient.verifyCorporateKyb({
    clubLegalName: 'Athletic Club Milano S.r.l.',
    reaNumber: 'MI-2145902',
    uboFullName: 'Dott. Alessandro Rossi',
    visuraCameraleRef: 'VISURA-CCIAA-2026-001',
    samlProvider: 'MICROSOFT_ENTRA_ID',
    ssoMetadataUrl: 'https://login.microsoftonline.com/club/federationmetadata.xml',
    requireFido2HardwareKey: true,
    requireMtlsCertificate: true,
  });
  assert.strictEqual(kybResult.data.kybStatus, 'VERIFIED');
  assert.strictEqual(kybResult.data.siloPartition, SILO2_CLUB_BUNKER);
  assert.strictEqual(kybResult.data.kmsAlgorithm, 'AES-256-GCM');
  assert.strictEqual(kybResult.data.executionMode, ENTERPRISE_PREVIEW_TAG);

  // 2. Censimento Organico CSV (9 ruoli e optInResearchWarehouse)
  assert.strictEqual(CLUB_ORGANIGRAM_ROLES.length, 9);
  const parsedMembers = parseRosterCensusCsv(DEMO_ORGANIGRAM_CSV);
  assert.strictEqual(parsedMembers.length, 9);
  const rolesFound = new Set(parsedMembers.map((m) => m.role));
  for (const expectedRole of CLUB_ORGANIGRAM_ROLES) {
    assert.ok(rolesFound.has(expectedRole), `Ruolo mancante nel censimento: ${expectedRole}`);
  }
  const optInCount = parsedMembers.filter((m) => m.optInResearchWarehouse).length;
  assert.strictEqual(optInCount, 4);

  // Verifica CSV con separatore punto e virgola e default false per Silo 3
  const semiCsv = [
    'nome;email;ruolo;gruppo;optInResearchWarehouse',
    '"Giulio Cesare";g.cesare@club.it;HEAD_COACH;Prima Squadra;',
    '"Elena Medici";e.medici@club.it;MEDICO;Staff;SI',
  ].join('\n');
  const semiMembers = parseRosterCensusCsv(semiCsv);
  assert.strictEqual(semiMembers.length, 2);
  assert.strictEqual(semiMembers[0].role, 'HEAD_COACH');
  assert.strictEqual(semiMembers[0].optInResearchWarehouse, false);
  assert.strictEqual(semiMembers[1].role, 'CLUB_DOCTOR');
  assert.strictEqual(semiMembers[1].optInResearchWarehouse, true);

  // 3. Segregazione ermetica EMR (GDPR Art. 9)
  const defaultMatrix = createDefaultRbacMatrix();
  assertHermeticEmrSegregation(defaultMatrix);
  for (const row of defaultMatrix) {
    if (isClinicalClubRole(row.role)) {
      assert.strictEqual(row.canViewEmr, true);
    } else {
      assert.strictEqual(row.canViewEmr, false);
    }
  }

  const tamperedMatrix = defaultMatrix.map((row) =>
    row.role === 'HEAD_COACH' ? { ...row, canViewEmr: true } : row
  );
  assert.throws(
    () => assertHermeticEmrSegregation(tamperedMatrix),
    (error: unknown) =>
      isApiGatewayError(error) &&
      error.status === 403 &&
      error.details?.internalCode === ENTERPRISE_ERROR_EMR_SEGREGATION
  );

  await assert.rejects(
    async () =>
      simClient.provisionBunkerAndRoster({
        clubTenantId: kybResult.data.clubTenantId,
        kybReceiptId: kybResult.data.wormAuditReceiptId,
        censusMembers: parsedMembers,
        rbacMatrix: tamperedMatrix,
      }),
    (error: unknown) =>
      isApiGatewayError(error) &&
      error.status === 403 &&
      error.details?.internalCode === ENTERPRISE_ERROR_EMR_SEGREGATION
  );

  // 4. Provisioning Silo 2 KMS + Log WORM SHA-256 + Storage sanitizzato
  const provisionResult = await simClient.provisionBunkerAndRoster({
    clubTenantId: kybResult.data.clubTenantId,
    kybReceiptId: kybResult.data.wormAuditReceiptId,
    censusMembers: parsedMembers,
    rbacMatrix: defaultMatrix,
  });
  assert.strictEqual(provisionResult.data.bunkerStatus, 'BUNKER_MOUNTED');
  assert.strictEqual(provisionResult.data.siloPartition, SILO2_CLUB_BUNKER);
  assert.strictEqual(provisionResult.data.registeredMembersCount, 9);
  assert.strictEqual(provisionResult.data.researchOptInCount, 4);
  assert.strictEqual(provisionResult.data.executionMode, ENTERPRISE_PREVIEW_TAG);
  assert.strictEqual(provisionResult.data.wormAuditLogs.length, 2);
  for (const worm of provisionResult.data.wormAuditLogs) {
    assert.strictEqual(worm.immutable, true);
    assert.ok(/^[0-9a-f]{64}$/.test(worm.sha256Seal));
  }

  const sanitizedBunker = buildSanitizedEnterpriseStorageRecord(provisionResult.data);
  const storage = new AthleteScopedStorageService();
  await storage.setScopedValue(
    { athleteId: provisionResult.data.clubTenantId, siloPartition: SILO2_CLUB_BUNKER },
    ENTERPRISE_ONBOARDING_STORAGE_KEY,
    sanitizedBunker
  );
  const loadedBunker = await storage.getScopedValue<typeof sanitizedBunker>(
    { athleteId: provisionResult.data.clubTenantId, siloPartition: SILO2_CLUB_BUNKER },
    ENTERPRISE_ONBOARDING_STORAGE_KEY
  );
  assert.strictEqual(loadedBunker?.siloPartition, SILO2_CLUB_BUNKER);
  assert.strictEqual(loadedBunker?.researchOptInCount, 4);

  // 5. Verifica header HTTP Silo 2 & X-Club-Tenant-ID su HttpEnterpriseOnboardingClient
  let capturedEndpoint = '';
  let capturedSiloHeader = '';
  let capturedTenantHeader = '';
  const httpEnterprise = new HttpEnterpriseOnboardingClient({
    baseUrl: 'https://api.t7workout.local',
    fetchFn: async (input: string, init?: RequestInit): Promise<Response> => {
      capturedEndpoint = input;
      const hdrs = init?.headers as Record<string, string> | undefined;
      capturedSiloHeader = hdrs?.[HEADER_SILO_PARTITION] ?? '';
      capturedTenantHeader = hdrs?.[HEADER_CLUB_TENANT_ID] ?? '';
      return new Response(JSON.stringify(provisionResult.data), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    },
  });

  await httpEnterprise.provisionBunkerAndRoster({
    clubTenantId: kybResult.data.clubTenantId,
    kybReceiptId: kybResult.data.wormAuditReceiptId,
    censusMembers: parsedMembers,
    rbacMatrix: defaultMatrix,
  });
  assert.ok(capturedEndpoint.endsWith(ENDPOINT_ENTERPRISE_BUNKER_PROVISION));
  assert.strictEqual(capturedSiloHeader, SILO2_CLUB_BUNKER);
  assert.strictEqual(capturedTenantHeader, kybResult.data.clubTenantId);

  // 6. Routing hash & Smoke test SSR
  assert.strictEqual(isEnterpriseOnboardingHash('#onboarding-enterprise'), true);
  assert.strictEqual(isEnterpriseOnboardingHash('#bunker-onboarding'), true);
  assert.strictEqual(isEnterpriseOnboardingHash('#onboarding-pro'), false);

  const censusHtml = renderToStaticMarkup(
    React.createElement(RosterCensusImportTable, {
      members: parsedMembers,
      onMembersChange: () => {},
    })
  );
  assert.ok(censusHtml.includes('Marco Verdi'));
  assert.ok(censusHtml.includes('Consenso Ricerca Scientifica'));

  const rbacHtml = renderToStaticMarkup(
    React.createElement(MultiStaffRbacMatrix, {
      matrix: defaultMatrix,
      onMatrixChange: () => {},
    })
  );
  assert.ok(rbacHtml.includes('BLOCCATO (Art. 9)'));
  assert.ok(rbacHtml.includes('CLUB_DOCTOR'));

  const auditHtml = renderToStaticMarkup(
    React.createElement(BunkerSecurityAuditView, {
      clubTenantId: provisionResult.data.clubTenantId,
      kmsKeyResourceName: provisionResult.data.kmsKeyResourceName,
      registeredMembersCount: provisionResult.data.registeredMembersCount,
      researchOptInCount: provisionResult.data.researchOptInCount,
      executionMode: ENTERPRISE_PREVIEW_TAG,
      wormAuditLogs: provisionResult.data.wormAuditLogs,
    })
  );
  assert.ok(auditHtml.includes('Anteprima locale'));
  assert.ok(auditHtml.includes('Area Riservata Club'));

  const modalHtml = renderToStaticMarkup(
    React.createElement(EnterpriseOnboardingModal, {
      isOpen: true,
      onClose: () => {},
      client: simClient,
    })
  );
  assert.ok(modalHtml.includes('role="dialog"'));
  assert.ok(modalHtml.includes('Configurazione Club &amp; Staff (Piano Squadra / Club)'));
  assert.ok(modalHtml.includes('Avanzamento Configurazione Area Riservata Club'));

  console.log('enterprise-onboarding.test.ts: ALL ASSERTIONS PASSED');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
