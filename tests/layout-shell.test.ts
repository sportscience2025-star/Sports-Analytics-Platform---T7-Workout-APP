/**
 * tests/layout-shell.test.ts
 * Suite di test unitari per la Global Navigation Shell, hook useDismissiblePopover e accessibilita (TASK-007 / Wave 2).
 * Verifica telemetria SI formattata, assenza di "undefined kg", ruoli WAI-ARIA,
 * superfici opache ad alto contrasto (rgba(15, 23, 42, 0.98)), touch targets >= 44px,
 * blocco Tier 1 sul selettore contesto, controlli RBAC simulati, Tier gating BLE e zero emoji.
 */

import assert from 'node:assert';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { TierProvider } from '../src/context/TierContext';
import { AthleteProvider } from '../src/context/AthleteContext';
import { BleContext, BleContextValue, BleProvider } from '../src/context/BleContext';
import {
  Athlete,
  Team,
  BleDeviceInfo,
  TierLevel,
  UserRole,
  SILO1_CONSUMER,
  SENSITIVITY_STANDARD,
  AVAILABILITY_FIT,
  AVAILABILITY_CAUTION,
  asKilograms,
  asMetersPerSecond,
  asWatts,
  asNewtons,
  asMilliseconds
} from '../src/types';
import { NARROW_NO_BREAK_SPACE } from '../src/utils/number-format';
import {
  POPOVER_DISMISS_KEY,
  shouldDismissOnKey,
  shouldDismissOnOutsidePointer,
  isKeyboardFocusTarget
} from '../src/hooks/useDismissiblePopover';
import {
  GlobalHeader,
  GlobalNavigationShell,
  ContextSelectorDropdown,
  TierBadgeSwitcher,
  BleStatusPill,
  HEADER_HEIGHT_PX,
  HEADER_HEIGHT_CSS_VAR,
  Z_INDEX_HEADER,
  Z_INDEX_DROPDOWN,
  Z_INDEX_TIER_POPOVER,
  Z_INDEX_BLE_POPOVER,
  DROPDOWN_WIDTH_PX,
  POPOVER_GLASS_BG,
  TIER_POPOVER_GLASS_BG,
  BLE_POPOVER_GLASS_BG,
  BLE_TIER1_GATING_NOTICE,
  PROFILE_BUTTON_SIZE_PX,
  AVAILABILITY_COLORS,
  TACTICAL_ROLE_LABELS,
  BLE_DEVICE_TYPE_LABELS,
  formatTacticalRoleLabel,
  formatAthleteSubtitle,
  filterAthletesByQuery,
  filterTeamsByQuery,
  getBleDeviceTypeLabel
} from '../src/components/layout';

console.log('--- STARTING GLOBAL NAVIGATION SHELL TEST SUITE ---');

// -------------------------------------------------------------
// 1. Validazione Costanti Dimensionali, Z-Index e Superfici Opache
// -------------------------------------------------------------
console.log('[Test 1] Testing layout dimensions, z-index, opaque surfaces and role constants...');
assert.strictEqual(HEADER_HEIGHT_PX, 64);
assert.strictEqual(HEADER_HEIGHT_CSS_VAR, '--t7-header-height');
assert.strictEqual(PROFILE_BUTTON_SIZE_PX, 44);
assert.strictEqual(Z_INDEX_HEADER, 50);
assert.strictEqual(Z_INDEX_DROPDOWN, 60);
assert.strictEqual(Z_INDEX_TIER_POPOVER, 60);
assert.strictEqual(Z_INDEX_BLE_POPOVER, 60);
assert.strictEqual(DROPDOWN_WIDTH_PX, 320);

assert.strictEqual(POPOVER_GLASS_BG, 'rgba(15, 23, 42, 0.98)');
assert.strictEqual(TIER_POPOVER_GLASS_BG, 'rgba(15, 23, 42, 0.98)');
assert.strictEqual(BLE_POPOVER_GLASS_BG, 'rgba(15, 23, 42, 0.98)');

