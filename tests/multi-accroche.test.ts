// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : un appareil lâché sur un tableau s'y accroche, avec ses lignes et des barres pour la suite.

import { describe, expect, it } from 'vitest';
import type { ElementLibre, FeuilleLibre, MultiLibre } from '../src/modele/types';
import { accorderTableaux, placerAppareil, ramenerDeparts, suiteDe, type Pose } from '../src/multi/accroche';
import { supprimer } from '../src/multi/actions';
import { boiteDe } from '../src/multi/catalogue';
import { etendue, tailleDe } from '../src/multi/format';
import { lireMultiLibre } from '../src/multi/fichier';
import { feuillesDuMontage, MONTAGES } from '../src/multi/montages';
import { appareilNeuf } from '../src/multi/reperes';
import { bornesDe, boutsLibres, cleBorne, reseauDe } from '../src/multi/reseau';

const el = (type: string, x = 0, y = 0, plus: Partial<ElementLibre> = {}): ElementLibre => ({
  id: `${type}-${Math.random()}`,
  type,
  x,
  y,
  ...plus,
});
const cabine = (): MultiLibre => ({
  feuilles: feuillesDuMontage(
    { feuilles: [] },
    MONTAGES.find((x) => x.cle === 'depart-cabine')!,
  ),
});
const milieu = (e: ElementLibre): [number, number] => {
  const b = boiteDe(e);
  return [b.x + b.l / 2, b.y + b.h / 2];
};
const lacher = (m: MultiLibre, f: FeuilleLibre, type: string, sur: ElementLibre, p?: ElementLibre['p']): Pose =>
  placerAppareil(m, f, appareilNeuf(m, el(type, 0, 0, p ? { p } : {})), ...milieu(sur), { relier: true, large: false });
const mettre = (m: MultiLibre, p: Pose): MultiLibre => ({
  feuilles: m.feuilles.some((f) => f.id === p.feuille.id)
    ? m.feuilles.map((f) => (f.id === p.feuille.id ? p.feuille : f))
    : [...m.feuilles, p.feuille],
});
/** Conducteur de chaque borne. */
const conducteurs = (f: FeuilleLibre, e: ElementLibre) => {
  const r = reseauDe([f]);
  return bornesDe(e).map((b) => `${b.nom}:${r.conducteurs.get(r.potentiels.get(cleBorne(e, b.rang)) ?? '') ?? '-'}`);
};
const chevauchent = (f: FeuilleLibre) =>
  f.elements.flatMap((a, i) =>
    f.elements.slice(i + 1).filter((b) => {
      const [p, q] = [boiteDe(a), boiteDe(b)];
      return p.x < q.x + q.l - 0.1 && q.x < p.x + p.l - 0.1 && p.y < q.y + q.h - 0.1 && q.y < p.y + p.h - 0.1;
    }),
  );
