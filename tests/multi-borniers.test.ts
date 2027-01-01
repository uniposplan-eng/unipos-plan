// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire dessiné à la main : le plan de raccordement des borniers dit la même chose que les feuilles.

import { describe, expect, it } from 'vitest';
import { construirePages, OPTIONS_PAR_DEFAUT } from '../src/impression/pages';
import { nouveauDocument } from '../src/modele/document';
import type { ElementLibre, FeuilleLibre, FilLibre, MultiLibre, PointLibre } from '../src/modele/types';
import { aDesBornes, borniersDe, planDesBorniers } from '../src/multi/borniers';
import { controler } from '../src/multi/controles';
import { feuillesDuMontage, MONTAGES } from '../src/multi/montages';
import { nomDevant, numerosDeFils } from '../src/multi/reperes';
import { conducteurDuFil, reseauDe } from '../src/multi/reseau';

const vide: MultiLibre = { feuilles: [] };
const montage = (cle: string, m = vide): MultiLibre => ({
  ...m,
  feuilles: [
    ...m.feuilles,
    ...feuillesDuMontage(
      m,
      MONTAGES.find((x) => x.cle === cle)!,
    ),
  ],
});
let k = 0;
const e = (type: string, x: number, y: number, plus: Partial<ElementLibre> = {}): ElementLibre => ({ id: `e${++k}`, type, x, y, ...plus });
const fil = (...points: PointLibre[]): FilLibre => ({ id: `f${++k}`, points });
const feuille = (elements: ElementLibre[], fils: FilLibre[]): FeuilleLibre => ({ id: `p${++k}`, titre: '', elements, fils, notes: [] });

describe('plan de raccordement des borniers', () => {
  it('disjoncteur, deux bornes, alimentation : d’où vient chaque fil, sa borne, où il part', () => {
    const m = montage('circuits-bornier');
    const [x1, ...autres] = borniersDe(m);
    expect(autres).toEqual([]);
    expect(x1!.nom).toBe('X1');
    expect(x1!.bornes.map((b) => b.numero)).toEqual(Array.from({ length: 12 }, (_, i) => String(i + 1)));
    expect(x1!.bornes.slice(0, 4).map(({ de, vers, fil: f, terre }) => [de, vers, f, terre ?? false])).toEqual([
      ['Q2, borne 2', 'Éclairage hall', 'L1', false],
      ['Q2, borne N', 'Éclairage hall', 'N', true],
      ['Q3, borne 2', 'Alimentation prises hall', 'L1', false],
      ['Q3, borne N', 'Alimentation prises hall', 'N', true],
    ]);
    expect(controler(m, (x) => x.repere ?? '')).toEqual([]);
  });

  it('un second coffret continue la numérotation, et le plan suit les deux feuilles', () => {
    const m = montage('circuits-bornier', montage('circuits-bornier'));
    const [x1] = borniersDe(m);
    expect(x1!.bornes).toHaveLength(24);
    expect(new Set(x1!.bornes.map((b) => b.numero)).size).toBe(24);
    expect(new Set(x1!.bornes.map((b) => b.lieu.split('.')[0]))).toEqual(new Set(['1', '2']));
  });

  it('sans borne : aucun plan, ni à l’écran ni sur le papier', () => {
    const m = montage('circuits-ecrits');
    expect(aDesBornes(m)).toBe(false);
    expect(planDesBorniers(m)).toEqual([]);
    const seul = { ...OPTIONS_PAR_DEFAUT, schema: false, plan: false, listeCircuits: false, legende: false };
    const pages = (multiLibre: MultiLibre) => construirePages({ ...nouveauDocument(), multiLibre }, seul).length;
    expect(pages(m)).toBe(1);
    expect(pages(montage('circuits-bornier'))).toBe(2);
  });

  it('deux bornes côte à côte : X1 écrit une fois ; un autre bornier porte son nom', () => {
    const l = [e('borne', 10, 10), e('borne', 12, 10), e('borne', 14, 10, { p: { bornier: 'X2' } }), e('borne', 30, 10)];
    const m = { feuilles: [feuille(l, [])] };
    expect(l.map((x) => nomDevant(m, x))).toEqual(['X1', '', 'X2', 'X1']);
  });

  it('un moteur dehors, dessiné au-dessus de ses bornes : le coffret reste à gauche du plan', () => {
    const q = e('disjoncteur', 10, 30, { repere: 'Q1', p: { poles: 1 }, rot: 180 });
    const b = e('borne', 10, 20, { p: { numero: '7' } });
    const lampe = e('lampe', 10, 5, { repere: 'H1' });
    const m = { feuilles: [feuille([q, b, lampe], [fil([10, 22], [10, 26]), fil([10, 9], [10, 20])])] };
    const [x1] = borniersDe(m);
    expect(x1!.bornes).toHaveLength(1);
    expect(x1!.bornes[0]!.de).toMatch(/^Q1/);
    expect(x1!.bornes[0]!.vers).toMatch(/^H1/);
  });

  it('bornes reliées à rien, sans numéro, au même numéro : le plan les montre toutes, sans rien inventer', () => {
    const l = [
      e('borne', 10, 10, { p: { numero: '10' } }),
      e('borne', 20, 10, { p: { numero: '9' } }),
      e('borne', 30, 10),
      e('borne', 40, 10, { p: { numero: '9' } }),
    ];
    const [x1] = borniersDe({ feuilles: [feuille(l, [])] });
    expect(x1!.bornes.map((b) => [b.numero, b.de, b.vers])).toEqual([
      ['9', '', ''],
      ['9', '', ''],
      ['10', '', ''],
      ['', '', ''],
    ]);
    expect(planDesBorniers({ feuilles: [feuille(l, [])] })).toHaveLength(1);
  });

  it('un fil garde son numéro des deux côtés d’une borne', () => {
    const m = montage('circuits-bornier');
    const no = numerosDeFils(m);
    const f = m.feuilles[0]!;
    for (const b of f.elements.filter((x) => x.type === 'borne')) {
      const cotes = [b.y, b.y + 2].map((y) => f.fils.find((w) => w.points.some((p) => p[0] === b.x && p[1] === y))!);
      expect(no.get(cotes[0]!.id)).toBe(no.get(cotes[1]!.id));
    }
    expect(borniersDe({ ...m, numerosFils: true })[0]!.bornes[0]!.fil).toBe(
      no.get(f.fils.find((w) => w.points.some((p) => p[1] === 38))!.id),
    );
  });

  it('un numéro tapé passe la borne ; deux numéros tapés, un de chaque côté, restent chacun chez soi', () => {
    const b = [e('borne', 10, 20, { p: { numero: '1' } }), e('borne', 20, 20, { p: { numero: '2' } })];
    const [ha, ba, hb, bb] = [fil([10, 10], [10, 20]), fil([10, 22], [10, 30]), fil([20, 10], [20, 20]), fil([20, 22], [20, 30])];
    const fils = [{ ...ha!, numero: '101' }, { ...ba!, numero: '55' }, hb!, { ...bb!, numero: '7' }];
    for (const ordre of [fils, [...fils].reverse()]) {
      const no = numerosDeFils({ feuilles: [feuille(b, ordre)] });
      expect(fils.map((w) => no.get(w.id))).toEqual(['101', '55', '7', '7']);
    }
  });

  it('beaucoup de bornes : plusieurs feuilles, chaque borne une seule fois', () => {
    let m = vide;
    for (let i = 0; i < 9; i++) m = montage('circuits-bornier', m);
    const pages = planDesBorniers(m);
    expect(pages.length).toBeGreaterThan(1);
    const vues = pages.flatMap((s) => [...s.matchAll(/font-weight="700" text-anchor="middle">(\d+)</g)].map((x) => Number(x[1])));
    expect(vues).toEqual(Array.from({ length: 108 }, (_, i) => i + 1));
  });
});

