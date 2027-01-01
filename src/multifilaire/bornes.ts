// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire : les borniers de chaque coffret. Tout fil qui sort du coffret passe par une borne
// numérotée : X1 pour la puissance, X2 pour la commande (boutons, interrupteurs et détecteurs qui
// reviennent sur une bobine). La terre reste sur sa barre, sans numéro. La feuille « Plan des bornes » les reprend
// toutes : d'où vient le fil dans le coffret, où il part, et sur quelle feuille il est dessiné.

import { tenir } from '../impression/pages';
import { t } from '../langues';
import type { Noeud } from '../modele/types';
import type { Fil } from './conducteurs';
import { GRIS_M, type Toile } from './toile';

export type SorteBornier = 'puissance' | 'commande';
export const NOM_BORNIER: Record<SorteBornier, string> = { puissance: 'X1', commande: 'X2' };

export interface Borne {
  fil: Fil;
  /** Appareil et borne d'où vient le fil dans le coffret (« A, borne 2 », « KM1, borne A1 »). */
  de: string;
  /** Ce qui est raccordé dehors. */
  vers: string;
  /** Feuille et colonne où elle est dessinée. */
  lieu: string;
  /** Dernier fil d'un câble qui a un vert-jaune : le plan des bornes le dit en dessous. */
  terre?: boolean;
}

export interface Coffret {
  tableau: Noeud | null;
  /** Dit par l'électricien (« Borniers ») ; sinon les câbles partent droit des appareils, sans borne ni plan. */
  avecBornes: boolean;
  bornes: Record<SorteBornier, Borne[]>;
}

export const nouveauCoffret = (tableau: Noeud | null, avecBornes: boolean): Coffret => ({
  tableau,
  avecBornes,
  bornes: { puissance: [], commande: [] },
});

/** Dessine une borne sur le conducteur en x et l'inscrit au plan des bornes ; `nommer` : écrire aussi X1. */
export function borne(d: Toile, coffret: Coffret, sorte: SorteBornier, x: number, y: number, b: Borne, nommer: boolean): void {
  if (!coffret.avecBornes) {
    // En puissance, la limite du coffret est tracée sur toute la feuille ; en commande, ici.
    if (sorte === 'commande') d.ligne(x - 5, y, x + 5, y, { tirets: '1.2 0.7', e: 0.2 });
    return;
  }
  const numero = coffret.bornes[sorte].push(b);
  const nom = NOM_BORNIER[sorte];
  d.cercle(x, y, 0.9);
  // « 108 » tient avant le fil d'à côté.
  d.texte(x + 1.2, y - 0.9, String(numero), { taille: numero > 99 ? 1.6 : 2, gras: true, verrou: true });
  if (nommer) d.texte(x - 1.8, y + 0.7, nom, { taille: 2.1, gras: true, ancre: 'end', verrou: true });
  d.bornes.push({ x, y, nom: `${nom}:${numero}` });
}

// ----- Plan des bornes -----

/** Une colonne du plan fait au moins cette largeur (mm). */
const COLONNE = 125;
const RANG = 3.4;
const HAUT = 13;

/** Une ligne du plan : la borne du coffret, ou celle d'un schéma dessiné à la main (son numéro y est un texte). */
type LigneBorne = Pick<Borne, 'de' | 'vers' | 'lieu' | 'terre'> & { fil: string; numero?: string };
type Ligne = { titre: string; tete: true } | { numero: string; b: LigneBorne; suite: boolean; nom: string } | { terre: string };
export interface GroupeDeBornes {
  nom: string;
  titre: string;
  bornes: readonly LigneBorne[];
}

/** Une feuille du plan : ses colonnes de lignes. */
export interface PageBornes {
  colonnes: Ligne[][];
  largeur: number;
}
export interface PlanBornes extends PageBornes {
  coffret: Coffret;
}

