/**
 * tests/modal-dialog-a11y.test.ts
 * Suite di test unitari per Wave 3 — Hook WAI-ARIA Dialog (`useModalDialog`)
 * e conformita accessibilita / touch target (>= 44x44px) delle 5 modali di proprieta.
 * Eseguibile in Node `tsx` senza dipendenze DOM esterne.
 */

import assert from 'node:assert';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  MODAL_BODY_LOCK_OVERFLOW,
  MODAL_DISMISS_KEY,
  MODAL_FOCUSABLE_SELECTOR,
  MODAL_TAB_KEY,
  computeNextTabFocusIndex,
  getFocusableElements,
  shouldCloseDialogOnKey,
} from '../src/hooks/useModalDialog';
import { AddExerciseModal } from '../src/components/exercises/AddExerciseModal';
import { ExerciseSwapModal } from '../src/components/exercises/ExerciseSwapModal';
import { ExerciseBiomechanicsModal } from '../src/features/catalog/ExerciseBiomechanicsModal';
import { PaperDetailModal } from '../src/features/sources/PaperDetailModal';
import { ExerciseContextMenu } from '../src/components/wizard/ExerciseContextMenu';
import type { Exercise } from '../src/types/exercise';
import type { ScientificSource } from '../src/types/rag';
import type { FormattedExercise } from '../src/types/program';

console.log('--- STARTING WAVE 3 MODAL DIALOG A11Y TEST SUITE ---');

// -------------------------------------------------------------
// 1. Costanti e selettori focalizzabili WAI-ARIA APG
// -------------------------------------------------------------
console.log('[Test 1] Verifying WAI-ARIA focusable selector and key constants...');
assert.strictEqual(MODAL_DISMISS_KEY, 'Escape');
assert.strictEqual(MODAL_TAB_KEY, 'Tab');
assert.strictEqual(MODAL_BODY_LOCK_OVERFLOW, 'hidden');

const EXPECTED_SELECTOR_FRAGMENTS = [
  'button:not([disabled])',
  '[href]',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
];

for (const fragment of EXPECTED_SELECTOR_FRAGMENTS) {
  assert.ok(
    MODAL_FOCUSABLE_SELECTOR.includes(fragment),
    `Expected MODAL_FOCUSABLE_SELECTOR to include "${fragment}"`
  );
}

// -------------------------------------------------------------
// 2. Test pure helper `shouldCloseDialogOnKey`
// -------------------------------------------------------------
console.log('[Test 2] Testing shouldCloseDialogOnKey...');
assert.strictEqual(shouldCloseDialogOnKey('Escape'), true);
assert.strictEqual(shouldCloseDialogOnKey('Enter'), false);
assert.strictEqual(shouldCloseDialogOnKey('Tab'), false);
assert.strictEqual(shouldCloseDialogOnKey(' '), false);
assert.strictEqual(shouldCloseDialogOnKey('ArrowDown'), false);

// -------------------------------------------------------------
// 3. Test pure helper `computeNextTabFocusIndex`
// -------------------------------------------------------------
console.log('[Test 3] Testing computeNextTabFocusIndex (Tab, Shift+Tab, single-element, empty)...');
// Dialog vuota
assert.strictEqual(computeNextTabFocusIndex(0, 0, false), -1);
assert.strictEqual(computeNextTabFocusIndex(0, 0, true), -1);

// Dialog con singolo elemento focalizzabile
assert.strictEqual(computeNextTabFocusIndex(0, 1, false), 0);
assert.strictEqual(computeNextTabFocusIndex(0, 1, true), 0);
assert.strictEqual(computeNextTabFocusIndex(-1, 1, false), 0);
assert.strictEqual(computeNextTabFocusIndex(-1, 1, true), 0);

// Forward Tab: avanzamento lineare e wrap da ultimo -> 0
assert.strictEqual(computeNextTabFocusIndex(0, 4, false), 1);
assert.strictEqual(computeNextTabFocusIndex(1, 4, false), 2);
assert.strictEqual(computeNextTabFocusIndex(3, 4, false), 0);
assert.strictEqual(computeNextTabFocusIndex(-1, 4, false), 0);

// Backward Shift+Tab: arretramento lineare e wrap da 0 -> ultimo
assert.strictEqual(computeNextTabFocusIndex(3, 4, true), 2);
assert.strictEqual(computeNextTabFocusIndex(1, 4, true), 0);
assert.strictEqual(computeNextTabFocusIndex(0, 4, true), 3);
assert.strictEqual(computeNextTabFocusIndex(-1, 4, true), 3);

// -------------------------------------------------------------
// 4. Test SSR / Node guard per `getFocusableElements`
// -------------------------------------------------------------
console.log('[Test 4] Testing getFocusableElements SSR safety...');
assert.deepStrictEqual(getFocusableElements(null), []);

