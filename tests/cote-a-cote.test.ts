// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Plan et schéma côte à côte (demande du 15/11/2026) : circuit visé par un clic dans le schéma,
// changement de circuit (C vers D) et de place dans le circuit (D2 vers D1 ou D3).

import { describe, expect, it } from 'vitest';
import { creerNoeud, nouveauDocument } from '../src/modele/document';
import { deplacer, trouver } from '../src/modele/arbre';
import { numeroter } from '../src/modele/numerotation';
import { attribuer, cibleDuClic, GROUPES_RACCORDER, placeDansCircuit } from '../src/plan/raccorder';
import type { DocumentUnipos, Noeud } from '../src/modele/types';

const DEFAUTS = { calibrePrises: 20, calibreEclairage: 16, typeCable: 'XVB' };
const entree = (id: string) => GROUPES_RACCORDER.flatMap((g) => g.entrees).find((e) => e.id === `raccorder:${id}`)!;
const libre = (id: string) => creerNoeud(entree(id).type, entree(id).proprietes);
const repere = (d: DocumentUnipos, id: string) => {
  const r = numeroter(d.schema).get(id);
  return `${r?.circuit ?? ''}${r?.numero ?? ''}`;
};
const disjoncteur = (d: DocumentUnipos, id: string) => trouver(d.schema, id)!.ancetres.find((n) => n.type === 'disjoncteur')!;

/** Deux circuits de prises, A (p1, p2, p3) et B (p4), plus un circuit d'éclairage C. */
function deuxCircuits(): { d: DocumentUnipos; p: Noeud[]; inter: Noeud; lampe: Noeud } {
  const p = [libre('prise'), libre('prise'), libre('prise'), libre('prise')];
  const inter = libre('interrupteur');
  const lampe = libre('point-lumineux');
  const base = nouveauDocument({ differentiels30: 1 });
  let d: DocumentUnipos = { ...base, plan: { ...base.plan, libres: [...p, inter, lampe] } };
  d = attribuer(d, [p[0]!.id, p[1]!.id, p[2]!.id], null, DEFAUTS);
  d = attribuer(d, [p[3]!.id], null, DEFAUTS);
  d = attribuer(d, [inter.id, lampe.id], null, DEFAUTS);
  return { d, p, inter, lampe };
}

describe('schéma à côté du plan', () => {
  it('un clic sur le disjoncteur ou sur un point donne le circuit ; sur un interrupteur, aussi sa ligne', () => {
    const { d, p, inter, lampe } = deuxCircuits();
    const djA = disjoncteur(d, p[0]!.id);
    expect(cibleDuClic(d.schema, djA.id)).toEqual({ protection: djA.id, lettre: 'A', ligne: undefined });
    expect(cibleDuClic(d.schema, p[1]!.id)).toEqual({ protection: djA.id, lettre: 'A', ligne: undefined });
    const djC = disjoncteur(d, inter.id);
    expect(cibleDuClic(d.schema, lampe.id)).toEqual({ protection: djC.id, lettre: 'C', ligne: inter.id });
    // Hors d'un circuit (différentiel) : rien.
    const diff = trouver(d.schema, djA.id)!.parent!;
    expect(cibleDuClic(d.schema, diff.id)).toBeNull();
  });

  it('trois prises mises par erreur dans A passent dans B en cliquant sur son disjoncteur', () => {
    const { d, p } = deuxCircuits();
    const djB = disjoncteur(d, p[3]!.id);
    const c = cibleDuClic(d.schema, djB.id)!;
    const apres = attribuer(d, [p[0]!.id, p[1]!.id, p[2]!.id], c.protection, DEFAUTS, c.ligne);
    expect([0, 1, 2, 3].map((i) => repere(apres, p[i]!.id))).toEqual(['B2', 'B3', 'B4', 'B1']);
    expect(disjoncteur(apres, p[0]!.id).id).toBe(djB.id);
    // Le disjoncteur A, vide, reste où il est : rien n'est retiré d'office.
    expect(trouver(apres.schema, disjoncteur(d, p[0]!.id).id)).not.toBeNull();
  });

  it('D2 passe en D1 ou en D3, et les repères suivent', () => {
    const { d, p } = deuxCircuits();
    expect(placeDansCircuit(d.schema, p[1]!.id)).toEqual({ tete: p[1]!.id, repere: 'A2', avant: 'A1', apres: 'A3' });
    expect(placeDansCircuit(d.schema, p[0]!.id)).toEqual({ tete: p[0]!.id, repere: 'A1', avant: null, apres: 'A2' });
    const avant = { ...d, schema: deplacer(d.schema, p[1]!.id, -1) };
    expect([0, 1, 2].map((i) => repere(avant, p[i]!.id))).toEqual(['A2', 'A1', 'A3']);
    const apres = { ...d, schema: deplacer(d.schema, p[1]!.id, 1) };
    expect([0, 1, 2].map((i) => repere(apres, p[i]!.id))).toEqual(['A1', 'A3', 'A2']);
    // Protections et câbles ne changent pas de place.
    expect(placeDansCircuit(d.schema, disjoncteur(d, p[0]!.id).id)).toBeNull();
  });

  it('une lampe change de place avec toute sa ligne (essai sur la tablette du 15/11)', () => {
    const { d, inter, lampe } = deuxCircuits();
    const djC = disjoncteur(d, inter.id);
    // Une deuxième ligne d'éclairage dans C (interrupteur et lampe, C2).
    const inter2 = libre('interrupteur');
    const lampe2 = libre('point-lumineux');
    let d2: DocumentUnipos = { ...d, plan: { ...d.plan, libres: [...d.plan.libres, inter2, lampe2] } };
    d2 = attribuer(d2, [inter2.id, lampe2.id], djC.id, DEFAUTS, 'nouvelle');
    expect([inter.id, lampe.id, inter2.id, lampe2.id].map((id) => repere(d2, id))).toEqual(['C1', 'C1', 'C2', 'C2']);
    // La lampe de C2 : sa ligne entière (son interrupteur) passe avant C1.
    const place = placeDansCircuit(d2.schema, lampe2.id)!;
    expect(place).toEqual({ tete: inter2.id, repere: 'C2', avant: 'C1', apres: null });
    const avant = { ...d2, schema: deplacer(d2.schema, place.tete, -1) };
    expect([inter.id, lampe.id, inter2.id, lampe2.id].map((id) => repere(avant, id))).toEqual(['C2', 'C2', 'C1', 'C1']);
  });
});
