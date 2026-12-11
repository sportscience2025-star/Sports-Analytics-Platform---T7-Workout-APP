/**
 * src/features/catalog/EliteVideoFeaSuiteView.tsx
 * Suite Multi-Camera 4K & FEA Muscle Stress (FLOW-2C #14 - Tier 3 Elite Bunker):
 * - MultiCamera4KPlayer (HLS-DRM 4K desktop vs max 2 stream 1080p mobile) + DynamicWatermarkOverlay
 * - FeaStressVisualizer3D (viewer passivo su payload pre-calcolato server-side N / MPa)
 * - DualSignApprovalWorkflow (doppia firma FIDO2 Medico Sociale + Head S&C su Silo 2 Bunker)
 *
 * Conforme a Regola 01 (zero any, zero emoji), Regola 02 (costanti MAIUSCOLE) e ADR-01/02/04.
 */

import React, { useState, useEffect, useMemo } from 'react';
import { SILO2_CLUB_BUNKER, TIER_LEVEL_ELITE, type UserRole } from '../../types/tier';
import { useTier } from '../../hooks/useTier';
import { useOptionalAuth } from '../../hooks/useAuth';
import { useAthleteContext } from '../../hooks/useAthleteContext';
import { FeatureGate } from '../../components/common/FeatureGate';
import {
  ERROR_BORDER_COLOR,
  ERROR_SURFACE_BG,
  ERROR_TEXT_SAFE,
  MIN_TOUCH_TARGET_PX,
  SURFACE_BORDER_SUBTLE,
  SURFACE_CARD_BG,
  SURFACE_DARK_BG,
  SURFACE_SUBTLE_BG,
  TEXT_PRIMARY_CONTRAST,
  TEXT_SECONDARY_CONTRAST,
} from '../../components/common/ui-state-utils';
import {
  buildDemoServerPrecomputedFeaPayload,
  createInitialVaultDualSignRecord,
  eliteVideoFeaClient,
  isApiGatewayError,
  type CameraStreamDescriptor,
  type ServerPrecomputedFeaPayload,
  type VaultDualSignRecord,
} from '../../services/api/elite-video-fea-client';
import { MultiCamera4KPlayer } from './MultiCamera4KPlayer';
import { FeaStressVisualizer3D } from './FeaStressVisualizer3D';
import { DualSignApprovalWorkflow } from './DualSignApprovalWorkflow';
import { ClubWorkgroupsManager } from './ClubWorkgroupsManager';
import { BatchMultiAthleteUploader } from './BatchMultiAthleteUploader';
import { VectorTelestratorOverlay } from './VectorTelestratorOverlay';

export type EliteSuiteSection = 'player_fea' | 'telestrator' | 'workgroups' | 'batch';

const ELITE_SUITE_MIN_TOUCH_PX = MIN_TOUCH_TARGET_PX;
const DEFAULT_ELITE_EXERCISE_ID = 'cli_01';
const DEFAULT_ELITE_EXERCISE_NAME = 'Squat Biomeccanico Secret Vault 4K';
const BUNKER_BLOCKED_ROLES: readonly UserRole[] = Object.freeze(['athlete', 'researcher']);

const ELITE_SUITE_SECTIONS: ReadonlyArray<{
  readonly id: EliteSuiteSection;
  readonly label: string;
}> = Object.freeze([
  { id: 'player_fea', label: 'Multi-Camera 4K, FEA & Vault' },
  { id: 'telestrator', label: 'Vector Telestrator Overlay' },
  { id: 'workgroups', label: 'Club Workgroups' },
  { id: 'batch', label: 'Batch Multi-Upload (30)' },
]);

export const DEFAULT_ELITE_STREAMS: readonly CameraStreamDescriptor[] = Object.freeze([
  {
    id: 'cam_front_4k',
    label: 'Camera 1 Frontale',
    hlsManifestUrl: '/streams/elite/cam1_4k.m3u8',
    proxy1080pUrl: '/streams/elite/cam1_1080p.mp4',
    offsetMs: 0,
    forensicDrmWatermarkToken: 'DRM-CAM1-SILO2',
  },
  {
    id: 'cam_lat_4k',
    label: 'Camera 2 Sagittale',
    hlsManifestUrl: '/streams/elite/cam2_4k.m3u8',
    proxy1080pUrl: '/streams/elite/cam2_1080p.mp4',
    offsetMs: -32,
    forensicDrmWatermarkToken: 'DRM-CAM2-SILO2',
  },
  {
    id: 'cam_rear_4k',
    label: 'Camera 3 Posteriore',
    hlsManifestUrl: '/streams/elite/cam3_4k.m3u8',
    proxy1080pUrl: '/streams/elite/cam3_1080p.mp4',
    offsetMs: 16,
    forensicDrmWatermarkToken: 'DRM-CAM3-SILO2',
  },
]);