assert.strictEqual(AVAILABILITY_COLORS.fit, '#10b981');
assert.strictEqual(AVAILABILITY_COLORS.caution, '#f59e0b');
assert.strictEqual(AVAILABILITY_COLORS.rehab, '#a855f7');
assert.strictEqual(AVAILABILITY_COLORS.injured, '#f43f5e');

assert.strictEqual(TACTICAL_ROLE_LABELS.striker, 'Attaccante');
assert.strictEqual(TACTICAL_ROLE_LABELS.center_back, 'Difensore Centrale');
assert.strictEqual(formatTacticalRoleLabel('goalkeeper'), 'Portiere');

// -------------------------------------------------------------
// 2. Verifica Hook Helpers useDismissiblePopover
// -------------------------------------------------------------
console.log('[Test 2] Testing useDismissiblePopover dismissal helpers and constants...');
assert.strictEqual(POPOVER_DISMISS_KEY, 'Escape');
assert.strictEqual(shouldDismissOnKey('Escape'), true);
assert.strictEqual(shouldDismissOnKey('Enter'), false);
assert.strictEqual(shouldDismissOnOutsidePointer(null, null), false);
assert.strictEqual(isKeyboardFocusTarget(null), false);

interface RenderProviderOptions {
  tier?: TierLevel;
  role?: UserRole;
  clinicalLicense?: boolean;
  simulatorEnabled?: boolean;
  customAthletes?: readonly Athlete[];
  customTeams?: readonly Team[];
  enforceSingleAthlete?: boolean;
}

/**
 * Helper per avvolgere i componenti nei Provider globali configurabili per il test statico.
 * @param element Elemento React da renderizzare
 * @param options Opzioni opzionali di Tier, Ruolo, Roster e Simulatore
 * @returns Markup HTML statico generato da React
 */
function renderWithProviders(
  element: React.ReactElement,
  options: RenderProviderOptions = {}
): string {
  const tier = options.tier ?? 'tier1';
  const enforceSingle = options.enforceSingleAthlete ?? (tier === 'tier1');
  return renderToStaticMarkup(
    React.createElement(
      TierProvider,
      {
        defaultTier: tier,
        defaultRole: options.role,
        defaultClinicalLicense: options.clinicalLicense,
        simulatorEnabled: options.simulatorEnabled ?? true,
        persistState: false
      },
      React.createElement(
        AthleteProvider,
        {
          persistState: false,
          initialAthletes: options.customAthletes,
          initialTeams: options.customTeams,
          enforceSingleAthlete: enforceSingle
        },
        React.createElement(BleProvider, { allowedTier: tier }, element)
      )
    )
  );
}

// -------------------------------------------------------------
// 3. ContextSelectorDropdown: Tier 1 Lock, Tier 2 Cross-Team e ARIA
// -------------------------------------------------------------
console.log('[Test 3] Testing ContextSelectorDropdown Tier 1 lock, missing weight safety, and cross-team selection...');
const testTeams: readonly Team[] = [
  {
    id: 'team_a',
    name: 'Prima Squadra Alpha',
    clubCode: 'T7-A',
    tier: 'tier3',
    siloPartition: SILO1_CONSUMER,
    rosterAthleteIds: ['ath_weight'],
    staffUserIds: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  },
  {
    id: 'team_b',
    name: 'Primavera Beta',
    clubCode: 'T7-B',
    tier: 'tier3',
    siloPartition: SILO1_CONSUMER,
    rosterAthleteIds: ['ath_no_weight'],
    staffUserIds: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  }
];

