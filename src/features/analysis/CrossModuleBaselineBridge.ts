/**
 * src/features/analysis/CrossModuleBaselineBridge.ts
 * Adapter Thin-Client verso `RoleBasedRagClient` per la sincronizzazione controllata
 * della baseline stagionale da Data Analisi (#16) verso Programmazione (#15) e Readiness.
 * Mantiene la separazione netta tra baseline stagionale (`SEASONAL_BASELINE`) e readiness acuta,
 * lasciando al server l'esecuzione del filtro outlier MAD/IQR (zero calcoli statistici locali).
 *
 * Conforme ad ADR-01 (Thin Client), ADR-02 (Silo 2 KMS) e Regole 01/02.
 */

import {
  roleBasedRagClient,
  type RoleBasedRagClient,
  type SeasonalBaselineMetricKey,
  type SeasonalBaselineScope,
  type SeasonalBaselineSyncResponse,
} from '../../services/api/role-based-rag-client';
import type { EngineApiResponse } from '../../services/api/contracts';
import type { DataSiloPartition, TierLevel, UserRole } from '../../types/tier';

export type { SeasonalBaselineMetricKey, SeasonalBaselineScope };

const DEFAULT_METRIC_UNIT = 'score';

/** Payload di ingresso per il ponte cross-modulo della baseline stagionale */
export interface CrossModuleBaselineBridgeInput {
  readonly tier: TierLevel;
  readonly siloPartition: DataSiloPartition;
  readonly clubId: string;
  readonly athleteId: string;
  readonly userRole: UserRole;
  readonly scope?: SeasonalBaselineScope;
  readonly metricKey: SeasonalBaselineMetricKey;
  readonly metricValue: number;
  readonly unit?: string;
}

/**
 * Connettore Thin-Client tra Data Analisi (#16) e i moduli Programmazione (#15) / Readiness.
 */
export class CrossModuleBaselineBridge {
  private readonly client: RoleBasedRagClient;

  /**
   * Inizializza l'adapter con un'istanza opzionale di `RoleBasedRagClient` per test deterministici.
   *
   * @param client Client BFF `RoleBasedRagClient`
   */
  public constructor(client: RoleBasedRagClient = roleBasedRagClient) {
    this.client = client;
  }

  /**
   * Invia la metrica aggregata al backend per l'aggiornamento della baseline stagionale.
   * Il filtro outlier MAD/IQR e il merge multi-stagione girano interamente server-side.
   *
   * @param input Dati metrici, contesto Tier/Silo e scope stagionale
   * @returns Risposta BFF con versione baseline e moduli notificati
   */
  public async syncSeasonalBaseline(
    input: CrossModuleBaselineBridgeInput
  ): Promise<EngineApiResponse<SeasonalBaselineSyncResponse>> {
    const cleanUnit =
      typeof input.unit === 'string' && input.unit.trim().length > 0
        ? input.unit.trim()
        : DEFAULT_METRIC_UNIT;

    return this.client.syncSeasonalBaseline({
      tier: input.tier,
      siloPartition: input.siloPartition,
      clubId: input.clubId.trim(),
      athleteId: input.athleteId.trim(),
      userRole: input.userRole,
      scope: input.scope ?? 'SEASONAL_BASELINE',
      metricKey: input.metricKey,
      metricValue: input.metricValue,
      unit: cleanUnit,
      sourceModule: 'analysis',
    });
  }
}

/**
 * Factory per creare istanze di `CrossModuleBaselineBridge`.
 *
 * @param client Istanza opzionale di `RoleBasedRagClient`
 * @returns Nuovo adapter `CrossModuleBaselineBridge`
 */
export function createCrossModuleBaselineBridge(
  client: RoleBasedRagClient = roleBasedRagClient
): CrossModuleBaselineBridge {
  return new CrossModuleBaselineBridge(client);
}

/** Singleton predefinito per la UI Data Analisi Tier 3 */
export const crossModuleBaselineBridge = new CrossModuleBaselineBridge();