const barresDe = (f: FeuilleLibre) => f.fils.filter((w) => w.points.length === 2 && w.points[0]![1] === w.points[1]![1]);
/** Ce qui dépasse de la feuille. */
const dehors = (f: FeuilleLibre) => {
  const [t, e] = [tailleDe(f), etendue(f)];
  return e.l > t.l || e.h > t.h ? [t, e] : [];
};
/** Départs d'un tableau sur une feuille à lui, comme la 1.0.101 les dessinait. */
const aPart = (nom: string): MultiLibre => {
  let m = cabine();
  const td = m.feuilles[0]!.elements.find((e) => e.repere === nom)!;
  m = {
    feuilles: [...m.feuilles, { id: 'suite', titre: nom, elements: [el('tableau-depart', 50, 5, { maitre: td.id })], fils: [], notes: [] }],
  };
  const suite = m.feuilles[1]!.elements[0]!;
  m = mettre(m, lacher(m, m.feuilles[1]!, 'differentiel', suite));
  for (let i = 0; i < 3; i++) m = mettre(m, lacher(m, m.feuilles[1]!, 'disjoncteur', suite, { poles: 4, neutre: true }));
  return m;
};
const MONO = { poles: 2, neutre: true };
/** Comme son dossier ouvert le 23/12 : TD1 seul en page 1, un différentiel au-dessus ; en page 2, barres sur toute la largeur. */
const sonDossier = (): MultiLibre => {
  const m = cabine();
  let f = m.feuilles[0]!;
  const autres = f.elements.filter((e) => ['TD2', 'TD3', 'Q3', 'Q4'].includes(e.repere ?? '')).map((e) => e.id);
  f = supprimer(f, new Set(autres));
  const td = f.elements.find((e) => e.repere === 'TD1')!;
  const q2 = f.elements.find((e) => e.repere === 'Q2')!;
  f = {
    ...f,
    elements: f.elements.map((e) => (e.id === q2.id ? { ...e, type: 'differentiel', p: { poles: 4, neutre: true } } : e)),
    // Le différentiel est plus haut qu'un disjoncteur : ses fils du bas partent deux pas plus loin.
    fils: f.fils.map((w) => ({ ...w, points: w.points.map((p): [number, number] => [p[0], p[1] === 44 ? 46 : p[1]]) })),
  };
  const barre = (x: number, y: number, i: number) => [
    {
      id: `v${i}`,
      points: [
        [x, i === 4 ? 11 : 19],
        [x, y],
      ] as [number, number][],
    },
    {
      id: `h${i}`,
      points: [
        [8, y],
        [106, y],
      ] as [number, number][],
    },
  ];
  const tetra = (repere: string, x: number, type = 'disjoncteur', y = 40) => el(type, x, y, { repere, p: { poles: 4, neutre: true } });
  const suite: FeuilleLibre = {
    id: 'suite',
    titre: 'TD1',
    elements: [
      el('tableau-depart', 50, 5, { maitre: td.id }),
      tetra('Q3', 50, 'differentiel', 13),
      tetra('Q4', 14),
      tetra('Q5', 40),
      tetra('Q6', 80),
    ],
    fils: [
      ...[0, 1, 2, 3].map((i) => ({
        id: `t${i}`,
        points: [
          [50 + 2 * i, 11],
          [50 + 2 * i, 13],
        ] as [number, number][],
      })),
      ...[0, 1, 2, 3, 4].flatMap((i) => barre(50 + 2 * i, 21 + 2 * i, i)),
      // Q4 relié à ses barres, Q5 et Q6 posés plus bas sans l'être.
      ...[0, 1, 2, 3].map((i) => ({
        id: `q${i}`,
        points: [
          [14 + 2 * i, 21 + 2 * i],
          [14 + 2 * i, 40],
        ] as [number, number][],
      })),
    ],
    notes: [],
  };
  return { feuilles: [f, suite] };
};
const TETE = ['1:L1', '2:L1', '3:L2', '4:L2', '5:L3', '6:L3', 'N:N', 'N:N'];

