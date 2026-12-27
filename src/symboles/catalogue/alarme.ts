// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Alarme et incendie : détecteurs, contacts de sécurité, caméras.
// Ces symboles sont absents du tableau 2.23 : ce sont des dessins propres, qui doivent
// figurer dans la légende (RGIE Livre 1, sous-section 3.1.2.1.a). Redessinés le 16/12/2026 (sa
// demande) selon les conventions des plans de sécurité qu'il connaît (celles de Trikker) : détecteur
// d'incendie dans un cadre carré, contacts en formes pleines, détecteur de vibrations en rond sur une
// barre, caméra en boîtier avec objectif, détecteur de mouvement d'intrusion en petit cône. Le
// « Détecteur de mouvement » du tableau 2.23 du RGIE est rangé avec les interrupteurs (partie E) :
// c'est celui qui allume une lampe en 230 V (commande.ts), pas celui d'une alarme (sa remarque du
// 16/12/2026). La sirène reste celle du tableau 2.23.

import { t } from '../../langues';
import { TAILLE_PETIT, TAILLE_TEXTE } from '../constantes';
import { Crayon } from '../crayon';
import { largeurEm } from '../largeurs';
import { pointArc } from '../geometrie';
import { definir } from './commun';
import type { CommandeChemin } from '../types';

const COTE = 5;

function cadre(c: Crayon): { cx: number } {
  c.rect(0, -COTE / 2, COTE, COTE)
    .entree()
    .sortie(COTE);
  return { cx: COTE / 2 };
}

/** Trait en S, de haut en bas (fumée). */
function fumee(cx: number, cy: number): CommandeChemin[] {
  return [
    ['M', cx - 0.5, cy - 1.8],
    ['C', cx + 1.7, cy - 0.7, cx - 1.7, cy + 0.7, cx + 0.5, cy + 1.8],
  ];
}

/** Rond ouvert (ou croisé : actif) sur sa tige, posé à la hauteur y (détecteur de vibrations). */
function rondTige(c: Crayon, cx: number, y: number, actif: boolean): void {
  const r = 0.6;
  if (actif) c.cercleCroix(cx, y - r, r);
  else c.cercle(cx, y - r, r);
  c.ligne(cx, y - 2 * r, cx, y - 2 * r - 0.8);
}

// ----- Détecteur d'incendie -----

export type TypeIncendie = 'indetermine' | 'fumee' | 'flamme' | 'chaleur' | 'gaz' | 'rayon' | 'manuel';

