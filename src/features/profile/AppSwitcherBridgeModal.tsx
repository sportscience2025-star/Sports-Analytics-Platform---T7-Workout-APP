/**
 * src/features/profile/AppSwitcherBridgeModal.tsx
 * Modale accessibile WAI-ARIA (`useModalDialog`) per l'App Switcher 3-in-1 Bridge (TASK-039).
 * Consente il passaggio sicuro tra T7 Workout, Movely Workplace e Together Social con policy
 * adattiva in base al piano attivo (Community personale, Marketplace Pro, Ghost Mode e isolamento club).
 *
 * Conforme a Regola 01 (strict TS, zero any, zero emoji), Regola 02 (costanti MAIUSCOLE, JSDoc)
 * e Regola 11 (italiano curato, nessun gergo interno, area di tocco minima 44px).
 */

import React, { useState, useCallback } from 'react';
import { useModalDialog } from '../../hooks/useModalDialog';
import {
  resolveBridgeTargetPolicy,
  type BridgeTargetApp,
  type SsoBridgeTokenResponse,
} from '../../services/api/profile-bridge-client';
import type { TierLevel } from '../../types/tier';

const MIN_TOUCH_HEIGHT_PX = 44;
const Z_INDEX_BRIDGE_MODAL = 80;
const MODAL_BG = '#151921';
const SUBTLE_SURFACE = '#1E2430';
const CARD_BORDER = 'rgba(255, 255, 255, 0.12)';
const TEXT_PRIMARY = '#F3F5F7';
const TEXT_SECONDARY = '#A3ADBD';
const COLOR_ACCENT = '#5E6AD2';
const COLOR_SUCCESS = '#12B76A';
const COLOR_WARNING = '#F79009';

const BRIDGE_APPS: readonly BridgeTargetApp[] = Object.freeze([
  't7_workout',
  'movely',
  'together',
]);

export interface AppSwitcherBridgeModalProps {
  /** Controlla l'apertura della modale. */
  readonly isOpen: boolean;
  /** Piano di abbonamento attivo per determinare le policy adattive. */
  readonly tier: TierLevel;
  /** Stato richiesta token in corso. */
  readonly isSwitching?: boolean;
  /** Risultato dell'ultima richiesta di passaggio applicazione. */
  readonly lastBridgeResult?: SsoBridgeTokenResponse | null;
  /** Eventuale messaggio d'errore da visualizzare. */
  readonly errorMessage?: string | null;
  /** Callback di chiusura modale. */
  readonly onClose: () => void;
  /** Callback invocata alla selezione di una destinazione nell'App Switcher. */
  readonly onSelectTarget: (targetApp: BridgeTargetApp, ghostMode: boolean) => void;
}

/**
 * Renderizza la modale accessibile App Switcher 3-in-1 con isolamento privacy e Ghost Mode.
 */
