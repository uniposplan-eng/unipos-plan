// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : plusieurs disjoncteurs sous un différentiel, ce qu'ils alimentent, et ce qu'on écrit à côté
// (ses demandes du 23/12/2026 au soir).

import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ElementLibre, FeuilleLibre, MultiLibre } from '../src/modele/types';
import { relierTout } from '../src/multi/alimentation';
import { boiteDe, symboleLibre } from '../src/multi/catalogue';
import { deplacerSeul } from '../src/multi/changer';
import { tailleDe } from '../src/multi/format';
import { placerPartout, poserSous } from '../src/multi/placer';
import { aRaccorder, raccorder } from '../src/multi/raccord';
import { elementSvg, feuilleSvg, lignesTexte, zonesTextes } from '../src/multi/rendu';
import { segments } from '../src/multi/grille';
import { appareilNeuf } from '../src/multi/reperes';
import { bornesDe, cleBorne, reseauDe } from '../src/multi/reseau';

type Zone = ReturnType<typeof zonesTextes>[number];
type P = NonNullable<ElementLibre['p']>;
const m1 = (f: FeuilleLibre): MultiLibre => ({ feuilles: [f] });
const vide: FeuilleLibre = { id: 'f', titre: '', elements: [], fils: [], notes: [] };
const D4: P = { poles: 4, neutre: true };
const MONO: P = { poles: 2, neutre: true };
const DEUX: P = { poles: 2, neutre: false };
const TRI: P = { poles: 3, neutre: false };
const ici = (f: FeuilleLibre, id: string) => f.elements.find((e) => e.id === id)!;
const milieu = (f: FeuilleLibre, id: string) => {
  const b = boiteDe(ici(f, id));
  return [(b.x + b.l / 2) / 2.5, (b.y + b.h / 2) / 2.5] as const;
};
const lacher = (f: FeuilleLibre, id: string, type: string, p: P, x: number, y: number) =>
  placerPartout(m1(f), f, appareilNeuf(m1(f), { id, type, x: 0, y: 0, p }), x * 2.5, y * 2.5, { relier: true, large: false });
const poser = (f: FeuilleLibre, id: string, type: string, p: P, x: number, y: number) => lacher(f, id, type, p, x, y).feuille;
/** Le conducteur qui arrive à chaque borne de ce côté ; « - » : rien. */
const lu = (f: FeuilleLibre, id: string, cote = 'haut') => {
  const r = reseauDe([f]);
  const pots = new Set(f.fils.map((w) => r.potentiels.get(w.id)));
  return bornesDe(ici(f, id))
    .filter((b) => b.cote === cote)
    .map((b) => r.potentiels.get(cleBorne(b.element, b.rang))!)
    .map((p) => (pots.has(p) ? (r.conducteurs.get(p) ?? '?') : '-'))
    .join(' ');
};
const juste = (f: FeuilleLibre): void => {
  expect([...reseauDe([f]).courts.values()]).toEqual([]);
  const b = f.elements.map(boiteDe);
  b.forEach((p, i) =>
    b
      .slice(i + 1)
      .forEach((q) => expect(p.x < q.x + q.l - 0.1 && q.x < p.x + p.l - 0.1 && p.y < q.y + q.h - 0.1 && q.y < p.y + p.h - 0.1).toBe(false)),
  );
  separes(f);
  const t = tailleDe(f);
  for (const p of b) expect(p.x >= 0 && p.x + p.l <= t.l && p.y + p.h <= t.h).toBe(true);
};
/** Sa feuille : compteur, tableau, différentiel général, trois différentiels ; lâchés sur le tableau, ou sur les barres. */
const base = (sur: 'tableau' | 'barres'): FeuilleLibre => {
  let f = poser(vide, 'P1', 'compteur-energie', { entree: 'tri' }, 8, 9);
  f = poser(f, 'TD1', 'tableau', { entree: 'tri', terre: true }, 8, 24);
  f = poser(f, 'Q1', 'differentiel', D4, ...milieu(f, 'TD1'));
  for (const [i, q] of ['Q2', 'Q3', 'Q4'].entries())
    f = sur === 'tableau' ? poser(f, q, 'differentiel', D4, ...milieu(f, 'TD1')) : poser(f, q, 'differentiel', D4, 25 + i * 16, 48);
  return f;
};
const DIFFS = ['Q2', 'Q3', 'Q4'];

