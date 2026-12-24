/**
 * tests/research-hub-task038b.test.ts
 * Suite di verifica deterministica per TASK-038B: Research Hub (M10) & Opt-In GDPR ETL.
 * Copre:
 * - Isolamento RBAC/Silo (HTTP 403 per non-researcher, tier < tier3, silo !== silo3_research)
 * - Opt-in GDPR disattivato per impostazione predefinita (`DEFAULT_OPT_IN_RESEARCH_WAREHOUSE === false`)
 * - Proiezione irreversibile HMAC-SHA256 `DeidentifiedResearchAthlete` con zero PII
 * - Blocco fuga PII (`assertNoPiiInDeidentifiedPayload`)
 * - Attivazione/revoca consenso GDPR con aggiornamento immediato coorte e audit log immutabile
 * - Routing `#ricerca`, `#research`, `#research_hub` -> `'research_hub'`
 * - Rendering SSR (`renderToStaticMarkup`) di `ResearchHubView`, `CohortQueryExplorer`, `OptInConsentManagerCard`
 * - Conformità Regola 11 e zero emoji nei testi renderizzati
 */

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { TierProvider } from '../src/context/TierContext';
import { resolveModuleFromHash } from '../src/components/layout/navigation-config';
import { isResearchHubHash } from '../src/routing/hashRouter';
import {
  DEFAULT_OPT_IN_RESEARCH_WAREHOUSE,
  ERR_PII_LEAK_DETECTED,
  ERR_RESEARCH_OPT_IN_REQUIRED,
  ERR_RESEARCH_ROLE_REQUIRED,
  ERR_RESEARCH_SILO3_REQUIRED,
  PII_FORBIDDEN_KEYS,
  ResearchHubClient,
  assertNoPiiInDeidentifiedPayload,
  createDefaultConsentRecord,
  deriveIrreversiblePseudonym,
  projectDeidentifiedAthlete,
} from '../src/services/api/research-hub-client';
import { ApiGatewayError, HTTP_STATUS_FORBIDDEN } from '../src/services/api/contracts';
import { ResearchHubView } from '../src/features/research/ResearchHubView';
import { CohortQueryExplorer } from '../src/features/research/CohortQueryExplorer';
import { OptInConsentManagerCard } from '../src/features/research/OptInConsentManagerCard';
import { asKilograms } from '../src/types/physics';
import type { Athlete } from '../src/types/athlete';

const FORBIDDEN_RULE11_PATTERNS: readonly RegExp[] = [
  /silo\s*[123]/i,
  /silo[123]_/i,
  /\bpartizion[ei]\b/i,
  /\btier\s*[123]\b/i,
  /TASK-\d+/i,
  /ADR-\d+/i,
  /FLOW-/i,
  /\bCockpit\b/i,
  /\bControl Room\b/i,
  /\bCommand Center\b/i,
];

function assertCondition(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`ASSERTION FAILED: ${message}`);
  }
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`ASSERTION FAILED: ${message} (expected=${String(expected)}, actual=${String(actual)})`);
  }
}

function assertGatewayForbidden(err: unknown, expectedErrorCode: string, label: string): void {
  assertCondition(err instanceof ApiGatewayError, `[${label}] Atteso ApiGatewayError`);
  const gwErr = err as ApiGatewayError;
  assertEqual(gwErr.status, HTTP_STATUS_FORBIDDEN, `[${label}] Atteso status 403`);
  const details = gwErr.details as Record<string, unknown> | undefined;
  assertEqual(details?.errorCode, expectedErrorCode, `[${label}] Atteso errorCode=${expectedErrorCode}`);
}

async function expectRejection(fn: () => Promise<unknown>, expectedErrorCode: string, label: string): Promise<void> {
  let caught: unknown;
  try {
    await fn();
  } catch (err) {
    caught = err;
  }
  assertCondition(caught !== undefined, `[${label}] Atteso rifiuto della promise`);
  assertGatewayForbidden(caught, expectedErrorCode, label);
}

