// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa

/**
 * On écrit dans un champ, ou une fenêtre est ouverte par-dessus : les touches du clavier (Suppr, flèches, Ctrl + Z…)
 * sont pour eux, pas pour le dessin (Suppr effaçait le schéma derrière « Nouveau TD », 25/12/2026).
 */
export function dansUnChamp(cible: EventTarget | null): boolean {
  if (typeof document !== 'undefined' && document.querySelector('[aria-modal="true"]')) return true;
  const el = cible as HTMLElement | null;
  if (!el) return false;
  if (el.tagName === 'INPUT') return !['checkbox', 'radio', 'button', 'range', 'color'].includes((el as HTMLInputElement).type);
  return el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable;
}
