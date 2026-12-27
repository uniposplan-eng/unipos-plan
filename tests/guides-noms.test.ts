// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Noms cités par les guides (essai du 9/11/2026) : un guide écrit « ouvrez « Circuits tout faits » ».
// Quand le nom cité est un texte du logiciel (bouton, onglet, catégorie, dossier, élément), la
// traduction de l'étape doit citer exactement le nom affiché dans cette langue ; sinon l'utilisateur
// néerlandais ou allemand cherche un bouton qui porte un autre nom.

import { describe, expect, it } from 'vitest';
// @ts-expect-error outil en JavaScript, sans types
import { bilan } from '../outils/traductions.mjs';
import { empreinteTexte } from '../src/langues';
import de from '../src/langues/de.json';
import nl from '../src/langues/nl.json';
import { GUIDES } from '../src/guides/guides';

const DICOS = { nl, de } as Record<'nl' | 'de', Record<string, string>>;
const b = bilan() as { parEmpreinte: Map<string, string> };
/** Textes français du logiciel (hors guides eux-mêmes). */
const textesLogiciel = new Set([...b.parEmpreinte.values()].map((x) => x.split(' ¦ ')[0]!));
/** Toutes les traductions d'un nom affiché (un même mot français peut avoir plusieurs sens : « Annuler ¦ … »). */
const sens = (fr: string, d: Record<string, string>) =>
  [...b.parEmpreinte.values()]
    .filter((x) => x === fr || x.startsWith(`${fr} ¦ `))
    .map((x) => d[empreinteTexte(x)])
    .filter(Boolean) as string[];
const etapes = GUIDES.flatMap((g) => g.parties.flatMap((p) => p.etapes.map((e) => (typeof e === 'string' ? e : e.texte))));

describe('noms cités par les guides', () => {
  for (const l of ['nl', 'de'] as const)
    it(`${l} : chaque nom de bouton cité est celui de l'écran`, () => {
      const fautes: string[] = [];
      let cites = 0;
      for (const fr of etapes) {
        const traduite = DICOS[l][empreinteTexte(fr)];
        if (!traduite) continue;
        for (const [, nom] of fr.matchAll(/«\s*([^»]+?)\s*»/g)) {
          if (!textesLogiciel.has(nom) || nom.length < 3) continue;
          const affiches = sens(nom, DICOS[l]).filter((a) => a !== nom);
          if (!affiches.length) continue;
          cites++;
          if (!affiches.some((a) => traduite.includes(a)))
            fautes.push(`« ${nom} » → ${l} « ${affiches.join(' » ou « ')} » absent de : ${traduite.slice(0, 160)}`);
        }
      }
      expect(fautes).toEqual([]);
      expect(cites).toBeGreaterThan(20);
    });
});