/** Deux différentiels n'ont jamais leurs sorties ensemble. */
const separes = (f: FeuilleLibre) => {
  const r = reseauDe([f]);
  const sorties = f.elements
    .filter((e) => e.type === 'differentiel')
    .flatMap((e) => bornesDe(e).filter((b) => b.cote === 'bas'))
    .map((b) => r.potentiels.get(cleBorne(b.element, b.rang)));
  expect(new Set(sorties).size).toBe(sorties.length);
};

describe('multifilaire libre : plusieurs disjoncteurs sous un différentiel', () => {
  for (const sur of ['tableau', 'barres'] as const) {
    it(`quatre mono sous chacun des trois différentiels (posés sur le ${sur})`, () => {
      let f = base(sur);
      for (const q of DIFFS)
        for (let i = 0; i < 4; i++) {
          f = poser(f, `${q}-${i}`, 'disjoncteur', MONO, ...milieu(f, q));
          juste(f);
        }
      for (const q of DIFFS) {
        expect([0, 1, 2, 3].map((i) => lu(f, `${q}-${i}`))).toEqual(['L1 N', 'L2 N', 'L3 N', 'L1 N']);
        expect(lu(f, q)).toBe('L1 L2 L3 N');
      }
    });
    it(`deux phases : L1 L2, L2 L3, L1 L3 (${sur})`, () => {
      let f = base(sur);
      for (let i = 0; i < 3; i++) f = poser(f, `D${i}`, 'disjoncteur', DEUX, ...milieu(f, 'Q3'));
      juste(f);
      expect([0, 1, 2].map((i) => lu(f, `D${i}`))).toEqual(['L1 L2', 'L2 L3', 'L1 L3']);
    });
    it(`tous les genres mélangés, dans tous les différentiels (${sur})`, () => {
      let f = base(sur);
      const genres: [P, string][] = [
        [TRI, 'L1 L2 L3'],
        [MONO, 'L1 N'],
        [D4, 'L1 L2 L3 N'],
        [DEUX, 'L1 L2'],
      ];
      for (const [i, [p]] of genres.entries()) for (const q of DIFFS) f = poser(f, `${q}${i}`, 'disjoncteur', p, ...milieu(f, q));
      juste(f);
      for (const [i, [, voulu]] of genres.entries()) for (const q of DIFFS) expect(lu(f, `${q}${i}`)).toBe(voulu);
    });
  }
  it('lâché un peu en dessous, à côté, ou sur un disjoncteur déjà là : à la suite, relié', () => {
    const f = poser(base('barres'), 'A', 'disjoncteur', MONO, ...milieu(base('barres'), 'Q2'));
    const [x, y] = milieu(f, 'Q2');
    for (const [dx, dy] of [
      [0, 0],
      [2, 4],
      [-2, 5],
      [3, 12],
    ] as const) {
      const g = poser(f, 'B', 'disjoncteur', MONO, x + dx, y + dy);
      juste(g);
      expect([dx, dy, lu(g, 'B')]).toEqual([dx, dy, 'L2 N']);
    }
    const g = poser(f, 'B', 'disjoncteur', MONO, ...milieu(f, 'A'));
    juste(g);
    expect(lu(g, 'B')).toBe('L2 N');
  });
  /** Sa feuille telle qu'elle est : un disjoncteur collé sous chaque différentiel, un quatrième à côté du premier, pas relié. */
  const saFeuille = (colles = false): FeuilleLibre => {
    const f = base('barres');
    const d = colles ? ([0, 0] as const) : ([1, 2] as const);
    const sous = (id: string, q: string, dx: number, dy: number): ElementLibre => ({
      id,
      type: 'disjoncteur',
      repere: id,
      x: ici(f, q).x + dx,
      y: ici(f, q).y + 6 + dy,
      p: DEUX,
    });
    const cols = (q: string) => [0, 2].map((d) => ici(f, q).x + d);
    const lignes = (q: string, dy: number) =>
      cols(q).map((x, i) => ({
        id: `${q}w${i}`,
        points: [
          [x, ici(f, q).y + 6],
          [x, ici(f, q).y + 6 + dy],
        ] as [number, number][],
      }));
    return {
      ...f,
      elements: [...f.elements, sous('Q5', 'Q2', 0, d[0]), sous('Q6', 'Q3', 0, d[1]), sous('Q7', 'Q4', 0, d[1]), sous('Q8', 'Q2', 4, d[0])],
      // Collés : borne contre borne, sans fil.
      fils: colles ? f.fils : [...f.fils, ...lignes('Q2', d[0]), ...lignes('Q3', d[1]), ...lignes('Q4', d[1])],
    };
  };
  for (const colles of [false, true]) {
    it(`sa feuille${colles ? ' (bornes collées)' : ''} : « Tout relier » ne laisse rien en attente`, () => {
      const f = saFeuille(colles);
      if (!colles) expect([lu(f, 'Q5'), lu(f, 'Q8')]).toEqual(['L1 L2', '- -']);
      const { feuille: g, relies } = relierTout(m1(f), f);
      // Collé, Q8 touche les bornes L3 et N du différentiel : il est déjà relié, et le reste.
      expect(relies).toBe(colles ? 0 : 1);
      juste(g);
      if (!colles) expect(['Q5', 'Q8', 'Q6', 'Q7'].map((q) => lu(g, q))).toEqual(['L1 L2', 'L2 L3', 'L1 L2', 'L1 L2']);
    });
    it(`sa feuille${colles ? ' (bornes collées)' : ''} : en poser un de plus, ou tirer Q8 sur son différentiel ou sur un autre`, () => {
      const f = saFeuille(colles);
      let g = poser(f, 'Q9', 'disjoncteur', MONO, ...milieu(f, 'Q2'));
      juste(g);
      expect(['Q5', 'Q8', 'Q9'].map((q) => lu(g, q))).toEqual(['L1 L2', colles ? 'L3 N' : 'L2 L3', 'L1 N']);
      for (const q of ['Q9a', 'Q9b']) g = poser(g, q, 'disjoncteur', MONO, ...milieu(g, 'Q3'));
      juste(g);
      expect(['Q6', 'Q9a', 'Q9b'].map((q) => lu(g, q))).toEqual(['L1 L2', 'L1 N', 'L2 N']);
      for (const q of colles ? ['Q4'] : ['Q2', 'Q4']) {
        const [a, b] = [milieu(f, 'Q8'), milieu(f, q)];
        const h = deplacerSeul(m1(f), f, 'Q8', Math.round(b[0] - a[0]), Math.round(b[1] - a[1]))!.feuille;
        juste(h);
        expect(lu(h, 'Q8')).toBe('L2 L3');
      }
    });
  }
  it('ce qui pend sous le premier disjoncteur descend avec lui', () => {
    let f = saFeuille();
    f = { ...f, elements: f.elements.filter((e) => e.id !== 'Q8') };
    f = poser(f, 'E1', 'prise', {}, ...milieu(f, 'Q5'));
    const avant = lu(f, 'E1');
    expect(avant).toBe('L1 L2 PE');
    f = poser(f, 'Q9', 'disjoncteur', MONO, ...milieu(f, 'Q2'));
    juste(f);
    expect([lu(f, 'E1'), lu(f, 'Q5'), lu(f, 'Q9')]).toEqual([avant, 'L1 L2', 'L1 N']);
  });
  it('un disjoncteur 4 pôles sous un différentiel mono : posé seul, et c’est dit', () => {
    let f = poser(vide, 'P1', 'compteur-energie', { entree: 'mono' }, 8, 9);
    f = poser(f, 'TD1', 'tableau', { entree: 'mono', terre: true }, 8, 24);
    f = poser(f, 'Q1', 'differentiel', MONO, ...milieu(f, 'TD1'));
    const p = lacher(f, 'A', 'disjoncteur', D4, ...milieu(f, 'Q1'));
    juste(p.feuille);
    expect([p.refus?.id, lu(p.feuille, 'A')]).toEqual(['Q1', '- - - -']);
    for (const q of ['B', 'C', 'D']) f = poser(f, q, 'disjoncteur', MONO, ...milieu(f, 'Q1'));
    juste(f);
    expect(['B', 'C', 'D'].map((q) => lu(f, q))).toEqual(['L1 N', 'L1 N', 'L1 N']);
  });
});