export const detecteurIncendie = definir<{ type: TypeIncendie }>({
  id: 'detecteur-incendie',
  nom: "Détecteur d'incendie",
  famille: 'alarme',
  origine: 'propre',
  elementTrik: 'Branddetector',
  optionsParDefaut: { type: 'indetermine' },
  champs: [
    {
      cle: 'type',
      nom: 'Type',
      type: 'choix',
      choix: [
        { valeur: 'indetermine', nom: 'Non précisé' },
        { valeur: 'fumee', nom: 'Fumée' },
        { valeur: 'flamme', nom: 'Flamme' },
        { valeur: 'chaleur', nom: 'Chaleur' },
        { valeur: 'gaz', nom: 'Gaz' },
        { valeur: 'rayon', nom: 'Par rayon' },
        { valeur: 'manuel', nom: 'Déclencheur manuel' },
      ],
    },
  ],
  dessiner: (o) => {
    const c = new Crayon();
    const { cx } = cadre(c);
    switch (o.type) {
      case 'indetermine':
        // Cadre vide : détecteur d'incendie sans précision.
        break;
      case 'fumee':
        c.chemin(fumee(cx, 0));
        break;
      case 'flamme':
        // Fumée en double trait.
        c.chemin(fumee(cx - 0.3, 0)).chemin(fumee(cx + 0.3, 0));
        break;
      case 'chaleur':
        c.ligne(cx - 1, -1.7, cx - 1, 1.7).poly([
          [cx + 1.1, -1.6],
          [cx - 1, 0],
          [cx + 1.1, 1.6],
        ]);
        break;
      case 'gaz':
        c.poly(
          [
            [cx, -1.7],
            [cx + 1.5, 1.3],
            [cx - 1.5, 1.3],
          ],
          { ferme: true },
        );
        break;
      case 'rayon':
        // Rayon qui traverse le détecteur, d'un bord à l'autre.
        c.ligne(cx, -3.4, cx, 3.4)
          .poly(
            [
              [cx - 0.4, -3.4],
              [cx + 0.4, -3.4],
              [cx, -2.6],
            ],
            { ferme: true },
          )
          .poly(
            [
              [cx - 0.4, 3.4],
              [cx + 0.4, 3.4],
              [cx, 2.6],
            ],
            { ferme: true },
          );
        break;
      case 'manuel':
        // Bouton à enfoncer sur sa tige.
        c.rect(cx - 0.6, -1.8, 1.2, 0.9).ligne(cx, -1.8, cx, 1.3);
        break;
    }
    return c.dessin();
  },
  variantes: [
    { id: 'detecteur-incendie', nom: "Détecteur d'incendie (type non précisé)", options: {} },
    { id: 'detecteur-fumee', nom: 'Détecteur de fumée', options: { type: 'fumee' } },
    { id: 'detecteur-flamme', nom: 'Détecteur de flamme', options: { type: 'flamme' } },
    { id: 'detecteur-chaleur', nom: 'Détecteur de chaleur', options: { type: 'chaleur' } },
    { id: 'detecteur-gaz', nom: 'Détecteur de gaz', options: { type: 'gaz' } },
    { id: 'detecteur-rayon', nom: 'Détecteur par rayon (barrière)', options: { type: 'rayon' } },
    { id: 'declencheur-manuel', nom: "Déclencheur manuel d'alarme incendie", options: { type: 'manuel' } },
  ],
});

// ----- Contact de sécurité -----

export type TypeContactSecurite = 'magnetique' | 'mecanique' | 'sabotage' | 'vibrant' | 'tapis' | 'decrochage';

