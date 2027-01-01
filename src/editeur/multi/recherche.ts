// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Onglet Multifilaire : la recherche des symboles et des montages.

/** Sans accents ni majuscules, pour la recherche. */
const nu = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/’/g, "'")
    .toLowerCase();

/** Tous les mots cherchés sont là, dans n'importe quel ordre. */
export function contient(cherche: string, textes: readonly string[]): boolean {
  const tout = nu(textes.join(' '));
  return nu(cherche)
    .split(/\s+/)
    .every((mot) => tout.includes(mot));
}
