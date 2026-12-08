// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Réglages relus de la mémoire du navigateur (essai-reglages-abimes, 17/11/2026) : une ancienne
// version, une coupure pendant l'écriture ou une main maladroite peuvent y laisser une valeur d'une
// autre forme (un nombre à la place d'un nom, une liste à la place d'une image). Repris tels quels,
// ils donnaient un écran blanc au démarrage. Chaque valeur est gardée seulement si elle a la forme
// de la valeur d'office ; sinon la valeur d'office la remplace.

const objet = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * La valeur lue, champ par champ, quand elle a la même forme que le modèle (texte, nombre fini,
 * oui/non, liste, objet) ; sinon celle du modèle. Les champs lus inconnus du modèle sont gardés tels
 * quels (réglages d'une version plus récente).
 */
export function selonModele<T>(modele: T, lu: unknown): T {
  if (objet(modele)) {
    if (!objet(lu)) return modele;
    const sortie: Record<string, unknown> = { ...lu };
    for (const [k, v] of Object.entries(modele)) sortie[k] = selonModele(v, lu[k]);
    return sortie as T;
  }
  if (Array.isArray(modele)) return (Array.isArray(lu) ? lu : modele) as T;
  if (typeof modele === 'number') return (typeof lu === 'number' && Number.isFinite(lu) ? lu : modele) as T;
  return (typeof lu === typeof modele ? lu : modele) as T;
}

/** La valeur lue si elle fait partie des choix permis, sinon la première. */
export function parmi<T>(choix: readonly T[], lu: unknown): T {
  return choix.includes(lu as T) ? (lu as T) : choix[0]!;
}
