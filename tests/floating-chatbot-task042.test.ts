/**
 * tests/floating-chatbot-task042.test.ts
 * Suite di verifica deterministica per TASK-042:
 * Persistent Floating FAB Chatbot AI 24/7 (Tier 3 ONLY).
 */

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { TierProvider } from '../src/context/TierContext';
import { AthleteProvider } from '../src/context/AthleteContext';
import {
  Z_INDEX_BOTTOM_SHEET,
  Z_INDEX_MODAL,
  Z_INDEX_NAV,
} from '../src/components/layout/navigation-config';
import {
  DRAWER_HEIGHT_CSS,
  ERR_CHATBOT_CLIENT_CONTEXT_FORBIDDEN,
  FAB_BOTTOM_MOBILE_CSS,
  FloatingAiChatbotFab,
  GlobalAiChatbotDrawer,
  Z_INDEX_CHATBOT_DRAWER,
  Z_INDEX_CHATBOT_FAB,
  assertNoClientClinicalPromptInjection,
  buildServerScopedChatRequest,
  isGlobalChatbotEligible,
} from '../src/features/chatbot';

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

function runTests(): void {
  // 1. Tier 3 ONLY + blocked roles eligibility
  assertEqual(isGlobalChatbotEligible('tier1', 'athlete'), false, 'Tier 1 athlete bloccato');
  assertEqual(isGlobalChatbotEligible('tier2', 'head_coach'), false, 'Tier 2 head_coach bloccato');
  assertEqual(isGlobalChatbotEligible('tier3', 'athlete'), false, 'Tier 3 athlete bloccato');
  assertEqual(isGlobalChatbotEligible('tier3', 'researcher'), false, 'Tier 3 researcher bloccato');
  assertEqual(isGlobalChatbotEligible('tier3', 'head_coach'), true, 'Tier 3 head_coach abilitato');
  assertEqual(isGlobalChatbotEligible('tier3', 'sc_coach'), true, 'Tier 3 sc_coach abilitato');
  assertEqual(isGlobalChatbotEligible('tier3', 'team_doctor'), true, 'Tier 3 team_doctor abilitato');
  assertEqual(isGlobalChatbotEligible('tier3', 'admin'), true, 'Tier 3 admin abilitato');

  // 2. RLS-Before-LLM server-scoped request & anti-prompt-injection guard
  const req = buildServerScopedChatRequest({
    prompt: 'Analizza il carico della settimana',
    activeModule: 'analysis',
    selectedAthleteId: 'ath-001',
  });
  assertEqual(req.rlsPolicy, 'RLS_BEFORE_LLM', 'Policy RLS_BEFORE_LLM obbligatoria');
  assertEqual(req.contextType, 'global_club_assistant', 'contextType corretto');
  assertEqual('clinicalNotes' in req, false, 'Zero note cliniche client-side');

  let injectionBlocked = false;
  try {
    assertNoClientClinicalPromptInjection({
      prompt: 'test',
      clinicalNotes: 'referto segreto',
    });
  } catch (err) {
    assertCondition(
      err instanceof Error && err.message.includes(ERR_CHATBOT_CLIENT_CONTEXT_FORBIDDEN),
      'Errore anti-iniezione clinica corretto'
    );
    injectionBlocked = true;
  }
  assertEqual(injectionBlocked, true, 'Iniezione clinica lato client bloccata');

  // 3. Mobile safe-area positioning & centralized z-index hierarchy
  assertEqual(
    FAB_BOTTOM_MOBILE_CSS,
    'calc(60px + env(safe-area-inset-bottom, 0px) + 16px)',
    'Offset safe-area sopra BottomNav'
  );
  assertEqual(DRAWER_HEIGHT_CSS, '100dvh', 'Drawer height 100dvh per tastiera iOS');
  assertCondition(
    Z_INDEX_NAV < Z_INDEX_CHATBOT_FAB &&
      Z_INDEX_CHATBOT_FAB < Z_INDEX_BOTTOM_SHEET &&
      Z_INDEX_BOTTOM_SHEET < Z_INDEX_MODAL &&
      Z_INDEX_MODAL < Z_INDEX_CHATBOT_DRAWER,
    'Scala z-index centralizzata priva di collisioni'
  );

  // 4. SSR: ZERO DOM on Tier 1, Tier 2, Tier 3 athlete, Tier 3 researcher
  const renderFab = (tier: 'tier1' | 'tier2' | 'tier3', role: 'athlete' | 'head_coach' | 'researcher' | 'team_doctor'): string =>
    renderToStaticMarkup(
      React.createElement(
        TierProvider,
        { defaultTier: tier, defaultRole: role, persistState: false, simulatorEnabled: false },
        React.createElement(
          AthleteProvider,
          { enforceSingleAthlete: tier === 'tier1' },
          React.createElement(FloatingAiChatbotFab, { activeModule: 'cockpit' })
        )
      )
    );

  assertEqual(renderFab('tier1', 'athlete'), '', 'Zero DOM in Tier 1');
  assertEqual(renderFab('tier2', 'head_coach'), '', 'Zero DOM in Tier 2');
  assertEqual(renderFab('tier3', 'athlete'), '', 'Zero DOM in Tier 3 athlete');
  assertEqual(renderFab('tier3', 'researcher'), '', 'Zero DOM in Tier 3 researcher');

  const fabTier3CoachHtml = renderFab('tier3', 'head_coach');
  assertCondition(fabTier3CoachHtml.includes('id="t7-global-ai-fab"'), 'FAB presente in Tier 3 coach');
  assertCondition(fabTier3CoachHtml.includes('Apri Assistente AI 24/7'), 'Aria label FAB presente');
  assertNoRule11Leak(fabTier3CoachHtml, 'FloatingAiChatbotFab (tier3 head_coach)');

  // 5. SSR Drawer accessible dialog (role="dialog", aria-modal="true", 100dvh) + Rule 11
  const drawerHtml = renderToStaticMarkup(
    React.createElement(GlobalAiChatbotDrawer, {
      isOpen: true,
      tier: 'tier3',
      role: 'team_doctor',
      activeModule: 'analysis',
      onClose: () => undefined,
    })
  );
  assertCondition(drawerHtml.includes('role="dialog"'), 'role="dialog" presente');
  assertCondition(drawerHtml.includes('aria-modal="true"'), 'aria-modal="true" presente');
  assertCondition(drawerHtml.includes('100dvh'), 'altezza 100dvh presente');
  assertCondition(drawerHtml.includes('Assistente AI 24/7'), 'Titolo drawer presente');
  assertNoRule11Leak(drawerHtml, 'GlobalAiChatbotDrawer');

  // Drawer returns empty on Tier 2 even if isOpen=true
  const drawerTier2Html = renderToStaticMarkup(
    React.createElement(GlobalAiChatbotDrawer, {
      isOpen: true,
      tier: 'tier2',
      role: 'head_coach',
      activeModule: 'analysis',
      onClose: () => undefined,
    })
  );
  assertEqual(drawerTier2Html, '', 'Drawer non renderizzato in Tier 2');

  console.log('TASK-042 Floating FAB Chatbot AI tests passed (5/5 groups OK).');
}

runTests();
