// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// « Relier par une adresse » (essai domotique demandé par l'utilisateur le 21/11/2026 : les
// boutons-poussoirs vont sur le bus, les lampes derrière les sorties du module, sur d'autres
// circuits ; il faut pouvoir dire quel bouton commande quelles lampes). Comme dans Trikker, une
// même adresse (X1, X2…) relie le bouton (entrée) et ce qu'il commande (sorties). Le bouton porte
// alors sur le plan le repère du point qu'il commande (RGIE Livre 1, 3.1.2.1). Rien n'est relié
// d'office : seulement ce que l'utilisateur a choisi.

import type { DocumentUnipos, Noeud } from '../modele/types';
import { parcourir, trouver } from '../modele/arbre';
import { domotiqueDuSchema } from './raccorder';
import { ALIMENTATION_SEULE } from '../modele/numerotation';
import { adressesDe, fonctionDomotique } from '../schema/disposition';

/** Jamais reliés par une adresse : protections, câbles, coffret, modules, interrupteurs ordinaires. */
const JAMAIS = new Set([
  'origine',
  'cable',
  'tableau',
  'compteur',
  'disjoncteur',
  'differentiel',
  'fusible',
  'sectionneur-fusible',
  'protection',
  'parafoudre',
  'module',
  'interrupteur',
  'jeu-de-barres',
  'bornier',
  'barrette-terre',
  'terre',
  'boite',
  'borne',
  'texte-libre',
]);

export interface Liaison {
  adresse: string;
  entrees: string[];
  sorties: string[];
}

function noeudsDe(d: DocumentUnipos, ids: readonly string[]): Noeud[] {
  const voulus = new Set(ids);
  const res: Noeud[] = [];
  parcourir(d.schema, (n) => {
    if (voulus.has(n.id)) res.push(n);
  });
  for (const n of d.plan.libres) if (voulus.has(n.id)) res.push(n);
  return res;
}

/** Adresse suivante libre « X… », après la plus grande déjà employée (X1 s'il n'y en a pas). */
export function adresseLibre(d: DocumentUnipos): string {
  let max = 0;
  const voir = (n: Noeud) => {
    for (const a of adressesDe(n)) {
      const m = /^X(\d+)$/i.exec(a);
      if (m) max = Math.max(max, Number(m[1]));
    }
  };
  parcourir(d.schema, voir);
  for (const n of d.plan.libres) parcourir(n, voir);
  return `X${max + 1}`;
}

/**
 * Ce que ferait « Relier » avec ces symboles : au moins un bouton (entrée domotique) et au moins un
 * point commandé. L'adresse déjà commune aux points commandés est gardée, sinon celle du bouton
 * quand les points n'en ont pas, sinon une nouvelle.
 */
export function liaison(d: DocumentUnipos, ids: readonly string[]): Liaison | null {
  const noeuds = noeudsDe(d, ids).filter((n) => !JAMAIS.has(n.type));
  const entrees = noeuds.filter((n) => fonctionDomotique(n) === 'entree');
  const sorties = noeuds.filter((n) => fonctionDomotique(n) === 'sortie');
  if (!entrees.length || !sorties.length) return null;
  const desSorties = new Set(sorties.flatMap(adressesDe));
  const desEntrees = new Set(entrees.flatMap(adressesDe));
  const adresse =
    desSorties.size === 1
      ? [...desSorties][0]!
      : desSorties.size === 0 && desEntrees.size === 1 && entrees.every((e) => adressesDe(e).length === 1)
        ? [...desEntrees][0]!
        : adresseLibre(d);
  const deja = sorties.every((n) => adressesDe(n).join() === adresse) && entrees.every((n) => adressesDe(n).includes(adresse));
  return deja ? null : { adresse, entrees: entrees.map((n) => n.id), sorties: sorties.map((n) => n.id) };
}

/**
 * Donne l'adresse aux points commandés (à la place de l'ancienne) et au bouton : à la place de
 * l'ancienne, ou en plus pour un bouton à plusieurs contacts (une adresse par touche).
 */
export function relier(d: DocumentUnipos, ids: readonly string[]): DocumentUnipos {
  const l = liaison(d, ids);
  if (!l) return d;
  const entrees = new Set(l.entrees);
  const sorties = new Set(l.sorties);
  const changer = (n: Noeud): Noeud => {
    let p = n.proprietes;
    if (sorties.has(n.id)) p = { ...p, adresse: l.adresse };
    else if (entrees.has(n.id)) {
      const avant = adressesDe(n);
      const plusieurs = Number(n.proprietes.contacts) > 1;
      p = { ...p, adresse: plusieurs && avant.length && !avant.includes(l.adresse) ? [...avant, l.adresse].join(', ') : l.adresse };
    }
    const enfants = n.enfants.map(changer);
    return p === n.proprietes && enfants.every((e, i) => e === n.enfants[i]) ? n : { ...n, proprietes: p, enfants };
  };
  return { ...d, schema: changer(d.schema), plan: { ...d.plan, libres: d.plan.libres.map(changer) } };
}

/**
 * Symboles tous dans la domotique « alimentation seule » (pas de carte de sorties) : l'adresse
 * n'est pas montrée, le bouton est simplement relié à son télérupteur (sa remarque du 26/11/2026).
 */
export function sansAdresseMontree(d: DocumentUnipos, ids: readonly string[]): boolean {
  const caches = new Set<string>();
  parcourir(d.schema, (n) => {
    if (n.type === 'module' && n.proprietes[ALIMENTATION_SEULE] === true) parcourir(n, (x) => caches.add(x.id));
  });
  // Encore sur le plan (pas encore relié) : sans adresse si la domotique du schéma n'est faite que
  // de modules « alimentation seule ».
  const libres = new Set(d.plan.libres.map((n) => n.id));
  // Domotique « alimentation seule » encore en préparation sur le plan (26/11/2026).
  if (d.plan.domotique?.boutons === 'alimentation') return ids.length > 0 && ids.every((id) => libres.has(id) || caches.has(id));
  const sorties = domotiqueDuSchema(d.schema).sorties;
  const seule =
    sorties.length > 0 &&
    sorties.every((c) => [...caches].some((id) => trouver(d.schema, id)?.ancetres.some((a) => a.id === c.protectionId)));
  return ids.length > 0 && ids.every((id) => caches.has(id) || (seule && libres.has(id)));
}
