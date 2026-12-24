/**
 * tests/profile-bridge-task039.test.ts
 * Suite di verifica deterministica per TASK-039: Profilo Personale Utente,
 * Dossier Salute (GDPR Art. 9) e App Switcher 3-in-1 Bridge.
 */

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { TierProvider } from '../src/context/TierContext';
import { AthleteProvider } from '../src/context/AthleteContext';
import { resolveModuleFromHash } from '../src/components/layout/navigation-config';
import { isProfileHash } from '../src/routing/hashRouter';
import {
  ERR_AUTH_REQUIRED_DOSSIER,
  ERR_HEALTH_DOC_MIME_FORBIDDEN,
  ERR_HEALTH_DOC_SIZE_EXCEEDED,
  ERR_MOVELY_HR_ART9_FORBIDDEN,
  MAX_HEALTH_DOC_SIZE_BYTES,
  ProfileBridgeClient,
  assertNoArt9ReturnToMovelyHr,
  assertPersonalDossierAccess,
  resolveBridgeTargetPolicy,
  validateHealthDocumentUpload,
} from '../src/services/api/profile-bridge-client';
import {
  ApiGatewayError,
  HTTP_STATUS_FORBIDDEN,
  HTTP_STATUS_UNAUTHORIZED,
} from '../src/services/api/contracts';
import { UserProfileView } from '../src/features/profile/UserProfileView';
import { HealthDossierSection } from '../src/features/profile/HealthDossierSection';
import { AppSwitcherBridgeModal } from '../src/features/profile/AppSwitcherBridgeModal';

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

function assertNoRule11Leak(html: string, label: string): void {
  const plainText = html.replace(/<[^>]+>/g, ' ');
  for (const pattern of FORBIDDEN_RULE11_PATTERNS) {
    assertCondition(
      !pattern.test(plainText),
      `[${label}] Pattern vietato Regola 11 rilevato: ${pattern}`
    );
  }
}

async function expectGatewayError(
  fn: () => Promise<unknown> | unknown,
  expectedStatus: number,
  expectedCode: string,
  label: string
): Promise<void> {
  let caught: unknown;
  try {
    await fn();
  } catch (err) {
    caught = err;
  }
  assertCondition(caught instanceof ApiGatewayError, `[${label}] Atteso ApiGatewayError`);
  const gwErr = caught as ApiGatewayError;
  assertEqual(gwErr.status, expectedStatus, `[${label}] status`);
  const details = gwErr.details as Record<string, unknown> | undefined;
  assertEqual(details?.errorCode, expectedCode, `[${label}] errorCode`);
}

