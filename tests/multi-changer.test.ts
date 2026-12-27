// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : couleurs justes, appareil déplacé qui se défait de ses lignes, terre et neutre d'un tableau
// (ses retours du 23/12/2026 au soir).

import { describe, expect, it } from 'vitest';
import type { ElementLibre, FeuilleLibre, MultiLibre } from '../src/modele/types';
import { boiteDe } from '../src/multi/catalogue';
import { changerBornes, deplacerSeul, detacher, estRelie } from '../src/multi/changer';
import { placerPartout } from '../src/multi/placer';
import { filsSvg } from '../src/multi/rendu';
import { appareilNeuf } from '../src/multi/reperes';
import { bornesDe, cleBorne, conducteurDuFil, reseauDe } from '../src/multi/reseau';

const TRI = { entree: 'tri', terre: true };
const TRI3 = { entree: 'tri-3', terre: true };
const m1 = (f: FeuilleLibre): MultiLibre => ({ feuilles: [f] });
const vide: FeuilleLibre = { id: 'f', titre: '', format: 'A3', elements: [], fils: [], notes: [] };
const poser = (f: FeuilleLibre, id: string, type: string, p: ElementLibre['p'], x: number, y: number): FeuilleLibre =>
  placerPartout(m1(f), f, appareilNeuf(m1(f), { id, type, x: 0, y: 0, p }), x * 2.5, y * 2.5, { relier: true, large: false }).feuille;
const ici = (f: FeuilleLibre, id: string) => f.elements.find((e) => e.id === id)!;
const milieu = (f: FeuilleLibre, id: string) => {
  const b = boiteDe(ici(f, id));
  return [(b.x + b.l / 2) / 2.5, (b.y + b.h / 2) / 2.5] as const;
};
const pots = (f: FeuilleLibre, id: string, cote: string) => {
  const r = reseauDe([f]);
  return bornesDe(ici(f, id))
    .filter((b) => b.cote === cote)
    .map((b) => ({ nom: b.nom, pot: r.potentiels.get(cleBorne(b.element, b.rang)) }));
};
/** À quelle borne du bas de la source va chaque borne du haut. */
const relie = (f: FeuilleLibre, id: string, source: string) =>
  pots(f, id, 'haut')
    .map((b) => pots(f, source, 'bas').find((s) => s.pot === b.pot)?.nom ?? '-')
    .join(' ');
const juste = (f: FeuilleLibre) => {
  expect([...reseauDe([f]).courts.values()]).toEqual([]);
  const b = f.elements.map(boiteDe);
  b.forEach((p, i) =>
    b
      .slice(i + 1)
      .forEach((q) => expect(p.x < q.x + q.l - 0.1 && q.x < p.x + p.l - 0.1 && p.y < q.y + q.h - 0.1 && q.y < p.y + p.h - 0.1).toBe(false)),
  );
};
const MONO = { poles: 2, neutre: true };
/** Sa feuille : compteur, tableau principal, trois TD sans neutre. */
const base = (p2: ElementLibre['p'] = TRI3) => {
  let f = poser(vide, 'P1', 'compteur-energie', { entree: 'tri' }, 8, 9);
  f = poser(f, 'TD1', 'tableau', TRI, 8, 28);
  f = poser(f, 'TD2', 'tableau', p2, 28, 54);
  f = poser(f, 'TD3', 'tableau', p2, 60, 54);
  return poser(f, 'TD4', 'tableau', p2, 92, 54);
};