export const contactSecurite = definir<{ type: TypeContactSecurite }>({
  id: 'contact-securite',
  nom: 'Contact de sécurité',
  famille: 'alarme',
  origine: 'propre',
  elementTrik: 'Beveiligingscontact',
  optionsParDefaut: { type: 'magnetique' },
  champs: [
    {
      cle: 'type',
      nom: 'Type',
      type: 'choix',
      choix: [
        { valeur: 'magnetique', nom: 'Magnétique' },
        { valeur: 'mecanique', nom: 'Mécanique' },
        { valeur: 'sabotage', nom: 'Sabotage' },
        { valeur: 'vibrant', nom: 'Vibrant' },
        { valeur: 'tapis', nom: 'Tapis de pression' },
        { valeur: 'decrochage', nom: 'Décrochage' },
      ],
    },
  ],
  dessiner: (o) => {
    // Formes pleines : carré (magnétique), rond (mécanique), serrure (sabotage), triangle sous une barre
    // (vibrant), trapèze sur une barre (tapis), petit rond sur sa tige (décrochage).
    const c = new Crayon().entree();
    switch (o.type) {
      case 'magnetique':
        c.ligne(0, 0, 0.8, 0).rect(0.8, -1.2, 2.4, 2.4, { plein: true }).sortie(3.2);
        break;
      case 'mecanique':
        c.ligne(0, 0, 0.8, 0).cercle(2.1, 0, 1.3, { plein: true }).sortie(3.4);
        break;
      case 'sabotage':
        c.ligne(0, 0, 1.55, 0)
          .cercle(2.1, -0.8, 0.75, { plein: true })
          .poly(
            [
              [1.75, -0.3],
              [2.45, -0.3],
              [2.85, 1.5],
              [1.35, 1.5],
            ],
            { ferme: true, plein: true },
          )
          .sortie(2.65);
        break;
      case 'vibrant':
        c.ligne(0, 0, 1.75, 0)
          .poly(
            [
              [2.1, -0.6],
              [3.1, 1.2],
              [1.1, 1.2],
            ],
            { ferme: true, plein: true },
          )
          .ligne(0.9, -0.9, 3.3, -0.9)
          .sortie(2.45);
        break;
      case 'tapis':
        c.ligne(0, 0, 1.3, 0)
          .poly(
            [
              [0.9, -1.2],
              [3.7, -1.2],
              [3, 1],
              [1.6, 1],
            ],
            { ferme: true, plein: true },
          )
          .ligne(0.6, 1.3, 4, 1.3)
          .sortie(3.3);
        break;
      case 'decrochage':
        c.ligne(0, 0, 1.05, 0).cercle(1.6, 0, 0.55).ligne(1.6, -0.55, 1.6, -1.8).sortie(2.15);
        break;
    }
    return c.dessin();
  },
  variantes: [
    { id: 'contact-magnetique', nom: 'Contact magnétique', options: { type: 'magnetique' } },
    { id: 'contact-mecanique', nom: 'Contact mécanique', options: { type: 'mecanique' } },
    { id: 'contact-sabotage', nom: 'Contact de sabotage', options: { type: 'sabotage' } },
    { id: 'contact-vibrant', nom: 'Contact vibrant', options: { type: 'vibrant' } },
    { id: 'tapis-pression', nom: 'Tapis de pression', options: { type: 'tapis' } },
    { id: 'contact-decrochage', nom: 'Contact de décrochage', options: { type: 'decrochage' } },
  ],
});

// ----- Détecteur de vibrations -----

export const detecteurVibrations = definir<{ type: 'bris-de-verre' | 'mecanique'; actif: boolean }>({
  id: 'detecteur-vibrations',
  nom: 'Détecteur de vibrations',
  famille: 'alarme',
  origine: 'propre',
  elementTrik: 'Trillingsdetector',
  optionsParDefaut: { type: 'bris-de-verre', actif: false },
  champs: [
    {
      cle: 'type',
      nom: 'Type',
      type: 'choix',
      choix: [
        { valeur: 'bris-de-verre', nom: 'Bris de verre' },
        { valeur: 'mecanique', nom: 'Mécanique' },
      ],
    },
    { cle: 'actif', nom: 'Actif', type: 'oui-non' },
  ],
  dessiner: (o) => {
    const c = new Crayon().entree();
    if (o.type === 'bris-de-verre') {
      // Rond sur sa tige, posé sur une barre à deux butées.
      c.ligne(0, 0, 4, 0).ligne(0.8, -0.5, 0.8, 0.5).ligne(3.2, -0.5, 3.2, 0.5).sortie(4);
      rondTige(c, 2, 0, o.actif);
    } else {
      // Dans un bac (double trait en U).
      c.ligne(0, 0, 0.8, 0)
        .poly([
          [0.8, -0.8],
          [0.8, 1],
          [3.7, 1],
          [3.7, -0.8],
        ])
        .poly([
          [1.2, -0.8],
          [1.2, 0.6],
          [3.3, 0.6],
          [3.3, -0.8],
        ])
        .ligne(0.8, -0.8, 1.2, -0.8)
        .ligne(3.3, -0.8, 3.7, -0.8)
        .sortie(3.7);
      rondTige(c, 2.25, 0.6, o.actif);
    }
    return c.dessin();
  },
  variantes: [
    { id: 'detecteur-bris-de-verre', nom: 'Détecteur de bris de verre', options: { type: 'bris-de-verre' } },
    { id: 'detecteur-vibrations-mecanique', nom: 'Détecteur de vibrations mécanique', options: { type: 'mecanique' } },
    { id: 'detecteur-vibrations-actif', nom: 'Détecteur de vibrations actif', options: { type: 'mecanique', actif: true } },
  ],
});

