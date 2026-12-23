/**
 * src/utils/uuid.ts
 *
 * Scopo:
 * Sorgente canonica unica per la generazione di identificatori UUID v4 conformi a RFC 4122,
 * utilizzabile come `requestId`, `transactionId` o `Idempotency-Key` in browser, Web Worker e Node/TSX.
 *
 * Usato da:
 * - `src/services/storage/sync-queue.ts`
 * - `src/services/api/engine-adapter.ts`
 * - `src/services/api/base-bff-client.ts`
 *
 * Dipende da:
 * - Nessuna dipendenza interna (usa `globalThis.crypto.randomUUID` se disponibile con fallback RFC 4122).
 *
 * Conforme a Regola 01 (TypeScript strict, zero any, zero emoji) e Regola 02 (costanti MAIUSCOLE, JSDoc).
 */

const TYPEOF_UNDEFINED = 'undefined';
const TYPEOF_FUNCTION = 'function';
const UUID_V4_TEMPLATE = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx';
const UUID_HEX_RADIX = 16;
const UUID_VARIANT_MASK = 0x3;
const UUID_VARIANT_PREFIX = 0x8;

/**
 * Genera un identificatore univoco UUID v4 conforme a RFC 4122 in formato canonico `8-4-4-4-12`.
 * Utilizza `crypto.randomUUID()` quando disponibile nell'ambiente corrente e ricade su un generatore
 * pseudocasuale RFC 4122 senza dipendenze esterne negli ambienti che ne sono privi.
 *
 * @returns Stringa UUID v4 univoca
 */
export function generateUuidV4(): string {
  if (typeof crypto !== TYPEOF_UNDEFINED && typeof crypto.randomUUID === TYPEOF_FUNCTION) {
    return crypto.randomUUID();
  }
  // Fallback RFC 4122 per ambienti privi di crypto.randomUUID
  return UUID_V4_TEMPLATE.replace(/[xy]/g, (char) => {
    const randomNibble = Math.floor(Math.random() * UUID_HEX_RADIX);
    const value =
      char === 'x'
        ? randomNibble
        : (randomNibble & UUID_VARIANT_MASK) | UUID_VARIANT_PREFIX;
    return value.toString(UUID_HEX_RADIX);
  });
}