export interface EliteVideoFeaSuiteViewProps {
  readonly exerciseId?: string;
  readonly initialExerciseId?: string;
  readonly exerciseName?: string;
  readonly isMobileOrTablet?: boolean;
  readonly initialSection?: EliteSuiteSection;
  readonly onClose?: () => void;
}

/**
 * Workspace master della Suite Elite 4K, FEA & Collaborazione Club protetto da FeatureGate Tier 3.
 *
 * @param props - Esercizio target, sezione iniziale, flag viewport mobile e callback opzionale di chiusura
 * @returns Suite completa multi-camera 4K, viewer FEA, doppia firma Vault, Workgroups, Batch Upload e Telestrator
 */
export const EliteVideoFeaSuiteView: React.FC<EliteVideoFeaSuiteViewProps> = ({
  exerciseId,
  initialExerciseId,
  exerciseName = DEFAULT_ELITE_EXERCISE_NAME,
  isMobileOrTablet = false,
  initialSection = 'player_fea',
  onClose,
}) => {
  const resolvedExerciseId = exerciseId ?? initialExerciseId ?? DEFAULT_ELITE_EXERCISE_ID;
  const { tier, role, hasClinicalLicense, dataSilo, isTier3 } = useTier();
  const auth = useOptionalAuth();
  const { selectedTeam } = useAthleteContext();

  const [activeSection, setActiveSection] = useState<EliteSuiteSection>(initialSection);

  useEffect(() => {
    setActiveSection(initialSection);
  }, [initialSection]);

  const [feaPayload, setFeaPayload] = useState<ServerPrecomputedFeaPayload>(() =>
    buildDemoServerPrecomputedFeaPayload(resolvedExerciseId)
  );
  const [feaErrorMessage, setFeaErrorMessage] = useState<string | null>(null);
  const [vaultRecord, setVaultRecord] = useState<VaultDualSignRecord>(() =>
    createInitialVaultDualSignRecord(resolvedExerciseId, exerciseName)
  );

  // Sincronizza payload fallback e record Secret Vault al cambio dell'esercizio target
  useEffect(() => {
    setFeaPayload(buildDemoServerPrecomputedFeaPayload(resolvedExerciseId));
    setVaultRecord(createInitialVaultDualSignRecord(resolvedExerciseId, exerciseName));
    setFeaErrorMessage(null);
  }, [resolvedExerciseId, exerciseName]);

  useEffect(() => {
    let active = true;
    if (!isTier3 || dataSilo !== SILO2_CLUB_BUNKER) {
      return;
    }
    setFeaErrorMessage(null);
    eliteVideoFeaClient
      .fetchPrecomputedFeaStressMap({
        tier,
        siloPartition: dataSilo,
        exerciseId: resolvedExerciseId,
      })
      .then((res) => {
        if (active) {
          setFeaPayload(res.data);
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setFeaErrorMessage(
            isApiGatewayError(err)
              ? err.message
              : 'Impossibile aggiornare la mappa stress FEA dal server Silo 2.'
          );
        }
      });
    return () => {
      active = false;
    };
  }, [resolvedExerciseId, isTier3, tier, dataSilo]);

  const clubId = selectedTeam?.clubCode ?? 'T7-CLUB-BUNKER';
  const currentUserId = useMemo(
    () => auth?.claims?.sub ?? `session_${role}_account`,
    [auth?.claims?.sub, role]
  );
  const currentSignerName = auth?.claims?.displayName ?? 'Responsabile Staff Bunker';

  return (
    <FeatureGate
      requiredTier={TIER_LEVEL_ELITE}
      blockedRoles={BUNKER_BLOCKED_ROLES}
      title="Suite Multi-Camera 4K & FEA Muscle Stress"
      description="Sincronizzazione multi-camera 4K HLS-DRM, mappe tensioni FEA server-side e Secret Vault a doppia firma FIDO2 sono riservati allo staff autorizzato del piano Tier 3 Elite Club Bunker."
    >
      <div
        aria-label="Suite Elite Multi-Camera 4K e Viewer FEA Silo 2"
        style={{
          maxWidth: '1200px',
          margin: '0 auto',
          display: 'flex',
          flexDirection: 'column',
          gap: '1.25rem',
        }}
      >
        <header
          style={{
            background: SURFACE_DARK_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            borderRadius: '0.75rem',
            padding: '1rem 1.25rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          <div>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.25rem' }}>
              <span
                style={{
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  padding: '0.2rem 0.55rem',
                  borderRadius: '4px',
                  background: 'rgba(168, 85, 247, 0.16)',
                  color: '#D8B4FE',
                  border: '1px solid rgba(168, 85, 247, 0.35)',
                }}
              >
                FLOW-2C #14 | TIER 3 ELITE BUNKER ({dataSilo})
              </span>
            </div>
            <h2 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 700, color: TEXT_PRIMARY_CONTRAST }}>
              {exerciseName}
            </h2>
          </div>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              style={{
                minHeight: `${ELITE_SUITE_MIN_TOUCH_PX}px`,
                padding: '0.45rem 0.9rem',
                background: SURFACE_SUBTLE_BG,
                color: TEXT_PRIMARY_CONTRAST,
                border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
                borderRadius: '0.375rem',
                fontSize: '0.84rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Torna al Catalogo
            </button>
          )}
        </header>

        <nav
          aria-label="Sezioni Suite Elite 4K e Collaborazione"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '0.5rem',
            padding: '0.5rem',
            background: SURFACE_DARK_BG,
            border: `1px solid ${SURFACE_BORDER_SUBTLE}`,
            borderRadius: '0.75rem',
          }}
        >
          {ELITE_SUITE_SECTIONS.map((section) => {
            const isSelected = activeSection === section.id;
            return (
              <button
                key={section.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setActiveSection(section.id)}
                style={{
                  minHeight: `${ELITE_SUITE_MIN_TOUCH_PX}px`,
                  padding: '0.45rem 0.9rem',
                  borderRadius: '0.5rem',
                  border: isSelected ? '1px solid #A855F7' : `1px solid ${SURFACE_BORDER_SUBTLE}`,
                  background: isSelected ? 'rgba(168, 85, 247, 0.2)' : SURFACE_CARD_BG,
                  color: isSelected ? '#F3E8FF' : TEXT_SECONDARY_CONTRAST,
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {section.label}
              </button>
            );
          })}
        </nav>

        {feaErrorMessage && (
          <div
            role="alert"
            style={{
              background: ERROR_SURFACE_BG,
              border: `1px solid ${ERROR_BORDER_COLOR}`,
              color: ERROR_TEXT_SAFE,
              borderRadius: '0.5rem',
              padding: '0.65rem 0.85rem',
              fontSize: '0.8rem',
            }}
          >
            {feaErrorMessage}
          </div>
        )}

        {activeSection === 'player_fea' && (
          <>
            <MultiCamera4KPlayer
              streams={DEFAULT_ELITE_STREAMS}
              userId={currentUserId}
              clubId={clubId}
              isMobileOrTablet={isMobileOrTablet}
            />

            <FeaStressVisualizer3D payload={feaPayload} />

            <DualSignApprovalWorkflow
              record={vaultRecord}
              currentAccountId={currentUserId}
              currentSignerName={currentSignerName}
              currentRole={role}
              currentHasClinicalLicense={hasClinicalLicense}
              tier={tier}
              siloPartition={dataSilo}
              onRecordUpdated={setVaultRecord}
            />
          </>
        )}

        {activeSection === 'telestrator' && (
          <VectorTelestratorOverlay
            exerciseId={resolvedExerciseId}
            exerciseName={exerciseName}
            streamSrc={DEFAULT_ELITE_STREAMS[0]?.proxy1080pUrl}
            streamId={DEFAULT_ELITE_STREAMS[0]?.id}
            clubId={clubId}
            isMobileOrTablet={isMobileOrTablet}
          />
        )}

        {activeSection === 'workgroups' && (
          <ClubWorkgroupsManager
            exerciseId={resolvedExerciseId}
            exerciseName={exerciseName}
            clubId={clubId}
          />
        )}

        {activeSection === 'batch' && (
          <BatchMultiAthleteUploader
            exerciseId={resolvedExerciseId}
            exerciseName={exerciseName}
            clubId={clubId}
          />
        )}
      </div>
    </FeatureGate>
  );
};
