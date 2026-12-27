// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : un tableau posé sous ce qui l'alimente reçoit ses lignes, par le nom des bornes (23/12/2026).

import { describe, expect, it } from 'vitest';
import type { ElementLibre, FeuilleLibre, MultiLibre } from '../src/modele/types';
import { placerEtAlimenter, relierTout } from '../src/multi/alimentation';
import { boiteDe } from '../src/multi/catalogue';
import { etendue, tailleDe } from '../src/multi/format';
import { appareilNeuf } from '../src/multi/reperes';
import { bornesDe, boutsLibres, cleBorne, reseauDe } from '../src/multi/reseau';

const vide = (): MultiLibre => ({ feuilles: [{ id: 'f', titre: '', elements: [], fils: [], notes: [] }] });
const el = (type: string, x: number, y: number, p: ElementLibre['p'] = {}, repere = ''): ElementLibre => ({
  id: repere || `${type}-${x}-${y}`,
  type,
  x,
  y,
  p,
  repere,
});
/** Posé comme à la souris : centré en (x, y), en pas. */
const poser = (m: MultiLibre, type: string, p: ElementLibre['p'], x: number, y: number) => {
  const f = m.feuilles[0]!;
  const pose = placerEtAlimenter(m, f, appareilNeuf(m, { id: `${type}-${f.elements.length}`, type, x: 0, y: 0, p }), x * 2.5, y * 2.5, {
    relier: true,
    large: false,
  });
  return { m: { feuilles: [pose.feuille] }, f: pose.feuille, e: pose.element, pose };
};
const conducteurs = (f: FeuilleLibre, id: string, cote = 'haut') => {
  const r = reseauDe([f]);
  const e = f.elements.find((x) => x.id === id)!;
  return bornesDe(e)
    .filter((b) => b.cote === cote)
    .map((b) => `${b.nom}:${r.conducteurs.get(r.potentiels.get(cleBorne(e, b.rang)) ?? '') ?? '-'}`)
    .join(' ');
};
/** Chaque borne du haut est au même potentiel que la borne du bas du même nom de la source. */
const relie = (f: FeuilleLibre, id: string, source: string) => {
  const r = reseauDe([f]);
  const de = (i: string, cote: string) => bornesDe(f.elements.find((x) => x.id === i)!).filter((b) => b.cote === cote);
  const pot = (b: ReturnType<typeof de>[number]) => r.potentiels.get(cleBorne(b.element, b.rang));
  return de(id, 'haut')
    .map((b) => de(source, 'bas').find((s) => pot(s) === pot(b))?.nom ?? '-')
    .join(' ');
};
const propre = (f: FeuilleLibre) => {
  expect(reseauDe([f]).courts.size).toBe(0);
  expect(boutsLibres(f).fils.filter(({ fil }) => fil.points[0]![1] !== fil.points.at(-1)![1])).toEqual([]);
  const b = f.elements.map(boiteDe);
  b.forEach((p, i) =>
    b
      .slice(i + 1)
      .forEach((q) => expect(p.x < q.x + q.l - 0.1 && q.x < p.x + p.l - 0.1 && p.y < q.y + q.h - 0.1 && q.y < p.y + p.h - 0.1).toBe(false)),
  );
  const [t, e] = [tailleDe(f), etendue(f)];
  expect(e.l <= t.l && e.h <= t.h).toBe(true);
};
const TRI = { entree: 'tri', terre: true };
const MONO = { entree: 'mono', terre: true };
/** Sa feuille du 23/12 au soir, telle qu'il l'a laissée ouverte : rien n'est relié. */
const saFeuille = (): FeuilleLibre => ({
  id: 'f',
  titre: '',
  elements: [
    el('compteur-energie', 3, 6, { entree: 'tri' }, 'P1'),
    el('tableau', 2, 25, TRI, 'TD1'),
    el('tableau', 2, 43, MONO, 'TD2'),
    el('tableau', 32, 43, MONO, 'TD3'),
    el('tableau', 59, 43, MONO, 'TD4'),
  ],
  fils: [],
  notes: [],
});
const FILS = { TD2: 'L1 N PE', TD3: 'L2 N PE', TD4: 'L3 N PE' };

