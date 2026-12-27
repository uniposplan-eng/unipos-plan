// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Formes partagées par plusieurs familles de symboles.

import { Crayon } from '../crayon';
import { largeurEm } from '../largeurs';
import { boiteEnglobante, direction } from '../geometrie';
import type { Choix, DefinitionSymbole, Dessin, Point } from '../types';

/** Longueur du fil d'amenée dessiné devant un appareil (prise, appareil, sonnerie…). */
export const AMENEE = 2.2;

/**
 * Levier d'interrupteur partant de (x, y) dans la direction `angle`, avec `crochets`
 * petits traits au bout (1 = unipolaire, 2 = bipolaire…). `sens` = +1 ou -1 choisit
 * de quel côté partent les crochets. Renvoie l'extrémité du levier.
 */
export function levier(c: Crayon, x: number, y: number, angle: number, longueur: number, crochets: number, sens: 1 | -1 = 1): Point {
  const bout = c.segment(x, y, angle, longueur);
  const [ux, uy] = direction(angle);
  for (let i = 0; i < crochets; i++) {
    const px = bout[0] - ux * i * 0.6;
    const py = bout[1] - uy * i * 0.6;
    c.segment(px, py, angle + 75 * sens, 0.9);
  }
  return bout;
}

/** Petit triangle du gradateur, accroché au point (x, y), pointe vers la gauche. */
export function triangleGradateur(c: Crayon, x: number, y: number, taille = 1): void {
  c.poly(
    [
      [x, y],
      [x + 2 * taille, y - 0.85 * taille],
      [x + 2 * taille, y + 0.85 * taille],
    ],
    { ferme: true },
  );
}

/** Deux petites flèches haut et bas : commande de volets (dessin propre). */
export function flechesVolets(c: Crayon, x: number, y: number): void {
  c.fleche(x, y - 0.2, x, y - 1.9, 0.6);
  c.fleche(x + 0.9, y - 1.9, x + 0.9, y - 0.2, 0.6);
}

/**
 * Appareil placé dans un tableau de répartition (tableau 2.23 E et F) : le symbole est
 * entouré d'un cadre, avec un double trait en bas. Le fil entre par la gauche du cadre.
 */
export function dansTableau(interieur: Dessin): Dessin {
  const b = boiteEnglobante({ primitives: interieur.primitives, connexions: [] });
  const marge = 1.2;
  const x0 = Math.min(b.x, 0) - marge;
  const x1 = b.x + b.l + marge;
  const y0 = b.y - marge;
  const y1 = b.y + b.h + marge + 0.6;
  const c = new Crayon();
  c.inclure(interieur, { dx: -x0 });
  c.rect(0, y0, x1 - x0, y1 - y0);
  c.ligne(0, y1 - 0.6, x1 - x0, y1 - 0.6);
  // Fil d'amenée du bord du cadre jusqu'au symbole.
  const e = interieur.connexions.find((k) => k.id === 'entree');
  if (e && e.x - x0 > 0.01) c.ligne(0, e.y, e.x - x0, e.y);
  const s = interieur.connexions.find((k) => k.id === 'sortie');
  // Prise : rien ne sort d'elle (tableau 2.23 F) ; le fil d'un élément qui la suit part de son dos, comme sans cadre.
  const traversee = interieur.connexions.find((k) => k.id === 'traversee');
  if (traversee) c.connexion('traversee', traversee.x - x0, traversee.y, 'droite');
  else if (s && x1 - s.x > 0.01) c.ligne(s.x - x0, s.y, x1 - x0, s.y);
  return c
    .entree(0, e?.y ?? 0)
    .sortie(x1 - x0, e?.y ?? 0)
    .dessin();
}

/** Boîtier rectangulaire d'un appareil fixe, avec son fil d'amenée (tableau 2.23 G). */
export function boitierAppareil(c: Crayon, l = 5, h = 5): { x: number; cx: number } {
  c.ligne(0, 0, AMENEE, 0).rect(AMENEE, -h / 2, l, h);
  c.entree().sortie(AMENEE + l);
  return { x: AMENEE, cx: AMENEE + l / 2 };
}

/** Boîtier allongé des relais, minuteries, télérupteurs… (tableau 2.23 E). */
export const RELAIS_L = 9;
export const RELAIS_H = 3.4;
export function boitierRelais(c: Crayon): void {
  c.rect(0, -RELAIS_H / 2, RELAIS_L, RELAIS_H)
    .entree()
    .sortie(RELAIS_L);
}

/** Contact « ouvert » simplifié, centré en (cx, cy), de largeur l : le levier tient à droite et se lève vers la gauche (2.23 E). */
export function petitContact(c: Crayon, cx: number, cy: number, l: number): void {
  const a = cx - l / 2;
  c.ligne(a, cy, a + l * 0.32, cy);
  c.ligne(a + l * 0.68, cy, a + l * 0.26, cy - l * 0.24);
  c.ligne(a + l * 0.68, cy, a + l, cy);
}

/** Deux flèches parallèles qui « tombent » sur un objet (lumière), comme pour le panneau solaire. */
export function flechesLumiere(c: Crayon, x: number, y: number, l: number): void {
  c.fleche(x, y, x + l, y + l, 0.6);
  c.fleche(x + l * 0.7, y, x + l * 1.7, y + l, 0.6);
}

/** Pile ou batterie miniature (indication « autonome »). */
export function petiteBatterie(c: Crayon, x: number, y: number): void {
  c.ligne(x, y - 0.8, x, y + 0.8).ligne(x + 0.55, y - 0.45, x + 0.55, y + 0.45, { epaisseur: 0.45 });
}

/** Aide à l'écriture : garde le type des options d'une définition. */
export function definir<O extends object>(def: DefinitionSymbole<O>): DefinitionSymbole<O> {
  return def;
}

/** Nombre de pôles, tel que proposé dans les listes. */
export const POLES: readonly Choix[] = [
  { valeur: 0, nom: 'Non précisé' },
  { valeur: 1, nom: 'Unipolaire' },
  { valeur: 2, nom: 'Bipolaire' },
  { valeur: 3, nom: 'Tripolaire' },
  { valeur: 4, nom: 'Tétrapolaire' },
];

/** Largeur d'un cadre pour qu'un texte y tienne avec une petite marge (au moins `minimum`). */
export function largeurPourTexte(texte: string, taille: number, minimum: number, gras = false): number {
  return Math.max(minimum, largeurEm(texte, gras) * taille + 1.2);
}