describe('multifilaire libre : ce qu’un disjoncteur alimente', () => {
  const avec = (p: P) => poser(base('barres'), 'A', 'disjoncteur', p, ...milieu(base('barres'), 'Q2'));
  const essais: [string, P, string, P, string][] = [
    ['prise', MONO, 'prise', {}, 'L1 N PE'],
    ['prise 5 pôles', D4, 'prise', { genre: '3P+N+T' }, 'L1 L2 L3 N PE'],
    ['luminaire', MONO, 'luminaire', {}, 'L1 N PE'],
    ['moteur mono', MONO, 'moteur-mono', {}, 'L1 N PE'],
    ['moteur triphasé', TRI, 'moteur-tri', {}, 'L1 L2 L3 PE'],
    ['appareil', MONO, 'appareil', {}, 'L1 N PE'],
    ['tableau mono', MONO, 'tableau', { entree: 'mono', terre: true }, 'L1 N PE'],
    ['prise entre deux phases', DEUX, 'prise', {}, 'L1 L2 PE'],
    ['prise mono sous un 4 pôles', D4, 'prise', {}, 'L1 N PE'],
  ];
  for (const [nom, d, type, p, voulu] of essais)
    it(`${nom} : lâché dessus, dessous, tiré à la main, ou choisi dans la liste`, () => {
      const f = avec(d);
      const [x, y] = milieu(f, 'A');
      for (const dy of [0, 7]) {
        const g = poser(f, 'R', type, p, x, y + dy);
        juste(g);
        expect([dy, lu(g, 'R')]).toEqual([dy, voulu]);
      }
      const loin = poser(f, 'R', type, p, 95, 40);
      expect(aRaccorder(loin, ici(loin, 'R'))).toBe(true);
      const r = raccorder(loin, 'R', milieu(loin, 'A')[0] * 2.5, milieu(loin, 'A')[1] * 2.5, 1);
      expect(r.vise && r.feuille && lu(r.feuille, 'R')).toBe(voulu);
      juste((r as { feuille: FeuilleLibre }).feuille);
      const choisi = poserSous(f, ici(f, 'A'), appareilNeuf(m1(f), { id: 'R', type, x: 0, y: 0, p }))!;
      expect(lu(choisi.feuille, 'R')).toBe(voulu);
    });
  it('une lampe et une résistance : une phase et le neutre, même sous un 4 pôles', () => {
    for (const d of [MONO, D4])
      for (const type of ['lampe', 'resistance']) {
        const g = poser(avec(d), 'R', type, {}, ...milieu(avec(d), 'A'));
        juste(g);
        expect([type, lu(g, 'R'), lu(g, 'R', 'bas')]).toEqual([type, 'L1', 'N']);
      }
  });
  it('un moteur triphasé sous un disjoncteur mono : posé seul, jamais à moitié relié', () => {
    const f = avec(MONO);
    const p = lacher(f, 'R', 'moteur-tri', {}, ...milieu(f, 'A'));
    expect([p.refus?.id, lu(p.feuille, 'R')]).toEqual(['A', '- - - -']);
  });
  it('un deuxième récepteur sous le même disjoncteur, puis « Tout relier » pour un récepteur déjà posé', () => {
    let f = poser(avec(MONO), 'R', 'prise', {}, ...milieu(avec(MONO), 'A'));
    f = poser(f, 'S', 'prise', {}, ...milieu(f, 'A'));
    juste(f);
    expect([lu(f, 'R'), lu(f, 'S')]).toEqual(['L1 N PE', 'L1 N PE']);
    const nu = avec(MONO);
    const seul = { ...nu, elements: [...nu.elements, { id: 'R', type: 'prise', x: ici(nu, 'A').x, y: ici(nu, 'A').y + 9, p: {} }] };
    const g = relierTout(m1(seul), seul).feuille;
    expect(lu(g, 'R')).toBe('L1 N PE');
  });
  it('choisi dans la liste d’un différentiel qui a déjà ses barres : relié ou refusé, jamais à moitié', () => {
    const f = avec(MONO);
    for (const type of ['prise', 'moteur-tri', 'lampe']) {
      const p = poserSous(f, ici(f, 'Q2'), appareilNeuf(m1(f), { id: 'R', type, x: 0, y: 0 }));
      if (!p) continue;
      juste(p.feuille);
      expect(lu(p.feuille, 'R')).not.toContain('-');
      expect(lu(p.feuille, 'A')).toBe('L1 N');
    }
  });
  it('l’aperçu suit la souris, même sur une feuille chargée', () => {
    let f = base('barres');
    for (const q of DIFFS) for (let i = 0; i < 4; i++) f = poser(f, `${q}d${i}`, 'disjoncteur', MONO, ...milieu(f, q));
    const temps: number[] = [];
    const essais: [string, P, string][] = [
      ['disjoncteur', MONO, 'Q2'],
      ['disjoncteur', D4, 'Q4'],
      ['prise', {}, 'Q2d1'],
      ['moteur-tri', {}, 'Q3d0'],
    ];
    for (const [type, p, sur] of essais) {
      const debut = performance.now();
      lacher(f, 'x', type, p, ...milieu(f, sur));
      temps.push(Math.round(performance.now() - debut));
    }
    if (process.env.TEMPS) process.stderr.write(`\nL temps ${temps.join(' ')}\n`);
    expect(Math.max(...temps)).toBeLessThan(3000);
  }, 20000);
  it('une installation entière : trois différentiels, quatre départs chacun, chacun alimente quelque chose', () => {
    let f = base('barres');
    const sous: [P, string, P, string][] = [
      [MONO, 'prise', {}, 'N PE'],
      [MONO, 'luminaire', {}, 'N PE'],
      [TRI, 'moteur-tri', {}, 'L2 L3 PE'],
      [MONO, 'appareil', {}, 'N PE'],
    ];
    for (const q of DIFFS) for (const [i, [d]] of sous.entries()) f = poser(f, `${q}d${i}`, 'disjoncteur', d, ...milieu(f, q));
    for (const q of DIFFS) for (const [i, [, type, p]] of sous.entries()) f = poser(f, `${q}r${i}`, type, p, ...milieu(f, `${q}d${i}`));
    juste(f);
    for (const q of DIFFS) for (const [i, [, , , fin]] of sous.entries()) expect(lu(f, `${q}r${i}`)).toMatch(new RegExp(`^L\\d ${fin}$`));
  }, 20000);
});

