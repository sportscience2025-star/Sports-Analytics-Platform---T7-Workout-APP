/**
 * src/parser/athlete-resolver.ts
 * Risoluzione e decodifica di nomi atleta, ID hardware sensori e nomi file.
 * Conforme alla Regola 03 (Parsing Intelligente dei Dati): estrae sempre nomi leggibili da ID grezzi.
 *
 * Rispetta la Regola 01 (Zero emoji) e Regola R1 (Zero any, TypeScript strict).
 */

const DEFAULT_ATHLETE_LABEL = 'Atleta';
const MIN_HEX_TOKEN_LENGTH = 8;
const MIN_LONG_ID_LENGTH = 8;
const UUID_PREFIX_PATTERN = /^[0-9a-f]{8}-[0-9a-f-]+$/i;
const UUID_INLINE_PATTERN = /\b[0-9a-f]{8}(?:-[0-9a-f]{2,})+\b/gi;
const NUMERIC_ONLY_PATTERN = /^\d+$/;
const HEX_LONG_PATTERN = /^[0-9a-f]{8,}$/i;
const DATE_TOKEN_PATTERN = /\b(?:\d{4}[-_]\d{2}[-_]\d{2}|\d{2}[-_]\d{2}[-_]\d{4}|\d{8,})\b/g;
const DEVICE_KEYWORDS = [
  'encoder',
  'sensor',
  'device',
  'vbt',
  'id',
  'mac',
  'dispositivo',
  'sensore',
  'test',
  'lineare',
  'ex',
  'ath',
  'sess',
  'session',
  'athlete',
  'atleta',
  'user',
  'usr',
  'subject',
  'uuid',
  'guid',
  'code',
  'codice',
  'hash',
  'key',
  'export',
  'report',
  'data',
];

/**
 * Verifica se una stringa intera rappresenta un identificativo tecnico grezzo
 * (UUID, esadecimale/alfanumerico lungo con cifre, oppure solo numeri).
 *
 * @param value - Stringa da valutare
 * @returns true se il valore è un ID tecnico da non esporre mai come nome atleta
 */
function isRawTechnicalId(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (UUID_PREFIX_PATTERN.test(trimmed)) return true;
  if (NUMERIC_ONLY_PATTERN.test(trimmed)) return true;
  if (HEX_LONG_PATTERN.test(trimmed)) return true;
  if (trimmed.length >= MIN_LONG_ID_LENGTH && !/\s/.test(trimmed) && /\d/.test(trimmed)) {
    return true;
  }
  return false;
}

/**
 * Verifica se un frammento testuale è riconducibile a un ID hardware o prefisso tecnico.
 */
function isDeviceToken(part: string): boolean {
  if (!part || typeof part !== 'string') return false;
  const lower = part.trim().toLowerCase();
  if (!lower) return false;
  if (DEVICE_KEYWORDS.includes(lower)) return true;
  if (/\d/.test(lower)) return true;
  if (lower.length >= MIN_HEX_TOKEN_LENGTH && /^[a-f0-9]+$/i.test(lower)) return true;
  return false;
}

/**
 * Verifica se una stringa è un identificativo codificato da un sensore.
 */
function isEncodedId(name: string): boolean {
  if (!name || typeof name !== 'string') return false;
  const trimmed = name.trim();
  if (!trimmed || (!trimmed.includes('_') && !trimmed.includes('-'))) return false;
  const parts = trimmed.split(/[-_]+/);
  return parts.some((p) => isDeviceToken(p));
}

/**
 * Estrae una porzione di nome leggibile da una stringa identificativa di un dispositivo.
 */
function extractNameFromId(encoded: string): string {
  if (!encoded || typeof encoded !== 'string') return '';
  const parts = encoded.split(/[-_]+/).filter(Boolean);
  const nameParts = parts.filter((p) => !isDeviceToken(p));
  if (nameParts.length > 0) {
    return nameParts.map((p) => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()).join(' ');
  }
  return '';
}

/**
 * Pulisce il nome di un file rimuovendo estensioni, UUID, date numeriche e prefissi tecnici.
 */
function cleanFileName(fileName: string): string {
  if (!fileName || typeof fileName !== 'string') return '';
  let name = fileName.replace(/\.[^/.]+$/, '');
  name = name.replace(UUID_INLINE_PATTERN, ' ');
  name = name.replace(DATE_TOKEN_PATTERN, ' ');
  name = name.replace(/^(?:export|report|data|ex|ath|sess)[_\-\s]+/i, '');
  const tokens = name
    .split(/[-_\s]+/)
    .map((token) => token.trim())
    .filter((token) => token.length > 0 && !isDeviceToken(token) && !isRawTechnicalId(token));
  return tokens.join(' ').trim();
}

/**
 * Risolve in modo intelligente e deterministico il nome dell'atleta,
 * scartando sempre UUID, ID esadecimali/alfanumerici lunghi e stringhe numeriche.
 *
 * @param rawName - Nome estratto dalle colonne del file
 * @param fallbackName - Nome di fallback opzionale
 * @param fileName - Nome del file caricato per estrazione euristica
 * @returns Nome leggibile dell'atleta (o `'Atleta'` se non risolvibile)
 */
export function resolveAthleteName(
  rawName: string = '',
  fallbackName: string = DEFAULT_ATHLETE_LABEL,
  fileName: string = ''
): string {
  const cleanRaw = rawName.trim();
  const safeFallback = fallbackName.trim() || DEFAULT_ATHLETE_LABEL;

  const isStrictRawIdentifier =
    UUID_PREFIX_PATTERN.test(cleanRaw) ||
    NUMERIC_ONLY_PATTERN.test(cleanRaw) ||
    HEX_LONG_PATTERN.test(cleanRaw);

  if (cleanRaw && !isStrictRawIdentifier) {
    // Se è un ID codificato con separatori (es. encoder_mario_rossi_01), estrai la parte nominativa
    if (isEncodedId(cleanRaw)) {
      const extracted = extractNameFromId(cleanRaw);
      if (extracted.length > 1 && !isRawTechnicalId(extracted)) {
        return extracted;
      }
    } else if (
      !isRawTechnicalId(cleanRaw) &&
      cleanRaw.toLowerCase() !== 'unknown' &&
      cleanRaw.toLowerCase() !== 'sconosciuto'
    ) {
      return cleanRaw;
    }
  }

  // Tenta estrazione dal nome file scartando prefissi tecnici, date e UUID
  if (fileName) {
    const cleanedFile = cleanFileName(fileName);
    if (
      cleanedFile &&
      cleanedFile.length > 2 &&
      !isRawTechnicalId(cleanedFile) &&
      cleanedFile.toLowerCase() !== 'unknown' &&
      cleanedFile.toLowerCase() !== 'sconosciuto'
    ) {
      return cleanedFile;
    }
  }

  return safeFallback;
}
