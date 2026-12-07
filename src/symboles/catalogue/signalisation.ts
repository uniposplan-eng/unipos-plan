// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Sonnerie, parlophone, horloges, gâche et serrures.
// Tableau 2.23 E et G pour la sonnerie, le vibreur, la trompe, la sirène, les horloges,
// la gâche et la serrure ; les autres dessins sont propres ou de la norme IEC 60617.

import { Crayon } from '../crayon';
import { definir, boitierAppareil, petiteBatterie } from './commun';

export const sourceSonore = definir<{ type: 'sonnette' | 'vibreur' | 'trompe' | 'sirene'; autonome: boolean }>({
  id: 'source-sonore',
  nom: 'Sonnerie, vibreur, trompe, sirène',
  famille: 'signalisation',
  origine: 'rgie',
  origineSelon: (o) => (o.autonome ? 'propre' : 'rgie'),
  elementTrik: 'Geluidsbron',
  optionsParDefaut: { type: 'sonnette', autonome: false },
  champs: [
    {
      cle: 'type',
      nom: 'Type',
      type: 'choix',
      choix: [
        { valeur: 'sonnette', nom: 'Sonnerie' },
        { valeur: 'vibreur', nom: 'Vibreur' },
        { valeur: 'trompe', nom: 'Trompe' },
        { valeur: 'sirene', nom: 'Sirène' },
      ],
    },
    { cle: 'autonome', nom: 'Autonome (avec batterie)', type: 'oui-non' },
  ],
  dessiner: (o) => {
    const c = new Crayon();
    let fin: number;
    switch (o.type) {
      case 'sonnette':
        c.ligne(0, 0, 3, 0).ligne(3, -2, 3, 2).arc(3, 0, 2, -90, 90);
        fin = 5;
        break;
      case 'vibreur':
        c.ligne(0, 0, 3, 0).arc(5, 0, 2, 90, 270).ligne(5, -2, 5, 2);
        fin = 5;
        break;
      case 'trompe':
        c.ligne(0, 0, 2, 0).rect(2, -1.6, 3.2, 3.2);
        c.poly(
          [
            [5.2, 0],
            [7.6, -1.2],
            [7.6, 1.2],
          ],
          { ferme: true },
        );
        fin = 7.6;
        break;
      case 'sirene':
        c.ligne(0, 0, 3, 0).poly(
          [
            [3, -2],
            [3, 2],
            [6.4, 0],
          ],
          { ferme: true },
        );
        fin = 6.4;
        break;
    }
    if (o.autonome) petiteBatterie(c, 0.8, 1.8);
    return c.entree().sortie(fin).dessin();
  },
  variantes: [
    { id: 'sonnerie', nom: 'Sonnerie', options: {} },
    { id: 'vibreur', nom: 'Vibreur, trembleur', options: { type: 'vibreur' } },
    { id: 'trompe', nom: 'Trompe, corne', options: { type: 'trompe' } },
    { id: 'sirene', nom: 'Sirène', options: { type: 'sirene' } },
    { id: 'sirene-autonome', nom: 'Sirène autonome (avec batterie)', options: { type: 'sirene', autonome: true } },
  ],
});

export const horloge = definir<{ mere: boolean }>({
  id: 'horloge',
  nom: 'Horloge',
  famille: 'signalisation',
  origine: 'rgie',
  optionsParDefaut: { mere: false },
  champs: [{ cle: 'mere', nom: 'Horloge mère', type: 'oui-non' }],
  dessiner: (o) => {
    const c = new Crayon();
    if (o.mere) c.cercle(2.9, 0, 2.9).horloge(2.9, 0, 2.1);
    else c.horloge(2.6, 0, 2.6);
    return c
      .entree()
      .sortie(o.mere ? 5.8 : 5.2)
      .dessin();
  },
  variantes: [
    { id: 'horloge', nom: 'Horloge', options: {} },
    { id: 'horloge-mere', nom: 'Horloge mère', options: { mere: true } },
  ],
});

export const gache = definir<object>({
  id: 'gache',
  nom: 'Gâche électrique',
  famille: 'signalisation',
  origine: 'rgie',
  elementTrik: 'Deurslot',
  description: 'Ouverture et fermeture de porte. Le tableau 2.23 amène le fil par le haut ; ici, par la gauche.',
  optionsParDefaut: {},
  champs: [],
  dessiner: () => {
    const c = new Crayon().ligne(0, 0, 2, 0).rect(2, -1.8, 7, 3.6);
    // Bobine : quatre boucles entre deux traits.
    c.ligne(2, 0.5, 3.3, 0.5);
    for (let i = 0; i < 4; i++) c.arc(3.8 + i, 0.5, 0.5, 180, 360);
    c.ligne(7.3, 0.5, 9, 0.5);
    c.poly([
      [9, -1.8],
      [11.4, 1.8],
      [9, 1.8],
    ]);
    return c.entree().sortie(11.4, 1.8).dessin();
  },
  variantes: [{ id: 'gache', nom: 'Gâche électrique (ouverture et fermeture de porte)', options: {} }],
});