describe('compteur, tableau principal et tableaux divisionnaires', () => {
  it('sa feuille : « Tout relier » relie les quatre tableaux, chaque TD mono sur sa phase', () => {
    const f = saFeuille();
    const { feuille, relies } = relierTout({ feuilles: [f] }, f);
    expect(relies).toBe(4);
    expect(feuille.elements).toHaveLength(5);
    expect(relie(feuille, 'TD1', 'P1')).toBe('L1 L2 L3 N -');
    for (const [id, c] of Object.entries(FILS)) expect(relie(feuille, id, 'TD1')).toBe(c);
    expect(conducteurs(feuille, 'TD3')).toBe('L:L2 N:N PE:PE');
    propre(feuille);
    expect(relierTout({ feuilles: [feuille] }, feuille).relies).toBe(0);
  });

  it('les mêmes gestes depuis une feuille vide : chaque tableau se relie en le posant', () => {
    let r = poser(vide(), 'compteur-energie', { entree: 'tri' }, 7, 8);
    const p1 = r.e.id;
    r = poser(r.m, 'tableau', TRI, 7, 28);
    const td1 = r.e.id;
    expect(relie(r.f, td1, p1)).toBe('L1 L2 L3 N -');
    for (const [x, c] of [
      [6, 'L1 N PE'],
      [35, 'L2 N PE'],
      [62, 'L3 N PE'],
      [85, 'L1 N PE'],
    ] as const) {
      r = poser(r.m, 'tableau', MONO, x, 48);
      expect(relie(r.f, r.e.id, td1)).toBe(c);
      expect(Math.abs(boiteDe(r.e).x / 2.5 + boiteDe(r.e).l / 5 - x)).toBeLessThan(5);
      propre(r.f);
    }
    expect(r.f.elements).toHaveLength(6);
  });

  it('dans l’autre ordre : le compteur posé en dernier alimente ce qui attendait', () => {
    const f = { ...saFeuille(), elements: saFeuille().elements.slice(1) };
    const r = poser({ feuilles: [relierTout({ feuilles: [f] }, f).feuille] }, 'compteur-energie', { entree: 'tri' }, 7, 14);
    expect(relie(r.f, 'TD1', r.e.id)).toBe('L1 L2 L3 N -');
    propre(r.f);
  });

  it('décalé de -12 à 12 pas : toujours les bornes du même nom, jamais croisées', () => {
    for (const [type, p, voulu] of [
      ['tableau', TRI, 'L1 L2 L3 N -'],
      ['tableau', MONO, 'L1 N -'],
      ['differentiel', { poles: 4, neutre: true }, 'L1 L2 L3 N'],
      ['disjoncteur', { poles: 2, neutre: true }, 'L1 N'],
    ] as const)
      for (let d = -12; d <= 12; d++) {
        const r0 = poser(vide(), 'compteur-energie', { entree: 'tri' }, 40, 8);
        const r = poser(r0.m, type, p, 40 + d, 28);
        const vu = relie(r.f, r.e.id, r0.e.id);
        // Trop loin de côté, un appareil ordinaire reste où on l'a mis, sans ligne ; un tableau se relie toujours.
        if (type === 'tableau' && p === MONO) expect(vu).toMatch(/^L[123] N -$/);
        else if (type === 'disjoncteur' && Math.abs(d) < 4) expect(vu).toMatch(/^L[123] N$/);
        else if (type === 'tableau' || Math.abs(d) < 4) expect([type, d, vu]).toEqual([type, d, voulu]);
        else expect(vu).toMatch(voulu === 'L1 N' ? /^(L[123] N|- -)$/ : /^(L1 L2 L3 N|- - - -)$/);
        propre(r.f);
      }
  });

  it('un tableau à côté du premier, sous le même compteur : pris sur les mêmes lignes', () => {
    for (const x of [15, 75]) {
      let r = poser(vide(), 'compteur-energie', { entree: 'tri' }, 45, 8);
      const p1 = r.e.id;
      r = poser(r.m, 'tableau', TRI, 45, 30);
      r = poser(r.m, 'tableau', TRI, x, 30);
      expect(relie(r.f, r.e.id, p1)).toBe('L1 L2 L3 N -');
      propre(r.f);
    }
  });

  it('lâché sur le tableau principal : en dessous, à la suite', () => {
    let r = poser(vide(), 'tableau', TRI, 10, 15);
    const td1 = r.e;
    for (const c of ['L1 N PE', 'L2 N PE', 'L3 N PE']) {
      const b = boiteDe(r.f.elements.find((e) => e.id === td1.id)!);
      r = poser(r.m, 'tableau', MONO, (b.x + b.l / 2) / 2.5, (b.y + b.h / 2) / 2.5);
      expect(relie(r.f, r.e.id, td1.id)).toBe(c);
      propre(r.f);
    }
  });

  it('sans arrivée au-dessus du compteur : un différentiel et des disjoncteurs mono sous le tableau, bien reliés', () => {
    let r = poser(vide(), 'compteur-energie', { entree: 'tri' }, 7, 8);
    r = poser(r.m, 'tableau', TRI, 7, 28);
    const sur = () => r.f.elements.find((e) => e.type === 'tableau')!;
    const lacher = (type: string, p: ElementLibre['p']) => {
      const b = boiteDe(sur());
      r = poser(r.m, type, p, (b.x + b.l / 2) / 2.5, (b.y + b.h / 2) / 2.5);
      return conducteurs(r.f, r.e.id);
    };
    expect(lacher('differentiel', { poles: 4, neutre: true })).toBe('1:L1 3:L2 5:L3 N:N');
    expect(['disjoncteur', 'disjoncteur', 'disjoncteur', 'disjoncteur'].map((x) => lacher(x, { poles: 2, neutre: true }))).toEqual([
      '1:L1 N:N',
      '1:L2 N:N',
      '1:L3 N:N',
      '1:L1 N:N',
    ]);
    propre(r.f);
  });

  it('un disjoncteur mono lâché sur un différentiel : jamais son neutre dans la ligne d’une phase', () => {
    let r = poser(vide(), 'compteur-energie', { entree: 'tri' }, 40, 8);
    r = poser(r.m, 'differentiel', { poles: 4, neutre: true }, 40, 28);
    const b = boiteDe(r.e);
    for (const haut of [0.3, 0.7]) {
      const s = poser(r.m, 'disjoncteur', { poles: 2, neutre: true }, (b.x + b.l / 2) / 2.5, (b.y + b.h * haut) / 2.5);
      expect(conducteurs(s.f, s.e.id)).toBe('1:L1 N:N');
      propre(s.f);
    }
  });

  it('un tableau triphasé sous un mono n’est pas relié ; rien non plus sans rien au-dessus', () => {
    const r = poser(vide(), 'tableau', MONO, 20, 12);
    expect(poser(r.m, 'tableau', TRI, 20, 40).f.fils).toEqual([]);
    expect(poser(vide(), 'tableau', TRI, 20, 40).f.fils).toEqual([]);
  });

  it('« Relier seul » éteint : rien n’est relié', () => {
    const r = poser(vide(), 'compteur-energie', { entree: 'tri' }, 7, 8);
    const p = placerEtAlimenter(r.m, r.f, el('tableau', 0, 0, TRI, 'x'), 7 * 2.5, 28 * 2.5, { relier: false, large: false });
    expect(p.feuille.fils).toEqual([]);
  });
});
