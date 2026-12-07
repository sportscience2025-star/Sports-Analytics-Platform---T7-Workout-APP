/**
 * tests/pdf-exporter-xss.test.ts
 * Suite di sicurezza applicativa, integrita RAG TF-IDF e catalogo fonti scientifiche (Wave 1 - Azione 0.2).
 * Copre:
 * 1. Sanitizzazione HTML anti-XSS in escapeHtml e buildPrintDossierHtml (pdf-exporter.ts)
 * 2. Guardia singola invocazione stampa in printWorkoutProgram
 * 3. Ricerca RAG lessicale TF-IDF con token biomeccanici a 2 caratteri e risoluzione documentName reale
 * 4. Integrita del catalogo 322 fonti scientifiche (PMID, CEBM, Open Access, zero DOI inventati)
 *
 * Eseguibile nativamente con: npx tsx tests/pdf-exporter-xss.test.ts
 */

import assert from 'node:assert';
import {
  buildPrintDossierHtml,
  escapeHtml,
  printWorkoutProgram,
} from '../src/logic/pdf-exporter.ts';
import {
  clearStore,
  MIN_TOKEN_LENGTH,
  saveDocumentToStore,
  searchChunksInStore,
  tokenizeRagQuery,
} from '../src/rag/vector-store.ts';
import type { ParsedDocument } from '../src/rag/document-parser.ts';
import type { TextChunk } from '../src/rag/chunker.ts';
import {
  deriveCebmLevel,
  extractPmidFromUrl,
  isOpenAccessPublication,
  scientificSources,
} from '../src/data/sources.ts';
import type { WorkoutProgram } from '../src/types/program.ts';
import type { CebmEvidenceLevel } from '../src/types/sources.ts';

const EXPECTED_SCIENTIFIC_SOURCES_COUNT = 322;
const EXPECTED_PUBMED_PMID_COUNT = 321;
const EXPECTED_MIN_TOKEN_LENGTH = 2;
const PRINT_GUARD_WAIT_MS = 500;
const EXPECTED_SINGLE_PRINT_CALLS = 1;

const PAYLOAD_IMG_ONERROR = '<img src=x onerror=alert(1)>';
const PAYLOAD_SCRIPT_BREAKOUT = '"><script>evil()</script>';
const PAYLOAD_QUOTES_AMP = `'single' & "double"`;

const ESCAPED_IMG_ONERROR = '&lt;img src=x onerror=alert(1)&gt;';
const ESCAPED_SCRIPT_BREAKOUT = '&quot;&gt;&lt;script&gt;evil()&lt;/script&gt;';
const ESCAPED_QUOTES_AMP = '&#39;single&#39; &amp; &quot;double&quot;';

const RAW_SCRIPT_TAG_PATTERN = /<script\b/i;
const RAW_IMG_TAG_PATTERN = /<img\b/i;
const UNESCAPED_ONERROR_TAG_PATTERN = /<[^>]*\bonerror\s*=/i;

const VALID_CEBM_LEVELS: ReadonlySet<CebmEvidenceLevel> = new Set<CebmEvidenceLevel>([
  '1a',
  '1b',
  '2a',
  '2b',
  '3a',
  '3b',
  '4',
  '5',
]);

/**
 * Costruisce una fixture WorkoutProgram completa contenente payload XSS in tutti i campi dinamici
 * esposti nel dossier HTML di stampa (atleta, sport, obiettivo, esercizi, note, citazioni e note cliniche).
 *
 * @returns Oggetto WorkoutProgram tipizzato con vettori XSS controllati
 */
