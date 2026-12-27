// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Fabrique les combinaisons d'options d'un symbole, pour les tester toutes (ou un grand
// échantillon quand il y en a trop) : chaque case cochée ou non, chaque valeur des listes,
// quelques nombres et quelques textes.

import type { Champ, DefinitionQuelconque } from './types';
import { t } from '../langues';

/** Valeurs essayées pour une option. */
export function valeursEssayees(champ: Champ<Record<string, unknown>>, defaut: unknown): unknown[] {
  switch (champ.type) {
    case 'oui-non':
      return [false, true];
    case 'choix':
      return champ.choix.map((c) => c.valeur);
    case 'nombre': {
      const milieu = Math.min(champ.max, champ.min + 2);
      return [...new Set([champ.min, defaut, milieu, champ.max].filter((v) => typeof v === 'number'))];
    }
    case 'texte': {
      const exemples = champ.suggestions ?? [];
      const plusLong = [...exemples].sort((a, b) => b.length - a.length)[0];
      return [...new Set(['', defaut, plusLong].filter((v) => v !== undefined))];
    }
    case 'plusieurs': {
      const tous = champ.choix.map((c) => c.valeur);
      return [[], [tous[0]], tous.slice(0, 2), tous];
    }
    case 'valeur':
      return [...new Set([defaut, ...champ.suggestions.slice(0, 2)])];
    case 'liste-textes':
      return [defaut, ['S1'], [t('Sortie 1'), t('Sortie 2'), t('Sortie 3'), t('Sortie 4'), t('Sortie 5'), t('Sortie 6')]];
  }
}

/** Petit générateur de nombres pseudo-aléatoires, toujours le même d'un essai à l'autre. */
function hasard(graine: number): () => number {
  let x = graine || 1;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return ((x >>> 0) % 1_000_000) / 1_000_000;
  };
}

/**
 * Combinaisons d'options d'un symbole. S'il y en a plus que `maximum`, on en tire un
 * échantillon fixe (le même à chaque essai), qui contient toujours les options par défaut.
 */
export function combinaisons(def: DefinitionQuelconque, maximum = 3000): Record<string, unknown>[] {
  const champs = def.champs as readonly Champ<Record<string, unknown>>[];
  const listes = champs.map((c) => valeursEssayees(c, (def.optionsParDefaut as Record<string, unknown>)[c.cle]));
  const total = listes.reduce((n, l) => n * l.length, 1);
  const fabriquer = (indices: number[]) => {
    const o: Record<string, unknown> = { ...def.optionsParDefaut };
    champs.forEach((c, i) => (o[c.cle] = listes[i]![indices[i]!]));
    return o;
  };
  if (total <= maximum) {
    const res: Record<string, unknown>[] = [];
    const indices = listes.map(() => 0);
    for (let n = 0; n < total; n++) {
      res.push(fabriquer(indices));
      for (let i = 0; i < indices.length; i++) {
        indices[i]!++;
        if (indices[i]! < listes[i]!.length) break;
        indices[i] = 0;
      }
    }
    return res;
  }
  const tirer = hasard(def.id.length * 7919 + total);
  const res = [{ ...def.optionsParDefaut } as Record<string, unknown>];
  for (let n = 1; n < maximum; n++) res.push(fabriquer(listes.map((l) => Math.floor(tirer() * l.length))));
  return res;
}
