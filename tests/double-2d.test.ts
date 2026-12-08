// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Raccourci « Double 2D avec deux lampes » : deux points du RGIE (pas de symbole double va-et-vient).

import { describe, expect, it } from 'vitest';
import { insererEnfant, parcourir } from '../src/modele/arbre';
import { creerNoeud, nouveauDocument } from '../src/modele/document';
import { numeroter } from '../src/modele/numerotation';
import type { Noeud } from '../src/modele/types';
import { ENTREES } from '../src/editeur/bibliotheque';
import { inserer } from '../src/editeur/actions';
import { lireEtat, ouvrirDocument } from '../src/editeur/etat';

describe('double 2D', () => {
  it('pose deux points, chacun avec deux va-et-vient et sa lampe, numérotés 1 et 2', () => {
    const doc = nouveauDocument();
    let tableau!: Noeud;
    parcourir(doc.schema, (x) => x.type === 'tableau' && (tableau = x));
    const cable = creerNoeud('cable', {}, [creerNoeud('prise')]);
    ouvrirDocument({ ...doc, schema: insererEnfant(doc.schema, tableau.id, creerNoeud('disjoncteur', {}, [cable])) }, null);
    const entree = ENTREES.find((e) => e.id === 'double-2d-2-lampes')!;
    inserer({ type: 'enfant', parent: cable.id, index: 1 }, entree);

    let c!: Noeud;
    parcourir(lireEtat().document.schema, (x) => x.id === cable.id && (c = x));
    expect(c.enfants.map((x) => x.type)).toEqual(['prise', 'interrupteur', 'interrupteur']);
    const reperes = numeroter(lireEtat().document.schema);
    for (const [i, ligne] of c.enfants.slice(1).entries()) {
      const types: string[] = [];
      parcourir(ligne, (x) => {
        types.push(`${x.type}:${x.proprietes.type ?? ''}`);
        expect(reperes.get(x.id)?.numero).toBe(i + 2);
      });
      expect(types).toEqual(['interrupteur:va-et-vient', 'interrupteur:va-et-vient', 'point-lumineux:standard']);
    }
    // Plus aucun symbole « double va-et-vient » (absent du RGIE) dans la bibliothèque.
    expect(ENTREES.some((e) => JSON.stringify(e.modele).includes('double-va-et-vient'))).toBe(false);
  });
});
