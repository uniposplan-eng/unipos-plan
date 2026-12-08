// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Guides de l'onglet Extra : chaque exemple fourni s'ouvre sans avertissement et a un schéma
// et un plan remplis.

import { existsSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { GUIDES } from '../src/guides/guides';
import { lireTexte } from '../src/modele/fichier';

describe('guides', () => {
  it('chaque exemple s’ouvre sans avertissement, avec son schéma (et son plan)', () => {
    const exemples = GUIDES.flatMap((g) => g.exemples);
    expect(GUIDES.map((g) => g.id)).toEqual(['dupont', 'dupont2', 'lambert', 'schema', 'plan', 'etiquettes', 'domotique']);
    for (const x of exemples) {
      const lu = lireTexte(x.texte);
      expect(lu.avertissements, x.nom).toEqual([]);
      expect(lu.document.schema.enfants.length, x.nom).toBeGreaterThan(0);
      if (x.onglet === 'plan') expect(lu.document.plan.pages[0]!.symboles.length, x.nom).toBeGreaterThan(5);
    }
  });

  it('chaque capture citée existe (sinon : npm run images-guide)', () => {
    for (const g of GUIDES)
      for (const p of g.parties)
        for (const e of p.etapes)
          if (typeof e !== 'string')
            for (const l of ['', 'nl', 'de'])
              expect(existsSync(path.resolve(__dirname, '../public/guide', l, e.image)), `${l}/${e.image}`).toBe(true);
  });
});
