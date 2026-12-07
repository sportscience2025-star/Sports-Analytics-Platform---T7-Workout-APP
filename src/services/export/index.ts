/**
 * src/services/export/index.ts
 * Barrel ordinato per il servizio unificato di esportazione documentale (XLSX, PDF, CSV, DOCX, PPTX).
 * Conforme a Regola 02 (file di ingresso index.ts).
 */

export {
  ALLOWED_EXPORT_FORMATS_BY_TIER,
  CLOUD_EXPORT_ENDPOINT,
  CSV_FORMULA_TRIGGER_PREFIXES,
  EXPORT_MIME_TYPES,
  EXPORT_TIER_DENIED_CODE,
  UTF8_BOM,
  ExportTierDeniedError,
  UnifiedExportService,
  unifiedExportService,
  assertExportFormatAllowed,
  buildCsvContent,
  buildStaticPdfBytes,
  sanitizeCsvCell,
  triggerBlobDownload,
  type ExportCellValue,
  type ExportDeliveryMode,
  type ExportFormat,
  type UnifiedExportRequest,
  type UnifiedExportResult,
  type UnifiedExportServiceOptions,
} from './UnifiedExportService';