const testAthletes: readonly Athlete[] = [
  {
    id: 'ath_weight',
    name: 'Marco',
    surname: 'Rossi',
    tier: 'tier2',
    siloPartition: SILO1_CONSUMER,
    sensitivityClass: SENSITIVITY_STANDARD,
    tacticalRole: 'striker',
    availabilityStatus: AVAILABILITY_FIT,
    currentWeightKg: asKilograms(78.5),
    teamId: 'team_a',
    optInResearchWarehouse: true
  },
  {
    id: 'ath_no_weight',
    name: 'Giulio',
    surname: 'Verdi',
    tier: 'tier2',
    siloPartition: SILO1_CONSUMER,
    sensitivityClass: SENSITIVITY_STANDARD,
    tacticalRole: 'center_back',
    availabilityStatus: AVAILABILITY_CAUTION,
    teamId: 'team_b',
    optInResearchWarehouse: false
  }
];

assert.strictEqual(
  formatAthleteSubtitle(testAthletes[0]),
  `Attaccante • 78,5${NARROW_NO_BREAK_SPACE}kg`
);
assert.strictEqual(formatAthleteSubtitle(testAthletes[1]), 'Difensore Centrale');
assert.strictEqual(filterTeamsByQuery(testTeams, 'beta').length, 1);
assert.strictEqual(filterTeamsByQuery(testTeams, 'T7-A').length, 1);
assert.strictEqual(filterAthletesByQuery(testAthletes, 'verdi').length, 1);
assert.strictEqual(filterAthletesByQuery(testAthletes, 'Difensore Centrale').length, 1);

// Tier 1: selettore bloccato (aria-disabled, Solo Atleta, nessuna tab "Squadre (0)")
const tier1LockedSelectorHtml = renderWithProviders(
  React.createElement(ContextSelectorDropdown, { defaultOpen: true }),
  { tier: 'tier1', customAthletes: testAthletes, customTeams: testTeams, enforceSingleAthlete: true }
);
assert.ok(tier1LockedSelectorHtml.includes('aria-disabled="true"'));
assert.ok(tier1LockedSelectorHtml.includes('Solo Atleta'));
assert.ok(tier1LockedSelectorHtml.includes('min-height:44px'));
assert.strictEqual(tier1LockedSelectorHtml.includes('Squadre (0)'), false);
assert.strictEqual(tier1LockedSelectorHtml.includes('role="dialog"'), false);

// Tier 2 con squadre: selettore aperto con tablist, ricerca e cross-team
const openSelectorHtml = renderWithProviders(
  React.createElement(ContextSelectorDropdown, { defaultOpen: true }),
  { tier: 'tier2', customAthletes: testAthletes, customTeams: testTeams, enforceSingleAthlete: false }
);

// Verifica sicurezza "undefined kg" e rendering cross-team
assert.strictEqual(openSelectorHtml.includes('undefined kg'), false);
assert.strictEqual(openSelectorHtml.includes('undefined'), false);
assert.ok(openSelectorHtml.includes('Marco Rossi'));
assert.ok(openSelectorHtml.includes('Giulio Verdi'));
assert.ok(openSelectorHtml.includes('T7-B'));
assert.ok(openSelectorHtml.includes('Attaccante'));
assert.ok(openSelectorHtml.includes('Difensore Centrale'));

// Verifica ARIA roles, superficie opaca e assenza autoFocus / outline:none
assert.ok(openSelectorHtml.includes('aria-haspopup="dialog"'));
assert.ok(openSelectorHtml.includes('role="dialog"'));
assert.ok(openSelectorHtml.includes('role="tablist"'));
assert.ok(openSelectorHtml.includes('role="tab"'));
assert.ok(openSelectorHtml.includes('role="listbox"'));
assert.ok(openSelectorHtml.includes('role="option"'));
assert.ok(openSelectorHtml.includes('aria-selected="true"'));
assert.strictEqual(openSelectorHtml.toLowerCase().includes('autofocus'), false);
assert.strictEqual(openSelectorHtml.includes('outline:none'), false);
assert.ok(openSelectorHtml.includes('rgba(15, 23, 42, 0.98)'));
assert.ok(openSelectorHtml.includes('min(320px, calc(100vw - 24px))'));

