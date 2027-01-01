// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : la liste de tous les symboles, dans l'ordre de la bibliothèque. Tous dessinés par nous.

import { langueCourante } from '../langues';
import type { ElementLibre } from '../modele/types';
import { BOUTONS, COMMANDES, CONTACTS, PROTECTIONS } from './catalogue-appareils';
import {
  APPAREILS,
  BORNES_PLUS,
  BOUTONS_PLUS,
  COMMANDES_PLUS,
  COMPOSANTS,
  CONTACTS_PLUS,
  INTERRUPTEURS,
  MESURES_PLUS,
  RECEPTEURS_PLUS,
  SOURCES,
} from './catalogue-complements';
import type { DessinLibre, Proprietes, SymboleLibre } from './catalogue-base';
import { INTERRUPTEURS_MODULES, MODULES, RECEPTEURS_MODULES, VERROUILLAGE } from './catalogue-modules';
import { ALIMENTATIONS, BORNES, ELECTRONIQUE, MESURES, RECEPTEURS } from './catalogue-recepteurs';
import { PAS, placer } from './grille';

export * from './catalogue-base';

export const SYMBOLES: readonly SymboleLibre[] = [
  // Ce par quoi on commence : l'arrivée.
  ...SOURCES.slice(0, 1),
  ...ALIMENTATIONS,
  ...SOURCES.slice(1),
  ...PROTECTIONS,
  ...CONTACTS,
  ...CONTACTS_PLUS,
  VERROUILLAGE,
  ...COMMANDES,
  ...COMMANDES_PLUS,
  ...BOUTONS,
  ...BOUTONS_PLUS,
  ...INTERRUPTEURS,
  ...INTERRUPTEURS_MODULES,
  ...MODULES,
  ...RECEPTEURS,
  ...RECEPTEURS_PLUS,
  ...RECEPTEURS_MODULES,
  ...APPAREILS,
  ...ELECTRONIQUE,
  ...COMPOSANTS,
  ...MESURES,
  ...MESURES_PLUS,
  ...BORNES,
  ...BORNES_PLUS,
];

const PAR_TYPE = new Map(SYMBOLES.map((s) => [s.type, s]));
export const symboleLibre = (type: string): SymboleLibre | undefined => PAR_TYPE.get(type);
export const proprietesDe = (e: ElementLibre): Proprietes => ({ ...symboleLibre(e.type)?.defauts, ...e.p });
let dessins = new WeakMap<ElementLibre, DessinLibre>();
let langueDessins = langueCourante();

/** Dessin d'un appareil ; gardé en mémoire, un appareil n'est jamais modifié sur place. */
export function dessinDe(e: ElementLibre): DessinLibre | undefined {
  if (langueDessins !== langueCourante()) {
    dessins = new WeakMap();
    langueDessins = langueCourante();
  }
  let d = dessins.get(e);
  if (!d) {
    d = symboleLibre(e.type)?.dessiner(proprietesDe(e));
    if (d) dessins.set(e, d);
  }
  return d;
}

/** Boîte d'un appareil sur la feuille (mm), une fois tourné. */
export function boiteDe(e: ElementLibre): { x: number; y: number; l: number; h: number } {
  const b = dessinDe(e)?.boite ?? { x: 0, y: 0, l: 0, h: 0 };
  const [p, q] = [placer(e, b.x, b.y, PAS), placer(e, b.x + b.l, b.y + b.h, PAS)];
  return { x: Math.min(p[0], q[0]), y: Math.min(p[1], q[1]), l: Math.abs(p[0] - q[0]), h: Math.abs(p[1] - q[1]) };
}