describe('multifilaire libre : couleurs', () => {
  it('des tableaux sans neutre : L1 L2 L3 et terre, chacun à sa barre', () => {
    const f = base();
    for (const t of ['TD2', 'TD3', 'TD4']) expect(relie(f, t, 'TD1')).toBe('L1 L2 L3 PE');
    juste(f);
  });
  it('un disjoncteur mono sous un tableau sans neutre : jamais de court-circuit, où qu’on le pose', () => {
    const f = base();
    const [x, y] = milieu(f, 'TD2');
    for (let dx = -12; dx <= 16; dx++)
      for (const dy of [0, 8, 14, 18]) {
        const g = poser(f, 'Q', 'disjoncteur', MONO, x + dx, y + dy);
        expect([dx, dy, [...reseauDe([g]).courts.values()]]).toEqual([dx, dy, []]);
        expect(relie(g, 'Q', 'TD2').split(' ')[1]).toBe('-');
      }
  }, 20000);
  it('trois à la suite sous un tableau sans neutre', () => {
    let f = base();
    for (const q of ['Q1', 'Q2', 'Q3']) f = poser(f, q, 'disjoncteur', MONO, ...milieu(f, 'TD2'));
    juste(f);
    expect(['Q1', 'Q2', 'Q3'].map((q) => relie(f, q, 'TD2'))).toEqual(['L1 -', 'L2 -', 'L3 -']);
  });
  it('un fil qui touche toutes les barres : rouge, pas couleur de terre', () => {
    const f = base();
    const [x] = [
      bornesDe(ici(f, 'TD1'))
        .filter((b) => b.cote === 'bas')
        .at(-1)!.point[0] + 3,
    ];
    const ys = f.fils.filter((w) => w.points[0]![1] === w.points.at(-1)![1]).map((w) => w.points[0]![1]);
    const g: FeuilleLibre = {
      ...f,
      fils: [
        ...f.fils,
        ...[...new Set(ys)]
          .sort((a, b) => a - b)
          .slice(1)
          .map((yy, i, t) => ({
            id: `c${i}`,
            points: [
              [x, i ? t[i - 1]! : Math.min(...ys)],
              [x, yy],
            ] as [number, number][],
          })),
      ],
    };
    const r = reseauDe([g]);
    expect(r.courts.size).toBeGreaterThan(0);
    expect(filsSvg(m1(g), g, r)).toContain('#e11d1d');
    expect(filsSvg(m1(f), f, reseauDe([f]))).not.toContain('#e11d1d');
  });
  it('les couleurs de sa feuille : quatre conducteurs et la terre, pas une de trop', () => {
    const f = base();
    const r = reseauDe([f]);
    expect([...new Set(f.fils.map((w) => conducteurDuFil(r, w)))].sort()).toEqual(['L1', 'L2', 'L3', 'N', 'PE']);
  });
});

describe('multifilaire libre : déplacer un appareil', () => {
  it('d’un tableau à un autre : il quitte ses lignes et prend celles du nouveau', () => {
    const f = poser(base(TRI), 'Q', 'disjoncteur', MONO, ...milieu(base(TRI), 'TD2'));
    expect(relie(f, 'Q', 'TD2')).toBe('L1 N');
    const [a, b] = [milieu(f, 'Q'), milieu(f, 'TD3')];
    const g = deplacerSeul(m1(f), f, 'Q', Math.round(b[0] - a[0]), Math.round(b[1] - a[1]))!.feuille;
    juste(g);
    expect(relie(g, 'Q', 'TD3')).toMatch(/^L\d N$/);
    expect(g.elements.length).toBe(f.elements.length);
  });
  it('dans le vide : il se défait, les autres gardent leurs lignes', () => {
    let f = base(TRI);
    for (const q of ['Q1', 'Q2']) f = poser(f, q, 'disjoncteur', MONO, ...milieu(f, 'TD2'));
    const g = deplacerSeul(m1(f), f, 'Q2', 70, 12)!.feuille;
    expect(estRelie(g, ici(g, 'Q2'))).toBe(false);
    expect(relie(g, 'Q1', 'TD2')).toBe('L1 N');
    juste(g);
  });
  it('sa feuille déjà abîmée (le neutre de Q3 longe le bout des barres de TD2) : détacher ou déplacer Q3 la répare', () => {
    let f = base();
    for (const q of ['Q1', 'Q2']) f = poser(f, q, 'disjoncteur', MONO, ...milieu(f, 'TD2'));
    const barres = f.fils.filter((w) => w.points[0]![1] === w.points.at(-1)![1] && w.points[0]![1] > 55);
    const bout = Math.max(...barres.map((w) => w.points.at(-1)![0]));
    const q3 = appareilNeuf(m1(f), { id: 'Q3', type: 'disjoncteur', x: 0, y: 0, p: MONO });
    const n = bornesDe(q3)
      .filter((b) => b.cote === 'haut')
      .at(-1)!.point;
    const y = ici(f, 'Q1').y;
    const pose = { ...q3, x: bout - n[0], y };
    const [hp, hn] = bornesDe(pose).filter((b) => b.cote === 'haut');
    const neutre = f.fils.find(
      (w) => w.points.length === 2 && w.points[0]![1] === w.points[1]![1] && conducteurDuFil(reseauDe([f]), w) === 'N',
    )!;
    const casse: FeuilleLibre = {
      ...f,
      elements: [...f.elements, pose],
      fils: [
        ...f.fils,
        { id: 'n3', points: [hn!.point, [hn!.point[0], neutre.points[0]![1]]] },
        { id: 'l3', points: [hp!.point, [hp!.point[0], Math.min(...barres.map((w) => w.points[0]![1]))]] },
      ],
    };
    expect(reseauDe([casse]).courts.size).toBeGreaterThan(0);
    for (const g of [detacher(casse, 'Q3'), deplacerSeul(m1(casse), casse, 'Q3', 60, 20)!.feuille]) {
      juste(g);
      expect(estRelie(g, ici(g, 'Q3'))).toBe(false);
      for (const t of ['TD2', 'TD3', 'TD4']) expect(relie(g, t, 'TD1')).toBe('L1 L2 L3 PE');
      expect(relie(g, 'Q1', 'TD2')).toBe('L1 -');
      expect(relie(g, 'Q2', 'TD2')).toBe('L2 -');
    }
  });
  it('un petit pas : ses lignes le suivent', () => {
    const f = poser(base(TRI), 'Q', 'disjoncteur', MONO, ...milieu(base(TRI), 'TD2'));
    expect(deplacerSeul(m1(f), f, 'Q', 2, 1)).toBeNull();
  });
  it('détacher : il reste où il est, sans fils', () => {
    const f = poser(base(TRI), 'Q', 'disjoncteur', MONO, ...milieu(base(TRI), 'TD2'));
    const g = detacher(f, 'Q');
    expect(estRelie(g, ici(g, 'Q'))).toBe(false);
    expect([ici(g, 'Q').x, ici(g, 'Q').y]).toEqual([ici(f, 'Q').x, ici(f, 'Q').y]);
    expect(relie(g, 'TD2', 'TD1')).toBe('L1 L2 L3 N PE');
    juste(g);
  });
});

