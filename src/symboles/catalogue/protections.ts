// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Tableau 2.23 D : dispositifs de protection (fusible, disjoncteur, différentiel, terre),
// et autres organes placés sur la ligne d'un circuit (contact, sectionneur à fusible…).
//
// Orientation de référence : le courant va de gauche à droite. Sur un circuit vertical
// du schéma unifilaire, le symbole est tourné de -90° (le levier part alors vers le
// haut et la gauche, comme dans le tableau 2.23).

import { avecIndice, Crayon } from '../crayon';
import { direction } from '../geometrie';
import { EPAISSEUR_EPAISSE, TAILLE_PETIT } from '../constantes';
import type { MorceauTexte, Point } from '../types';
import { definir } from './commun';

/**
 * Écrit une inscription d'une ou plusieurs lignes (séparées par « \n »), centrée sous le symbole.
 * Elle tourne avec le symbole : sur un circuit vertical, elle se lit le long du fil.
 */
function inscriptionDessous(c: Crayon, x: number, y: number, inscription: string | readonly MorceauTexte[]): void {
  if (typeof inscription !== 'string') {
    c.texte(x, y, inscription, { base: 'haut', taille: TAILLE_PETIT, pivote: true });
    return;
  }
  inscription
    .split('\n')
    .filter((l) => l !== '')
    .forEach((ligne, i) => c.texte(x, y + i * 2.1, ligne, { base: 'haut', taille: TAILLE_PETIT, pivote: true }));
}

// ----- Prise de terre -----

/** Prise de terre : le fil arrive par le haut, en (0, 0). */
export function dessinerTerre() {
  return new Crayon()
    .ligne(0, 0, 0, 2.6)
    .ligne(-2.2, 2.6, 2.2, 2.6)
    .ligne(-1.4, 3.35, 1.4, 3.35)
    .ligne(-0.6, 4.1, 0.6, 4.1)
    .entree(0, 0, 'haut')
    .dessin();
}

export const terre = definir<object>({
  id: 'terre',
  nom: 'Prise de terre, mise à la terre',
  famille: 'protections',
  origine: 'rgie',
  elementTrik: 'Aarding',
  optionsParDefaut: {},
  champs: [],
  dessiner: dessinerTerre,
  variantes: [{ id: 'terre', nom: 'Prise de terre, mise à la terre', options: {} }],
});

// ----- Liaison équipotentielle (plan de position) -----

/**
 * Liaison équipotentielle principale (eau, gaz, chauffage, structure…), posée sur le plan pour mesurer
 * son fil vert-jaune (demande de l'utilisateur du 14/12/2026). Le tableau 2.23 n'a pas de symbole pour
 * elle : le RGIE (Livre 1, 3.1.2.1) permet alors un symbole clairement identifiable, défini dans la
 * légende. Dessin de la mise à la terre du tableau 2.23, suivi du nom de l'élément relié.
 */
export const liaisonEquipotentielle = definir<Record<string, never>>({
  id: 'liaison-equipotentielle',
  nom: 'Liaison équipotentielle',
  famille: 'protections',
  origine: 'iec',
  description:
    'Liaison équipotentielle : symbole de terre dans un rond (terre de protection, IEC 60417-5019), absent du tableau 2.23 du RGIE, défini dans la légende (RGIE 3.1.2.1).',
  optionsParDefaut: {},
  champs: [],
  // Petit trait du fil, puis la terre dans un rond, comme les étiquettes de terre (son choix du
  // 14/12/2026). Le nom de l'élément relié (eau, gaz…) est écrit sur le plan comme un repère, qui
  // s'écarte du mur.
  dessiner: () =>
    new Crayon()
      .ligne(0, 0, 0, 0.8)
      .cercle(0, 3, 2.2)
      .ligne(0, 0.8, 0, 3.1)
      .ligne(-1.3, 3.1, 1.3, 3.1)
      .ligne(-0.85, 3.8, 0.85, 3.8)
      .ligne(-0.4, 4.5, 0.4, 4.5)
      .entree(0, 0, 'haut')
      .dessin(),
  variantes: [{ id: 'liaison-equipotentielle', nom: 'Liaison équipotentielle', options: {} }],
});

