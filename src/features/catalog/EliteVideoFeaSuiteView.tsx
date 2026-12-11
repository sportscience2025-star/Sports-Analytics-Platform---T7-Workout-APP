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
import { TIER_LEVEL_ELITE } from '../../types/tier';
import { useTier } from '../../hooks/useTier';
import { useAthleteContext } from '../../hooks/useAthleteContext';
import { FeatureGate } from '../../components/common/FeatureGate';
import {
  buildDemoServerPrecomputedFeaPayload,
  createInitialVaultDualSignRecord,
  eliteVideoFeaClient,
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

const ELITE_SUITE_MIN_TOUCH_PX = 44;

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
  exerciseId = 'cli_01',
  exerciseName = 'Squat Biomeccanico Secret Vault 4K',
  isMobileOrTablet = false,
  initialSection = 'player_fea',
  onClose,
}) => {
  const { tier, role, hasClinicalLicense, dataSilo, isTier3 } = useTier();
  const { selectedTeam, selectedAthlete } = useAthleteContext();

  const [activeSection, setActiveSection] = useState<EliteSuiteSection>(initialSection);

  useEffect(() => {
    setActiveSection(initialSection);
  }, [initialSection]);

  const [feaPayload, setFeaPayload] = useState<ServerPrecomputedFeaPayload>(() =>
    buildDemoServerPrecomputedFeaPayload(exerciseId)
  );
  const [vaultRecord, setVaultRecord] = useState<VaultDualSignRecord>(() =>
    createInitialVaultDualSignRecord(exerciseId, exerciseName)
  );

  useEffect(() => {
    let active = true;
    if (!isTier3) {
      return;
    }
    eliteVideoFeaClient
      .fetchPrecomputedFeaStressMap({
        tier,
        siloPartition: 'silo2_club_bunker',
        exerciseId,
      })
      .then((res) => {
        if (active) {
          setFeaPayload(res.data);
        }
      })
      .catch(() => {
        // Fallback silenzioso gia popolato in stato iniziale deterministico
      });
    return () => {
      active = false;
    };
  }, [exerciseId, isTier3, tier]);

  const clubId = selectedTeam?.clubCode ?? 'T7-CLUB-BUNKER';
  const currentUserId = useMemo(
    () => (selectedAthlete ? `staff_${selectedAthlete.id}` : 'staff_elite_01'),
    [selectedAthlete]
  );

  return (
    <FeatureGate
      requiredTier={TIER_LEVEL_ELITE}
      title="Suite Multi-Camera 4K & FEA Muscle Stress"
      description="Sincronizzazione multi-camera 4K HLS-DRM, mappe tensioni FEA server-side e Secret Vault a doppia firma FIDO2 sono riservati al piano Tier 3 Elite Club Bunker."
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
            background: '#0b0e14',
            border: '1px solid #1f293d',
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
                  color: '#d8b4fe',
                  border: '1px solid rgba(168, 85, 247, 0.35)',
                }}
              >
                FLOW-2C #14 | TIER 3 ELITE BUNKER ({dataSilo})
              </span>
            </div>
            <h2 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 700, color: '#f8fafc' }}>
              {exerciseName}
            </h2>
          </div>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              style={{
                minHeight: '42px',
                padding: '0.45rem 0.9rem',
                background: '#1e293b',
                color: '#e2e8f0',
                border: '1px solid #334155',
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
            background: '#0b0e14',
            border: '1px solid #1f293d',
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
                  border: isSelected ? '1px solid #a855f7' : '1px solid #1f293d',
                  background: isSelected ? 'rgba(168, 85, 247, 0.2)' : '#111827',
                  color: isSelected ? '#f3e8ff' : '#94a3b8',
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
              currentSignerName="Responsabile Staff Bunker"
              currentRole={role}
              currentHasClinicalLicense={hasClinicalLicense}
              onRecordUpdated={setVaultRecord}
            />
          </>
        )}

        {activeSection === 'telestrator' && (
          <VectorTelestratorOverlay
            exerciseId={exerciseId}
            exerciseName={exerciseName}
            streamSrc={DEFAULT_ELITE_STREAMS[0]?.proxy1080pUrl}
            streamId={DEFAULT_ELITE_STREAMS[0]?.id}
            clubId={clubId}
            isMobileOrTablet={isMobileOrTablet}
          />
        )}

        {activeSection === 'workgroups' && (
          <ClubWorkgroupsManager
            exerciseId={exerciseId}
            exerciseName={exerciseName}
            clubId={clubId}
          />
        )}

        {activeSection === 'batch' && (
          <BatchMultiAthleteUploader
            exerciseId={exerciseId}
            exerciseName={exerciseName}
            clubId={clubId}
          />
        )}
      </div>
    </FeatureGate>
  );
};
