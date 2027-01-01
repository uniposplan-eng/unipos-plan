// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Un appareil lâché sur un fil, ou juste à côté, se met dedans : le fil est coupé, ses deux bornes sont reliées.

import { describe, expect, it } from 'vitest';
import type { ElementLibre, FeuilleLibre } from '../src/modele/types';
import { boiteDe } from '../src/multi/catalogue';
import { placerPartout } from '../src/multi/placer';
import { bornesDe, boutsLibres, cleBorne, reseauDe } from '../src/multi/reseau';

const fil = (id: string, ...points: [number, number][]) => ({ id, points });
const pot = (id: string, nom: string, x: number, y: number): ElementLibre => ({ id, type: 'potentiel', x, y, p: { nom } });
/** L1 qui descend de y 10 à y 60 vers N, en x 40. */
const base: FeuilleLibre = {
  id: 'f',
  titre: '',
  elements: [pot('l', 'L1', 40, 10), pot('n', 'N', 40, 60)],
  fils: [fil('w', [40, 10], [40, 60])],
  notes: [],
};
const lacher = (f: FeuilleLibre, type: string, x: number, y: number, p?: ElementLibre['p'], relier = true) =>
  placerPartout({ feuilles: [f] }, f, { id: 'neuf', type, x: 0, y: 0, ...(p ? { p } : {}) }, x, y, { relier, large: false });

describe('appareil lâché sur un fil', () => {
  for (const type of ['poussoir-f', 'poussoir-o', 'contact-f', 'arret-urgence', 'flotteur-f', 'bobine', 'interrupteur', 'voyant'])
    for (const relier of [true, false])
      it.each([-4, -2, 0, 2, 4])(`${type}, à %i mm du fil (relier seul : ${relier})`, (ecart) => {
        const { feuille: g, element: e } = lacher(base, type, 100 + ecart, 85, undefined, relier);
        expect(e.x).toBe(40);
        expect(boutsLibres(g).bornes).toEqual([]);
        const r = reseauDe([g]);
        const [a, b] = bornesDe(e).map((q) => r.potentiels.get(cleBorne(e, q.rang)));
        // Le fil ne passe plus derrière : ses deux côtés sont séparés.
        expect(a).not.toBe(b);
        expect(r.conducteurs.get(a!)).toBe('L1');
        expect(r.conducteurs.get(b!)).toBe('N');
      });

  it('contacteur sur trois fils : chaque pôle sur le sien', () => {
    const f: FeuilleLibre = {
      ...base,
      elements: ['L1', 'L2', 'L3'].map((n, i) => pot(n, n, 40 + 2 * i, 10)),
      fils: [0, 1, 2].map((i) => fil(`w${i}`, [40 + 2 * i, 10], [40 + 2 * i, 60])),
    };
    const { feuille: g, element: e } = lacher(f, 'contacteur-poles', 103, 80);
    expect(e.x).toBe(40);
    expect(boutsLibres(g).bornes).toEqual([]);
    expect(g.fils).toHaveLength(6);
  });

  it('loin du fil, ou sur un appareil déjà dedans : pas dans le fil', () => {
    expect(lacher(base, 'poussoir-f', 125, 85).element.x).not.toBe(40);
    const un = lacher(base, 'poussoir-f', 100, 85).feuille;
    const b = boiteDe(un.elements.at(-1)!);
    const deux = lacher(un, 'poussoir-o', b.x + b.l / 2, b.y + b.h / 2);
    expect(un.fils.length === deux.feuille.fils.length || deux.element.x !== 40 || deux.element.y !== un.elements.at(-1)!.y).toBe(true);
  });
});
