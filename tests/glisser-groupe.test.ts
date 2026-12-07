// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Points choisis ensemble dans le schéma du côte à côte (« Plusieurs », demande du 16/11/2026 soir) :
// un 3D complet (deux va-et-vient, l'inverseur et la lampe) glissé d'un bloc vers un autre circuit,
// et deux prises séparées qui partent l'une derrière l'autre.

import { describe, expect, it } from 'vitest';
import { insererEnfant, parcourir, trouver } from '../src/modele/arbre';
import { creerNoeud, nouveauDocument } from '../src/modele/document';
import { numeroter } from '../src/modele/numerotation';
import type { Noeud } from '../src/modele/types';
import { deplacerGroupeVers, priseGroupe, racinesGroupe } from '../src/editeur/actions';
import { lireEtat, ouvrirDocument } from '../src/editeur/etat';

/** Circuit A : un 3D (2D → inverseur → 2D → lampe) et une prise ; circuit B : une prise. */
function schema() {
  const doc = nouveauDocument();
  let tableau!: Noeud;
  parcourir(doc.schema, (x) => x.type === 'tableau' && (tableau = x));
  const lampe = creerNoeud('point-lumineux');
  const vv2 = creerNoeud('interrupteur', { type: 'va-et-vient' }, [lampe]);
  const inv = creerNoeud('interrupteur', { type: 'permutateur' }, [vv2]);
  const vv1 = creerNoeud('interrupteur', { type: 'va-et-vient' }, [inv]);
  const pA = creerNoeud('prise');
  const pA2 = creerNoeud('prise');
  const cableA = creerNoeud('cable', {}, [vv1, pA, pA2]);
  const pB = creerNoeud('prise');
  const cableB = creerNoeud('cable', {}, [pB]);
  let s = insererEnfant(doc.schema, tableau.id, creerNoeud('disjoncteur', {}, [cableA]));
  s = insererEnfant(s, tableau.id, creerNoeud('disjoncteur', {}, [cableB]));
  ouvrirDocument({ ...doc, schema: s }, null);
  return { vv1, inv, vv2, lampe, pA, pA2, cableB, pB };
}
const repere = (id: string) => {
  const r = numeroter(lireEtat().document.schema).get(id);
  return `${r?.circuit ?? ''}${r?.numero ?? ''}`;
};

describe('glisser plusieurs points du schéma', () => {
  it('un 3D choisi en entier part d’un bloc dans le circuit B, la chaîne entière', () => {
    const { vv1, inv, vv2, lampe, cableB, pB } = schema();
    // Choisis dans n'importe quel ordre : seul le premier va-et-vient mène (les autres le suivent).
    const groupe = [lampe.id, inv.id, vv2.id, vv1.id];
    expect(racinesGroupe(lireEtat().document.schema, groupe)).toEqual([vv1.id]);
    expect(priseGroupe(lireEtat().document.schema, groupe)).not.toBeNull();
    expect(repere(lampe.id)).toBe('A1');
    expect(deplacerGroupeVers(groupe, { type: 'enfant', parent: cableB.id, index: 1 })).toBe(true);
    for (const id of groupe) expect(repere(id)).toBe('B2');
    expect(repere(pB.id)).toBe('B1');
    // La chaîne reste entière : 2D → inverseur → 2D → lampe.
    const types: string[] = [];
    parcourir(trouver(lireEtat().document.schema, vv1.id)!.noeud, (x) =>
      types.push(x.type === 'interrupteur' ? `interrupteur:${String(x.proprietes.type)}` : x.type),
    );
    expect(types).toEqual(['interrupteur:va-et-vient', 'interrupteur:permutateur', 'interrupteur:va-et-vient', 'point-lumineux']);
  });

  it('deux prises séparées partent l’une derrière l’autre, dans l’ordre du schéma', () => {
    const { pA, pA2, cableB, pB } = schema();
    expect(repere(pA.id)).toBe('A2');
    expect(repere(pA2.id)).toBe('A3');
    // Choisies à l'envers : elles gardent leur ordre du schéma.
    const groupe = [pA2.id, pA.id];
    expect(priseGroupe(lireEtat().document.schema, groupe)?.compose).toBe(true);
    expect(deplacerGroupeVers(groupe, { type: 'enfant', parent: cableB.id, index: 0 })).toBe(true);
    expect([repere(pA.id), repere(pA2.id), repere(pB.id)]).toEqual(['B1', 'B2', 'B3']);
  });

  it('un groupe ne va que sur un point « nouvelle ligne » (pas entre deux éléments)', () => {
    const { pA, pA2, pB } = schema();
    expect(deplacerGroupeVers([pA.id, pA2.id], { type: 'entre', parent: pB.id, enfant: pB.id })).toBe(false);
    expect(repere(pA.id)).toBe('A2');
  });
});