// ----- Détecteur de mouvement d'intrusion (alarme) -----

/** Zone couverte : petit cône seul, faisceau étroit, large (coin d'une pièce), tout autour (plafond), barrière. */
export type ZoneIntrusion = 'general' | 'peu-divergent' | 'divergent' | 'autour' | 'barriere';
export type TechnologieIntrusion = 'ir' | 'radar' | 'ir-radar' | 'ultrasons';

/** Cône du détecteur, pointe en (x, 0), ouvert vers la droite (sens 1) ou la gauche (sens -1). */
function cone(c: Crayon, x: number, sens: 1 | -1, plein: boolean): number {
  const l = 2.2 * sens;
  c.chemin([['M', x, 0], ['L', x + l, -1.2], ['Q', x + 2.8 * sens, 0, x + l, 1.2], ['Z']], { plein });
  return x + 2.5 * sens;
}

/** Petite flèche pleine qui pointe vers (cx, cy), posée à distance r dans la direction a (degrés). */
function flecheVers(c: Crayon, cx: number, cy: number, r: number, a: number): void {
  const rad = (a * Math.PI) / 180;
  const p = (d: number, cote: number): [number, number] => [
    cx + Math.cos(rad) * d - Math.sin(rad) * cote,
    cy + Math.sin(rad) * d + Math.cos(rad) * cote,
  ];
  c.poly([p(r, 0), p(r + 0.55, -0.28), p(r + 0.55, 0.28)], { ferme: true, plein: true });
}