describe('multifilaire libre : terre et neutre d’un tableau', () => {
  it('une prise de terre lâchée sur le tableau va à sa borne de terre', () => {
    const f = base();
    const g = poser(f, 'T', 'terre', {}, ...milieu(f, 'TD1'));
    const r = reseauDe([g]);
    const pe = bornesDe(ici(g, 'TD1')).find((b) => b.cote === 'haut' && b.nom === 'PE')!;
    expect(r.potentiels.get(cleBorne(ici(g, 'T'), 0))).toBe(r.potentiels.get(cleBorne(pe.element, pe.rang)));
    juste(g);
    expect(relie(g, 'TD1', 'P1')).toBe('L1 L2 L3 N -');
  });
  it('pareil où que soient les départs, avec ce qu’ils alimentent', () => {
    const t = poser(base(), 'Q0', 'disjoncteur', MONO, ...milieu(base(), 'TD2'));
    const [x, y] = milieu(t, 'TD2');
    const vus: string[] = [];
    for (let dx = 3; dx <= 22; dx++) {
      let f = poser(t, 'Q1', 'disjoncteur', MONO, x + dx, y + 17);
      f = poser(f, 'E1', 'lampe', {}, ...([milieu(f, 'Q1')[0], milieu(f, 'Q1')[1] + 10] as const));
      const g = changerBornes(f, 'TD2', { entree: 'tri' });
      juste(g);
      expect([dx, relie(g, 'TD2', 'TD1')]).toEqual([dx, 'L1 L2 L3 N PE']);
      vus.push(`${dx} ${relie(f, 'Q1', 'TD2')}`);
      if (relie(f, 'Q1', 'TD2') === '- -') continue;
      expect([dx, relie(g, 'Q1', 'TD2')]).toEqual([dx, `${relie(f, 'Q1', 'TD2').split(' ')[0]} N`]);
    }
    expect(vus.filter((v) => !v.endsWith('- -')).length).toBeGreaterThan(8);
  });
  it('un tableau sans neutre qui en reçoit un : ses fils restent à leur borne, le neutre s’ajoute', () => {
    let f = base();
    for (const q of ['Q1', 'Q2', 'Q3']) f = poser(f, q, 'disjoncteur', MONO, ...milieu(f, 'TD2'));
    const g = changerBornes(f, 'TD2', { entree: 'tri' });
    juste(g);
    expect(relie(g, 'TD2', 'TD1')).toBe('L1 L2 L3 N PE');
    expect(['Q1', 'Q2', 'Q3'].map((q) => relie(g, q, 'TD2'))).toEqual(['L1 N', 'L2 N', 'L3 N']);
    const h = changerBornes(g, 'TD2', { entree: 'tri-3' });
    juste(h);
    expect(relie(h, 'TD2', 'TD1')).toBe('L1 L2 L3 PE');
    expect(['Q1', 'Q2', 'Q3'].map((q) => relie(h, q, 'TD2'))).toEqual(['L1 -', 'L2 -', 'L3 -']);
  });
});