describe('multifilaire libre : ce qu’on remplit', () => {
  const lignes = (type: string, p: P) => lignesTexte({ id: 'x', type, x: 0, y: 0, p });
  it('un nombre seul reçoit son unité ; ce qui est écrit en entier reste tel quel ; vide : rien', () => {
    expect(lignes('differentiel', { calibre: '125', sensibilite: '300', classe: 'A' })).toEqual(['125 A', '300 mA', 'type A']);
    expect(lignes('disjoncteur', { calibre: '16 A', courbe: 'C', pouvoir: '4,5', cable: 'XVB 3G2,5' })).toEqual([
      'C 16 A',
      '4,5 kA',
      'XVB 3G2,5',
    ]);
    expect(lignes('disjoncteur-moteur', { calibre: '1,6 - 2,5 A' })).toEqual(['1,6 - 2,5 A']);
    expect(lignes('prise', { nom: 'Prises cuisine', texte: 'Niko\nblanc' })).toEqual(['Prises', 'cuisine', 'Niko', 'blanc']);
    expect(lignes('disjoncteur', {})).toEqual([]);
  });
  it('chaque protection a ses cases', () => {
    const cases = (type: string) => symboleLibre(type)!.champs.map((c) => c.cle);
    for (const type of ['differentiel', 'disjoncteur-differentiel'])
      expect(cases(type)).toEqual(expect.arrayContaining(['calibre', 'sensibilite', 'classe', 'poles', 'neutre']));
    for (const type of ['disjoncteur', 'disjoncteur-puissance', 'disjoncteur-differentiel'])
      expect(cases(type)).toEqual(expect.arrayContaining(['calibre', 'courbe', 'pouvoir', 'cable']));
    for (const type of ['prise', 'lampe', 'luminaire', 'moteur-tri', 'appareil'])
      expect(cases(type)).toEqual(expect.arrayContaining(['nom', 'puissance', 'cable']));
  });
  it('tout rempli, sur une installation entière : aucun texte sur un autre, sur un appareil ou sur un fil', () => {
    let f = base('barres');
    const sous: [P, string, P][] = [
      [MONO, 'prise', { nom: 'Prises cuisine', cable: 'XVB 3G2,5' }],
      [DEUX, 'appareil', { nom: 'Four', puissance: '3 kW', cable: 'XVB 3G4' }],
      [TRI, 'moteur-tri', { nom: 'Pompe', puissance: '1,5 kW', cable: 'XVB 4G2,5' }],
      [MONO, 'luminaire', { nom: 'Éclairage salon', cable: 'XVB 3G1,5' }],
    ];
    for (const q of DIFFS)
      for (const [i, [d]] of sous.entries())
        f = poser(f, `${q}d${i}`, 'disjoncteur', { ...d, calibre: '16', courbe: 'C', pouvoir: '4,5', cable: 'XVB 3G2,5' }, ...milieu(f, q));
    for (const q of DIFFS) for (const [i, [, type, p]] of sous.entries()) f = poser(f, `${q}r${i}`, type, p, ...milieu(f, `${q}d${i}`));
    f = {
      ...f,
      elements: f.elements.map((e) =>
        e.type === 'differentiel' ? { ...e, p: { ...e.p, calibre: '125', sensibilite: '300', classe: 'A' } } : e,
      ),
    };
    const m = m1(f);
    const touche = (a: Zone, b: Zone) =>
      a.x < b.x + b.l - 0.05 && b.x < a.x + a.l - 0.05 && a.y < b.y + b.h - 0.05 && b.y < a.y + a.h - 0.05;
    const textes = f.elements.flatMap((e) => {
      const svg = elementSvg(m, e);
      const mots = [...svg.matchAll(/<text[^>]*>([^<]*)</g)].map((x) => x[1]!);
      return zonesTextes(svg).map((z, i) => ({ z, mot: mots[i]!, id: e.id }));
    });
    const gros = textes.filter((t) => lignesTexte(ici(f, t.id)).includes(t.mot) || /^[A-Z]+\d+$/.test(t.mot));
    const defauts: string[] = [];
    for (const t of gros) {
      for (const e of f.elements) if (e.id !== t.id && touche(t.z, boiteDe(e))) defauts.push(`${t.id} « ${t.mot} » sur ${e.id}`);
      for (const u of textes) if (u !== t && touche(t.z, u.z)) defauts.push(`${t.id} « ${t.mot} » sur le texte « ${u.mot} » de ${u.id}`);
      for (const w of f.fils)
        for (const [a, b] of segments(w.points)) {
          const z = {
            x: Math.min(a[0], b[0]) * 2.5,
            y: Math.min(a[1], b[1]) * 2.5,
            l: Math.abs(a[0] - b[0]) * 2.5 + 0.1,
            h: Math.abs(a[1] - b[1]) * 2.5 + 0.1,
          };
          if (touche(t.z, z)) defauts.push(`${t.id} « ${t.mot} » sur un fil`);
        }
    }
    if (process.env.IMAGE) writeFileSync(process.env.IMAGE, feuilleSvg(m, f));
    expect(defauts).toEqual([]);
  }, 20000);
});

