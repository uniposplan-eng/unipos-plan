// @vitest-environment node
// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Trajets des câbles : les règles de l'auteur du 20/12/2026, une par une (RAPPORTS.md, point 10).

import { describe, expect, it } from 'vitest';
import { trajetsDuPlan } from '../src/materiel/trajets';
import type { ElementPlan, PagePlan, Point } from '../src/modele/plan';
import type { FaconCable } from '../src/plan/chemin';

let n = 0;
const p = (x: number, y: number): Point => ({ x, y });
const mur = (a: Point, b: Point): ElementPlan => ({ id: `m${++n}`, type: 'mur', p1: a, p2: b, epaisseur: 100, fleche: 0 });
const porte = (a: Point, b: Point) =>
  ({ id: `p${++n}`, type: 'porte', p1: a, p2: b, epaisseur: 100, modele: 'pivotante', sens: 'droite', retournee: false }) as ElementPlan;
const nom = (texte: string, position: Point, apparent = false) =>
  ({ id: `t${++n}`, type: 'texte', texte, position, taille: 200, ...(apparent ? { apparent } : {}) }) as unknown as ElementPlan;
const page = (titre: string, ...elements: ElementPlan[]) => ({ id: titre, titre, elements, symboles: [] }) as unknown as PagePlan;
const tour = () => [mur(p(0, 0), p(10000, 0)), mur(p(10000, 0), p(10000, 6000)), mur(p(10000, 6000), p(0, 6000)), mur(p(0, 6000), p(0, 0))];
/** Deux pièces de 5 m sur 6 m, une porte de 1 m entre elles, à 4 m du haut. */
const maison = () => [...tour(), mur(p(5000, 0), p(5000, 6000)), porte(p(5000, 4000), p(5000, 5000))];
const trajets = (pages: PagePlan[], facon: FaconCable = 'court', facteur: number | null = 1) =>
  trajetsDuPlan(pages, () => facteur, 2.8, facon);
const en = (x: number, y: number, i = 0) => ({ page: i, position: p(x, y) });