async function runTests(): Promise<void> {
  // 1. Upload validation (MIME & max 10 MB)
  assertEqual(
    validateHealthDocumentUpload({
      fileName: 'cert.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 250_000,
    }).valid,
    true,
    'PDF valido <= 10 MB'
  );
  assertEqual(
    validateHealthDocumentUpload({
      fileName: 'esito.png',
      mimeType: 'image/png',
      sizeBytes: MAX_HEALTH_DOC_SIZE_BYTES,
    }).valid,
    true,
    'PNG al limite esatto di 10 MB'
  );
  const badMime = validateHealthDocumentUpload({
    fileName: 'payload.exe',
    mimeType: 'application/x-msdownload',
    sizeBytes: 1024,
  });
  assertEqual(badMime.valid, false, 'MIME non consentito rifiutato');
  assertEqual(badMime.errorCode, ERR_HEALTH_DOC_MIME_FORBIDDEN, 'codice errore MIME');

  const tooBig = validateHealthDocumentUpload({
    fileName: 'scan.pdf',
    mimeType: 'application/pdf',
    sizeBytes: MAX_HEALTH_DOC_SIZE_BYTES + 1,
  });
  assertEqual(tooBig.valid, false, 'File > 10 MB rifiutato');
  assertEqual(tooBig.errorCode, ERR_HEALTH_DOC_SIZE_EXCEEDED, 'codice errore dimensione');

  // 2. Personal dossier auth guard (HTTP 401 when unauthenticated and simulator disabled)
  await expectGatewayError(
    () => assertPersonalDossierAccess({ isAuthenticated: false, simulatorEnabled: false }),
    HTTP_STATUS_UNAUTHORIZED,
    ERR_AUTH_REQUIRED_DOSSIER,
    'Dossier Salute senza autenticazione'
  );

  // 3. Hard block on Art. 9 health data return to Movely HR
  await expectGatewayError(
    () =>
      assertNoArt9ReturnToMovelyHr({
        targetApp: 'movely',
        includesArt9HealthData: true,
      }),
    HTTP_STATUS_FORBIDDEN,
    ERR_MOVELY_HR_ART9_FORBIDDEN,
    'Blocco ritorno Art. 9 verso Movely'
  );
  await expectGatewayError(
    () =>
      assertNoArt9ReturnToMovelyHr({
        targetApp: 'movely',
        returnToHrTenant: true,
      }),
    HTTP_STATUS_FORBIDDEN,
    ERR_MOVELY_HR_ART9_FORBIDDEN,
    'Blocco returnToHrTenant verso Movely'
  );

  // 4. Bridge policy & token generation Tier-aware
  const client = new ProfileBridgeClient({ cloudEnabled: false });

  const movelyPolicy = resolveBridgeTargetPolicy('movely', 'tier1');
  assertEqual(movelyPolicy.flowCode, 'FLOW-M1', 'Movely flowCode');
  assertEqual(movelyPolicy.art9DataShared, false, 'Movely art9DataShared=false');

  const t1Together = await client.requestBridgeToken({
    targetApp: 'together',
    tier: 'tier1',
    siloPartition: 'silo1_consumer',
  });
  assertEqual(t1Together.data.flowCode, 'FLOW-TS1', 'Together Tier 1 FLOW-TS1');
  assertEqual(t1Together.data.marketplaceProEnabled, false, 'Tier 1 no Marketplace Pro');
  assertEqual(t1Together.data.clubIsolationEnforced, false, 'Tier 1 no club isolation');

  const t2Together = await client.requestBridgeToken({
    targetApp: 'together',
    tier: 'tier2',
    siloPartition: 'silo1_pro',
  });
  assertEqual(t2Together.data.flowCode, 'FLOW-TS2', 'Together Tier 2 FLOW-TS2');
  assertEqual(t2Together.data.marketplaceProEnabled, true, 'Tier 2 Marketplace Pro enabled');

  const t3Together = await client.requestBridgeToken({
    targetApp: 'together',
    tier: 'tier3',
    siloPartition: 'silo2_club_bunker',
    ghostMode: false, // deve essere forzato a true in Tier 3
  });
  assertEqual(t3Together.data.flowCode, 'FLOW-TS3', 'Together Tier 3 FLOW-TS3');
  assertEqual(t3Together.data.ghostMode, true, 'Tier 3 forza Ghost Mode');
  assertEqual(t3Together.data.clubIsolationEnforced, true, 'Tier 3 isola area club');
  assertEqual(t3Together.data.art9DataShared, false, 'Tier 3 zero Art. 9 leak');

  // 5. Dossier upload via client saves with sharedWithMovelyHr === false
  const docsBefore = await client.listHealthDocuments({
    tier: 'tier2',
    isAuthenticated: true,
  });
  assertEqual(docsBefore.data[0].storageArea, 'silo1_pro', 'Area personale Pro');

  const uploaded = await client.uploadHealthDocument({
    tier: 'tier2',
    isAuthenticated: true,
    title: 'Referto controllo 2026',
    category: 'lab_report',
    fileName: 'referto_2026.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 180_000,
  });
  assertEqual(uploaded.data.sharedWithMovelyHr, false, 'Nuovo upload mai condiviso con Movely HR');

  // 6. Routing #profilo / #profile
  assertEqual(resolveModuleFromHash('#profilo'), 'profile', 'hash #profilo');
  assertEqual(resolveModuleFromHash('#profile'), 'profile', 'hash #profile');
  assertEqual(isProfileHash('#profilo'), true, 'isProfileHash #profilo');
  assertEqual(isProfileHash('#profile'), true, 'isProfileHash #profile');
  assertEqual(isProfileHash('#dashboard'), false, 'isProfileHash #dashboard');

  // 7. SSR rendering & Rule 11 compliance
  const profileHtml = renderToStaticMarkup(
    React.createElement(
      TierProvider,
      { defaultTier: 'tier1', defaultRole: 'athlete', persistState: false, simulatorEnabled: true },
      React.createElement(
        AthleteProvider,
        { enforceSingleAthlete: true },
        React.createElement(UserProfileView)
      )
    )
  );
  assertCondition(profileHtml.includes('Profilo personale'), 'Titolo Profilo personale');
  assertCondition(profileHtml.includes('Mio storico allenamenti e Card T7'), 'Storico Card T7');
  assertCondition(profileHtml.includes('Dossier salute e documenti personali'), 'Dossier salute');
  assertCondition(profileHtml.includes('Apri App Switcher 3-in-1'), 'Pulsante App Switcher');
  assertNoRule11Leak(profileHtml, 'UserProfileView');

  const dossierBlockedHtml = renderToStaticMarkup(
    React.createElement(HealthDossierSection, {
      documents: [],
      canAccessDossier: false,
      onUploadDocument: () => undefined,
    })
  );
  assertCondition(
    dossierBlockedHtml.includes('Effettua l’accesso con il tuo account personale'),
    'Avviso autenticazione dossier'
  );
  assertNoRule11Leak(dossierBlockedHtml, 'HealthDossierSection (blocked)');

  const modalTier3Html = renderToStaticMarkup(
    React.createElement(AppSwitcherBridgeModal, {
      isOpen: true,
      tier: 'tier3',
      onClose: () => undefined,
      onSelectTarget: () => undefined,
    })
  );
  assertCondition(modalTier3Html.includes('App Switcher 3-in-1'), 'Titolo modale');
  assertCondition(modalTier3Html.includes('Ghost Mode obbligatoria'), 'Ghost Mode Tier 3');
  assertNoRule11Leak(modalTier3Html, 'AppSwitcherBridgeModal (tier3)');

  console.log('TASK-039 Profile & App Switcher Bridge tests passed (7/7 groups OK).');
}

runTests().catch((err) => {
  console.error(err);
  throw err;
});
