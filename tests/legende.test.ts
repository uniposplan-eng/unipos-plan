// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa

import { describe, expect, it } from 'vitest';
import { groupesLegende } from '../src/atelier/legende-symboles';

describe('légende des symboles (onglet Extra)', () => {
  const groupes = groupesLegende();
  const noms = groupes.flatMap((g) => g.symboles.map((s) => s.nom));

  it('seulement les symboles qu’on peut poser, chacun une fois, avec un dessin', () => {
    expect(noms.length).toBeGreaterThan(150);
    expect(new Set(noms).size).toBe(noms.length);
    for (const g of groupes) for (const s of g.symboles) expect(s.svg).toContain('<svg');
    expect(noms.some((n) => /forme détaillée/i.test(n))).toBe(false);
    expect(groupes.at(-1)!.nom).toBe('Symboles libres du plan');
  });

  it('disjoncteur et différentiel : un seul symbole du RGIE, aux deux noms ; câbles sans section', () => {
    expect(noms).toContain('Disjoncteur, interrupteur différentiel');
    expect(noms).toContain('Câble encastré sous tube');
    expect(noms.some((n) => /mm²/.test(n))).toBe(false);
  });
});
