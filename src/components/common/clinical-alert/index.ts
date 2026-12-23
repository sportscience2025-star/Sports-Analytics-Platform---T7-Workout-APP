/**
 * src/components/common/clinical-alert/index.ts
 * Scopo: Barrel export ordinato per i sottomoduli dell'allarme clinico Red Flag.
 * Usato da: src/components/common/ClinicalRedFlagAlert.tsx.
 * Dipende da: clinical-alert-config.ts, ClinicalAlertIcons.tsx, ClinicalAlertHeader.tsx,
 *             ClinicalAlertBody.tsx, ClinicalAlertActions.tsx.
 */

export * from './clinical-alert-config';
export * from './ClinicalAlertIcons';
export * from './ClinicalAlertHeader';
export * from './ClinicalAlertBody';
export * from './ClinicalAlertActions';