// Verifica che "Squadre (0)" sia nascosto quando teams.length === 0
const emptyTeamsSelectorHtml = renderWithProviders(
  React.createElement(ContextSelectorDropdown, { defaultOpen: true }),
  { tier: 'tier2', customAthletes: testAthletes, customTeams: [], enforceSingleAthlete: false }
);
assert.strictEqual(emptyTeamsSelectorHtml.includes('Squadre (0)'), false);
assert.ok(emptyTeamsSelectorHtml.includes('role="listbox"'));

// -------------------------------------------------------------
// 4. Rendering TierBadgeSwitcher (Permessi Dinamici, Ruolo & Licenza Clinica)
// -------------------------------------------------------------
console.log('[Test 4] Testing TierBadgeSwitcher dynamic permissions, role selector, clinical toggle and opaque surface...');
const tierOpenHtml = renderWithProviders(
  React.createElement(TierBadgeSwitcher, { defaultOpen: true }),
  { tier: 'tier1', simulatorEnabled: true }
);
assert.ok(tierOpenHtml.includes('TIER 1'));
assert.ok(tierOpenHtml.includes('CONSUMER'));
assert.ok(tierOpenHtml.includes('role="dialog"'));
assert.ok(tierOpenHtml.includes('rgba(15, 23, 42, 0.98)'));
assert.ok(tierOpenHtml.includes('min-height:44px'));
assert.ok(tierOpenHtml.includes('Silo 1 — Consumer'));
assert.ok(tierOpenHtml.includes('Ruolo RBAC Simulato'));
assert.strictEqual(tierOpenHtml.includes('Licenza Clinica (Art. 348 c.p.)'), false);
assert.strictEqual(tierOpenHtml.includes('outline:none'), false);

// Tier 2 clinical_nutritionist con licenza clinica abilitabile e Silo 1 Pro
const tier2ClinicalHtml = renderWithProviders(
  React.createElement(TierBadgeSwitcher, { defaultOpen: true }),
  { tier: 'tier2', role: 'clinical_nutritionist', clinicalLicense: true, simulatorEnabled: true }
);
assert.ok(tier2ClinicalHtml.includes('Silo 1 — Pro Coach'));
assert.ok(tier2ClinicalHtml.includes('Biologo Nutrizionista'));
assert.ok(tier2ClinicalHtml.includes('Licenza Clinica (Art. 348 c.p.)'));
assert.ok(tier2ClinicalHtml.includes('role="switch"'));
assert.ok(tier2ClinicalHtml.includes('aria-checked="true"'));
assert.ok(tier2ClinicalHtml.includes('>50<'));

// Modalita produzione (simulatorEnabled: false) non espone select o pulsanti simulatore
const tierProdHtml = renderWithProviders(
  React.createElement(TierBadgeSwitcher, { defaultOpen: true }),
  { tier: 'tier3', role: 'team_doctor', simulatorEnabled: false }
);
assert.ok(tierProdHtml.includes('Silo 2 — Club Bunker KMS'));
assert.strictEqual(tierProdHtml.includes('Ruolo RBAC Simulato'), false);

// -------------------------------------------------------------
// 5. Rendering BleStatusPill: Telemetria SI 10Hz, Rep Mock, Tier 1 Gating
// -------------------------------------------------------------
console.log('[Test 5] Testing BleStatusPill SI telemetry formatting, mock rep readout, and Tier 1 gating...');
assert.strictEqual(Object.keys(BLE_DEVICE_TYPE_LABELS).length, 8);
assert.strictEqual(getBleDeviceTypeLabel('vbt_encoder'), 'Encoder VBT');
assert.strictEqual(getBleDeviceTypeLabel('heart_rate_strap'), 'Cardiofrequenzimetro');
assert.strictEqual(getBleDeviceTypeLabel('t7_wearable'), 'Wearable T7');
assert.strictEqual(getBleDeviceTypeLabel('smart_scale'), 'Bilancia Smart BIA');
assert.strictEqual(getBleDeviceTypeLabel('lactate_analyzer'), 'Analizzatore Lattato');
assert.strictEqual(getBleDeviceTypeLabel('gps_tracker'), 'Tracker GPS');
assert.strictEqual(getBleDeviceTypeLabel('optical_sensor'), 'Sensore Ottico');
assert.strictEqual(getBleDeviceTypeLabel('generic_sensor'), 'Sensore Generico');

