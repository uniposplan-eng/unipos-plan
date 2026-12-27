// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// « Coffret divisionnaire avec sa marque (1/) » posé deux fois : le deuxième prend la marque libre
// suivante (essai de la nuit du 2/11/2026 : deux coffrets 1/ donnaient des circuits 1/A en double).

import { describe, expect, it } from 'vitest';
import { insererEnfant, parcourir } from '../src/modele/arbre';
import { creerNoeud, nouveauDocument } from '../src/modele/document';
import type { Noeud } from '../src/modele/types';
import { ENTREES } from '../src/editeur/bibliotheque';
import { inserer } from '../src/editeur/actions';
import { lireEtat, ouvrirDocument } from '../src/editeur/etat';

describe('coffret divisionnaire de la bibliothèque', () => {
  it('prend 1/, puis la marque suivante libre', () => {
    const doc = nouveauDocument();
    let tableau!: Noeud;
    parcourir(doc.schema, (x) => x.type === 'tableau' && (tableau = x));
    const d1 = creerNoeud('disjoncteur', {}, [creerNoeud('cable')]);
    const d2 = creerNoeud('disjoncteur', {}, [creerNoeud('cable')]);
    ouvrirDocument({ ...doc, schema: insererEnfant(insererEnfant(doc.schema, tableau.id, d1), tableau.id, d2) }, null);
    const entree = ENTREES.find((e) => e.id === 'tableau-marque')!;
    inserer({ type: 'enfant', parent: d1.enfants[0]!.id, index: 0 }, entree);
    inserer({ type: 'enfant', parent: d2.enfants[0]!.id, index: 0 }, entree);
    const marques: string[] = [];
    parcourir(lireEtat().document.schema, (x) => {
      if (x.type === 'tableau' && x.proprietes.marque) marques.push(String(x.proprietes.marque));
    });
    expect(marques).toEqual(['1/', '2/']);
  });
});
