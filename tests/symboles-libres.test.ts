// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Symboles libres du plan rangés en tiroirs (16/12/2026) : chaque entrée se pose et se dessine, les
// variantes d'alarme, d'incendie et de caméra gardent leur réglage, et chacune a un nom à elle.
import { describe, expect, it } from 'vitest';
import { GROUPES_LIBRES, LIBRES } from '../src/plan/PalettePlan';
import { creerNoeud } from '../src/modele/document';
import { typeElement } from '../src/modele/elements';
import { iconeNoeud } from '../src/plan/symboles-plan';
import { nomPrecis } from '../src/editeur/description';

describe('symboles libres du plan', () => {
  it('identifiants et noms uniques, tous les tiroirs remplis', () => {
    expect(new Set(LIBRES.map((l) => l.id)).size).toBe(LIBRES.length);
    expect(new Set(LIBRES.map((l) => l.nom)).size).toBe(LIBRES.length);
    for (const g of GROUPES_LIBRES) expect(g.entrees.length).toBeGreaterThan(0);
  });

  it('chaque symbole libre existe et se dessine', () => {
    for (const l of LIBRES) {
      expect(typeElement(l.type), l.id).toBeDefined();
      expect(iconeNoeud(creerNoeud(l.type, { ...l.proprietes })), l.id).toContain('<svg');
    }
  });

  it('les variantes d’alarme ont des dessins différents', () => {
    const alarme = GROUPES_LIBRES.find((g) => g.nom === 'Alarme (intrusion)')!.entrees;
    const dessins = alarme.map((l) => iconeNoeud(creerNoeud(l.type, { ...l.proprietes })));
    expect(new Set(dessins).size).toBe(alarme.length);
    // Le nom précis suit la variante (légende, propriétés).
    const contact = alarme.find((l) => l.id === 'contact-sabotage')!;
    expect(nomPrecis(creerNoeud(contact.type, { ...contact.proprietes }))).toBe('Contact de sabotage');
  });
});