const mockDevices: readonly BleDeviceInfo[] = [
  {
    id: 'dev_vbt',
    name: 'T7 Linear Encoder',
    type: 'vbt_encoder',
    connectionStatus: 'connected',
    isT7Proprietary: true,
    batteryLevel: 92
  },
  {
    id: 'dev_lactate',
    name: 'T7 Lactate Pro',
    type: 'lactate_analyzer',
    connectionStatus: 'connecting',
    isT7Proprietary: true
  },
  {
    id: 'dev_scale',
    name: 'T7 Smart Scale',
    type: 'smart_scale',
    connectionStatus: 'disconnected',
    isT7Proprietary: true
  }
];

const mockBleContextValue: BleContextValue = {
  devices: mockDevices,
  connectedDevices: [mockDevices[0]],
  isScanning: true,
  isBluetoothSupported: true,
  isSimulatorActive: true,
  isBleAllowedForTier: true,
  allowedTier: 'tier3',
  connectionError: null,
  isAnyConnected: true,
  isVbtConnected: true,
  isHeartRateConnected: false,
  liveTelemetry: {
    vbtFrame: {
      deviceId: 'dev_vbt',
      deviceType: 'vbt_encoder',
      timestampMs: asMilliseconds(1000),
      sequenceNumber: 1,
      displacementMm: 450,
      instantVelocityMps: asMetersPerSecond(0.85),
      instantPowerW: asWatts(620),
      instantForceN: asNewtons(740)
    },
    heartRateFrame: {
      deviceId: 'dev_hr',
      deviceType: 'heart_rate_strap',
      timestampMs: asMilliseconds(1000),
      sequenceNumber: 1,
      heartRateBpm: 148
    },
    latestRepetition: {
      repNumber: 2,
      meanPropulsiveVelocityMps: asMetersPerSecond(0.80),
      peakVelocityMps: asMetersPerSecond(1.10),
      meanForceN: asNewtons(728),
      peakPowerW: asWatts(670),
      romMeters: 0.48,
      durationMs: asMilliseconds(620)
    },
    repetitionHistory: [
      {
        repNumber: 1,
        meanPropulsiveVelocityMps: asMetersPerSecond(0.76),
        peakVelocityMps: asMetersPerSecond(1.05),
        meanForceN: asNewtons(738),
        peakPowerW: asWatts(645),
        romMeters: 0.48,
        durationMs: asMilliseconds(620)
      },
      {
        repNumber: 2,
        meanPropulsiveVelocityMps: asMetersPerSecond(0.80),
        peakVelocityMps: asMetersPerSecond(1.10),
        meanForceN: asNewtons(728),
        peakPowerW: asWatts(670),
        romMeters: 0.48,
        durationMs: asMilliseconds(620)
      }
    ],
    lastUpdatedMs: asMilliseconds(1000)
  },
  startScan: async () => {},
  stopScan: () => {},
  connectDevice: async () => {},
  disconnectDevice: async () => {},
  toggleSimulator: () => {},
  generateMockRepetition: () => {
    throw new Error('Not invoked in static render test');
  },
  clearTelemetry: () => {}
};

const bleLiveHtml = renderToStaticMarkup(
  React.createElement(
    BleContext.Provider,
    { value: mockBleContextValue },
    React.createElement(BleStatusPill, { defaultOpen: true })
  )
);