function createXssFixtureProgram(): WorkoutProgram {
  return {
    id: 'prog_xss_test_001',
    athleteName: `Mario ${PAYLOAD_IMG_ONERROR} Rossi ${PAYLOAD_QUOTES_AMP}`,
    sport: `Atletica ${PAYLOAD_SCRIPT_BREAKOUT}`,
    goal: `Potenza ${PAYLOAD_QUOTES_AMP} ${PAYLOAD_IMG_ONERROR}`,
    durationWeeks: 8,
    daysPerWeek: 3,
    periodizationMethod: 'BLOCK',
    riskProfile: {
      score: 12,
      level: 'medium',
      activePathologyCount: 1,
      criticalCategoryPresent: false,
      comorbidityBonusApplied: false,
      notes: [`Nota clinica ${PAYLOAD_IMG_ONERROR}`, `Avviso ${PAYLOAD_SCRIPT_BREAKOUT}`],
    },
    phases: [
      {
        phaseIndex: 1,
        name: `Accumulo ${PAYLOAD_SCRIPT_BREAKOUT}`,
        durationWeeks: 4,
        volumeTier: 'Alto',
        intensityPctRange: [70, 82],
        rpeCap: 8,
        kneeRomLimitDeg: 90,
        weeklyFocus: `Controllo motorio ${PAYLOAD_QUOTES_AMP}`,
        sessions: [
          {
            dayName: `Giorno 1 ${PAYLOAD_IMG_ONERROR}`,
            focus: `Forza ${PAYLOAD_SCRIPT_BREAKOUT}`,
            estimatedDurationMin: 60,
            warmup: [
              {
                id: 'wu_01',
                name: `Mobilitazione ${PAYLOAD_IMG_ONERROR}`,
                category: 'Warmup',
                sets: 2,
                reps: 10,
                rpe: 4,
                restSec: 30,
                tempo: '2-0-2-0',
              },
            ],
            exercises: [
              {
                id: 'ex_xss_01',
                name: `Back Squat ${PAYLOAD_IMG_ONERROR} ${PAYLOAD_SCRIPT_BREAKOUT}`,
                category: 'Main',
                sets: 4,
                reps: 5,
                loadPct1RM: 80,
                rpe: 8,
                restSec: 180,
                tempo: '3-1-X-0',
                notes: `Cue tecnica ${PAYLOAD_QUOTES_AMP} ${PAYLOAD_IMG_ONERROR} ${PAYLOAD_SCRIPT_BREAKOUT}`,
              },
            ],
            cooldown: [
              {
                id: 'cd_01',
                name: `Decompressione ${PAYLOAD_QUOTES_AMP}`,
                category: 'Cooldown',
                sets: 2,
                reps: '30s',
                rpe: 2,
                restSec: 30,
                tempo: 'Statico',
              },
            ],
          },
        ],
      },
    ],
    rationale: {
      athleteProfile: `Profilo ${PAYLOAD_IMG_ONERROR}`,
      periodizationArchitecture: `Architettura ${PAYLOAD_SCRIPT_BREAKOUT}`,
      biomechanicalPrescriptions: `Biomeccanica ${PAYLOAD_QUOTES_AMP}`,
      vbtStrategy: `VBT ${PAYLOAD_IMG_ONERROR}`,
      citations: [
        `Morin et al. (2011) ${PAYLOAD_IMG_ONERROR}`,
        `Samozino et al. (2016) ${PAYLOAD_SCRIPT_BREAKOUT}`,
        `Weyand et al. (2000) ${PAYLOAD_QUOTES_AMP}`,
      ],
    },
    createdAt: '2026-12-03T10:00:00.000Z',
  };
}

/**
 * Crea un oggetto ParsedDocument minimo tipizzato per i test dello store RAG in memoria.
 *
 * @param id - Identificativo univoco del documento
 * @param fileName - Nome file sorgente
 * @param title - Titolo leggibile del documento
 * @param rawText - Contenuto testuale estratto
 * @returns Oggetto ParsedDocument pronto per saveDocumentToStore
 */
function createMockParsedDocument(
  id: string,
  fileName: string,
  title: string,
  rawText: string
): ParsedDocument {
  return {
    id,
    fileName,
    fileType: 'txt',
    title,
    rawText,
    charCount: rawText.length,
    lineCount: rawText.split('\n').length,
    uploadedAt: '2026-12-03T10:00:00.000Z',
  };
}

/**
 * Crea un chunk testuale tipizzato associato a un documento dell'archivio RAG locale.
 *
 * @param id - Identificativo del chunk
 * @param documentId - Identificativo del documento padre
 * @param index - Indice posizionale del chunk
 * @param text - Testo del chunk
 * @returns Oggetto TextChunk pronto per l'indicizzazione
 */
function createMockTextChunk(
  id: string,
  documentId: string,
  index: number,
  text: string
): TextChunk {
  return {
    id,
    documentId,
    index,
    text,
    charStart: 0,
    charEnd: text.length,
    tokenEstimate: Math.ceil(text.length / 4),
  };
}

/**
 * Attende in modo asincrono un numero di millisecondi specificato.
 *
 * @param delayMs - Durata attesa in millisecondi
 * @returns Promessa risolta allo scadere del timer
 */
function waitMs(delayMs: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, delayMs);
  });
}

