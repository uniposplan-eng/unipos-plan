// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa

import { describe, expect, it } from 'vitest';
import { angleLisible, appliquer, boiteEnglobante, transformerDessin } from '../src/symboles/geometrie';
import { Crayon } from '../src/symboles/crayon';

describe('transformations', () => {
  it('tourne dans le sens des aiguilles d’une montre à l’écran', () => {
    expect(appliquer([1, 0], { rotation: 90 })).toEqual([0, 1]);
    expect(appliquer([1, 0], { rotation: -90 })).toEqual([0, -1]);
  });

  it('applique le miroir avant la rotation et le déplacement à la fin', () => {
    expect(appliquer([2, 1], { miroir: true, rotation: 90, dx: 10 })).toEqual([9, -2]);
  });

  it('tourne aussi le côté des points de connexion', () => {
    const d = new Crayon().ligne(0, 0, 5, 0).entree().sortie(5).dessin();
    const t = transformerDessin(d, { rotation: -90 });
    expect(t.connexions.map((c) => c.cote)).toEqual(['bas', 'haut']);
  });

  it('garde les textes lisibles (jamais à l’envers)', () => {
    expect(angleLisible(-90)).toBe(-90);
    expect(angleLisible(180)).toBe(0);
    expect(angleLisible(270)).toBe(-90);
    expect(angleLisible(135)).toBe(-45);
    expect(angleLisible(90)).toBe(-90);
  });
});

describe('boîte englobante', () => {
  it('englobe un cercle', () => {
    expect(boiteEnglobante(new Crayon().cercle(2, 0, 2).dessin())).toEqual({ x: 0, y: -2, l: 4, h: 4 });
  });

  it("ne prend que la partie tracée d'un arc", () => {
    const b = boiteEnglobante(new Crayon().arc(0, 0, 2, 90, 270).dessin());
    expect(b.x).toBeCloseTo(-2);
    expect(b.l).toBeCloseTo(2);
    expect(b.h).toBeCloseTo(4);
  });
});
