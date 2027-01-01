// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Domotique sur le plan de position : une commande reliée par une adresse (bouton-poussoir sur le
// câble du bus) porte le repère du point qu'elle commande (RGIE Livre 1, 3.1.2.1).

import { describe, expect, it } from 'vitest';
import { creerNoeud, nouveauDocument } from '../src/modele/document';
import { parcourir } from '../src/modele/arbre';
import { numeroter } from '../src/modele/numerotation';
import { placables, repereTexte } from '../src/plan/symboles-plan';
import { textesAdresses } from '../src/schema/disposition';

describe('domotique sur le plan', () => {
  it('le bouton du bus porte le repère de la lampe de même adresse', () => {
    const doc = nouveauDocument({ differentiels30: 1 });
    const bouton = creerNoeud('unite-commande', { base: 'bouton-poussoir', nom: 'Hall', adresse: 'X1', fonctionDomotique: 'entree' });
    const lampe = creerNoeud('point-lumineux', { adresse: 'X1', fonctionDomotique: 'sortie' });
    const autre = creerNoeud('point-lumineux', { adresse: 'X2', fonctionDomotique: 'sortie' });
    const bus = creerNoeud('disjoncteur', { calibre: 10 }, [
      creerNoeud('cable', {}, [creerNoeud('module', {}, [creerNoeud('cable', {}, [bouton])])]),
    ]);
    const sorties = creerNoeud('disjoncteur', { calibre: 16 }, [creerNoeud('cable', {}, [creerNoeud('module', {}, [autre, lampe])])]);
    parcourir(doc.schema, (n) => {
      if (n.type === 'differentiel' && n.proprietes.sensibilite === 30) n.enfants.push(bus, sorties);
    });
    const liste = placables(doc.schema, doc.plan.libres, numeroter(doc.schema));
    const de = (id: string) => liste.find((p) => p.noeud.id === id)!;
    expect(`${de(lampe.id).circuit}${de(lampe.id).numero}`).toBe('B2');
    expect(`${de(bouton.id).circuit}${de(bouton.id).numero}`).toBe('B2');
  });

  it('thermostat sur un autre disjoncteur : il porte le repère de la chaudière alimentée par le contact', () => {
    const doc = nouveauDocument({ differentiels30: 1 });
    const lien = { repere: 'KA1', adresse: 'K1', fonctionDomotique: 'sortie' };
    const thermostat = creerNoeud('relais', { type: 'thermostat', adresse: 'K1', fonctionDomotique: 'entree' }, [
      creerNoeud('relais', { type: 'relais', ...lien, partie: 'bobine' }),
    ]);
    const chaudiere = creerNoeud('chaudiere');
    const commande = creerNoeud('disjoncteur', { calibre: 10 }, [creerNoeud('cable', {}, [thermostat])]);
    const puissance = creerNoeud('disjoncteur', { calibre: 16 }, [
      creerNoeud('relais', { type: 'relais', ...lien, partie: 'contact' }, [creerNoeud('cable', {}, [chaudiere])]),
    ]);
    parcourir(doc.schema, (n) => {
      if (n.type === 'differentiel' && n.proprietes.sensibilite === 30) n.enfants.push(commande, puissance);
    });
    const liste = placables(doc.schema, doc.plan.libres, numeroter(doc.schema));
    const de = (id: string) => liste.find((p) => p.noeud.id === id);
    expect(`${de(chaudiere.id)?.circuit}${de(chaudiere.id)?.numero}`).toBe('B1');
    expect(`${de(thermostat.id)?.circuit}${de(thermostat.id)?.numero}`).toBe('B1');
  });

  it('bouton à plusieurs touches : une adresse par touche, tous les repères commandés', () => {
    const doc = nouveauDocument({ differentiels30: 1 });
    const bouton = creerNoeud('bouton-poussoir', { contacts: 2, adresse: 'X1, X2' });
    const lampes = ['X2', 'X3', 'X4', 'X5'].map((adresse) => creerNoeud('point-lumineux', { adresse, fonctionDomotique: 'sortie' }));
    const clavier = creerNoeud('bouton-poussoir', { contacts: 4, adresse: 'X2; X3, X4,X5' });
    const bus = creerNoeud('disjoncteur', { calibre: 10 }, [
      creerNoeud('cable', {}, [creerNoeud('module', {}, [creerNoeud('cable', {}, [bouton, clavier])])]),
    ]);
    const sorties = creerNoeud('disjoncteur', { calibre: 16 }, [creerNoeud('cable', {}, [creerNoeud('module', {}, lampes)])]);
    parcourir(doc.schema, (n) => {
      if (n.type === 'differentiel' && n.proprietes.sensibilite === 30) n.enfants.push(bus, sorties);
    });
    const reperes = numeroter(doc.schema);
    const liste = placables(doc.schema, doc.plan.libres, reperes);
    const page = { lettrer: true, numeroter: true };
    const de = (id: string) =>
      repereTexte(
        liste.find((p) => p.noeud.id === id)!,
        page,
      );
    // X1 ne commande rien : seule la touche X2 compte.
    expect(de(bouton.id)).toBe('B1');
    expect(de(clavier.id)).toBe('B1 à B4');
    expect(
      repereTexte(
        liste.find((p) => p.noeud.id === clavier.id)!,
        { lettrer: false, numeroter: true },
      ),
    ).toBe('1 à 4');
    const textes = textesAdresses(doc.schema, reperes);
    expect(
      textes
        .get(clavier.id)!
        .map((m) => m.texte)
        .join(''),
    ).toBe('X2, X3, X4, X5 (→B1, B2, B3, B4)');
  });
});