describe('trajets des câbles', () => {
  it('alimentation : au plus court ou le long des murs, au choix ; jamais à travers le mur', () => {
    const a = en(4000, 1000);
    const b = en(6000, 1000);
    const court = trajets([page('Rez', ...maison())]).entre(a, b);
    const murs = trajets([page('Rez', ...maison())], 'murs').entre(a, b);
    expect(court.metres).toBeGreaterThan(6.32);
    expect(court.metres).toBeLessThan(6.4);
    expect(murs.metres).toBeGreaterThan(court.metres);
    expect(court.repli).toBeUndefined();
  });

  it('pontage dans la même pièce : le long du mur dans les deux façons (son exemple : prises tous les 2 m)', () => {
    for (const f of ['court', 'murs'] as const) {
      const t = trajets([page('Rez', ...maison())], f);
      expect(t.entre(en(500, 50), en(2500, 50), 'pontage').metres).toBeCloseTo(2.1, 3);
      // Mur d'en face : par les murs, pas en diagonale.
      expect(t.entre(en(2500, 50), en(2500, 5950), 'pontage').metres).toBeGreaterThan(10.9);
    }
    const t = trajets([page('Rez', ...maison())]);
    // Vers une lampe au milieu du plafond : tout droit. Vers l'autre pièce : par la porte.
    expect(t.entre(en(2500, 50), en(2500, 3000), 'pontage').metres).toBeCloseTo(2.95, 3);
    expect(t.entre(en(4950, 1000), en(5050, 1000), 'pontage').metres).toBeLessThan(6.2);
  });

  it('pièce apparente : le long des murs dès la porte, même au plus court ; la part apparente s’arrête à la porte', () => {
    const pg = page('Rez', ...maison(), nom('Séjour', p(2500, 3000)), nom('Cave', p(7500, 2500), true));
    const t = trajets([pg]);
    const a = en(4000, 4500);
    const b = en(9000, 50);
    const x = t.entre(a, b);
    const droit = trajets([page('Rez', ...maison())]).entre(a, b);
    expect(x.metres).toBeGreaterThan(droit.metres + 1);
    expect(x.apparent).toBeGreaterThan(x.metres - 1.2);
    expect(x.apparent).toBeLessThan(x.metres - 0.8);
    expect(t.enApparent(b)).toBe(true);
    expect(t.enApparent(a)).toBe(false);
    // Le mur est commun aux deux pièces : un câble du séjour n'est pas en apparent, même en longeant les murs.
    expect(trajets([pg], 'murs').entre(en(4950, 500), en(4950, 3500)).apparent).toBe(0);
    expect(trajets([pg], 'murs').entre(en(5050, 500), en(5050, 3500)).apparent).toBeGreaterThan(2.8);
  });

  it('carport ouvert en apparent : à angle droit sous le carport', () => {
    const elements = [...maison(), porte(p(10000, 1000), p(10000, 2000)), nom('Carport', p(13000, 2000), true)];
    const pg = { ...page('Rez', ...elements), symboles: [{ noeudId: 'x', position: p(14000, 3000) }] } as unknown as PagePlan;
    const x = trajets([pg]).entre(en(9000, 1500), en(14000, 3000));
    expect(x.repli).toBeUndefined();
    expect(x.apparent).toBeCloseTo(1.15 + 0.35, 1);
    expect(x.apparent).toBeLessThan(x.metres);
  });

  it('point dehors contre la façade : le mur extérieur est percé ; plus loin, ou à l’intérieur, jamais', () => {
    const sortie = porte(p(10000, 5000), p(10000, 6000));
    const t = trajets([page('Rez', ...maison(), sortie)]);
    // Compteur dehors, coffret juste derrière le mur : tout droit au lieu du tour par la porte.
    expect(t.entre(en(9900, 1000), en(10200, 1000)).metres).toBeCloseTo(0.3, 1);
    expect(t.entre(en(10200, 1000), en(9900, 1000)).metres).toBeCloseTo(0.3, 1);
    // Lampe de façade depuis l'autre pièce : par la porte intérieure, puis à travers la façade.
    const facade = t.entre(en(4000, 1000), en(6000, -100)).metres;
    expect(facade).toBeGreaterThan(6.3);
    expect(facade).toBeLessThan(8.5);
    // Sans porte extérieure non plus : pas de mesure de secours.
    expect(trajets([page('Rez', ...maison())]).entre(en(9000, 1000), en(10200, 1000)).repli).toBeUndefined();
    // Lampe dans le jardin, à 3 m : par la porte extérieure.
    expect(t.entre(en(9900, 1000), en(13000, 1000)).metres).toBeGreaterThan(8);
    // 60 cm en vrai : un plan dessiné deux fois trop petit compte 30 cm sur le dessin.
    expect(trajets([page('Rez', ...maison())], 'court', 2).entre(en(9000, 1000), en(10450, 1000)).repli).toBe('porte');
    // Un mur intérieur n'est jamais percé, même entre deux points dos à dos.
    expect(t.entre(en(4950, 1000), en(5050, 1000)).metres).toBeGreaterThan(5.9);
  });

  it('enterré : tout droit ; terre : tout droit dehors, par les portes dedans', () => {
    const t = trajets([page('Rez', ...maison())]);
    expect(t.entre(en(9000, 3000), en(13000, 6000), 'droit').metres).toBeCloseTo(5, 6);
    expect(t.terre(en(9000, 3000), en(13000, 6000)).metres).toBeCloseTo(5, 6);
    expect(t.terre(en(4000, 1000), en(6000, 1000)).metres).toBeGreaterThan(6);
  });

  it('étages : tout droit vers le haut, ou par l’escalier dessiné quand c’est le seul chemin', () => {
    const escalier = () => ({ id: `e${++n}`, type: 'escalier', p1: p(8000, 5000), p2: p(9000, 5000), largeur: 900 }) as ElementPlan;
    const droit = trajets([page('Rez', ...tour(), escalier()), page('1er étage', ...tour(), escalier())]);
    expect(droit.entre(en(1000, 5000), en(1000, 5000, 1)).metres).toBeCloseTo(2.8, 3);
    expect(droit.entre(en(1000, 5000), en(4000, 1000, 1)).metres).toBeCloseTo(5 + 2.8, 3);
    // Au-dessus du départ et sous l'arrivée, une pièce sans porte : par l'escalier, à droite de la maison.
    const cloison = () => mur(p(5000, 0), p(5000, 6000));
    const rez = page('Rez', ...tour(), escalier());
    const haut = page('1er étage', ...tour(), cloison(), escalier());
    const x = trajets([rez, haut]).entre(en(8500, 1000), en(8500, 2000, 1));
    expect(x.repli).toBeUndefined();
    const abri = () => [
      mur(p(12000, 0), p(14000, 0)),
      mur(p(14000, 0), p(14000, 3000)),
      mur(p(14000, 3000), p(12000, 3000)),
      mur(p(12000, 3000), p(12000, 0)),
    ];
    // Départ dans une annexe que seule une porte relie à l'escalier, rien au-dessus d'elle.
    const annexe = page(
      'Rez',
      ...tour(),
      porte(p(10000, 1000), p(10000, 2000)),
      ...abri(),
      porte(p(12000, 1000), p(12000, 2000)),
      escalier(),
    );
    const y = trajets([annexe, page('1er étage', ...tour(), cloison(), escalier())]).entre(en(13000, 1500), en(9000, 1000, 1));
    expect(y.repli).toBeUndefined();
    expect(y.metres).toBeGreaterThan(2.8 + 4);
    expect(y.metres).toBeLessThan(2.8 + 12);
    // Aucun chemin : pièce fermée sur les deux étages, sans porte.
    expect(
      trajets([page('Rez', ...tour(), cloison()), page('1er étage', ...tour(), cloison())]).entre(en(1000, 1000), en(9000, 1000, 1)).repli,
    ).toBe('porte');
  });

  it('pas de porte ou pas de murs : à angle droit, et dit ; sans échelle : longueur inconnue', () => {
    const ferme = page('Rez', ...tour(), mur(p(5000, 0), p(5000, 6000)));
    expect(trajets([ferme]).entre(en(4000, 1000), en(6000, 2000))).toMatchObject({ metres: 3, repli: 'porte' });
    expect(trajets([page('Rez')]).entre(en(4000, 1000), en(6000, 2000))).toMatchObject({ metres: 3, repli: 'murs' });
    expect(trajets([page('Rez', ...maison())], 'court', null).entre(en(0, 0), en(1, 1)).metres).toBeNaN();
    // L'échelle multiplie la longueur.
    expect(trajets([ferme], 'court', 2).entre(en(1000, 1000), en(4000, 5000)).metres).toBeCloseTo(10, 6);
  });
});
