/**
 * src/services/api/index.ts
 * Barrel file ordinato per il confine Thin-Client / API Gateway (ADR-01).
 * Esporta contratti DTO, interfaccia T7EngineAdapter, implementazioni locale/HTTP,
 * factory client, SyncDrainWorker e hook React useEngineApi.
 *
 * Conforme a Regola 02 (barrel index.ts ordinato per cartella).
 */

export * from './contracts';
export * from './engine-adapter';
export * from './local-simulation-adapter';
export * from './http-engine-adapter';
export * from './api-client';
export * from './useEngineApi';
export * from './onboarding-client';
export * from './pro-onboarding-client';
export * from './enterprise-onboarding-client';
export * from './roster-emr-client';
export * from './communications-client';
export * from './pro-video-client';
export * from './pro-analysis-client';
export * from './elite-video-fea-client';
export * from './video-biomechanics-client';
export * from './elite-club-collab-client';
export * from './anamnestic-periodization-client';
export * from './team-microcycle-client';
export * from './team-load-fusion-client';
export * from './role-based-rag-client';
export * from './readiness-client';
export * from './pro-sources-client';
export * from './elite-sources-client';
export * from './favorites-client';
export * from './pro-favorites-client';
export * from './enterprise-favorites-client';
export * from './physio-rehab-client';
export * from './research-hub-client';
export * from './profile-bridge-client';
export * from './monetization-client';