export const detecteurIntrusion = definir<{ zone: ZoneIntrusion; technologie: TechnologieIntrusion }>({
  id: 'detecteur-intrusion',
  nom: 'Détecteur de mouvement (alarme)',
  famille: 'alarme',
  origine: 'propre',
  description:
    'Petit cône : vide en infrarouge, plein avec des ondes en radar, grandes ondes en ultrasons ; petites flèches : zone couverte.',
  optionsParDefaut: { zone: 'divergent', technologie: 'ir' },
  champs: [
    {
      cle: 'zone',
      nom: 'Zone couverte',
      type: 'choix',
      choix: [
        { valeur: 'divergent', nom: 'Large (coin de la pièce)' },
        { valeur: 'peu-divergent', nom: 'Étroite (couloir)' },
        { valeur: 'autour', nom: 'Tout autour (plafond)' },
        { valeur: 'general', nom: 'Non précisée' },
        { valeur: 'barriere', nom: 'Barrière (émetteur et récepteur)' },
      ],
    },
    {
      cle: 'technologie',
      nom: 'Technologie',
      type: 'choix',
      choix: [
        { valeur: 'ir', nom: 'Infrarouge' },
        { valeur: 'ir-radar', nom: 'Infrarouge et radar' },
        { valeur: 'radar', nom: 'Radar' },
        { valeur: 'ultrasons', nom: 'Ultrasons' },
      ],
    },
  ],
  dessiner: (o) => {
    const c = new Crayon().entree();
    const radar = o.technologie === 'radar' || o.technologie === 'ir-radar';
    const ir = o.technologie === 'ir' || o.technologie === 'ir-radar';
    if (o.zone === 'autour') {
      // Au plafond : un rond, flèches tout autour.
      c.ligne(0, 0, 1, 0).cercle(2.2, 0, 1.2, { plein: radar });
      for (let a = 0; a < 360; a += 45) if (a !== 180) flecheVers(c, 2.2, 0, 1.45, a);
      return c.sortie(3.4).dessin();
    }
    if (o.zone === 'barriere') {
      // Émetteur et récepteur face à face, le faisceau entre les deux.
      c.ligne(0, 0, 0.8, 0);
      const a = cone(c, 0.8, 1, radar);
      c.ligne(a, 0, 5.7, 0, { tirets: true });
      cone(c, 8.2, -1, radar);
      return c.sortie(8.2).dessin();
    }
    c.ligne(0, 0, 0.8, 0);
    cone(c, 0.8, 1, radar);
    // Rayons comptés depuis la pointe du cône (le bord du cône est à 2,6).
    let rayon = 2.6;
    if (ir && o.zone !== 'general') {
      const angles = o.zone === 'peu-divergent' ? [0] : [-40, 0, 40];
      for (const a of angles) flecheVers(c, 0.8, 0, 3.1, a);
      rayon = 3.7;
    }
    if (radar) {
      for (const r of [rayon + 0.4, rayon + 0.9, rayon + 1.4]) c.arc(0.8, 0, r, -32, 32);
      rayon += 1.4;
    }
    if (o.technologie === 'ultrasons') {
      for (const r of [rayon + 0.5, rayon + 1.4]) c.arc(0.8, 0, r, -45, 45);
      rayon += 1.4;
    }
    const fin = 0.8 + rayon;
    return c.sortie(fin).dessin();
  },
  variantes: [
    { id: 'detecteur-intrusion', nom: 'Détecteur de mouvement infrarouge (alarme)', options: { zone: 'divergent', technologie: 'ir' } },
    {
      id: 'detecteur-intrusion-etroit',
      nom: 'Détecteur de mouvement pour couloir (alarme)',
      options: { zone: 'peu-divergent', technologie: 'ir' },
    },
    {
      id: 'detecteur-intrusion-plafond',
      nom: 'Détecteur de mouvement au plafond, tout autour (alarme)',
      options: { zone: 'autour', technologie: 'ir' },
    },
    { id: 'detecteur-intrusion-double', nom: 'Détecteur infrarouge et radar (alarme)', options: { technologie: 'ir-radar' } },
    { id: 'detecteur-intrusion-radar', nom: 'Détecteur radar (alarme)', options: { technologie: 'radar' } },
    { id: 'detecteur-intrusion-ultrasons', nom: 'Détecteur à ultrasons (alarme)', options: { technologie: 'ultrasons' } },
    { id: 'detecteur-intrusion-barriere', nom: 'Barrière infrarouge (alarme)', options: { zone: 'barriere' } },
  ],
});

// ----- Caméra -----

export interface OptionsCamera {
  type: 'indetermine' | 'exterieur' | 'dome';
  pivotante: boolean;
  detection: boolean;
  discrete: boolean;
}