/** Partage des bornes en feuilles et en colonnes ; un bornier coupé reprend son titre. */
export function pagesDeBornes(groupes: readonly GroupeDeBornes[], largeur: number, hauteur: number): PageBornes[] {
  const parFeuille = Math.max(1, Math.floor(largeur / COLONNE));
  const rangs = Math.floor((hauteur - HAUT) / RANG);
  const colonnes: Ligne[][] = [];
  let ici: Ligne[] = [];
  let place = 0;
  const ouvrir = () => {
    ici = [];
    colonnes.push(ici);
    place = rangs;
  };
  for (const { nom, titre, bornes } of groupes)
    bornes.forEach((b, i) => {
      if (!i && place < 6) ouvrir();
      // Un circuit reste entier dans sa colonne : ses fils, et la terre dessous.
      if (bornes[i - 1]?.vers !== b.vers || bornes[i - 1]?.terre) {
        const fin = bornes.findIndex((x, j) => j >= i && (x.terre || bornes[j + 1]?.vers !== b.vers));
        if (place < Math.min(fin - i + (bornes[fin]?.terre ? 2 : 1), rangs - 3)) ouvrir();
      }
      if (place < (b.terre ? 2 : 1)) ouvrir();
      if (!i || !ici.length) {
        ici.push({ titre: i ? `${titre} (${t('suite')})` : titre, tete: true });
        place -= 3;
      }
      const suite = i > 0 && ici.length > 1 && bornes[i - 1]!.vers === b.vers && !('tete' in ici.at(-1)!);
      ici.push({ numero: b.numero ?? String(i + 1), b, suite, nom });
      place--;
      if (!b.terre) return;
      ici.push({ terre: b.lieu });
      place--;
    });
  const pages: PageBornes[] = [];
  for (let i = 0; i < colonnes.length; i += parFeuille)
    pages.push({ colonnes: colonnes.slice(i, i + parFeuille), largeur: largeur / parFeuille });
  return pages;
}

/** Les borniers de chaque coffret, chacun sur ses feuilles. */
export function planDesBornes(coffrets: readonly Coffret[], largeur: number, hauteur: number): PlanBornes[] {
  const titres: Record<SorteBornier, string> = {
    puissance: t('puissance, les fils qui partent vers les circuits'),
    commande: t('commande, les fils des boutons et des interrupteurs'),
  };
  return coffrets.flatMap((coffret) => {
    const groupes = (['puissance', 'commande'] as const).map((sorte) => {
      const nom = NOM_BORNIER[sorte];
      return { nom, titre: t('{titre} : {nom}', { titre: nom, nom: titres[sorte] }), bornes: coffret.bornes[sorte] };
    });
    return pagesDeBornes(groupes, largeur, hauteur).map((page) => ({ coffret, ...page }));
  });
}

/** Dessine une feuille du plan des bornes : d'où vient le fil dans le coffret, sa borne, quel fil c'est, où il part. */
export function dessinerPlan(d: Toile, plan: PageBornes): void {
  plan.colonnes.forEach((lignes, c) => {
    const x = c * plan.largeur;
    const [g, m, l] = [x + 34, x + 44, plan.largeur - 6];
    let y = HAUT;
    for (const ligne of lignes) {
      if ('tete' in ligne) {
        y += RANG;
        d.texte(x, y - 0.6, ligne.titre, { taille: 2.6, gras: true });
        y += RANG;
        d.texte(g - 1, y - 0.6, t('dans le coffret'), { taille: 1.7, couleur: GRIS_M, ancre: 'end' });
        d.texte((g + m) / 2, y - 0.6, t('borne'), { taille: 1.7, couleur: GRIS_M, ancre: 'middle' });
        d.texte(m + 1, y - 0.6, t('fil'), { taille: 1.7, couleur: GRIS_M });
        d.texte(m + 6, y - 0.6, t('dehors'), { taille: 1.7, couleur: GRIS_M });
        d.texte(x + l, y - 0.6, t('feuille'), { taille: 1.7, couleur: GRIS_M, ancre: 'end' });
        d.ligne(x, y, x + l, y, { e: 0.3 });
        y += RANG;
        continue;
      }
      if ('terre' in ligne) {
        d.texte(g - 1, y - 1, t('barre de terre'), { taille: 1.9, ancre: 'end' });
        d.texte(m + 1, y - 1, 'PE', { taille: 1.9, gras: true });
        d.texte(x + l, y - 1, ligne.terre, { taille: 1.9, couleur: GRIS_M, ancre: 'end' });
        y += RANG;
        continue;
      }
      const { b, numero, suite } = ligne;
      if (!suite) d.ligne(x, y - RANG, x + l, y - RANG, { e: 0.12, couleur: GRIS_M });
      d.rect(g, y - RANG, m - g, RANG, { e: 0.25 });
      d.texte((g + m) / 2, y - 1, numero, { taille: 2.1, gras: true, ancre: 'middle' });
      d.texte(g - 1, y - 1, tenir(b.de, 33, 1.9), { taille: 1.9, ancre: 'end' });
      if (!suite) d.texte(m + 6, y - 1, tenir(b.vers, x + l - 9 - m - 6, 1.9), { taille: 1.9 });
      d.texte(m + 1, y - 1, b.fil, { taille: 1.9, gras: true });
      d.texte(x + l, y - 1, b.lieu, { taille: 1.9, couleur: GRIS_M, ancre: 'end' });
      d.rangsDePlan.push(`${ligne.nom}:${numero}`);
      y += RANG;
    }
  });
}
