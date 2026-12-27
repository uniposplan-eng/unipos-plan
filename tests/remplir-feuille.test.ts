// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// « Remplir une feuille A4 / A3 » (demande du 11/11/2026) : le plan dessiné trop grand passe à l'échelle
// qui remplit au mieux la feuille ; les symboles gardent leur taille par rapport aux murs.

import { describe, expect, it } from 'vitest';
import { nouvellePage, type PagePlan } from '../src/modele/plan';
import { boitePage, echellePage, echelleSymboles, remplirFeuille, ZONE_PLAN } from '../src/plan/rendu';

const P = (x: number, y: number) => ({ x, y });
// Maison de 20 m sur 11 m, à 1:50 : bien plus grande qu'une feuille A4 (277 × 155 mm, soit 13,85 × 7,75 m).
const page: PagePlan = {
  ...nouvellePage('Rez'),
  echelle: { automatique: false, valeur: 50, hauteurSymboles: 5 },
  elements: [
    { id: 'a', type: 'mur', p1: P(0, 0), p2: P(20000, 0), epaisseur: 300, fleche: 0 },
    { id: 'b', type: 'mur', p1: P(20000, 0), p2: P(20000, 11000), epaisseur: 300, fleche: 0 },
  ],
};

describe('remplir une feuille', () => {
  it.each(['A4', 'A3'] as const)('%s : le plan tient entier et remplit la feuille', (f) => {
    const r = remplirFeuille(page, f);
    const b = boitePage(r)!;
    const k = echellePage(r, f);
    expect(r.echelle.automatique).toBe(false);
    expect(b.l / k).toBeLessThanOrEqual(ZONE_PLAN[f].l);
    expect(b.h / k).toBeLessThanOrEqual(ZONE_PLAN[f].h);
    // Au moins 95 % de la largeur ou de la hauteur de la feuille.
    expect(Math.max(b.l / k / ZONE_PLAN[f].l, b.h / k / ZONE_PLAN[f].h)).toBeGreaterThan(0.95);
    expect(r.feuille).toEqual({ x: b.x, y: b.y });
    // Symboles : même taille en vrai (mm de la maison), à l'arrondi près.
    const vrai = (p: PagePlan) => echelleSymboles(p) * p.echelle.hauteurSymboles;
    expect(Math.abs(vrai(r) - vrai(page)) / vrai(page)).toBeLessThan(0.02);
  });

  it('A3 : une échelle plus grande qu’en A4 (le plan est imprimé plus grand)', () => {
    expect(remplirFeuille(page, 'A3').echelle.valeur).toBeLessThan(remplirFeuille(page, 'A4').echelle.valeur);
  });

  // Retour du 15/11/2026 : un symbole posé au bord sortait à moitié de la feuille, seul son centre comptait.
  it.each(['A4', 'A3'] as const)('%s : un symbole au bord, dessin et repère compris, reste dans la feuille', (f) => {
    const dessins = [
      {
        coins: [P(19800, 5000), P(20600, 5000), P(20600, 5600), P(19800, 5600)],
        cadreRepere: { x1: 20000, y1: 5600, x2: 20900, y2: 6000 },
      },
    ];
    const r = remplirFeuille(page, f, dessins);
    const k = echellePage(r, f, dessins);
    const feuille = { x: r.feuille!.x, y: r.feuille!.y, l: ZONE_PLAN[f].l * k, h: ZONE_PLAN[f].h * k };
    expect(feuille.x + feuille.l).toBeGreaterThanOrEqual(20900);
    expect(feuille.x).toBeLessThanOrEqual(-150);
    expect(boitePage(r, false, dessins)!.l).toBeGreaterThan(boitePage(r)!.l);
  });

  // Retour du 20/11/2026 : sans murs, les premiers symboles étaient minuscules puis tous grandissaient.
  it('sans murs : les symboles posés ne changent jamais la taille des symboles', () => {
    const avec = (...pos: { x: number; y: number }[]): PagePlan => ({
      ...nouvellePage('Rez'),
      symboles: pos.map((position, i) => ({ id: `s${i}`, noeudId: `n${i}`, position, rotation: 0 }) as PagePlan['symboles'][number]),
    });
    expect(echelleSymboles(avec(P(0, 0), P(1500, 800)))).toBe(50);
    expect(echelleSymboles(avec(P(0, 0), P(1500, 800), P(9000, 6000)))).toBe(50);
    // Avec des murs, c'est la maison qui décide, comme avant.
    expect(echelleSymboles({ ...page, echelle: { ...page.echelle, automatique: true } })).toBe(75);
  });

  // Sa demande du 17/12/2026 : une maison qui dépasse un peu l'A4 au 1:50 garde la même taille de symboles.
  it('maison un peu plus grande que l’A4 au 1:50 : symboles de la même taille (1:50)', () => {
    const maison = (l: number): PagePlan => ({
      ...nouvellePage('Rez'),
      elements: [{ id: 'a', type: 'mur', p1: P(0, 0), p2: P(l, 0), epaisseur: 300, fleche: 0 }],
    });
    expect(echelleSymboles(maison(13500))).toBe(50);
    expect(echelleSymboles(maison(10000))).toBe(50);
  });

  it('page vide : rien ne change', () => {
    const vide = nouvellePage('Vide');
    expect(remplirFeuille(vide, 'A4')).toBe(vide);
  });
});