// -------------------------------------------------------------
// 5. Verifica attributi WAI-ARIA e touch target >= 44px sulle 5 modali
// -------------------------------------------------------------
console.log('[Test 5] Verifying WAI-ARIA attributes and >=44px close buttons on owned modals...');

const SAMPLE_EXERCISE: Exercise = {
  id: 'ex_squat_01',
  name: 'Back Squat Bilanciere',
  nameEn: 'Barbell Back Squat',
  primaryMuscle: 'Vasto Laterale',
  secondaryMuscles: ['Grande Gluteo'],
  muscles: ['Vasto Laterale', 'Grande Gluteo'],
  type: 'Multiarticolare',
  level: 'Intermedio',
  equipment: 'Bilanciere',
  quality: 'Forza',
  description: 'Accosciata fondamentale per forza arti inferiori.',
  execution: {
    setup: ['Bilanciere sui trapezi superiori.'],
    steps: ['Scendi controllato fino al parallelo.'],
    cues: ['Spingi il pavimento con tutto il piede.'],
    criteria: ['Ginocchia allineate alle punte dei piedi.'],
  },
  errors: [],
};

const SAMPLE_PAPER: ScientificSource = {
  id: 'paper_vbt_01',
  title: 'Velocity-Based Resistance Training Monitoring',
  authors: 'Gonzalez-Badillo JJ, Sanchez-Medina L',
  year: 2010,
  journal: 'International Journal of Sports Medicine',
  area: 'VBT',
  studyType: 'Experimental',
  abstract: 'Relazione carico-velocita per la stima dell 1RM.',
  url: 'https://pubmed.ncbi.nlm.nih.gov/',
};

const SAMPLE_FORMATTED_EXERCISE: FormattedExercise = {
  id: 'ex_bench_01',
  name: 'Panca Piana Bilanciere',
  category: 'Main',
  sets: 4,
  reps: 6,
  loadPct1RM: 80,
  restSec: 120,
  rpe: 8,
  tempo: '2-0-1-0',
  notes: 'Fermo al petto 1s',
};

const noop = (): void => {};

const biomechanicsHtml = renderToStaticMarkup(
  React.createElement(ExerciseBiomechanicsModal, {
    exercise: SAMPLE_EXERCISE,
    isOpen: true,
    onClose: noop,
    isFavorite: false,
    onToggleFavorite: noop,
  })
);

const paperHtml = renderToStaticMarkup(
  React.createElement(PaperDetailModal, {
    paper: SAMPLE_PAPER,
    isOpen: true,
    onClose: noop,
  })
);

const addExerciseHtml = renderToStaticMarkup(
  React.createElement(AddExerciseModal, {
    isOpen: true,
    onClose: noop,
    onSave: noop,
  })
);

const swapExerciseHtml = renderToStaticMarkup(
  React.createElement(ExerciseSwapModal, {
    targetExerciseName: 'Back Squat Bilanciere',
    targetPrimaryMuscle: 'Vasto Laterale',
    isOpen: true,
    onClose: noop,
    onSelectReplacement: noop,
  })
);

const contextMenuHtml = renderToStaticMarkup(
  React.createElement(ExerciseContextMenu, {
    exercise: SAMPLE_FORMATTED_EXERCISE,
    onEdit: noop,
    onSwap: noop,
    onDelete: noop,
  })
);

const MODAL_HTML_CASES: ReadonlyArray<{ label: string; html: string }> = [
  { label: 'ExerciseBiomechanicsModal', html: biomechanicsHtml },
  { label: 'PaperDetailModal', html: paperHtml },
  { label: 'AddExerciseModal', html: addExerciseHtml },
  { label: 'ExerciseSwapModal', html: swapExerciseHtml },
];

for (const testCase of MODAL_HTML_CASES) {
  assert.ok(
    testCase.html.includes('role="dialog"'),
    `${testCase.label} must render role="dialog"`
  );
  assert.ok(
    testCase.html.includes('aria-modal="true"'),
    `${testCase.label} must render aria-modal="true"`
  );
  assert.ok(
    testCase.html.includes('aria-labelledby="'),
    `${testCase.label} must render aria-labelledby`
  );
  assert.ok(
    testCase.html.includes('modal-close-btn'),
    `${testCase.label} must include .modal-close-btn`
  );
  assert.ok(
    testCase.html.includes('min-width:44px') && testCase.html.includes('min-height:44px'),
    `${testCase.label} close button must enforce >= 44x44px touch target`
  );
  assert.ok(
    testCase.html.includes('aria-label="'),
    `${testCase.label} close button must include aria-label`
  );
}

assert.ok(
  contextMenuHtml.includes('aria-haspopup="menu"'),
  'ExerciseContextMenu trigger must include aria-haspopup="menu"'
);
assert.ok(
  contextMenuHtml.includes('min-width:44px') && contextMenuHtml.includes('min-height:44px'),
  'ExerciseContextMenu trigger must enforce >= 44x44px touch target'
);

console.log('ALL WAVE 3 MODAL DIALOG A11Y TESTS PASSED.');