/**
 * Verifica la sanitizzazione HTML della funzione escapeHtml su tutti i vettori XSS e valori limite.
 */
function testEscapeHtml(): void {
  console.log('[1/5] Testing escapeHtml XSS neutralization...');
  assert.strictEqual(escapeHtml(PAYLOAD_IMG_ONERROR), ESCAPED_IMG_ONERROR);
  assert.strictEqual(escapeHtml(PAYLOAD_SCRIPT_BREAKOUT), ESCAPED_SCRIPT_BREAKOUT);
  assert.strictEqual(escapeHtml(PAYLOAD_QUOTES_AMP), ESCAPED_QUOTES_AMP);
  assert.strictEqual(escapeHtml(null), '');
  assert.strictEqual(escapeHtml(undefined), '');
  assert.strictEqual(escapeHtml(125), '125');
  assert.strictEqual(escapeHtml('Valore pulito 100%'), 'Valore pulito 100%');
}

/**
 * Verifica che buildPrintDossierHtml neutralizzi ogni payload XSS in tutti i campi del dossier.
 */
function testBuildPrintDossierHtmlXss(): void {
  console.log('[2/5] Testing buildPrintDossierHtml against XSS payloads...');
  const fixture = createXssFixtureProgram();
  const html = buildPrintDossierHtml(fixture);

  assert.strictEqual(
    RAW_SCRIPT_TAG_PATTERN.test(html),
    false,
    'Output HTML must not contain any raw <script tag'
  );
  assert.strictEqual(
    RAW_IMG_TAG_PATTERN.test(html),
    false,
    'Output HTML must not contain any raw <img tag'
  );
  assert.strictEqual(
    UNESCAPED_ONERROR_TAG_PATTERN.test(html),
    false,
    'Output HTML must not contain any HTML tag with unescaped onerror= attribute'
  );

  assert.ok(
    html.includes(ESCAPED_IMG_ONERROR),
    'Escaped <img onerror> payload should be preserved as inert text'
  );
  assert.ok(
    html.includes(ESCAPED_SCRIPT_BREAKOUT),
    'Escaped <script> payload should be preserved as inert text'
  );
  assert.ok(
    html.includes(ESCAPED_QUOTES_AMP),
    'Escaped quotes and ampersand payload should be preserved as inert text'
  );

  // Regressione prefisso duplicato: phase.name gia prefissato "Fase 1: ..." non deve produrre "Fase 1: Fase 1:"
  const prefixedFixture = createXssFixtureProgram();
  prefixedFixture.phases[0].name = 'Fase 1: Accumulo Base';
  const prefixedHtml = buildPrintDossierHtml(prefixedFixture);
  assert.ok(prefixedHtml.includes('Fase 1: Accumulo Base'), 'Expected normalized phase title in summary table');
  assert.ok(prefixedHtml.includes('FASE 1: ACCUMULO BASE'), 'Expected normalized phase title in phase banner');
  assert.strictEqual(
    /fase\s+1\s*:\s*fase\s+1\s*:/i.test(prefixedHtml),
    false,
    'Output HTML must not duplicate "Fase 1: Fase 1:" prefix'
  );
}

/**
 * Verifica che printWorkoutProgram invochi print() una sola volta anche quando sia onload
 * sia il fallback temporizzato vengono eseguiti.
 */
async function testSingleTriggerPrintGuard(): Promise<void> {
  console.log('[3/5] Testing printWorkoutProgram single-trigger print guard...');
  const globalRecord = globalThis as unknown as Record<string, unknown>;
  const originalWindow = globalRecord['window'];
  let printCallCount = 0;

  const mockPrintWindow = {
    onload: null as (() => void) | null,
    focus(): void {
      // No-op in ambiente Node
    },
    print(): void {
      printCallCount += 1;
    },
    document: {
      open(): void {
        // No-op in ambiente Node
      },
      write(_markup: string): void {
        // No-op in ambiente Node
      },
      close(): void {
        if (typeof mockPrintWindow.onload === 'function') {
          mockPrintWindow.onload();
        }
      },
    },
  };

  globalRecord['window'] = {
    open(): typeof mockPrintWindow {
      return mockPrintWindow;
    },
    print(): void {
      printCallCount += 1;
    },
  };

  try {
    printWorkoutProgram(createXssFixtureProgram());
    await waitMs(PRINT_GUARD_WAIT_MS);
    assert.strictEqual(
      printCallCount,
      EXPECTED_SINGLE_PRINT_CALLS,
      'print() must be invoked exactly once across onload and fallback timer'
    );
  } finally {
    if (originalWindow === undefined) {
      delete globalRecord['window'];
    } else {
      globalRecord['window'] = originalWindow;
    }
  }
}

