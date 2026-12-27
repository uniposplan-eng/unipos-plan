// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : les fils en main d'un appareil, tirés jusqu'où on clique (23/12/2026).

import { describe, expect, it } from 'vitest';
import type { ElementLibre, FeuilleLibre } from '../src/modele/types';
import { boiteDe } from '../src/multi/catalogue';
import { segments } from '../src/multi/grille';
import { aRaccorder, enMain, filsLibres, raccorder } from '../src/multi/raccord';
import { bornesDe, cleBorne, reseauDe } from '../src/multi/reseau';

const el = (id: string, type: string, x: number, y: number, p: ElementLibre['p'] = {}): ElementLibre => ({ id, type, x, y, p, repere: id });
const feuille = (elements: ElementLibre[], fils: FeuilleLibre['fils'] = []): FeuilleLibre => ({
  id: 'f',
  titre: '',
  format: 'A3',
  elements,
  fils,
  notes: [],
});
const milieu = (f: FeuilleLibre, id: string): [number, number] => {
  const b = boiteDe(f.elements.find((e) => e.id === id)!);
  return [b.x + b.l / 2, b.y + b.h / 2];
};
const vers = (f: FeuilleLibre, id: string, cible: string) => raccorder(f, id, ...milieu(f, cible), 1);
/** Chaque borne d'un côté, et celle de l'autre appareil à laquelle elle est reliée. */
const relie = (f: FeuilleLibre, id: string, cote: string, avec: string) => {
  const r = reseauDe([f]);
  const de = (i: string) => bornesDe(f.elements.find((x) => x.id === i)!);
  const pot = (b: ReturnType<typeof de>[number]) => r.potentiels.get(cleBorne(b.element, b.rang));
  return de(id)
    .filter((b) => b.cote === cote)
    .map((b) => `${b.nom}-${de(avec).find((s) => pot(s) === pot(b))?.nom ?? ''}`)
    .join(' ');
};
const propre = (avant: FeuilleLibre, g: FeuilleLibre) => {
  expect(reseauDe([g]).courts.size).toBe(0);
  const boites = g.elements.map(boiteDe);
  for (const w of g.fils.filter((x) => !avant.fils.some((v) => v.id === x.id)))
    for (const [p, q] of segments(w.points)) {
      expect(p[0] === q[0] || p[1] === q[1]).toBe(true);
      for (const b of boites)
        expect(
          Math.min(p[0], q[0]) * 2.5 < b.x + b.l - 0.1 &&
            Math.max(p[0], q[0]) * 2.5 > b.x + 0.1 &&
            Math.min(p[1], q[1]) * 2.5 < b.y + b.h - 0.1 &&
            Math.max(p[1], q[1]) * 2.5 > b.y + 0.1,
        ).toBe(false);
    }
};
const TETRA = { poles: 4, neutre: true };
const MONO = { poles: 2, neutre: true };
const TRI = { entree: 'tri', terre: true };

