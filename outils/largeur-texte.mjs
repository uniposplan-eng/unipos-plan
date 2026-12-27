// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Largeur approximative d'un texte écrit en Inter (en tailles de police) : lettres étroites (i, l, t…),
// larges (m, w), majuscules et chiffres. Assez juste pour comparer un nom français et sa traduction.
const ETROITES = /[iljtfrI.,:;'’ ()-]/;
const LARGES = /[mwMW]/;

export function largeurTexte(texte) {
  return Math.max(
    0,
    ...String(texte)
      .split('\n')
      .map((l) => [...l].reduce((s, c) => s + (ETROITES.test(c) ? 0.32 : LARGES.test(c) ? 0.85 : /[A-ZÀ-Ý]/.test(c) ? 0.68 : 0.56), 0)),
  );
}

/**
 * Réduction d'un texte du plan traduit (1 = taille normale) : jamais plus large que le texte français,
 * qui tient entre les murs et à côté des symboles (demande du 11/11/2026 : « Waschküche » sur le coffret).
 */
export function reductionTraduction(francais, traduit) {
  const r = largeurTexte(francais) / Math.max(largeurTexte(traduit), 0.01);
  return r < 0.98 ? Math.floor(r * 100) / 100 : 1;
}