describe('cabine, tableau général et ses tableaux (28/12/2026)', () => {
  it('la terre des tableaux vient des barres du tableau général, même si la cabine a déjà sa ligne de terre', () => {
    let f: FeuilleLibre = { id: 'f', titre: '', elements: [], fils: [], notes: [] };
    const poser = (repere: string, type: string, p: ElementLibre['p'], sur?: string) => {
      const sous = sur && bornesDe(f.elements.find((e) => e.repere === sur)!)[0]!.point;
      const [x, y] = sous ? [sous[0] * 2.5, sous[1] * 2.5 + 5] : [50, 12];
      f = placerPartout({ feuilles: [f] }, f, { id: repere, type, x: 0, y: 0, repere, p }, x, y, { relier: true, large: false }).feuille;
    };
    const quatre = { poles: 4, neutre: true };
    const pe = (repere: string, rang: number) => {
      const e = f.elements.find((x) => x.repere === repere)!;
      const b = bornesDe(e).filter((x) => x.nom === 'PE')[rang]!;
      return { point: b.point, potentiel: reseauDe([f]).potentiels.get(cleBorne(e, b.rang)) };
    };
    poser('T1', 'cabine-ht', { neutre: true, terre: true });
    poser('Q1', 'disjoncteur-puissance', quatre, 'T1');
    poser('TGBT', 'tableau', { entree: 'tri' }, 'Q1');
    f = { ...f, fils: [...f.fils, { id: 'pe', points: [pe('T1', 0).point, pe('TGBT', 0).point] }] };
    expect(pe('TGBT', 0).potentiel).toBe(pe('T1', 0).potentiel);
    for (const q of ['Q2', 'Q3', 'Q4']) poser(q, 'disjoncteur', quatre, 'TGBT');
    for (const k of [1, 2, 3]) poser(`TD${k}`, 'tableau', { entree: 'tri' }, `Q${k + 1}`);
    for (const k of [1, 2, 3]) expect(pe(`TD${k}`, 0).potentiel).toBe(pe('TGBT', 1).potentiel);
  });
});