describe('différentiel lâché sur un tableau', () => {
  it('sur la même feuille, qui s’agrandit : des lignes, chaque pôle à son conducteur, des barres et la terre à part', () => {
    const m = cabine();
    const f = m.feuilles[0]!;
    for (const nom of ['TD1', 'TD2', 'TD3']) {
      const td = f.elements.find((e) => e.repere === nom)!;
      const p = lacher(m, f, 'differentiel', td);
      expect(p.plein).toBeUndefined();
      expect(p.feuille.id).toBe(f.id);
      expect(p.feuille.format).toBe('A3');
      expect(conducteurs(p.feuille, p.element)).toEqual(TETE);
      const neuves = barresDe(p.feuille).filter((w) => !f.fils.some((v) => v.id === w.id));
      expect(neuves).toHaveLength(5);
      const r = reseauDe([p.feuille]);
      expect(neuves.map((w) => r.conducteurs.get(r.potentiels.get(w.id)!))).toEqual(['L1', 'L2', 'L3', 'N', 'PE']);
      expect(new Set(neuves.map((w) => r.potentiels.get(w.id))).size).toBe(5);
      expect(chevauchent(p.feuille)).toEqual([]);
      expect(dehors(p.feuille)).toEqual([]);
    }
  });

  it('puis les disjoncteurs, un par un : les barres s’allongent, les voisins se poussent, tout reste relié', () => {
    let m = cabine();
    const depart = m.feuilles[0]!;
    const autres = depart.elements.filter((e) => e.type === 'tableau');
    const avant = new Map(autres.map((e) => [e.id, conducteurs(depart, e)]));
    const td = autres.find((e) => e.repere === 'TD1')!;
    m = mettre(m, lacher(m, depart, 'differentiel', td));
    for (let i = 0; i < 14; i++) {
      const la = m.feuilles[0]!.elements.find((e) => e.id === td.id)!;
      const p = lacher(m, m.feuilles[0]!, 'disjoncteur', la, { poles: i % 2 ? 2 : 3, neutre: i % 2 === 1 });
      expect(p.plein).toBeUndefined();
      // Les mono se partagent les phases, l'un après l'autre.
      const c = `L${(((i - 1) / 2) % 3) + 1}`;
      expect(conducteurs(p.feuille, p.element)).toEqual(i % 2 ? [`1:${c}`, `2:${c}`, 'N:N', 'N:N'] : TETE.slice(0, 6));
      expect(chevauchent(p.feuille)).toEqual([]);
      expect(dehors(p.feuille)).toEqual([]);
      expect(reseauDe([p.feuille]).courts.size).toBe(0);
      m = mettre(m, p);
    }
    expect(m.feuilles).toHaveLength(1);
    const fin = m.feuilles[0]!;
    for (const e of fin.elements.filter((x) => avant.has(x.id)))
      expect(conducteurs(fin, e).slice(0, avant.get(e.id)!.length)).toEqual(avant.get(e.id));
    // Et le voisin reçoit encore les siens.
    const td2 = fin.elements.find((e) => e.repere === 'TD2')!;
    const p = lacher(m, fin, 'differentiel', td2);
    expect(p.plein).toBeUndefined();
    expect(conducteurs(p.feuille, p.element)).toEqual(TETE);
    expect(chevauchent(p.feuille)).toEqual([]);
  });

  it('départs dessinés sur une autre feuille (1.0.101) : ramenés sous leur tableau, reliés pareil, l’autre feuille s’en va', () => {
    for (const nom of ['TD1', 'TD2', 'TD3']) {
      const m = aPart(nom);
      const td = m.feuilles[0]!.elements.find((e) => e.repere === nom)!;
      const suite = m.feuilles[1]!;
      const n = ramenerDeparts(m, td.id)!;
      expect(n.feuilles).toHaveLength(1);
      const f = n.feuilles[0]!;
      expect(f.elements).toHaveLength(m.feuilles[0]!.elements.length + suite.elements.length - 1);
      for (const e of [
        ...m.feuilles[0]!.elements.filter((x) => x.id !== td.id),
        ...suite.elements.filter((x) => x.type !== 'tableau-depart'),
      ])
        expect(
          conducteurs(
            f,
            f.elements.find((x) => x.id === e.id)!,
          ),
        ).toEqual(conducteurs(e.id.startsWith('tab') || m.feuilles[0]!.elements.includes(e) ? m.feuilles[0]! : suite, e));
      expect(chevauchent(f)).toEqual([]);
      expect(dehors(f)).toEqual([]);
      expect(reseauDe([f]).courts.size).toBe(0);
      const la = f.elements.find((e) => e.id === td.id)!;
      const p = lacher(n, f, 'disjoncteur', la);
      expect(p.plein).toBeUndefined();
      expect(p.feuille.id).toBe(f.id);
    }
  });

  it('son dossier du 23/12 (1.0.101) : un disjoncteur lâché sur TD1 ramène les départs, tout reste sur la même feuille', () => {
    const m = sonDossier();
    const f = m.feuilles[0]!;
    const td = f.elements.find((e) => e.repere === 'TD1')!;
    const avant = conducteurs(
      m.feuilles[1]!,
      m.feuilles[1]!.elements.find((e) => e.repere === 'Q3')!,
    );
    expect(avant).toEqual(TETE);
    for (const type of ['disjoncteur', 'differentiel']) {
      const p = lacher(m, f, type, td, MONO);
      expect(p.plein).toBeUndefined();
      expect(p.feuille.id).toBe(f.id);
      expect(p.partie).toBe('suite');
      for (const e of [...f.elements, ...m.feuilles[1]!.elements.filter((x) => x.type !== 'tableau-depart')])
        expect(p.feuille.elements.some((x) => x.id === e.id)).toBe(true);
      expect(conducteurs(p.feuille, p.element)).toEqual(['1:L1', '2:L1', 'N:N', 'N:N']);
      const la = (repere: string) =>
        conducteurs(
          p.feuille,
          p.feuille.elements.find((e) => e.repere === repere)!,
        );
      for (const r of ['Q3', 'Q4', 'Q5', 'Q6'])
        expect(la(r)).toEqual(
          conducteurs(
            m.feuilles[1]!,
            m.feuilles[1]!.elements.find((e) => e.repere === r)!,
          ),
        );
      expect(chevauchent(p.feuille)).toEqual([]);
      expect(dehors(p.feuille)).toEqual([]);
      expect(reseauDe([p.feuille]).courts.size).toBe(0);
    }
  });

  it('avec la place : juste en dessous, sur la même feuille', () => {
    const td = el('tableau', 50, 6, { repere: 'TD1' });
    const f: FeuilleLibre = { id: 'f', titre: '', elements: [td], fils: [], notes: [] };
    const p = lacher({ feuilles: [f] }, f, 'differentiel', td);
    expect(p.feuille.id).toBe('f');
    expect(p.element.y).toBe(td.y + 10);
    expect(barresDe(p.feuille)).toHaveLength(5);
    const apres = p.feuille.elements.find((e) => e.id === td.id)!;
    const r = reseauDe([p.feuille]);
    const de = (e: ElementLibre, i: number) => r.potentiels.get(cleBorne(e, i));
    expect([0, 1, 2, 3].map((i) => de(apres, 5 + i))).toEqual([0, 2, 4, 6].map((i) => de(p.element, i)));
  });

  it.each([
    ['mono', 2, 3],
    ['tri-3', 3, 4],
    ['tri', 4, 5],
  ])('tableau %s : autant de pôles que de conducteurs', (entree, poles, barres) => {
    const td = el('tableau', 50, 50, { repere: 'TD1', p: { entree } });
    const f: FeuilleLibre = { id: 'f', titre: '', elements: [td], fils: [], notes: [] };
    const p = lacher({ feuilles: [f] }, f, 'differentiel', td);
    expect(bornesDe(p.element)).toHaveLength(2 * poles);
    expect(barresDe(p.feuille)).toHaveLength(barres);
    expect(boutsLibres(p.feuille).bornes.filter((b) => b.cote === 'bas')).toEqual([]);
  });

  it('effacé seul, ses barres partent avec lui ; effacé avec des disjoncteurs dessous, un neuf se remet sur les mêmes barres', () => {
    let m = cabine();
    const td = m.feuilles[0]!.elements.find((e) => e.repere === 'TD1')!;
    const BARRES = barresDe(m.feuilles[0]!).length;
    const p = lacher(m, m.feuilles[0]!, 'differentiel', td);
    // Ne reste que la terre : elle vient du tableau, pas du différentiel.
    const seule = supprimer(p.feuille, new Set([p.element.id]));
    const deja = m.feuilles[0]!.fils.length;
    expect(barresDe(seule)).toHaveLength(BARRES + 1);
    expect(seule.fils).toHaveLength(deja + 2);
    const encore = lacher({ feuilles: [seule] }, seule, 'differentiel', td);
    expect(conducteurs(encore.feuille, encore.element)).toEqual(TETE);
    expect(barresDe(encore.feuille)).toHaveLength(BARRES + 5);
    m = mettre(m, p);
    const d = lacher(m, m.feuilles[0]!, 'disjoncteur', td);
    const sans = supprimer(d.feuille, new Set([p.element.id]));
    m = { feuilles: [sans] };
    const neuf = lacher(m, m.feuilles[0]!, 'differentiel', td);
    expect(conducteurs(neuf.feuille, neuf.element)).toEqual(TETE);
    expect(conducteurs(neuf.feuille, d.element)).toEqual(TETE.slice(0, 6));
    expect(barresDe(neuf.feuille).length).toBeLessThanOrEqual(BARRES + 5);
  });

  it('enregistré et relu à l’identique ; le nom et le réseau du tableau suivent', () => {
    const m = aPart('TD1');
    const td = m.feuilles[0]!.elements.find((e) => e.repere === 'TD1')!;
    const grand = { feuilles: [{ ...m.feuilles[0]!, format: 'A3' as const }] };
    expect(lireMultiLibre(JSON.parse(JSON.stringify(grand))).multiLibre).toEqual(grand);
    expect(lireMultiLibre(JSON.parse(JSON.stringify(m))).multiLibre).toEqual(m);
    const nomme: MultiLibre = {
      feuilles: m.feuilles.map((f) => ({
        ...f,
        elements: f.elements.map((e) => (e.id === td.id ? { ...e, p: { ...e.p, titre: 'Atelier' } } : e)),
      })),
    };
    expect(suiteDe(accorderTableaux(nomme), td.id)?.element.p?.titre).toBe('Atelier');
    expect(accorderTableaux(m)).toBe(m);
  });
});

describe('jamais l’un sur l’autre', () => {
  it('lâché sur un disjoncteur : à la suite, relié ; sur une barre : juste en dessous', () => {
    const m = cabine();
    const f = m.feuilles[0]!;
    for (const cible of f.elements.filter((e) => e.type !== 'tableau'))
      for (const type of ['differentiel', 'disjoncteur', 'lampe', 'moteur-tri', 'bobine']) {
        const p = lacher(m, f, type, cible);
        expect(chevauchent(p.feuille)).toEqual([]);
      }
    const q = f.elements.find((e) => e.repere === 'Q1')!;
    const seul: FeuilleLibre = { ...f, elements: [q], fils: [] };
    const p = lacher({ feuilles: [seul] }, seul, 'differentiel', q);
    expect(p.element.y).toBeGreaterThan(q.y);
    expect(p.feuille.fils).toHaveLength(4);
  });
});
