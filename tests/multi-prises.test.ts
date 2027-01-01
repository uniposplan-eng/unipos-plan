// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Une prise se lit comme un seul appareil : ses contacts sont reliés en pointillés (EN 60617, 03-03-07).

import { describe, expect, it } from 'vitest';
import { symboleLibre } from '../src/multi/catalogue';

const dessin = (type: string, p: Record<string, string | number>) => symboleLibre(type)!.dessiner(p);
const compte = (s: string, quoi: RegExp) => (s.match(quoi) ?? []).length;

describe('prises du multifilaire', () => {
  it.each([
    ['2P', 2, 0],
    ['2P+T', 2, 1],
    ['3P+T', 4, 0],
    ['3P+N+T', 5, 0],
  ])('%s : %i alvéoles, %i broche, une seule liaison en pointillés', (genre, alveoles, broches) => {
    const d = dessin('prise', { genre });
    expect(d.bornes).toHaveLength(alveoles + broches);
    expect(compte(d.svg, /<path/g)).toBe(alveoles);
    expect(compte(d.svg, /<rect/g)).toBe(broches);
    const xs = d.bornes.map((b) => b.x * 2.5);
    expect(compte(d.svg, /stroke-dasharray/g)).toBe(1);
    expect(d.svg).toMatch(new RegExp(`<line x1="0" y1="[\\d.]+" x2="${Math.max(...xs)}"[^>]*stroke-dasharray`));
  });

  it('un connecteur relie ses contacts de chaque côté, sauf s’il n’a qu’un fil', () => {
    expect(compte(dessin('connecteur', { poles: 1 }).svg, /stroke-dasharray/g)).toBe(0);
    expect(compte(dessin('connecteur', { poles: 3 }).svg, /stroke-dasharray/g)).toBe(2);
  });
});
