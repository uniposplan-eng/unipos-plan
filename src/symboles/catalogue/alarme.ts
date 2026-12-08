// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Alarme et incendie : détecteurs, contacts de sécurité, caméras.
// Ces symboles sont absents du tableau 2.23 : ce sont des dessins propres, qui doivent
// figurer dans la légende (RGIE Livre 1, sous-section 3.1.2.1.a).
// Principe commun : un cadre carré et un petit dessin qui dit ce que l'appareil détecte.

import { Crayon } from '../crayon';
import { pointArc } from '../geometrie';
import { definir } from './commun';

const COTE = 5;

function cadre(c: Crayon): { cx: number } {
  c.rect(0, -COTE / 2, COTE, COTE)
    .entree()
    .sortie(COTE);
  return { cx: COTE / 2 };
}

function zigzag(c: Crayon, x0: number, x1: number, y: number, a: number, n = 6): void {
  const pts: [number, number][] = [];
  for (let i = 0; i <= n; i++) pts.push([x0 + ((x1 - x0) * i) / n, y + (i === 0 || i === n ? 0 : i % 2 ? -a : a)]);
  c.poly(pts);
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
        c.flamme(cx, 0, 3.2);
        break;
      case 'fumee':
        c.cercle(cx - 0.9, 0.7, 0.65)
          .cercle(cx + 0.6, 0.6, 0.75)
          .cercle(cx - 0.1, -0.7, 0.7);
        break;
      case 'flamme':
        c.flamme(cx - 0.6, 0, 3).ondes(cx + 1.3, 0, 1.6);
        break;
      case 'chaleur':
        c.rect(cx - 0.35, -1.9, 0.7, 2.4, { arrondi: 0.35 }).cercle(cx, 1.1, 0.7, { plein: true });
        break;
      case 'gaz':
        c.texte(cx, 0, 'G', { gras: true, taille: 2.8 });
        break;
      case 'rayon':
        c.fleche(cx, 0, cx + 1.8, 0, 0.6).fleche(cx, 0, cx - 1.8, 0, 0.6);
        break;
      case 'manuel':
        c.rect(cx - 1.2, -1.2, 2.4, 2.4).cercle(cx, 0, 0.45, { plein: true });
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
    const c = new Crayon().rect(0, -2, 6, 4).entree().sortie(6);
    switch (o.type) {
      case 'magnetique':
        c.arc(3, 0.1, 1.1, 180, 360).ligne(1.9, 0.1, 1.9, 1.2).ligne(4.1, 0.1, 4.1, 1.2);
        c.rect(1.6, 1.1, 0.6, 0.45, { plein: true }).rect(3.8, 1.1, 0.6, 0.45, { plein: true });
        break;
      case 'mecanique':
        c.ligne(1.2, 0.6, 2.4, 0.6).ligne(2.4, 0.6, 3.8, -0.6).ligne(3.6, 0.6, 4.8, 0.6);
        break;
      case 'sabotage':
        c.ligne(0.9, 0.6, 2, 0.6).ligne(2, 0.6, 3.2, -0.5).ligne(3, 0.6, 4, 0.6);
        c.texte(4.8, -0.6, 'S', { gras: true, taille: 1.7 });
        break;
      case 'vibrant':
        zigzag(c, 1.1, 4.9, 0, 0.8);
        break;
      case 'tapis':
        c.rect(1.1, -0.5, 3.8, 1).hachuresRect(1.1, -0.5, 3.8, 1, 0.45);
        break;
      case 'decrochage':
        c.ligne(3.3, -1.3, 3.3, 0.5).arc(2.6, 0.5, 0.7, 0, 180).ligne(1.9, 0.5, 1.9, 0.1);
        break;
    }
    return c.dessin();
  },
  variantes: [
    { id: 'contact-magnetique', nom: 'Contact magnétique', options: {} },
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
    const c = new Crayon();
    const { cx } = cadre(c);
    if (o.type === 'bris-de-verre') {
      c.poly([
        [0.5, -2.5],
        [1.6, -1],
        [1.1, -0.1],
        [2.6, 0.8],
        [2.2, 1.5],
        [3.4, 2.5],
      ]);
      c.poly([
        [2.6, 0.8],
        [3.9, 0.3],
        [5, 0.6],
      ]);
    } else {
      zigzag(c, cx - 1.8, cx + 1.8, 0, 0.9, 8);
    }
    if (o.actif) c.texte(COTE - 0.4, -1.5, 'A', { ancre: 'fin', gras: true, taille: 1.4 });
    return c.dessin();
  },
  variantes: [
    { id: 'detecteur-bris-de-verre', nom: 'Détecteur de bris de verre', options: {} },
    { id: 'detecteur-vibrations-mecanique', nom: 'Détecteur de vibrations mécanique', options: { type: 'mecanique' } },
    { id: 'detecteur-vibrations-actif', nom: 'Détecteur de vibrations actif', options: { type: 'mecanique', actif: true } },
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
    const trait = { tirets: o.discrete };
    let fin: number;
    if (o.type === 'dome') {
      c.ligne(0, 0, 6.6, 0).arc(3.6, 0, 2.6, 180, 360, trait).cercle(3.6, -1.1, 0.55, { plein: true });
      fin = 6.6;
    } else {
      c.ligne(0, 0, 0.8, 0).rect(0.8, -1.4, 4, 2.8, trait);
      c.poly(
        [
          [4.8, -0.8],
          [6.2, -1.5],
          [6.2, 1.5],
          [4.8, 0.8],
        ],
        { ferme: true, ...trait },
      );
      if (o.type === 'exterieur')
        c.poly([
          [0.4, -1.4],
          [0.4, -2.2],
          [6.8, -2.2],
        ]);
      fin = 6.2;
    }
    if (o.pivotante) {
      c.arc(3.3, 0.6, 2.4, 40, 140);
      const a = pointArc(3.3, 0.6, 2.4, 40);
      const b = pointArc(3.3, 0.6, 2.4, 140);
      c.fleche(a[0] + 0.5, a[1] - 0.45, a[0], a[1], 0.6).fleche(b[0] - 0.5, b[1] - 0.45, b[0], b[1], 0.6);
    }
    if (o.detection) c.ondes(fin + 1.3, 0, 1.8);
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

export const alarme = [detecteurIncendie, contactSecurite, detecteurVibrations, camera];
