// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Demande de l'utilisateur du 24/11/2026 : boutons et lampes posés dans la domotique n'ont pas de
// numéro tant qu'ils ne sont pas reliés (« ? » sur le plan) ; ensuite ils sont numérotés dans
// l'ordre des liaisons (A1 avec B1, A2 avec B2), pas dans l'ordre de pose.
import { describe, expect, it } from 'vitest';
import { creerNoeud, nouveauDocument } from '../src/modele/document';
import { numeroter } from '../src/modele/numerotation';
import type { DocumentUnipos, Noeud } from '../src/modele/types';
import { basculerDansDossier } from '../src/editeur/commande-domotique';
import { construireDomotique, rangerLignesDomotique } from '../src/plan/domotique-plan';
import { attribuer, domotiqueDuSchema, entreeDomotique } from '../src/plan/raccorder';
import { placables, repereTexte } from '../src/plan/symboles-plan';

const DEFAUTS = { calibrePrises: 16, calibreEclairage: 10, typeCable: 'XVB 3G2,5' };
const PAGE = { lettrer: true, numeroter: true };

describe('domotique : numéros dans l’ordre des liaisons', () => {
  for (const telerupteur of [false, true])
    it(`bus à part, lampes sur un disjoncteur${telerupteur ? ', télérupteur' : ''}`, () => {
      const d0 = nouveauDocument({ differentiels30: 2 });
      let d: DocumentUnipos = construireDomotique({
        ...d0,
        plan: { ...d0.plan, domotique: { alimentation: 'separe', boutons: 'bus-apart', circuitsLampes: 1, telerupteur } },
      })!.doc;
      const ex = domotiqueDuSchema(d.schema);
      const poser = (n: Noeud) => {
        d = { ...d, plan: { ...d.plan, libres: [...d.plan.libres, n] } };
        const c = entreeDomotique(n) ? ex.bus[0]! : ex.sorties[0]!;
        const y = attribuer(d, [n.id], c.protectionId, DEFAUTS);
        d = { ...y, schema: rangerLignesDomotique(y.schema) };
        return n.id;
      };
      const relier = (b: string, l: string) => {
        const y = basculerDansDossier(d, b, l);
        d = { ...y, schema: rangerLignesDomotique(y.schema) };
      };
      const lampes = [0, 1, 2].map(() => poser(creerNoeud('point-lumineux', { aRaccorder: true })));
      const boutons = [0, 1, 2].map(() => poser(creerNoeud('bouton-poussoir', { aRaccorder: true })));
      const plan = () => new Map(placables(d.schema, [], numeroter(d.schema)).map((p) => [p.noeud.id, repereTexte(p, PAGE)]));
      // Rien de relié : « ? » partout sur le plan, aucun numéro dans le schéma.
      for (const id of [...lampes, ...boutons]) expect(plan().get(id)).toBe('?');
      expect([...lampes, ...boutons].map((id) => numeroter(d.schema).get(id)?.numero)).toEqual([
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
      ]);
      // 3e bouton avec la 3e lampe d'abord : ce sont A1 et B1.
      relier(boutons[2]!, lampes[2]!);
      let r = numeroter(d.schema);
      const bus = r.get(boutons[2]!)!.circuit!;
      const lettreLampes = r.get(lampes[2]!)!.circuit!;
      expect(r.get(boutons[2]!)?.numero).toBe(1);
      expect(r.get(lampes[2]!)?.numero).toBe(1);
      // Sur le plan, le bouton porte le repère de sa lampe (RGIE 3.1.2.1) ; les autres restent « ? ».
      expect(plan().get(lampes[2]!)).toBe(`${lettreLampes}1`);
      expect(plan().get(boutons[2]!)).toBe(`${lettreLampes}1`);
      for (const id of [lampes[0]!, lampes[1]!, boutons[0]!, boutons[1]!]) expect(plan().get(id)).toBe('?');
      // Puis le 1er bouton avec la 1re lampe : A2 et B2.
      relier(boutons[0]!, lampes[0]!);
      r = numeroter(d.schema);
      expect([r.get(boutons[0]!)?.circuit, r.get(boutons[0]!)?.numero]).toEqual([bus, 2]);
      expect([r.get(lampes[0]!)?.circuit, r.get(lampes[0]!)?.numero]).toEqual([lettreLampes, 2]);
      expect(plan().get(lampes[1]!)).toBe('?');
      // Délier le premier : le second redevient A1 et B1.
      relier(boutons[2]!, lampes[2]!);
      r = numeroter(d.schema);
      expect(r.get(lampes[0]!)?.numero).toBe(1);
      expect(r.get(boutons[0]!)?.numero).toBe(1);
      expect(plan().get(lampes[2]!)).toBe('?');
    });
});

describe('domotique « alimentation seule » (demande du 24/11/2026)', () => {
  it('un disjoncteur, le module Alimentation, puis bouton → télérupteur → lampe sur chaque ligne', () => {
    const d0 = nouveauDocument({ differentiels30: 2 });
    let d: DocumentUnipos = construireDomotique({
      ...d0,
      // Réponses gardées d'une autre forme (plusieurs disjoncteurs, sans télérupteur) : ignorées.
      plan: { ...d0.plan, domotique: { alimentation: 'separe', boutons: 'alimentation', circuitsLampes: 3, telerupteur: false } },
    })!.doc;
    const ex = domotiqueDuSchema(d.schema);
    expect(ex.sorties.length).toBe(1);
    expect(ex.bus.length).toBe(0);
    const poser = (n: Noeud) => {
      d = { ...d, plan: { ...d.plan, libres: [...d.plan.libres, n] } };
      const y = attribuer(d, [n.id], ex.sorties[0]!.protectionId, DEFAUTS);
      d = { ...y, schema: rangerLignesDomotique(y.schema) };
      return n.id;
    };
    const lampes = [0, 1].map(() => poser(creerNoeud('point-lumineux', { aRaccorder: true })));
    const boutons = [0, 1].map(() => poser(creerNoeud('bouton-poussoir', { aRaccorder: true })));
    const relier = (b: string, l: string) => {
      const y = basculerDansDossier(d, b, l);
      d = { ...y, schema: rangerLignesDomotique(y.schema) };
    };
    relier(boutons[1]!, lampes[1]!);
    relier(boutons[0]!, lampes[0]!);
    // Le module : l'alimentation seule, sans carte de sorties.
    const protection = d.schema.enfants.flatMap(function tous(n: Noeud): Noeud[] {
      return [n, ...n.enfants.flatMap(tous)];
    });
    const module = protection.find((n) => n.type === 'module' && n.proprietes.nom === 'Alimentation')!;
    expect(module).toBeDefined();
    expect(protection.some((n) => n.type === 'module' && n.proprietes.nom === 'Module domotique')).toBe(false);
    // Chaque ligne : bouton → télérupteur → lampe, dans l'ordre des liaisons.
    const lignes = module.enfants.map((b) => [b.id, b.enfants.map((r) => [r.type, r.proprietes.type, r.enfants.map((l) => l.id)])]);
    expect(lignes).toEqual([
      [boutons[1], [['relais', 'telerupteur', [lampes[1]]]]],
      [boutons[0], [['relais', 'telerupteur', [lampes[0]]]]],
    ]);
    const r = numeroter(d.schema);
    expect([lampes[1], lampes[0]].map((id) => r.get(id!)?.numero)).toEqual([1, 2]);
    expect(r.get(lampes[0]!)?.circuit).toBe(r.get(boutons[0]!)?.circuit);
  });
});
