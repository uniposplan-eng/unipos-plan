// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Plan de position : lignes vertes d'alignement et d'égale distance (quadrillage de spots).

import { describe, expect, it } from 'vitest';
import { guidesPoint, guidesSymboles } from '../src/plan/guides';

describe("Lignes vertes d'alignement", () => {
  it('cale un spot sur la ligne des autres et montre la ligne', () => {
    const r = guidesSymboles([{ x: 3000, y: 1030 }], [{ x: 1000, y: 1000 }], 50);
    expect(r.correction).toEqual({ x: 0, y: -30 });
    expect(r.traits).toEqual([{ type: 'alignement', a: { x: 1000, y: 1000 }, b: { x: 3000, y: 1000 } }]);
  });

  it('ne cale rien trop loin', () => {
    const r = guidesSymboles([{ x: 3000, y: 1200 }], [{ x: 1000, y: 1000 }], 50);
    expect(r.correction).toEqual({ x: 0, y: 0 });
    expect(r.traits).toEqual([]);
  });

  it('troisième spot à égale distance des deux premiers', () => {
    const r = guidesSymboles(
      [{ x: 3040, y: 990 }],
      [
        { x: 1000, y: 1000 },
        { x: 2000, y: 1000 },
      ],
      50,
    );
    expect(r.correction).toEqual({ x: -40, y: 10 });
    expect(r.traits.filter((t) => t.type === 'ecart')).toHaveLength(2);
  });

  it('spot au milieu de deux autres', () => {
    const r = guidesSymboles(
      [{ x: 1520, y: 1000 }],
      [
        { x: 1000, y: 1000 },
        { x: 2000, y: 1000 },
      ],
      50,
    );
    expect(r.correction.x).toBe(-20);
    expect(r.traits.filter((t) => t.type === 'ecart')).toHaveLength(2);
  });

  it('quadrillage : le dernier spot se cale sur sa ligne et sa colonne', () => {
    const autres = [
      { x: 0, y: 0 },
      { x: 1200, y: 0 },
      { x: 0, y: 1200 },
    ];
    const r = guidesSymboles([{ x: 1225, y: 1180 }], autres, 50);
    expect(r.correction).toEqual({ x: -25, y: 20 });
    expect(r.traits.filter((t) => t.type === 'alignement')).toHaveLength(2);
  });

  it('plusieurs symboles déplacés ensemble : alignement seul', () => {
    const r = guidesSymboles(
      [
        { x: 0, y: 2010 },
        { x: 500, y: 2010 },
      ],
      [{ x: 3000, y: 2000 }],
      50,
    );
    expect(r.correction).toEqual({ x: 0, y: -10 });
    expect(r.traits.filter((t) => t.type === 'ecart')).toHaveLength(0);
  });
});

describe('lignes vertes en dessinant un mur', () => {
  // Pièce commencée en (0, 0) → (5000, 0) → (5000, 4000) : le 4e coin se cale à l'aplomb du départ.
  const chaine = [
    { x: 0, y: 0 },
    { x: 5000, y: 0 },
    { x: 5000, y: 4000 },
  ];

  it('le coin visé se cale sur le x du point de départ, avec un trait vert', () => {
    const g = guidesPoint({ x: 140, y: 4000 }, chaine, 200, { x: true, y: false });
    expect(g.correction).toEqual({ x: -140, y: 0 });
    expect(g.traits).toEqual([{ type: 'alignement', a: { x: 0, y: 0 }, b: { x: 0, y: 4000 } }]);
  });

  it('trop loin : rien ne bouge, pas de trait', () => {
    const g = guidesPoint({ x: 600, y: 4000 }, chaine, 200, { x: true, y: false });
    expect(g.correction).toEqual({ x: 0, y: 0 });
    expect(g.traits).toEqual([]);
  });

  it('point libre : calé en x et en y à la fois (coin d’équerre)', () => {
    const g = guidesPoint(
      { x: 4900, y: 4120 },
      [
        { x: 5000, y: 0 },
        { x: 0, y: 4000 },
      ],
      200,
    );
    expect(g.correction).toEqual({ x: 100, y: -120 });
    expect(g.traits).toHaveLength(2);
  });
});