export const serrure = definir<{ type: 'cle' | 'code' | 'temps' }>({
  id: 'serrure',
  nom: 'Serrure, contrôleur de ronde',
  famille: 'signalisation',
  origine: 'rgie',
  origineSelon: (o) => (o.type === 'temps' ? 'propre' : 'rgie'),
  elementTrik: 'Slot',
  description: 'Contrôleur de ronde ou dispositif de verrouillage électrique par serrure (tableau 2.23 E).',
  optionsParDefaut: { type: 'cle' },
  champs: [
    {
      cle: 'type',
      nom: 'Type',
      type: 'choix',
      choix: [
        { valeur: 'cle', nom: 'Serrure à clé (contrôleur de ronde)' },
        { valeur: 'code', nom: 'Serrure à code' },
        { valeur: 'temps', nom: 'Serrure de temps' },
      ],
    },
  ],
  dessiner: (o) => {
    const c = new Crayon();
    const l = o.type === 'temps' ? 6.6 : 4.4;
    c.rect(0, -2.6, l, 5.2);
    const trou = (x: number, e = 1) => {
      c.cercle(x, -0.7 * e, 0.75 * e, { plein: true });
      c.poly(
        [
          [x - 0.35 * e, -0.3 * e],
          [x + 0.35 * e, -0.3 * e],
          [x + 0.75 * e, 1.8 * e],
          [x - 0.75 * e, 1.8 * e],
        ],
        { ferme: true, plein: true },
      );
    };
    // Symbole du RGIE (tableau 2.23 E) ; serrure de temps : avec l'horloge du RGIE (tableau 2.23 G).
    trou(2.2);
    if (o.type === 'temps') c.horloge(4.9, 0, 1.15);
    return c.entree().sortie(l).dessin();
  },
  variantes: [
    { id: 'serrure-cle', nom: 'Contrôleur de ronde, serrure à clé', options: {} },
    { id: 'serrure-code', nom: 'Serrure à code', options: { type: 'code' } },
    { id: 'serrure-temps', nom: 'Serrure de temps', options: { type: 'temps' } },
  ],
});

export const parlophone = definir<{ type: 'interphone' | 'moniteur' | 'numeroteur' }>({
  id: 'parlophone',
  nom: 'Parlophone, moniteur, numéroteur',
  famille: 'signalisation',
  origine: 'propre',
  elementTrik: 'Intercom',
  optionsParDefaut: { type: 'interphone' },
  champs: [
    {
      cle: 'type',
      nom: 'Type',
      type: 'choix',
      choix: [
        { valeur: 'interphone', nom: 'Parlophone' },
        { valeur: 'moniteur', nom: 'Moniteur' },
        { valeur: 'numeroteur', nom: 'Numéroteur téléphonique' },
      ],
    },
  ],
  dessiner: (o) => {
    const c = new Crayon();
    const { x, cx } = boitierAppareil(c);
    switch (o.type) {
      case 'interphone':
        for (const y of [-1.5, -0.8, -0.1]) c.ligne(cx - 1.3, y, cx + 1.3, y);
        c.cercle(cx, 1.3, 0.55);
        break;
      case 'moniteur':
        c.rect(x + 0.8, -1.9, 3.4, 2.5, { arrondi: 0.3 })
          .ligne(cx - 0.8, 1.3, cx + 0.8, 1.3)
          .cercle(cx, 1.3, 0.15, { plein: true });
        break;
      case 'numeroteur':
        c.cercle(cx, 0, 1.7).cercle(cx, 0, 0.45);
        for (let i = 0; i < 8; i++) {
          const a = (i * 45 * Math.PI) / 180;
          c.cercle(cx + Math.cos(a) * 1.1, Math.sin(a) * 1.1, 0.17, { plein: true });
        }
        break;
    }
    return c.dessin();
  },
  variantes: [
    { id: 'interphone', nom: 'Parlophone (poste)', options: {} },
    { id: 'moniteur', nom: 'Moniteur (vidéophone)', options: { type: 'moniteur' } },
    { id: 'numeroteur', nom: 'Numéroteur téléphonique', options: { type: 'numeroteur' } },
  ],
});

export const hautParleur = definir<object>({
  id: 'haut-parleur',
  nom: 'Haut-parleur',
  famille: 'signalisation',
  origine: 'iec',
  elementTrik: 'Luidspreker',
  optionsParDefaut: {},
  champs: [],
  dessiner: () =>
    new Crayon()
      .ligne(0, 0, 1.6, 0)
      .rect(1.6, -1, 1.6, 2)
      .poly(
        [
          [3.2, -1],
          [5.4, -2.6],
          [5.4, 2.6],
          [3.2, 1],
        ],
        { ferme: true },
      )
      .entree()
      .sortie(5.4)
      .dessin(),
  variantes: [{ id: 'haut-parleur', nom: 'Haut-parleur', options: {} }],
});

export const microphone = definir<object>({
  id: 'microphone',
  nom: 'Microphone',
  famille: 'signalisation',
  origine: 'iec',
  elementTrik: 'Microfoon',
  optionsParDefaut: {},
  champs: [],
  dessiner: () => new Crayon().ligne(0, 0, 1.5, 0).ligne(1.5, -1.7, 1.5, 1.7).cercle(3.2, 0, 1.7).entree().sortie(4.9).dessin(),
  variantes: [{ id: 'microphone', nom: 'Microphone', options: {} }],
});

export const signalisation = [sourceSonore, horloge, gache, serrure, parlophone, hautParleur, microphone];