export const camera = definir<OptionsCamera>({
  id: 'camera',
  nom: 'Caméra',
  famille: 'alarme',
  origine: 'propre',
  elementTrik: 'Camera',
  optionsParDefaut: { type: 'indetermine', pivotante: false, detection: false, discrete: false },
  champs: [
    {
      cle: 'type',
      nom: 'Type',
      type: 'choix',
      choix: [
        { valeur: 'indetermine', nom: 'Non précisé' },
        { valeur: 'exterieur', nom: 'Extérieure' },
        { valeur: 'dome', nom: 'Dôme' },
      ],
    },
    { cle: 'pivotante', nom: 'Pivotante', type: 'oui-non' },
    { cle: 'detection', nom: 'Détection de mouvement', type: 'oui-non' },
    { cle: 'discrete', nom: 'Discrète', type: 'oui-non' },
  ],
  dessiner: (o) => {
    const c = new Crayon();
    /** Boîtier (bord droit en biais) et petit objectif, à partir de x, haut de h. */
    const boitier = (x: number, y: number, l: number, h: number) => {
      c.poly(
        [
          [x, y - h / 2],
          [x + l, y - h / 2],
          [x + l - 0.4, y + h / 2],
          [x, y + h / 2],
        ],
        { ferme: true },
      ).rect(x + l - 0.15, y - 0.3, 0.5, 0.6);
      if (o.discrete) c.ligne(x, y - h / 2, x + l - 0.2, y + h / 2).ligne(x, y + h / 2, x + l - 0.2, y - h / 2);
      if (o.detection) c.fleche(x + l * 0.7, y, x + l * 0.25, y, 0.45);
      return x + l + 0.35;
    };
    let fin: number;
    if (o.type === 'dome') {
      // Dôme : demi-sphère sous un plafond, la caméra dedans.
      c.ligne(0, 0, 1, 0).ligne(0.8, -1, 6, -1).arc(3.4, -1, 2.6, 0, 180);
      boitier(1.9, -0.2, 2.6, 1.1);
      fin = 6;
    } else if (o.type === 'exterieur') {
      // Extérieure : dans son caisson.
      c.ligne(0, 0, 0.5, 0).poly(
        [
          [0.5, -1.5],
          [5.9, -1.5],
          [5.4, 1.5],
          [0.5, 1.5],
        ],
        { ferme: true },
      );
      boitier(0.9, 0, 3.8, 1.8);
      fin = 5.9;
    } else {
      c.ligne(0, 0, 0.8, 0);
      fin = boitier(0.8, 0, 3.8, 1.6);
    }
    if (o.pivotante) {
      // Petite double flèche courbe : elle tourne.
      c.arc(fin - 0.2, 0, 1.1, -45, 45);
      const a = pointArc(fin - 0.2, 0, 1.1, -45);
      const b = pointArc(fin - 0.2, 0, 1.1, 45);
      c.fleche(a[0] - 0.35, a[1] - 0.35, a[0], a[1], 0.45).fleche(b[0] - 0.35, b[1] + 0.35, b[0], b[1], 0.45);
    }
    return c.entree().sortie(fin).dessin();
  },
  variantes: [
    { id: 'camera', nom: 'Caméra', options: {} },
    { id: 'camera-exterieur', nom: 'Caméra extérieure', options: { type: 'exterieur' } },
    { id: 'camera-dome', nom: 'Caméra dôme', options: { type: 'dome' } },
    {
      id: 'camera-pivotante-detection',
      nom: 'Caméra pivotante avec détection de mouvement',
      options: { pivotante: true, detection: true },
    },
    { id: 'camera-discrete', nom: 'Caméra discrète', options: { discrete: true } },
  ],
});

// ----- Centrales (plan de position seulement) -----

/**
 * Système d'une centrale : alarme (intrusion), incendie, réseau informatique (RJ45), ou enregistreur
 * vidéo (16/12/2026 : posé ailleurs que la centrale RJ45, les caméras y vont, un UTP le relie à elle).
 */
export type SystemeCentrale = 'alarme' | 'incendie' | 'reseau' | 'video';
/** Câbles entre deux centrales d'un même système (question posée à la pose de la deuxième). */
export type LiaisonCentrale = '' | 'aucune' | 'alarme' | 'utp' | 'alarme-utp';

/**
 * Centrale d'alarme, centrale incendie, centrale RJ45 : posées sur le plan seulement, jamais sur le
 * schéma unifilaire (décision de l'auteur du 16/12/2026). Leurs câbles sont mesurés depuis elles.
 * Absentes du tableau 2.23 : dessins propres, définis dans la légende (RGIE Livre 1, 3.1.2.1).
 * Alarme et incendie : un petit rectangle avec le nom, comme un coffret. RJ45 : le socle de prise
 * de communication du tableau 2.23 entouré d'un rond, suivi de « Centrale RJ45 ».
 */
