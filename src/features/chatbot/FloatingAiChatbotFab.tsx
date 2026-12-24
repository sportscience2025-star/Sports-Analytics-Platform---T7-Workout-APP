/**
 * src/features/chatbot/FloatingAiChatbotFab.tsx
 * Pulsante flottante persistente (FAB) per l'Assistente AI 24/7 (TASK-042).
 * Esclusiva assoluta Piano Club (staff abilitato): restituisce `null` sui piani Base/Professionista
 * e per ruoli esclusi (`athlete`, `researcher`).
 *
 * Posizionamento mobile: `bottom: calc(60px + env(safe-area-inset-bottom, 0px) + 16px)`
 * per non sovrapporsi mai alla `BottomNav` né al pulsante "Altro".
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti MAIUSCOLE, JSDoc)
 * e Regola 11 (italiano curato, nessun gergo interno, area di tocco >= 44px).
 */

import React, { useState } from 'react';
import {
  BOTTOM_NAV_HEIGHT_PX,
  Z_INDEX_NAV,
} from '../../components/layout/navigation-config';
import { useAthleteContext } from '../../hooks/useAthleteContext';
import { useTier } from '../../hooks/useTier';
import type { AppModuleId } from '../../types/tier';
import { GlobalAiChatbotDrawer } from './GlobalAiChatbotDrawer';
import { isGlobalChatbotEligible } from './useGlobalChatbot';

export const FAB_SAFE_GAP_PX = 16;
export const FAB_SIZE_PX = 56;
export const FAB_RIGHT_OFFSET_PX = 16;
export const FAB_BOTTOM_MOBILE_CSS = `calc(${BOTTOM_NAV_HEIGHT_PX}px + env(safe-area-inset-bottom, 0px) + ${FAB_SAFE_GAP_PX}px)`;
export const Z_INDEX_CHATBOT_FAB = Z_INDEX_NAV + 15;

const FAB_BG = '#5E6AD2';
const FAB_BORDER = 'rgba(255, 255, 255, 0.22)';
const FAB_TEXT = '#FFFFFF';
const FAB_SHADOW = '0 10px 26px rgba(0, 0, 0, 0.45)';

export interface FloatingAiChatbotFabProps {
  /** Modulo applicativo attualmente attivo. */
  readonly activeModule: AppModuleId;
}

/**
 * Icona SVG minimale chat per il pulsante flottante (zero emoji).
 */
const ChatFabIcon: React.FC = () => (
  <svg
    width={24}
    height={24}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
  </svg>
);

/**
 * Renderizza il FAB persistente solo per lo staff abilitato del Piano Club.
 */
export const FloatingAiChatbotFab: React.FC<FloatingAiChatbotFabProps> = ({ activeModule }) => {
  const { tier, role } = useTier();
  const { selectedAthlete } = useAthleteContext();
  const [isDrawerOpen, setIsDrawerOpen] = useState<boolean>(false);

  if (!isGlobalChatbotEligible(tier, role)) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        id="t7-global-ai-fab"
        aria-label="Apri Assistente AI 24/7"
        aria-expanded={isDrawerOpen}
        title="Assistente AI 24/7"
        onClick={() => setIsDrawerOpen((prev) => !prev)}
        style={{
          position: 'fixed',
          right: `${FAB_RIGHT_OFFSET_PX}px`,
          bottom: FAB_BOTTOM_MOBILE_CSS,
          zIndex: Z_INDEX_CHATBOT_FAB,
          width: `${FAB_SIZE_PX}px`,
          height: `${FAB_SIZE_PX}px`,
          minWidth: `${FAB_SIZE_PX}px`,
          minHeight: `${FAB_SIZE_PX}px`,
          borderRadius: '999px',
          border: `1px solid ${FAB_BORDER}`,
          backgroundColor: FAB_BG,
          color: FAB_TEXT,
          boxShadow: FAB_SHADOW,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
        }}
      >
        <ChatFabIcon />
      </button>

      <GlobalAiChatbotDrawer
        isOpen={isDrawerOpen}
        tier={tier}
        role={role}
        activeModule={activeModule}
        selectedAthleteId={selectedAthlete?.id}
        onClose={() => setIsDrawerOpen(false)}
      />
    </>
  );
};