/**
 * Verifica la ricerca RAG locale TF-IDF sui token biomeccanici a 2 caratteri (sj, dj, kg, cm, f0),
 * la risoluzione del nome reale del documento e l'assenza di etichette vettoriali fuorvianti.
 */
async function testRagVectorStoreTokensAndDocumentName(): Promise<void> {
  console.log('[4/5] Testing vector-store.ts 2-char biomechanical tokens and documentName...');
  assert.strictEqual(MIN_TOKEN_LENGTH, EXPECTED_MIN_TOKEN_LENGTH);

  const tokens = tokenizeRagQuery('SJ DJ 100 kg 45 cm F0 V0');
  for (const expectedToken of ['sj', 'dj', 'kg', 'cm', 'f0', 'v0']) {
    assert.ok(
      tokens.includes(expectedToken),
      `tokenizeRagQuery must preserve 2-char biomechanical token "${expectedToken}"`
    );
  }

  await clearStore();

  const bioDocText =
    'Valutazione balistica: SJ 42cm e DJ da 30cm con carico esterno 100kg. Profilo F0 teorico 2450N.';
  const bioDoc = createMockParsedDocument(
    'doc_bio_01',
    'Protocollo_Salto_Ballistico_2026.pdf',
    'Protocollo Salto Ballistico 2026',
    bioDocText
  );
  const bioChunk = createMockTextChunk('doc_bio_01_chunk_0', bioDoc.id, 0, bioDocText);

  const noiseDocText =
    'Piano nutrizionale settimanale per resistenza aerobica con monitoraggio lattato e idratazione.';
  const noiseDoc = createMockParsedDocument(
    'doc_noise_02',
    'Piano_Nutrizione_Endurance.txt',
    'Piano Nutrizione Endurance',
    noiseDocText
  );
  const noiseChunk = createMockTextChunk('doc_noise_02_chunk_0', noiseDoc.id, 0, noiseDocText);

  await saveDocumentToStore(bioDoc, [bioChunk]);
  await saveDocumentToStore(noiseDoc, [noiseChunk]);

  try {
    for (const queryTerm of ['sj', 'dj', 'kg', 'cm', 'f0']) {
      const results = await searchChunksInStore(queryTerm);
      assert.ok(
        results.length > 0,
        `searchChunksInStore("${queryTerm}") must return at least one matching chunk`
      );
      const topHit = results[0];
      assert.strictEqual(
        topHit.documentName,
        'Protocollo_Salto_Ballistico_2026.pdf',
        `Top result for "${queryTerm}" must resolve real fileName`
      );
      assert.strictEqual(
        topHit.chunk.metadata?.documentName,
        'Protocollo_Salto_Ballistico_2026.pdf',
        `Chunk metadata documentName for "${queryTerm}" must match real fileName`
      );
      assert.strictEqual(
        topHit.source?.title,
        'Protocollo_Salto_Ballistico_2026.pdf',
        `Source title for "${queryTerm}" must match real fileName`
      );
      assert.strictEqual(topHit.chunk.embedding, null, 'Lexical TF-IDF store keeps embedding=null');
      assert.strictEqual(topHit.vectorScore, 0, 'Lexical TF-IDF store reports vectorScore=0');
      assert.ok(topHit.lexicalScore > 0, 'Lexical TF-IDF store reports positive lexicalScore');
      assert.strictEqual(
        (topHit.source?.journal ?? '').includes('Cosine Sim Active'),
        false,
        'Journal label must not falsely claim Cosine Sim Active'
      );
      assert.strictEqual(
        (topHit.source?.studyDesign ?? '').includes('Cosine Sim Active'),
        false,
        'Study design label must not falsely claim Cosine Sim Active'
      );
    }
  } finally {
    await clearStore();
  }
}

/**
 * Verifica integrita numerica (322 fonti), estrazione deterministica PMID, derivazione CEBM,
 * coerenza Open Access e assenza totale di DOI inventati nel catalogo src/data/sources.ts.
 */
