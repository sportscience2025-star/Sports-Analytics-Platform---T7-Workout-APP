/**
 * scripts/run-depcheck.ts
 * Runner programmatico di `dependency-cruiser` compatibile sia con Node 20 che con Node 22+.
 * Evita il controllo engine del wrapper CLI `depcruise` eseguendo direttamente l'API `cruise()`
 * contro la configurazione `.dependency-cruiser.json` (ADR-01 Thin-Client IP Isolation).
 *
 * Conforme a Regola 01 (TypeScript strict, zero any, zero emoji) e Regola 02 (costanti in MAIUSCOLO, JSDoc).
 */

import fs from 'node:fs';
import path from 'node:path';
import { cruise } from 'dependency-cruiser';
import type { ICruiseOptions, ICruiseResult, IResolveOptions, IViolation } from 'dependency-cruiser';

const SOURCE_DIRECTORY = 'src';
const CONFIG_FILENAME = '.dependency-cruiser.json';
const UTF8_ENCODING = 'utf8';
const ZERO_VIOLATIONS = 0;
const EXIT_SUCCESS = 0;
const EXIT_FAILURE = 1;

interface DependencyCruiserConfigFile {
  readonly forbidden?: ICruiseOptions['ruleSet'] extends { forbidden?: infer F } ? F : never;
  readonly options?: ICruiseOptions;
}

/**
 * Carica e interpreta la configurazione JSON di dependency-cruiser dal repository locale.
 *
 * @param configPath - Percorso assoluto del file `.dependency-cruiser.json`
 * @returns Oggetto tipizzato con regole e opzioni di risoluzione
 */
function loadDependencyCruiserConfig(configPath: string): DependencyCruiserConfigFile {
  const rawJson = fs.readFileSync(configPath, UTF8_ENCODING);
  return JSON.parse(rawJson) as DependencyCruiserConfigFile;
}

/**
 * Formatta una singola violazione architetturale in una riga leggibile per il terminale.
 *
 * @param violation - Oggetto violazione restituito da `dependency-cruiser`
 * @returns Stringa descrittiva con gravita, regola e percorso sorgente -> destinazione
 */
function formatViolationLine(violation: IViolation): string {
  const severityLabel = violation.rule.severity.toUpperCase();
  return `[${severityLabel}] ${violation.rule.name}: ${violation.from} -> ${violation.to}`;
}

/**
 * Esegue la scansione architetturale dei sorgenti in `src/` ed esce con codice 1
 * qualora vengano rilevate violazioni di severita `error`.
 *
 * @returns Promise risolta al termine della verifica
 */
async function main(): Promise<void> {
  const configPath = path.resolve(process.cwd(), CONFIG_FILENAME);
  const config = loadDependencyCruiserConfig(configPath);
  const fileOptions = config.options ?? {};

  const cruiseOptions: ICruiseOptions = {
    validate: true,
    ruleSet: {
      forbidden: config.forbidden ?? [],
    },
    doNotFollow: fileOptions.doNotFollow,
    tsPreCompilationDeps: fileOptions.tsPreCompilationDeps,
    tsConfig: fileOptions.tsConfig,
    reporterOptions: fileOptions.reporterOptions,
  };

  const resolveOptions: Partial<IResolveOptions> = {
    exportsFields: ['exports'],
    conditionNames: ['import', 'require', 'node', 'default'],
    mainFields: ['module', 'main', 'types', 'typings'],
  };

  const reporterOutput = await cruise([SOURCE_DIRECTORY], cruiseOptions, resolveOptions);
  if (typeof reporterOutput.output === 'string') {
    console.error('Output dependency-cruiser inatteso (stringa invece di ICruiseResult).');
    process.exit(EXIT_FAILURE);
  }

  const result: ICruiseResult = reporterOutput.output;
  const { error, warn, totalCruised, violations } = result.summary;

  console.log(
    `[depcheck] Moduli analizzati: ${totalCruised} | Errori: ${error} | Avvisi: ${warn} | Node: ${process.version}`
  );

  for (const violation of violations) {
    console.error(`  ${formatViolationLine(violation)}`);
  }

  if (error > ZERO_VIOLATIONS || reporterOutput.exitCode > ZERO_VIOLATIONS) {
    process.exit(EXIT_FAILURE);
  }

  process.exit(EXIT_SUCCESS);
}

main().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`[depcheck] Errore fatale durante la scansione: ${message}`);
  process.exit(EXIT_FAILURE);
});
