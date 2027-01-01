// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Plan : un symbole du schéma posé pile sur un symbole « à raccorder » du même genre le remplace
// (sinon le « ? » de celui de dessous reste visible : plan d’un client, 29/10/2026).

import { describe, expect, it } from 'vitest';
import { creerNoeud, nouveauDocument } from '../src/modele/document';
import { insererEnfant, parcourir } from '../src/modele/arbre';
import type { Noeud } from '../src/modele/types';
import { lireEtat, ouvrirDocument } from '../src/editeur/etat';
import { poserSymbole } from '../src/plan/etat-plan';

const place = (id: string, noeudId: string, x: number) => ({
  id,
  noeudId,
  position: { x, y: 1000 },
  rotation: 0,
  texte: 'auto' as const,
  miroirH: false,
  miroirV: false,
  couleur: '',
  verrouille: false,
});

describe('pose sur un symbole « à raccorder »', () => {
  it('la lampe du schéma remplace la lampe « ? » posée au même endroit, pas celle d’à côté', () => {
    const doc = nouveauDocument();
    let tableau!: Noeud;
    parcourir(doc.schema, (x) => x.type === 'tableau' && (tableau = x));
    const lampe = creerNoeud('point-lumineux');
    const schema = insererEnfant(doc.schema, tableau.id, creerNoeud('disjoncteur', {}, [creerNoeud('cable', {}, [lampe])]));
    ouvrirDocument({ ...doc, schema }, null);
    const q1 = creerNoeud('point-lumineux', { aRaccorder: true });
    const q2 = creerNoeud('point-lumineux', { aRaccorder: true });
    poserSymbole(place('a', q1.id, 2000), q1);
    poserSymbole(place('b', q2.id, 3000), q2);
    poserSymbole(place('c', lampe.id, 2000));
    const plan = lireEtat().document.plan;
    expect(plan.pages[0]!.symboles.map((s) => s.id).sort()).toEqual(['b', 'c']);
    expect(plan.libres.map((n) => n.id)).toEqual([q2.id]);
  });
});
