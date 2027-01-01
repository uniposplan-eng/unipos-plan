// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// 0V d'une source 24 V relié à la terre (sa décision du 30/12/2026 : une case, jamais d'office) : un seul fil vert-jaune
// en plus, le reste du 0V garde sa couleur, et la commande marche comme avant.

import { describe, expect, it } from 'vitest';
import type { ElementLibre, FeuilleLibre, PointLibre } from '../src/modele/types';
import { borniersDe } from '../src/multi/borniers';
import { controler } from '../src/multi/controles';
import { feuillesDuMontage, MONTAGES } from '../src/multi/montages';
import { bornesDe, conducteurDuFil, reseauDe } from '../src/multi/reseau';
import { surFil } from '../src/multi/grille';
import { banc } from './multi-banc';

const montage = (cle: string, alaTerre: boolean, avant: FeuilleLibre[] = []) => [
  ...avant,
  ...feuillesDuMontage(
    { feuilles: avant },
    MONTAGES.find((m) => m.cle === cle)!,
    'direct',
    alaTerre,
  ),
];
let n = 0;
const e = (type: string, x: number, y: number, plus: Partial<ElementLibre> = {}): ElementLibre => ({ id: `e${n++}`, type, x, y, ...plus });
const fil = (...points: PointLibre[]) => ({ id: `w${n++}`, points });
const feuille = (elements: ElementLibre[], fils: ReturnType<typeof fil>[]): FeuilleLibre => ({
  id: `f${n++}`,
  titre: '',
  elements,
  fils,
  notes: [],
});
const verts = (f: FeuilleLibre[]) => {
  const r = reseauDe(f);
  return f.map((x) => x.fils.filter((w) => conducteurDuFil(r, w) === 'PE'));
};

describe('0V relié à la terre', () => {
  it('deux montages le proposent, et jamais d’office', () => {
    expect(MONTAGES.filter((m) => m.aideALaTerre).map((m) => m.cle)).toEqual(['alimentation', 'commande-24v']);
    for (const cle of ['alimentation', 'commande-24v'])
      expect(
        feuillesDuMontage(
          { feuilles: [] },
          MONTAGES.find((m) => m.cle === cle)!,
        )[0]!.elements.some((x) => x.type === 'terre'),
      ).toBe(false);
  });

  it.each(['alimentation', 'commande-24v'])('%s : un seul fil vert-jaune en plus, celui qui descend à la terre', (cle) => {
    const [sans, avec] = [montage(cle, false), montage(cle, true)];
    const [s, a] = [verts(sans)[0]!, verts(avec)[0]!];
    expect(a).toHaveLength(s.length + 1);
    const terre = bornesDe(avec[0]!.elements.find((x) => x.type === 'terre')!)[0]!;
    expect(a.filter((w) => surFil(terre.point, w.points))).toHaveLength(1);
    expect(reseauDe(avec).courts.size).toBe(0);
    const fautes = (f: FeuilleLibre[]) => controler({ feuilles: f }, (x) => x.repere ?? x.type).map((x) => x.texte);
    expect(fautes(avec)).toEqual(fautes(sans));
  });

  it('sur les autres feuilles, le 0V reste un 0V et la terre reste la terre', () => {
    const suite = feuille(
      [
        e('renvoi', 4, 30, { p: { nom: '0V' }, miroir: true }),
        e('bobine', 10, 20, { repere: 'KM9' }),
        e('potentiel', 4, 6, { p: { nom: 'PE' } }),
        e('prise', 40, 12, { p: { genre: '2P+T' } }),
      ],
      [],
    );
    const bas = bornesDe(suite.elements[1]!).at(-1)!.point;
    const pe = bornesDe(suite.elements[3]!).find((b) => b.nom === 'PE')!.point;
    const [zero, terre] = [fil([4, 30], [bas[0], 30], bas), fil([4, 6], [pe[0], 6], pe)];
    const f = { ...suite, fils: [zero, terre] };
    const r = reseauDe([...montage('alimentation', true), f]);
    expect(conducteurDuFil(r, zero)).toBeUndefined();
    expect(conducteurDuFil(r, terre)).toBe('PE');
  });

  it('liaison sur la barre de terre au lieu du symbole : la barre et la liaison sont vertes, pas le 0V', () => {
    const [zero, barre, liaison] = [fil([10, 30], [40, 30]), fil([10, 50], [40, 50]), fil([20, 30], [20, 50])];
    const f = feuille([e('potentiel', 10, 30, { p: { nom: '0V' } }), e('potentiel', 10, 50, { p: { nom: 'PE' } })], [zero, barre, liaison]);
    expect(verts([f])[0]).toEqual([barre, liaison]);
    // Un seul fil, directement de l'un à l'autre : c'est la liaison.
    const seul = fil([10, 30], [10, 50]);
    expect(verts([feuille(f.elements, [seul])])[0]).toEqual([seul]);
  });

  it('au bornier, une borne du 0V n’est pas écrite « PE », une borne de terre si', () => {
    const [b0, bt] = [e('borne', 20, 30, { p: { numero: '1' } }), e('borne', 30, 30, { p: { numero: '2', terre: true } })];
    const f = feuille(
      [e('potentiel', 10, 20, { p: { nom: '0V' } }), e('potentiel', 10, 24, { p: { nom: 'PE' } }), b0, bt],
      [fil([10, 20], [20, 20], [20, 30]), fil([10, 24], [30, 24], [30, 30])],
    );
    const bornes = borniersDe({ feuilles: [...montage('alimentation', true), f] }).flatMap((x) => x.bornes);
    expect(bornes.map((x) => [x.numero, x.de, x.fil])).toEqual([
      ['1', '0V', ''],
      ['2', 'PE', 'PE'],
    ]);
  });

  it('la commande en 24 V marche pareil, et F2 la coupe toujours', () => {
    const b = banc(montage('commande-24v', true));
    b.appuyer('S2');
    expect(b.fait('M1')).not.toBe('');
    expect(b.vue().courts).toBe(false);
    b.basculer('F2');
    expect(b.fait('M1')).toBe('');
  });

  it('un +24V qui touche la terre : court-circuit seulement si le 0V y est relié', () => {
    const essai = (alaTerre: boolean) => {
      const [f] = montage('alimentation', alaTerre);
      const plus = f!.elements.find((x) => x.type === 'renvoi' && x.p?.nom === '+24V')!;
      const g = {
        ...f!,
        elements: [...f!.elements, e('terre', plus.x + 6, plus.y + 6)],
        fils: [...f!.fils, fil([plus.x, plus.y], [plus.x, plus.y + 2], [plus.x + 6, plus.y + 2], [plus.x + 6, plus.y + 6])],
      };
      return banc([g]).vue().courts;
    };
    expect(essai(false)).toBe(false);
    expect(essai(true)).toBe(true);
  });
});