describe('fils en main', () => {
  it('un disjoncteur tiré vers le compteur, où qu’il soit autour : L1 à L1, N à N, sans traverser un appareil', () => {
    let faits = 0;
    for (const [x, y] of [
      [40, 45],
      [10, 45],
      [90, 45],
      [70, 20],
      [8, 20],
      [60, 12],
      [40, 60],
      [20, 30],
      [100, 60],
    ] as const) {
      const f = feuille([
        el('P1', 'compteur-energie', 40, 20, { entree: 'tri' }),
        el('Q1', 'disjoncteur', x, y, TETRA),
        el('Q9', 'disjoncteur', 120, 40, TETRA),
      ]);
      const r = vers(f, 'Q1', 'P1');
      expect([x, y, r.vise && !!r.feuille]).toEqual([x, y, true]);
      if (!r.vise || !r.feuille) continue;
      // Plus haut que le compteur, c'est lui qui l'alimente : par le bas.
      const cotes = ['haut', 'bas'].map((c) => relie(r.feuille!, 'Q1', c, 'P1'));
      expect(cotes[0] === '1-L1 3-L2 5-L3 N-N' || cotes[1] === '2-L1 4-L2 6-L3 N-N').toBe(true);
      if (y > 25) expect(cotes[0]).toBe('1-L1 3-L2 5-L3 N-N');
      propre(f, r.feuille);
      faits++;
    }
    expect(faits).toBe(9);
  });

  it('un moteur tiré vers le relais thermique au-dessus, ou d’à côté', () => {
    for (const x of [30, 34, 50, 12]) {
      const f = feuille([el('F1', 'relais-thermique', 30, 20), el('M1', 'moteur-tri', x, 45)]);
      const r = vers(f, 'M1', 'F1');
      expect(r.vise && !!r.feuille).toBe(true);
      if (r.vise && r.feuille) {
        expect(relie(r.feuille, 'M1', 'haut', 'F1')).toMatch(/^U1?-2 V1?-4 W1?-6/);
        propre(f, r.feuille);
      }
    }
  });

  it('un disjoncteur posé au-dessus : ses fils du bas vont au moteur', () => {
    const f = feuille([el('Q1', 'disjoncteur', 20, 15, { poles: 3, neutre: false }), el('M1', 'moteur-tri', 45, 45)]);
    const r = vers(f, 'Q1', 'M1');
    expect(r.vise && !!r.feuille).toBe(true);
    if (r.vise && r.feuille) expect(relie(r.feuille, 'Q1', 'bas', 'M1')).toMatch(/^2-U1? 4-V1? 6-W1?$/);
  });

  it('cliqué sur une barre : chaque pôle à la sienne ; un mono prend la phase montrée', () => {
    const barres = ['L1', 'L2', 'L3', 'N', 'PE'].map((c, i) => ({
      id: c,
      points: [
        [8, 20 + 2 * i],
        [120, 20 + 2 * i],
      ] as [number, number][],
      conducteur: c as 'L1',
    }));
    for (const [p, y, voulu] of [
      [TETRA, 20, 'L1 L2 L3 N'],
      [MONO, 20, 'L1 N'],
      [MONO, 22, 'L2 N'],
      [MONO, 24, 'L3 N'],
      [MONO, 26, 'L1 N'],
    ] as const)
      for (const [x, ye] of [
        [40, 45],
        [90, 60],
        [60, 6],
      ] as const) {
        const f = feuille([el('Q1', 'disjoncteur', x, ye, p)], barres);
        const r = raccorder(f, 'Q1', 50 * 2.5, y * 2.5, 1);
        expect(r.vise && !!r.feuille).toBe(true);
        if (!r.vise || !r.feuille) continue;
        const reseau = reseauDe([r.feuille]);
        const cote = ye < 20 ? 'bas' : 'haut';
        const e = r.feuille.elements[0]!;
        const c = bornesDe(e)
          .filter((b) => b.cote === cote)
          .map((b) => reseau.conducteurs.get(reseau.potentiels.get(cleBorne(e, b.rang))!));
        if (ye >= 20) expect(c.join(' ')).toBe(voulu);
        propre(f, r.feuille);
      }
  });

  it('un seul fil (bobine, bouton, lampe) : à la borne la plus proche de la souris, ou à la ligne montrée', () => {
    const f = feuille([el('S1', 'poussoir-f', 30, 20), el('KM1', 'bobine', 50, 40)]);
    const bas = bornesDe(f.elements[0]!).find((b) => b.cote === 'bas')!;
    const r = raccorder(f, 'KM1', bas.point[0] * 2.5, bas.point[1] * 2.5 - 1, 1);
    expect(r.vise && !!r.feuille).toBe(true);
    if (r.vise && r.feuille) {
      const x = reseauDe([r.feuille]);
      const a1 = bornesDe(r.feuille.elements[1]!).find((b) => b.cote === 'haut')!;
      expect(x.potentiels.get(cleBorne(a1.element, a1.rang))).toBe(x.potentiels.get(cleBorne(bas.element, bas.rang)));
    }
  });

  it('un tableau tiré vers un autre tableau, d’à côté : ses départs s’ouvrent', () => {
    const f = feuille([el('TD1', 'tableau', 20, 20, TRI), el('TD2', 'tableau', 70, 20, { entree: 'mono', terre: true })]);
    const r = vers(f, 'TD2', 'TD1');
    expect(r.vise && !!r.feuille).toBe(true);
    if (r.vise && r.feuille) {
      expect(relie(r.feuille, 'TD2', 'haut', 'TD1')).toMatch(/^L-L[123] N-N PE-PE$/);
      propre(f, r.feuille);
    }
  });

  it('dans le vide : rien ; sur un appareil sans les bonnes bornes : refusé, rien n’est écrit', () => {
    const f = feuille([el('P1', 'compteur-energie', 40, 20, { entree: 'mono' }), el('Q1', 'disjoncteur', 40, 45, TETRA)]);
    expect(raccorder(f, 'Q1', 250, 200, 1)).toEqual({ vise: false });
    const r = vers(f, 'Q1', 'P1');
    expect(r.vise && r.feuille).toBeNull();
  });

  it('les fils suivent la souris, un par borne, sans se chevaucher', () => {
    const f = feuille([el('Q1', 'disjoncteur', 40, 45, TETRA), el('P1', 'compteur-energie', 90, 20)]);
    for (const [x, y] of [
      [60, 20],
      [10, 20],
      [41, 10],
      [80, 70],
    ] as const) {
      const fils = filsLibres(f, f.elements[0]!, x * 2.5, y * 2.5);
      expect(fils).toHaveLength(4);
      expect(new Set(fils.map((p) => `${p.at(-1)}`)).size).toBe(4);
      for (const p of fils) for (const [a, b] of segments(p)) expect(a[0] === b[0] || a[1] === b[1]).toBe(true);
    }
    expect(aRaccorder(f, f.elements[0]!)).toBe(true);
    expect(aRaccorder(feuille([f.elements[0]!]), f.elements[0]!)).toBe(false);
    const g = vers(f, 'Q1', 'P1');
    if (g.vise && g.feuille) expect(enMain(g.feuille, g.feuille.elements[0]!)[0]!.cote).toBe('bas');
  });

  it('assez rapide pour suivre la souris, même sur une feuille chargée', () => {
    const elements = Array.from({ length: 40 }, (_, i) =>
      el(`Q${i}`, 'disjoncteur', 10 + (i % 10) * 14, 15 + Math.floor(i / 10) * 18, TETRA),
    );
    const f = { ...feuille([...elements, el('P1', 'compteur-energie', 150, 75, { entree: 'tri' })]), format: 'A1' as const };
    const debut = performance.now();
    for (let i = 0; i < 5; i++) vers(f, 'P1', 'Q0');
    expect((performance.now() - debut) / 5).toBeLessThan(400);
  });
});