assert.ok(bleLiveHtml.includes('SIM 10Hz'));
assert.ok(bleLiveHtml.includes('rgba(15, 23, 42, 0.98)'));
assert.ok(bleLiveHtml.includes('min-height:44px'));
assert.ok(bleLiveHtml.includes('tabular-nums'));
assert.ok(bleLiveHtml.includes('Rep #2'));
assert.ok(bleLiveHtml.includes(`0,85${NARROW_NO_BREAK_SPACE}m/s`));
assert.ok(bleLiveHtml.includes(`620${NARROW_NO_BREAK_SPACE}W`));
assert.ok(bleLiveHtml.includes(`740${NARROW_NO_BREAK_SPACE}N`));
assert.ok(bleLiveHtml.includes(`148${NARROW_NO_BREAK_SPACE}bpm`));
assert.ok(bleLiveHtml.includes('Analizzatore Lattato'));
assert.ok(bleLiveHtml.includes('Bilancia Smart BIA'));
assert.ok(bleLiveHtml.includes('disabled=""'));
assert.ok(bleLiveHtml.includes('Scansione in corso...'));
assert.strictEqual(bleLiveHtml.includes('outline:none'), false);

// Tier 1 BLE gating notice visibile
const bleTier1Html = renderWithProviders(
  React.createElement(BleStatusPill, { defaultOpen: true }),
  { tier: 'tier1' }
);
assert.ok(bleTier1Html.includes(BLE_TIER1_GATING_NOTICE));
assert.ok(bleTier1Html.includes('BLE (T2+)'));

// -------------------------------------------------------------
// 6. GlobalHeader & GlobalNavigationShell: Safe-Area, --t7-header-height e Touch Targets
// -------------------------------------------------------------
console.log('[Test 6] Testing GlobalHeader & GlobalNavigationShell dynamic header var, 44px profile and zero emojis...');
const headerHtml = renderWithProviders(
  React.createElement(GlobalHeader, { isProfileMenuOpen: false }),
  { tier: 'tier1' }
);
assert.ok(headerHtml.includes('WORKOUT'));
assert.ok(headerHtml.includes('Cockpit'));
assert.ok(headerHtml.includes(`calc(${HEADER_HEIGHT_PX}px + env(safe-area-inset-top, 0px))`));
assert.ok(headerHtml.includes('flex-wrap:wrap'));
assert.ok(headerHtml.includes('min-width:44px'));
assert.ok(headerHtml.includes('min-height:44px'));
assert.ok(headerHtml.includes('aria-expanded="false"'));
assert.ok(headerHtml.includes('title="Menu profilo e impostazioni utente"'));
assert.strictEqual(headerHtml.includes('outline:none'), false);

const shellHtml = renderWithProviders(
  React.createElement(
    GlobalNavigationShell,
    { isProfileMenuOpen: true },
    React.createElement('div', { id: 'test-view' }, 'Content Body')
  ),
  { tier: 'tier1' }
);
assert.ok(shellHtml.includes('<main'));
assert.ok(
  shellHtml.includes(
    `padding-top:var(--t7-header-height, calc(${HEADER_HEIGHT_PX}px + env(safe-area-inset-top, 0px)))`
  )
);
assert.ok(shellHtml.includes('id="test-view"'));
assert.ok(shellHtml.includes('Content Body'));
assert.ok(shellHtml.includes('aria-expanded="true"'));

// Verifica Zero Emoji (Regola 01)
const emojiRegex = /[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/u;
assert.strictEqual(emojiRegex.test(shellHtml), false);
assert.strictEqual(emojiRegex.test(openSelectorHtml), false);
assert.strictEqual(emojiRegex.test(tier1LockedSelectorHtml), false);
assert.strictEqual(emojiRegex.test(tierOpenHtml), false);
assert.strictEqual(emojiRegex.test(tier2ClinicalHtml), false);
assert.strictEqual(emojiRegex.test(bleLiveHtml), false);
assert.strictEqual(emojiRegex.test(bleTier1Html), false);

console.log('--- ALL GLOBAL NAVIGATION SHELL TESTS PASSED (100% OK) ---');