export const AppSwitcherBridgeModal: React.FC<AppSwitcherBridgeModalProps> = ({
  isOpen,
  tier,
  isSwitching = false,
  lastBridgeResult = null,
  errorMessage = null,
  onClose,
  onSelectTarget,
}) => {
  const { dialogRef, titleId, descriptionId } = useModalDialog({ isOpen, onClose });
  const isClubPlan = tier === 'tier3';
  const [ghostModeEnabled, setGhostModeEnabled] = useState<boolean>(isClubPlan);

  const handleChooseApp = useCallback(
    (targetApp: BridgeTargetApp): void => {
      const effectiveGhost = targetApp === 'together' && isClubPlan ? true : ghostModeEnabled;
      onSelectTarget(targetApp, effectiveGhost);
    },
    [ghostModeEnabled, isClubPlan, onSelectTarget]
  );

  if (!isOpen) {
    return null;
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: Z_INDEX_BRIDGE_MODAL,
        backgroundColor: 'rgba(9, 11, 14, 0.78)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        style={{
          width: '100%',
          maxWidth: '640px',
          maxHeight: '90vh',
          overflowY: 'auto',
          backgroundColor: MODAL_BG,
          border: `1px solid ${CARD_BORDER}`,
          borderRadius: '18px',
          padding: '1.25rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
          boxSizing: 'border-box',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.75rem' }}>
          <div>
            <h2 id={titleId} style={{ margin: 0, fontSize: '1.25rem', fontWeight: 700, color: TEXT_PRIMARY }}>
              App Switcher 3-in-1
            </h2>
            <p id={descriptionId} style={{ margin: '0.35rem 0 0', fontSize: '0.875rem', color: TEXT_SECONDARY }}>
              Passa tra T7 Workout, Movely e Together Social mantenendo separati i tuoi dati personali e sanitari.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi App Switcher"
            style={{
              minHeight: `${MIN_TOUCH_HEIGHT_PX}px`,
              minWidth: `${MIN_TOUCH_HEIGHT_PX}px`,
              borderRadius: '10px',
              border: `1px solid ${CARD_BORDER}`,
              backgroundColor: SUBTLE_SURFACE,
              color: TEXT_PRIMARY,
              fontSize: '0.875rem',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Chiudi
          </button>
        </div>

        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.625rem',
            padding: '0.75rem 0.875rem',
            borderRadius: '12px',
            backgroundColor: SUBTLE_SURFACE,
            border: `1px solid ${isClubPlan ? COLOR_WARNING : CARD_BORDER}`,
            fontSize: '0.875rem',
            color: TEXT_PRIMARY,
            minHeight: `${MIN_TOUCH_HEIGHT_PX}px`,
            cursor: isClubPlan ? 'not-allowed' : 'pointer',
          }}
        >
          <input
            type="checkbox"
            checked={isClubPlan ? true : ghostModeEnabled}
            disabled={isClubPlan}
            onChange={(event) => setGhostModeEnabled(event.target.checked)}
          />
          <span>
            {isClubPlan
              ? 'Ghost Mode obbligatoria su Together per proteggere i dati della società'
              : 'Attiva modalità riservata (Ghost Mode) quando apri Together Social'}
          </span>
        </label>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {BRIDGE_APPS.map((appId) => {
            const policy = resolveBridgeTargetPolicy(appId, tier);
            const isCurrent = appId === 't7_workout';
            return (
              <div
                key={appId}
                style={{
                  backgroundColor: SUBTLE_SURFACE,
                  border: `1px solid ${isCurrent ? COLOR_ACCENT : CARD_BORDER}`,
                  borderRadius: '14px',
                  padding: '1rem',
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '0.75rem',
                }}
              >
                <div style={{ flex: '1 1 280px' }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem' }}>
                    <strong style={{ fontSize: '1rem', color: TEXT_PRIMARY }}>{policy.displayName}</strong>
                    <span
                      style={{
                        padding: '0.2rem 0.55rem',
                        borderRadius: '999px',
                        fontSize: '0.75rem',
                        fontWeight: 600,
                        color: TEXT_SECONDARY,
                        border: `1px solid ${CARD_BORDER}`,
                      }}
                    >
                      {policy.modeLabel}
                    </span>
                  </div>
                  <p style={{ margin: '0.35rem 0 0', fontSize: '0.8125rem', color: TEXT_SECONDARY }}>
                    {policy.subtitle}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={isCurrent || isSwitching}
                  onClick={() => handleChooseApp(appId)}
                  style={{
                    minHeight: `${MIN_TOUCH_HEIGHT_PX}px`,
                    minWidth: '148px',
                    padding: '0.5rem 1rem',
                    borderRadius: '10px',
                    border: `1px solid ${isCurrent ? CARD_BORDER : COLOR_ACCENT}`,
                    backgroundColor: isCurrent ? 'transparent' : 'rgba(94, 106, 210, 0.22)',
                    color: TEXT_PRIMARY,
                    fontSize: '0.8125rem',
                    fontWeight: 600,
                    cursor: isCurrent ? 'default' : isSwitching ? 'wait' : 'pointer',
                    opacity: isCurrent ? 0.7 : 1,
                  }}
                >
                  {isCurrent ? 'App attuale' : isSwitching ? 'Generazione...' : 'Apri ora'}
                </button>
              </div>
            );
          })}
        </div>

        {errorMessage && (
          <div
            role="alert"
            style={{
              padding: '0.75rem 1rem',
              borderRadius: '10px',
              border: `1px solid ${COLOR_WARNING}`,
              backgroundColor: 'rgba(247, 144, 9, 0.14)',
              color: TEXT_PRIMARY,
              fontSize: '0.875rem',
            }}
          >
            {errorMessage}
          </div>
        )}

        {lastBridgeResult && (
          <div
            role="status"
            style={{
              padding: '0.75rem 1rem',
              borderRadius: '10px',
              border: `1px solid ${COLOR_SUCCESS}`,
              backgroundColor: 'rgba(18, 183, 106, 0.14)',
              color: TEXT_PRIMARY,
              fontSize: '0.875rem',
            }}
          >
            <div style={{ fontWeight: 600 }}>{lastBridgeResult.summaryMessage}</div>
            <div style={{ marginTop: '0.25rem', fontSize: '0.75rem', color: TEXT_SECONDARY }}>
              Collegamento temporaneo valido per {Math.round(lastBridgeResult.expiresInSeconds / 60)} minuti.
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
