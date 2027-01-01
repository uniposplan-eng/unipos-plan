// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Lecture de l'arbre du schéma selon les conventions belges (RGIE Livre 1, figure 3.1) :
//
// - l'ALIMENTATION (câble, compteur, différentiel principal…) est dessinée à l'horizontale,
//   sous le tableau ;
// - le TABLEAU est un jeu de barres horizontal ; un différentiel qui alimente plusieurs
//   disjoncteurs forme lui aussi un jeu de barres (« DIFF 2 » de la figure 3.1) ;
// - chaque départ forme une COLONNE verticale (disjoncteur, câble…) ;
// - en haut de la colonne, les éléments raccordés forment des LIGNES horizontales
//   numérotées (prise, interrupteur et lampe…).

import { typeElement } from '../modele/elements';
import type { Noeud } from '../modele/types';

export interface Bus {
  /** Nœud dont les enfants sont les colonnes (tableau, ou différentiel par exemple). */
  proprietaire: Noeud;
  /** Le propriétaire est un vrai tableau (et pas un différentiel qui en joue le rôle). */
  tableau: boolean;
  /**
   * Coffret à part, dessiné en trait épais : le tableau principal, un tableau qui a sa marque
   * (« 1/ ») ou qui est alimenté par un câble. Un tableau sans marque posé directement sur un
   * différentiel est dans le même coffret : simple ligne de répartition (trait fin).
   */
  coffret: boolean;
  /**
   * Boîtier (onduleur) : dessiné comme un rectangle allongé au sommet de la colonne, ses départs
   * (panneaux, batterie) montent au-dessus, comme dans Trikker. Ce n'est pas un tableau.
   */
  boitier?: boolean;
  colonnes: Colonne[];
  /** Barrette de terre et terre, dessinées sous le jeu de barres. */
  terre: Noeud[];
}

export interface Colonne {
  racine: Noeud;
  /** Éléments dessinés à la verticale, de bas en haut. */
  pile: Noeud[];
  /** Jeu de barres secondaire en haut de la colonne (sous-tableau). */
  sousBus: Bus | null;
  /** Éléments de départ des lignes horizontales, dans l'ordre (ligne 1, 2…). */
  lignes: Noeud[];
  /** Nœud dont les enfants sont les lignes (sommet de la pile), s'il existe. */
  porteLignes: Noeud | null;
}

export interface Alimentation {
  /** Éléments de l'alimentation, dessinés à l'horizontale. */
  chaine: Noeud[];
  bus: Bus | null;
}

/** Endroit principal d'un élément : 'colonne', 'ligne' ou 'terre'. */
export function lieu(n: Noeud): 'colonne' | 'ligne' | 'terre' {
  return typeElement(n.type)?.places[0] ?? 'ligne';
}

export function estTableau(n: Noeud): boolean {
  return typeElement(n.type)?.tableau === true;
}

const enColonne = (n: Noeud) => lieu(n) === 'colonne' && !estTableau(n);

/** Élément dessiné en boîtier au sommet d'une colonne, ses départs au-dessus (onduleur). */
export const estBoitier = (n: Noeud) => n.type === 'onduleur';

function boitier(n: Noeud): Bus {
  return { proprietaire: n, tableau: false, coffret: false, boitier: true, colonnes: n.enfants.map(colonne), terre: [] };
}

function bus(proprietaire: Noeud, tableau: boolean, coffret = tableau): Bus {
  const terre = proprietaire.enfants.filter((e) => lieu(e) === 'terre');
  const colonnes = proprietaire.enfants.filter((e) => lieu(e) !== 'terre').map(colonne);
  return { proprietaire, tableau, coffret, colonnes, terre };
}

const marque = (t: Noeud) => String(t.proprietes.marque ?? '').trim() !== '';

/**
 * Faut-il dessiner les enfants de `n` sur une ligne de répartition ? Oui dès 2 éléments en
 * colonne. Sous un différentiel qui n'alimente qu'un élément, pas de trait : un point orange à
 * côté permet d'en ajouter un 2e, et le trait apparaît alors (demande du 7/10). Un jeu de barres
 * a toujours son trait.
 */
function formeBus(n: Noeud): boolean {
  // Jeu de barres : toujours son trait de répartition, même vide ou avec un seul départ.
  return (n.enfants.length >= 2 || n.type === 'jeu-de-barres') && n.enfants.every((e) => lieu(e) === 'colonne' || lieu(e) === 'terre');
}

export function colonne(racine: Noeud): Colonne {
  if (estTableau(racine)) return { racine, pile: [], sousBus: bus(racine, true, marque(racine)), lignes: [], porteLignes: null };
  if (!enColonne(racine)) return { racine, pile: [], sousBus: null, lignes: [racine], porteLignes: null };
  if (estBoitier(racine)) return { racine, pile: [], sousBus: boitier(racine), lignes: [], porteLignes: null };
  const pile: Noeud[] = [];
  let n = racine;
  for (;;) {
    pile.push(n);
    const [seul] = n.enfants;
    if (n.enfants.length === 1 && seul && enColonne(seul) && !formeBus(n) && !estBoitier(seul)) n = seul;
    else break;
  }
  const sommet = pile[pile.length - 1]!;
  const [premier] = sommet.enfants;
  if (sommet.enfants.length === 1 && premier && estBoitier(premier)) {
    return { racine, pile, sousBus: boitier(premier), lignes: [], porteLignes: null };
  }
  if (sommet.enfants.length === 1 && premier && estTableau(premier)) {
    const coffret = marque(premier) || pile.some((x) => x.type === 'cable');
    return { racine, pile, sousBus: bus(premier, true, coffret), lignes: [], porteLignes: null };
  }
  if (formeBus(sommet)) return { racine, pile, sousBus: bus(sommet, false), lignes: [], porteLignes: null };
  return { racine, pile, sousBus: null, lignes: sommet.enfants, porteLignes: sommet };
}

function alimentation(depart: Noeud): Alimentation {
  if (estTableau(depart)) return { chaine: [], bus: bus(depart, true) };
  if (!enColonne(depart))
    return { chaine: [], bus: { proprietaire: depart, tableau: false, coffret: false, colonnes: [colonne(depart)], terre: [] } };
  const chaine: Noeud[] = [];
  let n = depart;
  for (;;) {
    chaine.push(n);
    const [seul] = n.enfants;
    if (n.enfants.length === 1 && seul && enColonne(seul)) n = seul;
    else break;
  }
  const fin = chaine[chaine.length - 1]!;
  const [premier] = fin.enfants;
  if (fin.enfants.length === 1 && premier && estTableau(premier)) return { chaine, bus: bus(premier, true) };
  if (fin.enfants.length > 0) return { chaine, bus: bus(fin, false) };
  return { chaine, bus: null };
}

/** Lecture complète du schéma : une alimentation par enfant de la racine. */
export function analyserSchema(racine: Noeud): Alimentation[] {
  return racine.enfants.map(alimentation);
}

/** Un coffret à part dessiné seul : son jeu de barres, sans chaîne d'alimentation. */
export function alimentationSeule(tableau: Noeud): Alimentation {
  return { chaine: [], bus: bus(tableau, true) };
}