function testScientificSourcesCatalogIntegrity(): void {
  console.log('[5/5] Testing src/data/sources.ts count (322) and deterministic enrichment...');
  assert.strictEqual(
    scientificSources.length,
    EXPECTED_SCIENTIFIC_SOURCES_COUNT,
    `Catalog must contain exactly ${EXPECTED_SCIENTIFIC_SOURCES_COUNT} scientific sources`
  );

  const uniqueIds = new Set(scientificSources.map((source) => source.id));
  assert.strictEqual(
    uniqueIds.size,
    EXPECTED_SCIENTIFIC_SOURCES_COUNT,
    'All 322 scientific source IDs must be unique'
  );

  // Verifica helper deterministici di estrazione PMID e classificazione Oxford CEBM
  assert.strictEqual(extractPmidFromUrl('https://pubmed.ncbi.nlm.nih.gov/21317862/'), '21317862');
  assert.strictEqual(
    extractPmidFromUrl('https://www.ncbi.nlm.nih.gov/pubmed/11056116'),
    '11056116'
  );
  assert.strictEqual(extractPmidFromUrl('https://www.catalystathletics.com/'), undefined);

  assert.strictEqual(deriveCebmLevel('Meta-analisi'), '1a');
  assert.strictEqual(deriveCebmLevel('Revisione Sistematica'), '1a');
  assert.strictEqual(deriveCebmLevel('Linee Guida'), '1a');
  assert.strictEqual(deriveCebmLevel('RCT'), '1b');
  assert.strictEqual(deriveCebmLevel('Systematic review of cohort studies'), '2a');
  assert.strictEqual(deriveCebmLevel('Prospective cohort study'), '2b');
  assert.strictEqual(deriveCebmLevel('Systematic review of case-control studies'), '3a');
  assert.strictEqual(deriveCebmLevel('Cross-sectional study'), '3b');
  assert.strictEqual(deriveCebmLevel('Case series'), '4');
  assert.strictEqual(deriveCebmLevel('Expert opinion'), '5');
  assert.strictEqual(deriveCebmLevel(undefined), '5');

  assert.strictEqual(
    isOpenAccessPublication('Frontiers in Physiology', 'https://pubmed.ncbi.nlm.nih.gov/12345/'),
    true
  );
  assert.strictEqual(
    isOpenAccessPublication(
      'Journal of Applied Physiology',
      'https://pubmed.ncbi.nlm.nih.gov/11056116/'
    ),
    false
  );

  let pmidCount = 0;
  for (const source of scientificSources) {
    assert.ok(
      source.cebmLevel !== undefined && VALID_CEBM_LEVELS.has(source.cebmLevel),
      `Source ${source.id} must have a valid Oxford CEBM level`
    );
    assert.strictEqual(
      typeof source.isOpenAccess,
      'boolean',
      `Source ${source.id} must define boolean isOpenAccess`
    );
    assert.strictEqual(
      source.accessTier,
      source.isOpenAccess ? 'open_access' : 'premium_synthesis',
      `Source ${source.id} accessTier must stay consistent with isOpenAccess`
    );
    assert.strictEqual(
      source.doi,
      undefined,
      `Source ${source.id} must not contain invented DOI values`
    );
    if (source.pmid !== undefined) {
      assert.ok(/^\d+$/.test(source.pmid), `Source ${source.id} PMID must be purely numeric`);
      pmidCount += 1;
    }
  }

  assert.strictEqual(
    pmidCount,
    EXPECTED_PUBMED_PMID_COUNT,
    `Expected ${EXPECTED_PUBMED_PMID_COUNT} deterministic PubMed PMIDs`
  );

  const morin2011 = scientificSources.find((source) => source.id === 'sci_sprint_morin_2011');
  assert.ok(morin2011, 'Expected reference entry sci_sprint_morin_2011 to exist');
  assert.strictEqual(morin2011.pmid, '21317862');
  assert.strictEqual(morin2011.cebmLevel, '1b');
}

/**
 * Punto di ingresso principale della suite di test di sicurezza e integrita RAG/Fonti.
 */
async function main(): Promise<void> {
  console.log('=== RUNNING PDF EXPORTER XSS, RAG & SOURCES INTEGRITY SUITE ===');
  testEscapeHtml();
  testBuildPrintDossierHtmlXss();
  await testSingleTriggerPrintGuard();
  await testRagVectorStoreTokensAndDocumentName();
  testScientificSourcesCatalogIntegrity();
  console.log('ALL PDF EXPORTER XSS, RAG & SOURCES TESTS PASSED!');
}

main().catch((error: unknown) => {
  console.error('TEST SUITE FAILED:', error);
  process.exit(1);
});
