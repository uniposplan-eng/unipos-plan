// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa

import { afterEach, describe, expect, it } from 'vitest';
import { groupesLegende } from '../src/atelier/legende-symboles';
import { reglerLangueEssai } from '../src/langues';
import de from '../src/langues/de.json';
import nl from '../src/langues/nl.json';

afterEach(() => reglerLangueEssai('fr'));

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

  it('noms tout traduits en néerlandais et en allemand (la recherche se fait sur eux)', () => {
    const dites = (l: 'nl' | 'de', d: Record<string, string>) => {
      reglerLangueEssai(l, d);
      return groupesLegende().flatMap((g) => g.symboles.map((s) => s.nom));
    };
    const enNl = dites('nl', nl);
    expect(enNl).toEqual(expect.arrayContaining(['Kabel ingebouwd onder buis', 'Automaat, differentieelschakelaar', 'Stopcontact']));
    const enDe = dites('de', de);
    expect(enDe).toEqual(expect.arrayContaining(['Kabel unterputz im Rohr', 'Leitungsschutzschalter, FI-Schutzschalter', 'Steckdose']));
    for (const n of [...enNl, ...enDe])
      expect(n).not.toMatch(/câble|encastré|paroi|souterrain|aérien|différentiel|disjoncteur|borne\b|raccordement/i);
  });
});
