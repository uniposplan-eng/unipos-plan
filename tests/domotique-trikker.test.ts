// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Sa décision du 30/11/2026 (revenue le 2/12/2026 : domotique du plan remise ; ces essais gardent
// en état le réglage domotiqueDuPlan.visible = false) : « Créer une domotique » du plan est caché, la domotique se fait comme
// dans Trikker (mode d'emploi p. 33-36) avec la bibliothèque du schéma : un module domotique sur un
// disjoncteur, des lignes bouton-poussoir → relais → lampe. Sur le plan, les boutons et lampes posés
// ensuite restent des points ordinaires (« Attribuer à » permis), et le geste « bouton, puis lampe »
// les met quand même sur le module.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { lireEtat, modifierDocument, ouvrirDocument } from '../src/editeur/etat';
import { ENTREES, instancier } from '../src/editeur/bibliotheque';
import { creerNoeud, nouveauDocument } from '../src/modele/document';
import { insererEnfant, parcourir, trouver } from '../src/modele/arbre';
import { numeroter } from '../src/modele/numerotation';
import type { SymbolePlace } from '../src/modele/plan';
import type { DocumentUnipos, Noeud } from '../src/modele/types';
import { domotiqueDuPlan, enAttenteDomotique } from '../src/plan/domotique-plan';
import { commencerLiaison, finirLiaison, noterPoseDomotique, toucherPendantLiaison } from '../src/plan/etat-plan';
import { domotiqueDuSchema } from '../src/plan/raccorder';

const doc = (): DocumentUnipos => lireEtat().document;
const entree = (id: string) => instancier(ENTREES.find((e) => e.id === id)!.modele);

/** Disjoncteur 16 A → câble → « Module domotique » de la bibliothèque, avec une ligne toute faite. */
function schemaTrikker(): { module: Noeud } {
  const d = nouveauDocument({ differentiels30: 1 });
  let diff: Noeud | undefined;
  parcourir(d.schema, (n) => {
    if (n.type === 'differentiel' && !diff) diff = n;
  });
  const module = entree('module');
  const ligne = entree('ligne-domotique-relais');
  const circuit = creerNoeud('disjoncteur', { calibre: 16 }, [creerNoeud('cable', {}, [{ ...module, enfants: [ligne] }])]);
  ouvrirDocument({ ...d, schema: insererEnfant(d.schema, diff!.id, circuit) }, null);
  return { module };
}

function poser(n: Noeud): string {
  const place = { id: `p-${n.id}`, noeudId: n.id } as unknown as SymbolePlace;
  modifierDocument((d) => ({
    ...d,
    plan: {
      ...d.plan,
      libres: [...d.plan.libres, n],
      pages: d.plan.pages.map((g, i) => (i === 0 ? { ...g, symboles: [...g.symboles, place] } : g)),
    },
  }));
  noterPoseDomotique(n.id);
  return n.id;
}
const libre = (id: string) => doc().plan.libres.find((n) => n.id === id)!;

describe('domotique comme Trikker (bibliothèque du schéma)', () => {
  // Seulement quand « Créer une domotique » est caché (remis le 2/12/2026).
  beforeAll(() => {
    domotiqueDuPlan.visible = false;
  });
  afterAll(() => {
    domotiqueDuPlan.visible = true;
  });

  it('le module de la bibliothèque et sa ligne : bouton → relais → lampe numérotés', () => {
    schemaTrikker();
    expect(domotiqueDuSchema(doc().schema).sorties.length).toBe(1);
    const types: string[] = [];
    parcourir(doc().schema, (n) => {
      if (['bouton-poussoir', 'relais', 'point-lumineux'].includes(n.type)) types.push(n.type);
    });
    expect(types).toEqual(['bouton-poussoir', 'relais', 'point-lumineux']);
    const reperes = numeroter(doc().schema);
    let lampe: Noeud | undefined;
    parcourir(doc().schema, (n) => {
      if (n.type === 'point-lumineux') lampe = n;
    });
    expect(reperes.get(lampe!.id)?.circuit).toBeTruthy();
  });

  it('bouton et lampe posés ensuite sur le plan : points ordinaires, « Attribuer à » permis', () => {
    schemaTrikker();
    const b = poser(creerNoeud('bouton-poussoir', { aRaccorder: true }));
    const l = poser(creerNoeud('point-lumineux', { aRaccorder: true }));
    expect(enAttenteDomotique(libre(b))).toBe(false);
    expect(enAttenteDomotique(libre(l))).toBe(false);
  });

  it('geste « bouton, puis lampe » : les deux vont sur le module', () => {
    const { module } = schemaTrikker();
    const b = poser(creerNoeud('bouton-poussoir', { aRaccorder: true }));
    const l = poser(creerNoeud('point-lumineux', { aRaccorder: true }));
    commencerLiaison(b);
    toucherPendantLiaison(`p-${l}`);
    finirLiaison();
    const pb = trouver(doc().schema, b);
    const pl = trouver(doc().schema, l);
    expect(pb && pl).toBeTruthy();
    expect(pl!.ancetres.some((a) => a.id === module.id)).toBe(true);
  });
});
