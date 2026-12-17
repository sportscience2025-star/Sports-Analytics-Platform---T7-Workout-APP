/**
 * src/features/analysis/ClubVaultExerciseSaver.ts
 * Connettore Thin-Client per esportare una sessione video con correzioni biomeccaniche trascritte
 * nella Vault Esercizi di club (`FLOW-2C #14`) protetta su `silo2_club_bunker` con watermark forense.
 *
 * Conforme ad ADR-01 (Thin Client), ADR-02 (Silo 2 KMS) e Regole 01/02.
 */

import {
  roleBasedRagClient,
  type ClubVaultCorrectionItem,
  type ClubVaultSaveResponse,
  type RoleBasedRagClient,
} from '../../services/api/role-based-rag-client';
import type { EngineApiResponse } from '../../services/api/contracts';
import type { DataSiloPartition, TierLevel, UserRole } from '../../types/tier';

const CONTROL_CHARS_REGEX = /[\u0000-\u001F\u007F]/g;
const DEFAULT_EXERCISE_CATEGORY = 'strength_biomechanics';
const DEFAULT_JOINT_LABEL = 'Ginocchio / Anca';

/** Singola annotazione temporale acquisita in sessione live camera o analisi post-gara */
export interface ClubVaultCorrectionNote {
  readonly timestampSec: number;
  readonly jointLabel: string;
  readonly note: string;
}

/** Parametri per il salvataggio di una clip annotata nella Vault Esercizi del club (#14) */
export interface ClubVaultExerciseInput {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly clubId: string;
  readonly athleteId: string;
  readonly userRole: UserRole;
  readonly title: string;
  readonly videoUri: string;
  readonly exerciseCategory?: string;
  readonly corrections: readonly ClubVaultCorrectionNote[];
}

/**
 * Connettore BFF per il salvataggio clip nella Vault Esercizi del club (`FLOW-2C`).
 */
export class ClubVaultExerciseSaver {
  private readonly client: RoleBasedRagClient;

  /**
   * Inizializza il connettore con `RoleBasedRagClient`.
   *
   * @param client Client BFF `RoleBasedRagClient`
   */
  public constructor(client: RoleBasedRagClient = roleBasedRagClient) {
    this.client = client;
  }

  /**
   * Sanitizza titolo, categoria e correzioni temporali e delega al backend Silo 2
   * il salvataggio nel Catalogo Esercizi di club (`#14`) con watermark societario.
   *
   * @param input Metadati clip e lista correzioni
   * @returns Ricevuta `ClubVaultSaveResponse` con `vaultExerciseId` e `watermarkToken`
   */
  public async saveClipToVault(
    input: ClubVaultExerciseInput
  ): Promise<EngineApiResponse<ClubVaultSaveResponse>> {
    const cleanTitle = input.title.replace(CONTROL_CHARS_REGEX, '').trim();
    const cleanVideoUri = input.videoUri.replace(CONTROL_CHARS_REGEX, '').trim();
    const cleanCategory =
      typeof input.exerciseCategory === 'string' && input.exerciseCategory.trim().length > 0
        ? input.exerciseCategory.replace(CONTROL_CHARS_REGEX, '').trim()
        : DEFAULT_EXERCISE_CATEGORY;

    const cleanCorrections: ClubVaultCorrectionItem[] = input.corrections
      .map((item): ClubVaultCorrectionItem => {
        const safeTimestamp =
          Number.isFinite(item.timestampSec) && item.timestampSec >= 0
            ? Number(item.timestampSec.toFixed(2))
            : 0;
        const safeJoint =
          item.jointLabel.replace(CONTROL_CHARS_REGEX, '').trim() || DEFAULT_JOINT_LABEL;
        const safeNote = item.note.replace(CONTROL_CHARS_REGEX, '').trim();
        return {
          timestampSec: safeTimestamp,
          jointLabel: safeJoint,
          note: safeNote,
        };
      })
      .filter((item) => item.note.length > 0);

    return this.client.saveClipToClubVault({
      tier: input.tier,
      siloPartition: input.siloPartition,
      clubId: input.clubId.trim(),
      athleteId: input.athleteId.trim(),
      userRole: input.userRole,
      title: cleanTitle,
      videoUri: cleanVideoUri,
      exerciseCategory: cleanCategory,
      corrections: cleanCorrections,
    });
  }
}

/**
 * Factory per creare istanze configurate di `ClubVaultExerciseSaver`.
 *
 * @param client Client BFF opzionale
 * @returns Nuova istanza di `ClubVaultExerciseSaver`
 */
export function createClubVaultExerciseSaver(
  client: RoleBasedRagClient = roleBasedRagClient
): ClubVaultExerciseSaver {
  return new ClubVaultExerciseSaver(client);
}

/** Singleton predefinito per la UI Data Analisi Tier 3 */
export const clubVaultExerciseSaver = new ClubVaultExerciseSaver();
