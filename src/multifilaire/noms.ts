// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire : textes tirés de l'unifilaire (nom et inscriptions d'un élément).

import { t } from '../langues';
import { proprietesCompletes, typeElement } from '../modele/elements';
import type { Noeud } from '../modele/types';

/** Inscriptions d'un appareil, ligne par ligne, comme sur l'unifilaire. */
export function inscriptions(n: Noeud): string[] {
  const type = typeElement(n.type);
  if (!type) return [n.type];
  const lignes = (type.etiquette?.(proprietesCompletes(type, n.proprietes)) ?? [])
    .map((l) =>
      l
        .map((m) => m.texte)
        .join('')
        .trim(),
    )
    .filter(Boolean);
  return lignes;
}

/** Nom d'un élément, avec sa sorte quand le schéma la dit (télérupteur, va-et-vient…). */
export function nomElement(n: Noeud): string {
  const type = typeElement(n.type);
  if (!type) return n.type;
  if (n.type === 'relais' && n.proprietes.partie === 'bobine' && String(n.proprietes.repere ?? '').trim())
    return t('bobine de {v}', { v: String(n.proprietes.repere).trim() });
  if (n.type === 'relais' || n.type === 'appareil' || (n.type === 'interrupteur' && n.proprietes.type !== 'simple')) {
    const champ = type.champs.find((x) => x.cle === 'type');
    const choix = champ && 'choix' in champ ? champ.choix?.find((x) => x.valeur === n.proprietes.type) : undefined;
    if (choix) return t(choix.nom);
  }
  return t(type.nom);
}

/** Combien de chaque sorte : un symbole « 2 × » compte pour deux. */
export function decompte(noeuds: readonly Noeud[]): Map<string, number> {
  const noms = new Map<string, number>();
  for (const n of noeuds) noms.set(nomElement(n), (noms.get(nomElement(n)) ?? 0) + Math.max(1, Number(n.proprietes.nombre ?? 1) || 1));
  return noms;
}
