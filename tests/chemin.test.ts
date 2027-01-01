// @vitest-environment node
// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Chemin des câbles sur le plan : par les portes ou le long des murs, jamais à travers un mur (règle de l'auteur
// du 20/12/2026). Maison d'essai : 10 m sur 6 m, un mur au milieu avec une porte en bas.

import { describe, expect, it } from 'vitest';
import type { ElementPlan, PagePlan, Point } from '../src/modele/plan';
import { longueurMur, sommetArc } from '../src/plan/geometrie';
import { cheminsDeLaPage, enMorceaux, type FaconCable } from '../src/plan/chemin';

let n = 0;
const p = (x: number, y: number): Point => ({ x, y });
const mur = (a: Point, b: Point, fleche = 0): ElementPlan => ({ id: `m${++n}`, type: 'mur', p1: a, p2: b, epaisseur: 100, fleche });
const porte = (a: Point, b: Point): ElementPlan => ({
  id: `p${++n}`,
  type: 'porte',
  p1: a,
  p2: b,
  epaisseur: 100,
  modele: 'pivotante',
  sens: 'droite',
  retournee: false,
});
const page = (...elements: ElementPlan[]) => ({ elements }) as unknown as PagePlan;
const contour = [mur(p(0, 0), p(10000, 0)), mur(p(10000, 0), p(10000, 6000)), mur(p(10000, 6000), p(0, 6000)), mur(p(0, 6000), p(0, 0))];
const cloison = mur(p(5000, 0), p(5000, 6000));
const ouverte = porte(p(5000, 4000), p(5000, 5000));
const longueur = (pg: PagePlan, a: Point, b: Point, f: FaconCable) => cheminsDeLaPage(pg)!.chemin(a, b, f)?.longueur ?? null;

