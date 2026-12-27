// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// « Cet interrupteur-là commande cette lampe-là » avant de connaître le circuit (sa demande du
// 22/12/2026) : des symboles « à raccorder » reliés ensemble portent la même marque que les commandes
// toutes faites (2D, 2x2D). Sur le plan, chaque commande a sa couleur et son numéro (« ?1 », « ?2 »…) ;
// attribuée à un circuit, elle y entre d'un bloc et prend son vrai repère.

import { nouvelId } from '../modele/document';
import type { DocumentUnipos, Noeud } from '../modele/types';

/**
 * Marque des symboles d'une même commande : la commande et la lampe commandée (« clé:1 » ; le 2x2D a
 * « clé:1 » et « clé:2 »). Retirée dans le schéma dès que la ligne a ses interrupteurs et sa lampe ;
 * gardée tant qu'il manque l'un ou l'autre, pour les réunir quand le reste arrive.
 */
export const LIGNE_ENSEMBLE = 'ligneEnsemble';
/** Numéro (et couleur) de la commande sur le plan, gardé quand d'autres commandes s'en vont. */
export const NUMERO_COMMANDE = 'numeroCommande';
/** Clé des commandes reliées à la main : leurs symboles se choisissent et se déplacent un par un. */
const LIEN = 'lien-';

export const ligneDe = (n: Noeud): string =>
  typeof n.proprietes[LIGNE_ENSEMBLE] === 'string' ? (n.proprietes[LIGNE_ENSEMBLE] as string) : '';
export const relieeALaMain = (ligne: string): boolean => ligne.startsWith(LIEN);

const enAttente = (n: Noeud) => n.proprietes.aRaccorder === true;
const numeroGarde = (n: Noeud): number => {
  const v = n.proprietes[NUMERO_COMMANDE];
  return typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 9999 ? v : 0;
};

/** Symboles « à raccorder » de chaque commande d'au moins deux symboles, dans l'ordre de pose. */
function groupes(libres: readonly Noeud[]): Map<string, Noeud[]> {
  const g = new Map<string, Noeud[]>();
  for (const n of libres) {
    const l = enAttente(n) ? ligneDe(n) : '';
    if (l) g.set(l, [...(g.get(l) ?? []), n]);
  }
  for (const [l, membres] of g) if (membres.length < 2) g.delete(l);
  return g;
}

/** Numéro de chaque commande : celui gardé, sinon le plus petit libre. */
function numeros(g: ReadonlyMap<string, readonly Noeud[]>): Map<string, number> {
  const pris = new Set<number>();
  const n = new Map<string, number>();
  for (const [l, membres] of g) {
    const v = membres.map(numeroGarde).find((x) => x && !pris.has(x));
    if (v) {
      n.set(l, v);
      pris.add(v);
    }
  }
  let suivant = 1;
  for (const l of g.keys()) {
    if (n.has(l)) continue;
    while (pris.has(suivant)) suivant++;
    n.set(l, suivant);
    pris.add(suivant);
  }
  return n;
}

/** Numéro de la commande de chaque symbole (identifiant du nœud) pas encore dans le schéma. */
export function numerosCommandes(libres: readonly Noeud[]): Map<string, number> {
  const g = groupes(libres);
  const n = numeros(g);
  return new Map([...g].flatMap(([l, membres]) => membres.map((m) => [m.id, n.get(l)!] as const)));
}

/** Nœuds de la même commande que `id`, lui compris (lui seul s'il n'est relié à rien). */
export function membresCommande(libres: readonly Noeud[], id: string): string[] {
  for (const membres of groupes(libres).values()) if (membres.some((m) => m.id === id)) return membres.map((m) => m.id);
  return [id];
}

export function sansMarque(n: Noeud): Noeud {
  if (!(LIGNE_ENSEMBLE in n.proprietes) && !(NUMERO_COMMANDE in n.proprietes)) return n;
  const { [LIGNE_ENSEMBLE]: _l, [NUMERO_COMMANDE]: _n, ...proprietes } = n.proprietes;
  return { ...n, proprietes };
}

/**
 * Écrit les numéros dans les symboles, pour que la commande 3 reste la 3 (et garde sa couleur) quand la
 * 1 entre dans le schéma ou s'efface. Un symbole resté seul de sa commande redevient ordinaire.
 */
export function figerCommandes(libres: readonly Noeud[]): Noeud[] {
  const n = numerosCommandes(libres);
  return libres.map((x) => {
    const v = n.get(x.id);
    if (v) return x.proprietes[NUMERO_COMMANDE] === v ? x : { ...x, proprietes: { ...x.proprietes, [NUMERO_COMMANDE]: v } };
    return enAttente(x) && relieeALaMain(ligneDe(x)) ? sansMarque(x) : x;
  });
}

/** Rien de changé : le même dossier (sinon « Annuler » ne ferait rien et « Rétablir » serait perdu). */
const avecLibres = (d: DocumentUnipos, libres: Noeud[]): DocumentUnipos =>
  libres.length === d.plan.libres.length && libres.every((n, i) => n === d.plan.libres[i]) ? d : { ...d, plan: { ...d.plan, libres } };

/**
 * Relie ces symboles « à raccorder » : même commande, même couleur. Ils rejoignent la commande du
 * premier qui en a déjà une ; ceux qui en avaient une autre la quittent.
 */
export function relierCommande(d: DocumentUnipos, ids: readonly string[]): DocumentUnipos {
  const choisis = new Set(d.plan.libres.filter((n) => ids.includes(n.id) && enAttente(n)).map((n) => n.id));
  if (choisis.size < 2) return d;
  const libres = figerCommandes(d.plan.libres);
  const g = groupes(libres);
  const existante = ids.flatMap((id) => [...g].filter(([, m]) => choisis.has(id) && m.some((x) => x.id === id)).map(([l]) => l))[0];
  const ligne = existante ?? `${LIEN}${nouvelId()}:1`;
  const numero = existante ? numeros(g).get(existante) : undefined;
  return avecLibres(
    d,
    figerCommandes(
      libres.map((n) =>
        choisis.has(n.id)
          ? {
              ...n,
              proprietes: { ...sansMarque(n).proprietes, [LIGNE_ENSEMBLE]: ligne, ...(numero ? { [NUMERO_COMMANDE]: numero } : {}) },
            }
          : n,
      ),
    ),
  );
}

/** Ces symboles ne sont plus reliés à rien ; le reste de leur commande garde sa couleur. */
export function delierCommande(d: DocumentUnipos, ids: readonly string[]): DocumentUnipos {
  return avecLibres(d, figerCommandes(figerCommandes(d.plan.libres).map((n) => (ids.includes(n.id) && enAttente(n) ? sansMarque(n) : n))));
}