// ----- Coupe-circuit à fusible -----

export const fusible = definir<{ inscription: string }>({
  id: 'fusible',
  nom: 'Coupe-circuit à fusible',
  famille: 'protections',
  origine: 'rgie',
  elementTrik: 'Smeltveiligheid',
  optionsParDefaut: { inscription: '' },
  champs: [{ cle: 'inscription', nom: 'Caractéristiques', type: 'texte', suggestions: ['gG 16A', 'gG 25A', 'gG 63A'] }],
  dessiner: (o) => {
    const c = new Crayon().ligne(0, 0, 11, 0).rect(3, -0.9, 5, 1.8);
    if (o.inscription) c.texte(5.5, -1.5, o.inscription, { base: 'bas', gras: true, taille: TAILLE_PETIT, pivote: true });
    return c.entree().sortie(11).dessin();
  },
  variantes: [
    { id: 'fusible', nom: 'Coupe-circuit à fusible', options: {} },
    { id: 'fusible-gg-16a', nom: 'Fusible 16 A type gG', options: { inscription: 'gG 16A' }, note: 'Exemple du tableau 2.23 D' },
  ],
});

// ----- Disjoncteur (et différentiel) -----

export interface OptionsDisjoncteur {
  /** 'simple' : forme courante ; 'detaillee' : avec déclencheur différentiel dessiné. */
  forme: 'simple' | 'detaillee';
  /** Lettres du mode de fonctionnement et caractéristiques (« C20 », « 40/0,3A\ntype A »…). */
  inscription: string | readonly MorceauTexte[];
}

const PIVOT = 3.5;
const LAME = 4.6;
const ANGLE_LAME = -35;
const CONTACT_FIXE = 8.1;
const LONGUEUR_DISJ = 11.6;

export function dessinerDisjoncteur(o: OptionsDisjoncteur) {
  const c = new Crayon();
  c.ligne(0, 0, PIVOT, 0);
  const bout = c.segment(PIVOT, 0, ANGLE_LAME, LAME);
  // Repère du disjoncteur : petit rectangle plein au bout de la lame (tableau 2.23 D).
  const [ux, uy] = direction(ANGLE_LAME);
  c.ligne(bout[0] - ux * 0.9, bout[1] - uy * 0.9, bout[0], bout[1], { epaisseur: EPAISSEUR_EPAISSE });
  c.ligne(CONTACT_FIXE, 0, LONGUEUR_DISJ, 0);
  if (o.forme === 'detaillee') {
    c.croix(CONTACT_FIXE, 0, 0.45);
    // Tore du déclencheur différentiel, relié à la lame par une liaison mécanique (tirets).
    c.rectCentre(1.7, 0, 1.1, 3.6, { arrondi: 0.55 });
    const m: Point = [PIVOT + ux * LAME * 0.45, uy * LAME * 0.45];
    c.poly([m, [m[0], -3.4], [1.7, -3.4], [1.7, -1.8]], { tirets: true });
  }
  if (o.inscription && o.inscription.length > 0) inscriptionDessous(c, LONGUEUR_DISJ / 2, 1, o.inscription);
  return c.entree().sortie(LONGUEUR_DISJ).dessin();
}