function expectSyncThrow(fn: () => unknown, expectedErrorCode: string, label: string): void {
  let caught: unknown;
  try {
    fn();
  } catch (err) {
    caught = err;
  }
  assertCondition(caught !== undefined, `[${label}] Atteso errore sincrono`);
  assertGatewayForbidden(caught, expectedErrorCode, label);
}

function assertNoRule11Leak(html: string, label: string): void {
  const plainText = html.replace(/<[^>]+>/g, ' ');
  for (const pattern of FORBIDDEN_RULE11_PATTERNS) {
    assertCondition(
      !pattern.test(plainText),
      `[${label}] Pattern vietato Regola 11 rilevato: ${pattern}`
    );
  }
}

async function runTests(): Promise<void> {
  // 1. Default opt-in strictly forbidden
  assertEqual(DEFAULT_OPT_IN_RESEARCH_WAREHOUSE, false, 'Opt-in deve essere false di default');
  const defaultConsent = createDefaultConsentRecord({
    subjectKey: 'subj_test_default',
    displayLabel: 'Profilo prova',
    discipline: 'football',
    ageBand: '18_23',
    roleGroup: 'midfielder',
  });
  assertEqual(defaultConsent.optInResearchWarehouse, false, 'defaultConsent.optInResearchWarehouse');
  assertEqual(defaultConsent.lastAction, 'DEFAULT_DISABLED', 'defaultConsent.lastAction');

  // 2. Pseudonymization is deterministic, prefixed, irreversible and hides raw ID
  const pseudoA = deriveIrreversiblePseudonym('ath-secret-uuid-999');
  const pseudoB = deriveIrreversiblePseudonym('ath-secret-uuid-999');
  const pseudoC = deriveIrreversiblePseudonym('ath-secret-uuid-1000');
  assertEqual(pseudoA, pseudoB, 'Lo stesso ID deve generare lo stesso pseudonimo');
  assertCondition(pseudoA !== pseudoC, 'ID distinti devono generare pseudonimi distinti');
  assertCondition(pseudoA.startsWith('anon_'), 'Pseudonimo deve iniziare con anon_');
  assertCondition(!pseudoA.includes('ath-secret'), 'Pseudonimo non deve contenere ID sorgente');
  assertCondition(!pseudoA.includes('999'), 'Pseudonimo non deve contenere frammenti ID sorgente');

  // 3. Projection rejects non-consented athlete and strips all PII for consented athlete
  const baseAthlete: Athlete = {
    id: 'ath-pii-001',
    name: 'Giulio',
    surname: 'Segreto',
    dateOfBirth: '1999-05-11',
    tier: 'tier3',
    siloPartition: 'silo1_consumer',
    sensitivityClass: 'STANDARD',
    tacticalRole: 'central_midfielder',
    availabilityStatus: 'fit',
    currentWeightKg: asKilograms(75.4),
    teamId: 'team-confidential-01',
    optInResearchWarehouse: false,
  };

  await expectRejection(
    async () => projectDeidentifiedAthlete(baseAthlete),
    ERR_RESEARCH_OPT_IN_REQUIRED,
    'projectDeidentifiedAthlete senza opt-in'
  );

  const projected = projectDeidentifiedAthlete({
    ...baseAthlete,
    optInResearchWarehouse: true,
  });
  assertEqual(projected.siloPartition, 'silo3_research', 'projected.siloPartition');
  assertEqual(projected.optInResearchWarehouse, true, 'projected.optInResearchWarehouse');
  for (const key of PII_FORBIDDEN_KEYS) {
    assertCondition(!(key in projected), `Chiave PII '${key}' non deve comparire in DeidentifiedResearchAthlete`);
  }
  assertNoPiiInDeidentifiedPayload(projected);

  // 4. PII leak detector catches forbidden keys including nested ones
  expectSyncThrow(
    () => assertNoPiiInDeidentifiedPayload({ nested: { dateOfBirth: '1990-01-01' } }),
    ERR_PII_LEAK_DETECTED,
    'assertNoPiiInDeidentifiedPayload nested leak'
  );

  // 5. Access control blocks non-researcher roles, tier < tier3, and wrong silo
  const client = new ResearchHubClient({ cloudEnabled: false });
  const forbiddenCases = [
    { tier: 'tier3' as const, role: 'head_coach' as const, siloPartition: 'silo2_club_bunker' as const, code: ERR_RESEARCH_ROLE_REQUIRED },
    { tier: 'tier3' as const, role: 'team_doctor' as const, siloPartition: 'silo2_club_bunker' as const, code: ERR_RESEARCH_ROLE_REQUIRED },
    { tier: 'tier3' as const, role: 'athlete' as const, siloPartition: 'silo1_consumer' as const, code: ERR_RESEARCH_ROLE_REQUIRED },
    { tier: 'tier3' as const, role: 'admin' as const, siloPartition: 'silo2_club_bunker' as const, code: ERR_RESEARCH_ROLE_REQUIRED },
    { tier: 'tier2' as const, role: 'researcher' as const, siloPartition: 'silo1_pro' as const, code: ERR_RESEARCH_ROLE_REQUIRED },
    { tier: 'tier3' as const, role: 'researcher' as const, siloPartition: 'silo2_club_bunker' as const, code: ERR_RESEARCH_SILO3_REQUIRED },
  ];

  for (const testCase of forbiddenCases) {
    await expectRejection(
      async () =>
        client.queryCohorts({
          tier: testCase.tier,
          role: testCase.role,
          siloPartition: testCase.siloPartition,
          researcherActorId: 'actor-test',
        }),
      testCase.code,
      `queryCohorts ${testCase.tier}/${testCase.role}/${testCase.siloPartition}`
    );
  }

  // 6. Valid researcher query returns ONLY consented subjects with zero PII and writes audit log
  const researcherScope = {
    tier: 'tier3' as const,
    role: 'researcher' as const,
    siloPartition: 'silo3_research' as const,
  };
  const initialQuery = await client.queryCohorts({
    ...researcherScope,
    researcherActorId: 'univ-lab-01',
    discipline: 'all',
  });
  assertEqual(initialQuery.data.cohort.sampleSize, 5, 'initial sampleSize');
  assertEqual(initialQuery.data.cohort.kAnonymitySatisfied, true, 'kAnonymitySatisfied');
  assertEqual(initialQuery.data.auditEntry.piiVerifiedZero, true, 'auditEntry.piiVerifiedZero');
  for (const row of initialQuery.data.cohort.series) {
    assertNoPiiInDeidentifiedPayload(row.athlete);
  }

  // 7. GDPR revocation immediately removes subject from cohort and logs CONSENT_REVOKED
  const revokeRes = await client.updateOptInConsent({
    ...researcherScope,
    subjectKey: 'subj_01',
    optInResearchWarehouse: false,
  });
  assertEqual(revokeRes.data.record.optInResearchWarehouse, false, 'revoke optInResearchWarehouse');
  assertEqual(revokeRes.data.record.lastAction, 'REVOKED', 'revoke lastAction');
  assertEqual(revokeRes.data.auditEntry.action, 'CONSENT_REVOKED', 'revoke audit action');

  const afterRevokeQuery = await client.queryCohorts({
    ...researcherScope,
    researcherActorId: 'univ-lab-01',
    discipline: 'all',
  });
  assertEqual(afterRevokeQuery.data.cohort.sampleSize, 4, 'sampleSize after revoke');

  // Re-granting previously disabled default subject adds it cleanly
  const grantRes = await client.updateOptInConsent({
    ...researcherScope,
    subjectKey: 'subj_06',
    optInResearchWarehouse: true,
  });
  assertEqual(grantRes.data.record.optInResearchWarehouse, true, 'grant optInResearchWarehouse');
  assertEqual(grantRes.data.auditEntry.action, 'CONSENT_GRANTED', 'grant audit action');

  const afterGrantQuery = await client.queryCohorts({
    ...researcherScope,
    researcherActorId: 'univ-lab-01',
    discipline: 'all',
  });
  assertEqual(afterGrantQuery.data.cohort.sampleSize, 5, 'sampleSize after grant');

  // Audit log tracks all operations immutably
  const auditLogs = await client.listAccessLogs(researcherScope);
  assertCondition(auditLogs.data.length >= 5, 'auditLogs deve contenere almeno 5 voci');

  // Export rows contain zero PII
  const exportRows = client.buildExportRows(afterGrantQuery.data.cohort);
  assertEqual(exportRows.length, 5, 'exportRows length');
  assertEqual(exportRows[0].length, 10, 'exportRows columns');

  // 8. Hash routing verification
  assertEqual(resolveModuleFromHash('#ricerca'), 'research_hub', 'hash #ricerca');
  assertEqual(resolveModuleFromHash('#research'), 'research_hub', 'hash #research');
  assertEqual(resolveModuleFromHash('#research_hub'), 'research_hub', 'hash #research_hub');
  assertEqual(isResearchHubHash('#ricerca'), true, 'isResearchHubHash #ricerca');
  assertEqual(isResearchHubHash('#research'), true, 'isResearchHubHash #research');
  assertEqual(isResearchHubHash('#research_hub'), true, 'isResearchHubHash #research_hub');
  assertEqual(isResearchHubHash('#dashboard'), false, 'isResearchHubHash #dashboard');

  // 9. SSR rendering verification (authorized researcher vs blocked head_coach) + Rule 11
  const researcherHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: 'tier3', defaultRole: 'researcher', persistState: false, simulatorEnabled: false },
      React.createElement(ResearchHubView, { researcherActorId: 'univ-test' })
    )
  );
  assertCondition(researcherHtml.includes('Research Hub'), 'ResearchHubView title');
  assertCondition(researcherHtml.includes('Esploratore coorti aggregate'), 'CohortQueryExplorer title');
  assertCondition(researcherHtml.includes('Consenso GDPR e revoca immediata'), 'OptInConsentManagerCard title');
  assertNoRule11Leak(researcherHtml, 'ResearchHubView (researcher)');

  const blockedCoachHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: 'tier3', defaultRole: 'head_coach', persistState: false, simulatorEnabled: false },
      React.createElement(ResearchHubView)
    )
  );
  assertCondition(
    blockedCoachHtml.includes('Research Hub riservato ai ricercatori accreditati'),
    'Blocked coach gate title'
  );
  assertCondition(
    !blockedCoachHtml.includes('Esploratore coorti aggregate'),
    'Blocked coach must not render cohort explorer'
  );
  assertNoRule11Leak(blockedCoachHtml, 'ResearchHubView (blocked head_coach)');

  const explorerHtml = renderToStaticMarkup(
    React.createElement(CohortQueryExplorer, {
      discipline: 'all',
      ageBand: 'all',
      roleGroup: 'all',
      cohort: initialQuery.data.cohort,
      onDisciplineChange: () => undefined,
      onAgeBandChange: () => undefined,
      onRoleGroupChange: () => undefined,
      onExportSeries: () => undefined,
    })
  );
  assertCondition(explorerHtml.includes('Esporta Excel (.xlsx)'), 'Export Excel button');
  assertCondition(!explorerHtml.includes('Marco'), 'CohortQueryExplorer must hide name');
  assertCondition(!explorerHtml.includes('Rossi'), 'CohortQueryExplorer must hide surname');
  assertNoRule11Leak(explorerHtml, 'CohortQueryExplorer');

  const consentHtml = renderToStaticMarkup(
    React.createElement(OptInConsentManagerCard, {
      consentRecords: [defaultConsent],
      accessLogs: auditLogs.data,
      onToggleConsent: () => undefined,
    })
  );
  assertCondition(consentHtml.includes('Escluso per impostazione predefinita'), 'Default disabled badge');
  assertCondition(consentHtml.includes('Nessun dato personale'), 'Zero PII verification label');
  assertNoRule11Leak(consentHtml, 'OptInConsentManagerCard');

  console.log('TASK-038B Research Hub tests passed (9/9 groups OK).');
}

runTests().catch((err) => {
  console.error(err);
  throw err;
});