export const centrale = definir<{ systeme: SystemeCentrale }>({
  id: 'centrale',
  nom: 'Centrale (alarme, incendie, RJ45)',
  famille: 'alarme',
  origine: 'propre',
  description:
    'Centrale d’alarme ou d’incendie : rectangle avec son nom ; centrale RJ45 : socle de prise de communication du tableau 2.23 dans un rond. Absentes du tableau 2.23 du RGIE, définies dans la légende (RGIE 3.1.2.1).',
  optionsParDefaut: { systeme: 'alarme' },
  champs: [
    {
      cle: 'systeme',
      nom: 'Système',
      type: 'choix',
      choix: [
        { valeur: 'alarme', nom: 'Alarme' },
        { valeur: 'incendie', nom: 'Incendie' },
        { valeur: 'reseau', nom: 'Réseau informatique (RJ45)' },
        { valeur: 'video', nom: 'Enregistreur vidéo' },
      ],
    },
  ],
  dessiner: (o) => {
    const c = new Crayon();
    if (o.systeme === 'reseau') {
      // Socle de prise de communication (tableau 2.23), centré dans un rond.
      const r = 1.7;
      c.cercle(3.2, 0, 3.2)
        .poly([
          [4.4, -r],
          [3.2, -r],
          [3.2, r],
          [4.4, r],
        ])
        .ligne(1, 0, 3.2, 0)
        .texte(7.2, 0, t('Centrale RJ45'), { ancre: 'debut', taille: TAILLE_PETIT });
      return c.entree(0, 0).dessin();
    }
    const nom = o.systeme === 'incendie' ? t('Centrale incendie') : o.systeme === 'video' ? t('Enregistreur vidéo') : t('Centrale alarme');
    // Rectangle à la mesure du nom (plus long en néerlandais et en allemand).
    const taille = TAILLE_TEXTE * 0.8;
    const l = Math.max(10, largeurEm(nom, true) * taille + 2);
    const h = 3.4;
    c.rect(0, -h / 2, l, h).texte(l / 2, 0, nom, { gras: true, taille });
    return c.entree(0, 0).dessin();
  },
  variantes: [
    { id: 'centrale-alarme', nom: 'Centrale d’alarme', options: { systeme: 'alarme' } },
    { id: 'centrale-incendie', nom: 'Centrale incendie', options: { systeme: 'incendie' } },
    { id: 'centrale-rj45', nom: 'Centrale RJ45', options: { systeme: 'reseau' } },
    { id: 'enregistreur-video', nom: 'Enregistreur vidéo', options: { systeme: 'video' } },
  ],
});

/**
 * Codeur (clavier de commande d'une alarme), plan seulement (demande du 16/12/2026). Aucun symbole
 * dans le RGIE (ni dans le tableau 2.23, ni dans le texte) : dessin propre, défini dans la légende
 * (RGIE 3.1.2.1) : un boîtier quadrillé comme un clavier, trois colonnes et quatre rangées de touches (dans
 * l'esprit de la « serrure à code » de Trikker, sans la recopier ; sa demande du 17/12/2026 : les neuf
 * points « ça ne ressemble à rien »). Son câble alarme va à la centrale, comme un détecteur.
 */
export const codeur = definir({
  id: 'codeur',
  nom: 'Codeur (clavier d’alarme)',
  famille: 'alarme',
  origine: 'propre',
  description: 'Clavier de commande d’une alarme : boîtier quadrillé de touches. Absent du RGIE, défini dans la légende (RGIE 3.1.2.1).',
  optionsParDefaut: {},
  champs: [],
  dessiner: () => {
    const c = new Crayon();
    c.rect(0, -2.8, 4.2, 5.6);
    for (const x of [1.4, 2.8]) c.ligne(x, -2.8, x, 2.8);
    for (const y of [-1.4, 0, 1.4]) c.ligne(0, y, 4.2, y);
    return c.entree(0, 0).dessin();
  },
  variantes: [{ id: 'codeur', nom: 'Codeur (clavier d’alarme)', options: {} }],
});

export const alarme = [detecteurIncendie, detecteurIntrusion, contactSecurite, detecteurVibrations, camera, centrale, codeur];