export const disjoncteur = definir<OptionsDisjoncteur>({
  id: 'disjoncteur',
  nom: 'Interrupteur automatique, disjoncteur, différentiel',
  famille: 'protections',
  origine: 'rgie',
  elementTrik: 'AutomatischeSchakelaar',
  description:
    'Lettres du tableau 2.23 D : M = déclencheur à maximum de courant, O = à manque de tension, Δ = différentiel, séparées par « + ».',
  optionsParDefaut: { forme: 'simple', inscription: '' },
  champs: [
    {
      cle: 'forme',
      nom: 'Forme du dessin',
      type: 'choix',
      choix: [
        { valeur: 'simple', nom: 'Simple' },
        { valeur: 'detaillee', nom: 'Détaillée (déclencheur différentiel)' },
      ],
    },
    {
      cle: 'inscription',
      nom: 'Caractéristiques (une ligne par retour à la ligne)',
      type: 'texte',
      suggestions: ['C20', 'C16', '2P - 16A', '40/0,3A\ntype A', 'Δ30mA\n2P - 40A'],
      lignes: true,
    },
  ],
  dessiner: dessinerDisjoncteur,
  variantes: [
    { id: 'disjoncteur', nom: 'Interrupteur automatique ou disjoncteur', options: {} },
    { id: 'disjoncteur-detaille', nom: 'Disjoncteur avec déclencheur différentiel (forme détaillée)', options: { forme: 'detaillee' } },
    {
      id: 'disjoncteur-m2-o',
      nom: 'Disjoncteur tripolaire, deux déclencheurs à maximum de courant et un à manque de tension',
      options: { inscription: avecIndice('M', ['2'], ' + O') },
      note: 'Exemple du tableau 2.23 D',
    },
    {
      id: 'differentiel-40a-300ma',
      nom: 'Différentiel ΔIn = 300 mA, type A, In = 40 A',
      options: { inscription: '40/0,3A\ntype A' },
      note: 'Exemple du tableau 2.23 D',
    },
    {
      id: 'petit-disjoncteur-c20',
      nom: 'Petit disjoncteur 20 A courbe C',
      options: { inscription: 'C20' },
      note: 'Exemple du tableau 2.23 D',
    },
    { id: 'disjoncteur-differentiel', nom: 'Disjoncteur différentiel (M + Δ)', options: { inscription: 'M + Δ\nC16 / 30mA' } },
  ],
});

// ----- Autres organes sur la ligne -----

export const protection = definir<{ type: 'thermique' | 'electromagnetique' }>({
  id: 'protection',
  nom: 'Protection (déclencheur)',
  famille: 'protections',
  origine: 'iec',
  elementTrik: 'Beveiliging',
  description: 'Déclencheur thermique ou électromagnétique, formes usuelles de la norme IEC 60617.',
  optionsParDefaut: { type: 'thermique' },
  champs: [
    {
      cle: 'type',
      nom: 'Type',
      type: 'choix',
      choix: [
        { valeur: 'thermique', nom: 'Thermique' },
        { valeur: 'electromagnetique', nom: 'Électromagnétique' },
      ],
    },
  ],
  dessiner: (o) => {
    const c = new Crayon().ligne(0, 0, 2, 0).rect(2, -1.5, 4.4, 3).ligne(6.4, 0, 8.4, 0);
    if (o.type === 'thermique') {
      c.poly([
        [2.7, 0.7],
        [3.6, 0.7],
        [3.6, -0.7],
        [4.8, -0.7],
        [4.8, 0.7],
        [5.7, 0.7],
      ]);
    } else {
      c.texte(4.2, 0, 'I>', { taille: 2 });
    }
    return c.entree().sortie(8.4).dessin();
  },
  variantes: [
    { id: 'protection-thermique', nom: 'Protection thermique', options: {} },
    { id: 'protection-electromagnetique', nom: 'Protection électromagnétique', options: { type: 'electromagnetique' } },
  ],
});

export const parafoudre = definir<{ type: 'parafoudre' | 'eclateur'; inscription: string }>({
  id: 'parafoudre',
  nom: 'Protection contre les surtensions',
  famille: 'protections',
  origine: 'propre',
  origineSelon: (o) => (o.type === 'eclateur' ? 'iec' : 'propre'),
  elementTrik: 'Overspanningsbeveiliging',
  description: 'Branchée entre la ligne (en haut) et la terre (en bas).',
  optionsParDefaut: { type: 'parafoudre', inscription: '' },
  champs: [
    {
      cle: 'type',
      nom: 'Type',
      type: 'choix',
      choix: [
        { valeur: 'parafoudre', nom: 'Parafoudre' },
        { valeur: 'eclateur', nom: 'Éclateur' },
      ],
    },
    { cle: 'inscription', nom: 'Texte', type: 'texte', suggestions: ['2L + PE', '4L + PE', 'Type 2'] },
  ],
  dessiner: (o) => {
    const c = new Crayon();
    if (o.type === 'parafoudre') {
      c.ligne(0, 0, 0, 1.4).rect(-1.1, 1.4, 2.2, 4.4).fleche(0, 2.1, 0, 5.1, 0.8).ligne(0, 5.8, 0, 7);
    } else {
      c.fleche(0, 0, 0, 3.2, 1).fleche(0, 7, 0, 4.4, 1);
    }
    c.inclure(dessinerTerre(), { dy: 7 });
    // Texte au bout, après la terre : sur une ligne du schéma (symbole couché), il se lit à droite
    // de la terre ; à côté du boîtier, il chevauchait le boîtier et la terre.
    if (o.inscription) c.texte(0, 12.3, o.inscription, { ancre: 'debut', base: 'milieu', taille: TAILLE_PETIT });
    return c.entree(0, 0, 'haut').dessin();
  },
  variantes: [
    { id: 'parafoudre', nom: 'Parafoudre', options: { inscription: '2L + PE' } },
    { id: 'eclateur', nom: 'Éclateur', options: { type: 'eclateur' } },
  ],
});