describe('chemin des câbles', () => {
  it('au plus court : tout droit dans la pièce, par la porte vers la pièce d’à côté', () => {
    const pg = page(...contour, cloison, ouverte);
    expect(longueur(pg, p(1000, 1000), p(4000, 5000), 'court')).toBeCloseTo(5000, 3);
    const a = p(4000, 1000);
    const b = p(6000, 1000);
    const l = longueur(pg, a, b, 'court')!;
    // Jusqu'au bord de la porte et retour : 2 fois la diagonale (1 m, 3 m).
    expect(l).toBeGreaterThan(2 * Math.hypot(1000, 3000) - 1);
    expect(l).toBeLessThan(2 * Math.hypot(1000, 3000) + 60);
  });

  it('le long des murs : prises d’un même mur, coin, puis porte', () => {
    const pg = page(...contour, cloison, ouverte);
    // Mur de 5 m, prises tous les 2 m (son exemple) : 2 m, plus l'épaisseur jusqu'à la face.
    expect(longueur(pg, p(500, 50), p(2500, 50), 'murs')).toBeCloseTo(2100, 3);
    // Par le coin : 1 m puis 2 m.
    expect(longueur(pg, p(1000, 50), p(50, 2000), 'murs')).toBeCloseTo(3100, 3);
    // Deux côtés du mur du milieu, à 1 m du haut : 3 m jusqu'à la porte, le mur, 3 m.
    expect(longueur(pg, p(4950, 1000), p(5050, 1000), 'murs')).toBeCloseTo(6200, 3);
  });

  it('sans porte, une fenêtre ne laisse pas passer : aucun chemin', () => {
    const fenetre = { ...ouverte, id: 'f', type: 'fenetre' } as unknown as ElementPlan;
    for (const pg of [page(...contour, cloison), page(...contour, cloison, fenetre)])
      for (const f of ['court', 'murs'] as const) expect(longueur(pg, p(4000, 1000), p(6000, 1000), f)).toBeNull();
  });

  it('même pièce ou non, même en se voyant par la porte', () => {
    const c = cheminsDeLaPage(page(...contour, cloison, ouverte))!;
    expect(c.memePiece(p(1000, 1000), p(4000, 5000))).toBe(true);
    expect(c.memePiece(p(4000, 4500), p(6000, 4500))).toBe(false);
    expect(c.auMur(p(1000, 50))).toBe(true);
    expect(c.auMur(p(2500, 3000))).toBe(false);
  });

  it('cloison arrêtée à la face du mur : pas de fuite par le petit jour', () => {
    const courte = mur(p(5000, 60), p(5000, 5940));
    expect(longueur(page(...contour, courte), p(4950, 100), p(5050, 100), 'court')).toBeNull();
  });

  it('coffret dans l’axe du mur : accessible des deux côtés', () => {
    const pg = page(...contour, cloison, ouverte);
    expect(longueur(pg, p(5000, 1000), p(4000, 1000), 'court')).toBeCloseTo(1000, 3);
    expect(longueur(pg, p(5000, 1000), p(6000, 1000), 'court')).toBeCloseTo(1000, 3);
  });

  it('pièce en L : le câble contourne le coin', () => {
    const l = page(
      mur(p(0, 0), p(6000, 0)),
      mur(p(6000, 0), p(6000, 3000)),
      mur(p(6000, 3000), p(3000, 3000)),
      mur(p(3000, 3000), p(3000, 6000)),
      mur(p(3000, 6000), p(0, 6000)),
      mur(p(0, 6000), p(0, 0)),
    );
    const d = longueur(l, p(5000, 2000), p(2000, 5000), 'court')!;
    expect(d).toBeGreaterThan(2 * Math.hypot(2000, 1000) - 1);
    expect(d).toBeLessThan(2 * Math.hypot(2000, 1000) + 40);
    expect(cheminsDeLaPage(l)!.memePiece(p(5000, 2000), p(2000, 5000))).toBe(true);
  });

  it('mur rond : même arc que le dessin, des deux côtés, et plus d’un demi-cercle', () => {
    for (const f of [1000, -1000, 4500, -4500]) {
      const m = enMorceaux(p(10000, 0), p(10000, 6000), f);
      const s = sommetArc(p(10000, 0), p(10000, 6000), f);
      expect(Math.min(...m.map((q) => Math.hypot(q.x - s.x, q.y - s.y)))).toBeLessThan(1);
      const l = m.slice(1).reduce((x, q, i) => x + Math.hypot(q.x - m[i]!.x, q.y - m[i]!.y), 0);
      expect(l / longueurMur(p(10000, 0), p(10000, 6000), f)).toBeGreaterThan(0.99);
    }
  });

  it('mur rond bombé vers l’extérieur : le bombé est dans la maison, la porte ronde laisse passer', () => {
    const bombe = [1000, -1000].find((f) => sommetArc(p(10000, 0), p(10000, 6000), f).x > 10000)!;
    const trois = [contour[0]!, contour[2]!, contour[3]!];
    const rond = [...trois, mur(p(10000, 0), p(10000, 6000), bombe)];
    expect(longueur(page(...rond), p(5000, 3000), p(10800, 3000), 'court')).toBeCloseTo(5800, 3);
    expect(longueur(page(...rond), p(5000, 3000), p(12000, 3000), 'court')).toBeNull();
    // Bombé vers l'intérieur : 10,8 m est dehors.
    expect(longueur(page(...trois, mur(p(10000, 0), p(10000, 6000), -bombe)), p(5000, 3000), p(10800, 3000), 'court')).toBeNull();
    // Porte de 2 m au milieu du bombé, sur plusieurs morceaux de l'arc.
    const m = enMorceaux(p(10000, 0), p(10000, 6000), bombe);
    const [a, b] = [m[5]!, m[11]!];
    const corde = Math.hypot(a.x - b.x, a.y - b.y);
    const r = (6000 * 6000) / 4 / 2000 + 500;
    const fl = Math.sign(bombe) * (r - Math.sqrt(r * r - (corde * corde) / 4));
    const o = { ...(porte(a, b) as object), fleche: fl } as ElementPlan;
    for (const y of [2100, 3000, 3900]) expect(longueur(page(...rond, o), p(9000, y), p(12000, y), 'court')).toBeCloseTo(3000, 3);
  });

  it('plan pas à l’échelle : mêmes chemins, vingt fois plus petit ou dix fois plus grand', () => {
    for (const k of [0.05, 10]) {
      const q = (x: number, y: number) => p(x * k, y * k);
      const m = (a: Point, b: Point) => ({ ...mur(a, b), epaisseur: 100 * k }) as ElementPlan;
      const pg = page(
        m(q(0, 0), q(10000, 0)),
        m(q(10000, 0), q(10000, 6000)),
        m(q(10000, 6000), q(0, 6000)),
        m(q(0, 6000), q(0, 0)),
        m(q(5000, 60), q(5000, 5940)),
        { ...porte(q(5000, 4000), q(5000, 5000)), epaisseur: 100 * k } as ElementPlan,
      );
      expect(longueur(pg, q(4950, 1000), q(5050, 1000), 'murs')! / k).toBeCloseTo(6200, 0);
      expect(longueur(pg, q(4000, 1000), q(6000, 1000), 'court')! / k).toBeGreaterThan(6300);
    }
  });

  it('porte ou fenêtre dans un vide entre deux murs : la porte laisse passer, la fenêtre ferme', () => {
    const haut = mur(p(5000, 0), p(5000, 4000));
    const bas = mur(p(5000, 5000), p(5000, 6000));
    const f = { ...ouverte, id: 'f', type: 'fenetre' } as unknown as ElementPlan;
    const avec = cheminsDeLaPage(page(...contour, haut, bas, ouverte))!;
    expect(avec.chemin(p(4000, 4500), p(6000, 4500), 'court')!.longueur).toBeCloseTo(2000, 3);
    expect(avec.memePiece(p(4000, 4500), p(6000, 4500))).toBe(false);
    expect(avec.portes).toEqual({ dansUnMur: 0, horsMur: 1 });
    expect(longueur(page(...contour, haut, bas, f), p(4000, 4500), p(6000, 4500), 'court')).toBeNull();
  });

  it('coin pointu : dedans et dehors ne se confondent pas', () => {
    // Pièce en triangle très aigu, pointe à droite ; vingt points tout autour de la pointe.
    const c = cheminsDeLaPage(page(mur(p(0, 0), p(8000, 1000)), mur(p(8000, 1000), p(0, 2000)), mur(p(0, 2000), p(0, 0))))!;
    for (let i = -9; i <= 9; i++) {
      const a = (i * Math.PI) / 10;
      expect(c.dehors(p(8000 + 1500 * Math.cos(a), 1000 + 1500 * Math.sin(a)))).toBe(true);
    }
    expect(c.dehors(p(6500, 1000))).toBe(false);
    expect(c.dehors(p(1000, 1000))).toBe(false);
  });

  it('mur isolé au milieu d’une pièce, abri à côté de la maison : reliés, jamais à travers un mur', () => {
    const ilot = mur(p(1500, 3000), p(3500, 3000));
    const c = cheminsDeLaPage(page(...contour, cloison, ouverte, ilot))!;
    const l = c.chemin(p(1000, 50), p(2000, 3050), 'murs')!.longueur;
    expect(l).toBeGreaterThan(3000);
    expect(l).toBeLessThan(6500);
    expect(c.memePiece(p(1000, 50), p(2000, 3050))).toBe(true);
    expect(c.memePiece(p(9000, 50), p(2000, 3050))).toBe(false);
    expect(c.chemin(p(9000, 50), p(2000, 3050), 'murs')!.longueur).toBeGreaterThan(l);
    // Abri fermé à 3 m de la maison : seulement si une porte y mène, des deux côtés.
    const abri = [
      mur(p(13000, 0), p(16000, 0)),
      mur(p(16000, 0), p(16000, 3000)),
      mur(p(16000, 3000), p(13000, 3000)),
      mur(p(13000, 3000), p(13000, 0)),
    ];
    const sortie = porte(p(10000, 1000), p(10000, 2000));
    const entree = porte(p(13000, 1000), p(13000, 2000));
    for (const facon of ['court', 'murs'] as const) {
      expect(longueur(page(...contour, sortie, ...abri), p(9000, 1500), p(15000, 1500), facon)).toBeNull();
      expect(longueur(page(...contour, sortie, ...abri, entree), p(9000, 1500), p(15000, 1500), facon)).toBeGreaterThan(5999);
    }
  });

  it('dedans ou dehors', () => {
    const c = cheminsDeLaPage(page(...contour, cloison, ouverte))!;
    expect(c.dehors(p(12000, 3000))).toBe(true);
    expect(c.dehors(p(10060, 3000))).toBe(true);
    expect(c.dehors(p(9940, 3000))).toBe(false);
    expect(c.dehors(p(2500, 3000))).toBe(false);
  });

  it('porte de garage et passage sans porte', () => {
    const garage = { id: 'g', type: 'garage', p1: p(10000, 2000), p2: p(10000, 4500), epaisseur: 100, retournee: false } as ElementPlan;
    expect(longueur(page(...contour, garage), p(9000, 3000), p(12000, 3000), 'court')).toBeCloseTo(3000, 3);
    expect(longueur(page(...contour), p(9000, 3000), p(12000, 3000), 'court')).toBeNull();
  });

  it('page sans murs, ou sans aucune pièce fermée (plan pas fini) : rien à suivre', () => {
    expect(cheminsDeLaPage(page())).toBeNull();
    expect(cheminsDeLaPage(page(cloison))).toBeNull();
    expect(cheminsDeLaPage(page(contour[0]!, contour[1]!, contour[2]!))).toBeNull();
    // Fermée par une fenêtre posée dans un vide : c'est une pièce.
    const f = { ...porte(p(0, 6000), p(0, 0)), type: 'fenetre' } as unknown as ElementPlan;
    expect(cheminsDeLaPage(page(contour[0]!, contour[1]!, contour[2]!, f))).not.toBeNull();
  });
});
