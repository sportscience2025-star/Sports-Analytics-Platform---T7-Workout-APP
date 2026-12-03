/**
 * src/hooks/useModalDialog.ts
 * Hook WAI-ARIA APG Dialog riutilizzabile per modali bloccanti accessibili.
 * Gestisce focus trap ciclico Tab/Shift+Tab sui discendenti visibili e focalizzabili,
 * ripristino del focus all'elemento trigger alla chiusura (con guardia isConnected),
 * chiusura tramite tasto Escape e blocco dello scroll del body con cleanup garantito.
 * Conforme a Regola 01 (zero any, TypeScript strict) e Regola 02 (costanti MAIUSCOLE, JSDoc).
 */

import React, { useEffect, useId, useRef } from 'react';

export const MODAL_DISMISS_KEY = 'Escape';
export const MODAL_TAB_KEY = 'Tab';
export const MODAL_BODY_LOCK_OVERFLOW = 'hidden';
export const MODAL_FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export interface UseModalDialogOptions {
  /** Indica se la modale e attualmente aperta. */
  isOpen: boolean;
  /** Callback di chiusura invocata alla pressione di Escape. */
  onClose: () => void;
  /** Ref opzionale esterna da collegare al contenitore dialog (`role="dialog"`). */
  dialogRef?: React.RefObject<HTMLDivElement>;
  /** Ref opzionale verso l'elemento iniziale da focalizzare all'apertura. */
  initialFocusRef?: React.RefObject<HTMLElement>;
}

export interface UseModalDialogReturn {
  /** Ref collegata al contenitore della modale (`role="dialog"`). */
  dialogRef: React.RefObject<HTMLDivElement>;
  /** ID univoco generato via `useId()` per `aria-labelledby`. */
  titleId: string;
  /** ID univoco generato via `useId()` per `aria-describedby`. */
  descriptionId: string;
}

/**
 * Determina in modo puro e SSR-safe se un tasto debba chiudere la modale.
 * @param key Valore di `KeyboardEvent.key`
 * @returns true se il tasto e `Escape`, false altrimenti
 */
export function shouldCloseDialogOnKey(key: string): boolean {
  return key === MODAL_DISMISS_KEY;
}

/**
 * Calcola in modo puro il prossimo indice di focus per il ciclo `Tab` / `Shift+Tab`.
 * Gestisce il wrap circolare dall'ultimo elemento a `0` (`Tab`), da `0` all'ultimo (`Shift+Tab`),
 * e il caso di modale con un singolo elemento focalizzabile.
 * @param currentIndex Indice attuale nell'array degli elementi focalizzabili (`-1` se esterno)
 * @param totalCount Numero totale di elementi focalizzabili presenti nella modale
 * @param isShiftKey True se il tasto Shift e premuto (`Shift+Tab`)
 * @returns Indice del prossimo elemento da focalizzare, oppure `-1` se non ci sono elementi
 */
export function computeNextTabFocusIndex(
  currentIndex: number,
  totalCount: number,
  isShiftKey: boolean
): number {
  if (totalCount <= 0) {
    return -1;
  }
  if (totalCount === 1) {
    return 0;
  }

  if (isShiftKey) {
    if (currentIndex <= 0 || currentIndex >= totalCount) {
      return totalCount - 1;
    }
    return currentIndex - 1;
  }

  if (currentIndex < 0 || currentIndex >= totalCount - 1) {
    return 0;
  }
  return currentIndex + 1;
}

/**
 * Verifica in ambiente browser se un elemento DOM e visibile e idoneo a ricevere focus da tastiera.
 * @param element Elemento HTML candidato al focus
 * @returns true se l'elemento non e nascosto tramite `hidden`, `aria-hidden` o CSS
 */
function isElementVisibleForFocus(element: HTMLElement): boolean {
  if (element.hasAttribute('hidden') || element.getAttribute('aria-hidden') === 'true') {
    return false;
  }
  if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
    const computed = window.getComputedStyle(element);
    if (computed.display === 'none' || computed.visibility === 'hidden') {
      return false;
    }
  }
  return true;
}

/**
 * Restituisce tutti i discendenti visibili e focalizzabili all'interno di un contenitore modale.
 * Sicuro in ambienti SSR / Node senza DOM (`container === null` o assenza di `querySelectorAll`).
 * @param container Nodo DOM radice della modale (`dialogRef.current`)
 * @returns Array ordinato di `HTMLElement` focalizzabili e visibili
 */
export function getFocusableElements(container: HTMLElement | null): HTMLElement[] {
  if (!container || typeof container.querySelectorAll !== 'function') {
    return [];
  }
  const candidates = Array.from(
    container.querySelectorAll<HTMLElement>(MODAL_FOCUSABLE_SELECTOR)
  );
  return candidates.filter(isElementVisibleForFocus);
}

/**
 * Hook WAI-ARIA APG Dialog per gestione focus trap, Escape, blocco scroll e ripristino focus.
 * @param options Stato apertura, handler di chiusura e ref opzionali
 * @returns Ref della modale e ID accessibili (`titleId`, `descriptionId`)
 */
export function useModalDialog(options: UseModalDialogOptions): UseModalDialogReturn {
  const { isOpen, onClose, dialogRef: externalDialogRef, initialFocusRef } = options;

  const internalDialogRef = useRef<HTMLDivElement>(null);
  const dialogRef = externalDialogRef ?? internalDialogRef;
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef<() => void>(onClose);

  onCloseRef.current = onClose;

  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') {
      return;
    }

    // Salva il trigger precedente per il ripristino del focus alla chiusura
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = MODAL_BODY_LOCK_OVERFLOW;

    // Sposta il focus iniziale dentro la modale appena montata
    const dialogNode = dialogRef.current;
    if (initialFocusRef?.current && isElementVisibleForFocus(initialFocusRef.current)) {
      initialFocusRef.current.focus();
    } else if (dialogNode) {
      const focusables = getFocusableElements(dialogNode);
      if (focusables.length > 0) {
        focusables[0].focus();
      } else {
        dialogNode.focus();
      }
    }

    /**
     * Intercetta `Escape` per chiudere la modale e `Tab`/`Shift+Tab` per confinare il focus.
     * @param event Evento tastiera globale del documento
     */
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (shouldCloseDialogOnKey(event.key)) {
        event.preventDefault();
        onCloseRef.current();
        return;
      }

      if (event.key !== MODAL_TAB_KEY) {
        return;
      }

      const currentDialog = dialogRef.current;
      if (!currentDialog) {
        return;
      }

      const focusables = getFocusableElements(currentDialog);
      if (focusables.length === 0) {
        event.preventDefault();
        currentDialog.focus();
        return;
      }

      const activeElement =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const currentIndex = activeElement ? focusables.indexOf(activeElement) : -1;
      const nextIndex = computeNextTabFocusIndex(
        currentIndex,
        focusables.length,
        event.shiftKey
      );

      if (nextIndex >= 0 && nextIndex < focusables.length) {
        event.preventDefault();
        focusables[nextIndex].focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;

      if (previousFocusRef.current && previousFocusRef.current.isConnected) {
        previousFocusRef.current.focus();
      }
    };
  }, [isOpen, dialogRef, initialFocusRef]);

  return {
    dialogRef,
    titleId,
    descriptionId,
  };
}