/** Lame de contact simple, sans repère de disjoncteur. Renvoie le bout de la lame. */
function lame(c: Crayon, angle: number, longueur: number): Point {
  c.ligne(0, 0, PIVOT, 0);
  return c.segment(PIVOT, 0, angle, longueur);
}

export const sectionneurFusible = definir<object>({
  id: 'sectionneur-fusible',
  nom: 'Sectionneur à fusible',
  famille: 'protections',
  origine: 'iec',
  description: 'Interrupteur-sectionneur dont la lame porte le fusible (IEC 60617).',
  optionsParDefaut: {},
  champs: [],
  dessiner: () => {
    const c = new Crayon();
    const angle = -24;
    lame(c, angle, 5.4);
    const [ux, uy] = direction(angle);
    const [vx, vy] = direction(angle + 90);
    const centre: Point = [PIVOT + ux * 2.9, uy * 2.9];
    const coin = (a: number, b: number): Point => [centre[0] + ux * a + vx * b, centre[1] + uy * a + vy * b];
    c.poly([coin(-1.4, -0.55), coin(1.4, -0.55), coin(1.4, 0.55), coin(-1.4, 0.55)], { ferme: true, fond: true });
    c.ligne(9, 0, 12, 0).ligne(9, -0.75, 9, 0.75);
    return c.entree().sortie(12).dessin();
  },
  variantes: [{ id: 'sectionneur-fusible', nom: 'Sectionneur à fusible', options: {} }],
});

export const contact = definir<{ normalementFerme: boolean }>({
  id: 'contact',
  nom: 'Contact',
  famille: 'protections',
  origine: 'iec',
  description: 'Contact d’un relais ou d’un appareil de commande (IEC 60617).',
  optionsParDefaut: { normalementFerme: false },
  champs: [{ cle: 'normalementFerme', nom: 'Normalement fermé', type: 'oui-non' }],
  dessiner: (o) => {
    const c = new Crayon();
    if (o.normalementFerme) {
      lame(c, -15, 5.2);
      c.ligne(8, 0, 11.5, 0).ligne(8, 0, 8, -1.7);
    } else {
      lame(c, -25, 4.6);
      c.ligne(8, 0, 11.5, 0);
    }
    return c.entree().sortie(11.5).dessin();
  },
  variantes: [
    { id: 'contact', nom: 'Contact (normalement ouvert)', options: {} },
    { id: 'contact-ferme', nom: 'Contact normalement fermé', options: { normalementFerme: true } },
  ],
});

export const interrupteurRotatif = definir<object>({
  id: 'interrupteur-rotatif',
  nom: 'Interrupteur rotatif',
  famille: 'protections',
  origine: 'propre',
  description: 'Contact avec un petit rond au contact fixe, comme l’interrupteur rotatif de Trikker.',
  optionsParDefaut: {},
  champs: [],
  dessiner: () => {
    const c = new Crayon();
    lame(c, -25, 4.6);
    c.cercle(8.6, 0, 0.6).ligne(9.2, 0, 11.5, 0);
    return c.entree().sortie(11.5).dessin();
  },
  variantes: [{ id: 'interrupteur-rotatif', nom: 'Interrupteur rotatif', options: {} }],
});

export const protections = [
  disjoncteur,
  fusible,
  terre,
  liaisonEquipotentielle,
  protection,
  parafoudre,
  sectionneurFusible,
  contact,
  interrupteurRotatif,
];