it('derrière une borne de terre, le fil reste vert-jaune même si le dossier mesure un courant', () => {
  const suite = fil([5, 4], [5, 7]);
  const terres = feuille(
    [e('potentiel', 5, 1, { p: { nom: 'PE' } }), e('borne', 5, 2, { p: { terre: true } }), e('prise', 1, 7, { p: { genre: '2P+T' } })],
    [fil([5, 1], [5, 2]), suite],
  );
  for (const m of [vide, montage('mesure-courant')]) {
    const r = reseauDe([...m.feuilles, terres]);
    expect(conducteurDuFil(r, suite)).toBe('PE');
    // Le fil de l'ampèremètre porte du courant : il n'est pas de la couleur de la terre, l'autre côté si.
    const mesure = m.feuilles.flatMap((f) => f.fils).filter((w) => w.points.some(([, y]) => y > 28 && y < 36));
    const pe = mesure.filter((w) => conducteurDuFil(r, w) === 'PE').length;
    if (m !== vide) expect(pe > 0 && pe < mesure.length).toBe(true);
    // Même du côté mis à la terre : seul le fil qui descend à la terre est vert-jaune (RGIE 5.1.6.2).
    if (m !== vide) expect(pe).toBe(3);
  }
});

it('un court-circuit est montré sur la feuille où il se trouve, pas sur la première que sa barre traverse', () => {
  const barre = (nom: string, y: number) => e('potentiel', 1, y, { p: { nom } });
  const saine = feuille([barre('L1', 2), barre('L2', 4)], [fil([1, 2], [20, 2]), fil([1, 4], [20, 4])]);
  const fautive = feuille([barre('L1', 2), barre('L2', 4)], [fil([1, 2], [20, 2]), fil([1, 4], [20, 4]), fil([9, 2], [9, 4])]);
  const courts = controler({ feuilles: [saine, fautive] }, (x) => x.type).filter((c) => c.grave);
  expect(courts.map((c) => c.feuille)).toEqual([fautive.id]);
});

it('page de garde : « domestique » seulement avec un schéma unifilaire', () => {
  const doc = { ...nouveauDocument(), multiLibre: montage('circuits-bornier') };
  const garde = (schema: boolean) => construirePages(doc, { ...OPTIONS_PAR_DEFAUT, garde: true, schema })[0]!.svg;
  expect(garde(false)).toContain('Installation électrique à basse tension');
  expect(garde(true)).toContain('Installation domestique à basse tension');
});
