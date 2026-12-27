// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : la bibliothèque montre chaque symbole sous ses formes courantes (« j'ai pas de disjoncteur mono »).

import { describe, expect, it } from 'vitest';
import { BIBLIOTHEQUE, nomEntree, proprietesDEntree } from '../src/multi/bibliotheque';
import { proprietesDe, SYMBOLES, symboleLibre } from '../src/multi/catalogue';
import { bornesDe } from '../src/multi/reseau';
import { titreDans } from '../src/multi/catalogue-recepteurs';

const nom = (e: (typeof BIBLIOTHEQUE)[number]) => nomEntree(e, (s, v) => s.replace('{nom}', v?.nom ?? ''));
const el = (cle: string) => {
  const e = BIBLIOTHEQUE.find((x) => nom(x) === cle)!;
  return { id: 'e', type: e.type, x: 0, y: 0, p: proprietesDEntree(e, (s) => s) };
};

describe('bibliothèque', () => {
  it('tous les symboles y sont, chaque entrée une seule fois', () => {
    expect(new Set(BIBLIOTHEQUE.map((e) => e.type))).toEqual(new Set(SYMBOLES.filter((s) => !s.cache).map((s) => s.type)));
    for (const de of [(e: (typeof BIBLIOTHEQUE)[number]) => e.cle, nom])
      expect(new Set(BIBLIOTHEQUE.map(de)).size).toBe(BIBLIOTHEQUE.length);
  });

  it.each(BIBLIOTHEQUE.map((e) => [nom(e), e] as const))('%s : ses réglages existent, avec une valeur permise', (_nom, e) => {
    const s = symboleLibre(e.type)!;
    for (const [cle, v] of Object.entries(e.p ?? {})) {
      const champ = s.champs.find((c) => c.cle === cle);
      expect(champ, cle).toBeDefined();
      if (champ!.choix) expect(champ!.choix.map((c) => c.valeur)).toContain(v);
      expect(typeof v).toBe(typeof (s.defauts[cle] ?? v));
    }
    expect(bornesDe(el(nom(e))).length).toBeGreaterThan(0);
  });

  it('le mono : une phase et le neutre', () => {
    for (const base of ['Disjoncteur', 'Interrupteur différentiel', 'Disjoncteur différentiel', 'Interrupteur-sectionneur', 'Sectionneur'])
      expect(bornesDe(el(`${base} mono (phase + neutre)`)).map((b) => b.nom)).toEqual(['1', '2', 'N', 'N']);
    expect(bornesDe(el('Disjoncteur 1 pôle')).map((b) => b.nom)).toEqual(['1', '2']);
    expect(bornesDe(el('Tableau mono (TD)')).map((b) => b.nom)).toEqual(['L', 'N', 'PE']);
    expect(proprietesDe(el('Cuisinière')).titre).toBe('Cuisinière');
  });

  it('un nom long tient dans son bloc', () => {
    for (const s of ['Four', 'Lave-vaisselle', 'Pompe à chaleur air eau du rez-de-chaussée', 'Donaudampfschifffahrtsgesellschaft'])
      for (const t of titreDans(s, 15, 15)) {
        expect(t.y).toBeGreaterThan(0);
        expect(t.y).toBeLessThan(11);
        if (t.taille! > 1.2) expect(t.t.length * t.taille! * 0.56).toBeLessThanOrEqual(14.5);
      }
  });
});
