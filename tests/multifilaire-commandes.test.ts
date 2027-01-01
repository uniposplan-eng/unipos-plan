// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire, feuilles « Commandes » : quel montage pour quelle ligne de l'unifilaire. Un montage
// incertain n'est jamais dessiné : il devient un bloc qui renvoie à l'unifilaire.

import { describe, expect, it } from 'vitest';
import { creerNoeud } from '../src/modele/document';
import type { Noeud } from '../src/modele/types';
import { barreaux, elementsDe } from '../src/multifilaire/commandes';

const n = (type: string, p: Record<string, unknown> = {}, enfants: Noeud[] = []): Noeud => ({ ...creerNoeud(type, p), enfants });
const lampes = (k: number) => Array.from({ length: k }, () => n('point-lumineux'));
const inter = (type: string, enfants: Noeud[] = [], p: Record<string, unknown> = {}) => n('interrupteur', { type, ...p }, enfants);
const chaine = (types: string[], fin: Noeud[]) => types.reduceRight<Noeud[]>((s, t) => [inter(t, s)], fin)[0]!;
const bp = (k: number, fin: Noeud[]) => Array.from({ length: k }).reduce<Noeud[]>((s) => [n('bouton-poussoir', {}, s)], fin)[0]!;
const un = (ligne: Noeud) => {
  const l = barreaux(ligne);
  expect(l).toHaveLength(1);
  return l[0]!;
};

describe('montages certains', () => {
  it('interrupteur simple, à deux pôles, lampes pontées', () => {
    expect(un(inter('simple', lampes(3)))).toMatchObject({ genre: 'serie', contacts: { length: 1 }, charges: { length: 3 } });
    expect(un(inter('simple', lampes(1), { poles: 2 })).genre).toBe('bipolaire');
    // Lampe derrière une lampe : en parallèle.
    expect(un(inter('simple', [n('point-lumineux', {}, lampes(1))]))).toMatchObject({ charges: { length: 2 } });
    // Un câble entre l'interrupteur et la lampe ne change rien.
    expect(un(inter('simple', [n('cable', {}, lampes(2))]))).toMatchObject({ genre: 'serie', charges: { length: 2 } });
  });

  it('va-et-vient à deux, trois et quatre endroits', () => {
    for (const milieu of [[], ['permutateur'], ['permutateur', 'permutateur']])
      expect(un(chaine(['va-et-vient', ...milieu, 'va-et-vient'], lampes(2)))).toMatchObject({
        genre: 'va-et-vient',
        interrupteurs: { length: 2 + milieu.length },
      });
  });

  it('double allumage à deux lampes, volet', () => {
    expect(un(inter('double-allumage', lampes(2))).genre).toBe('double');
    expect(un(inter('simple', [n('moteur')], { volets: true })).genre).toBe('volet');
  });

  it('boutons-poussoirs et télérupteur, bobine seule, sonnette', () => {
    const r = un(bp(3, [n('relais', { type: 'telerupteur' }, lampes(4))]));
    expect(r).toMatchObject({ genre: 'relais', boutons: { length: 3 }, charges: { length: 4 } });
    expect(elementsDe(r)).toHaveLength(8);
    expect(un(bp(2, [n('relais', { type: 'telerupteur', partie: 'bobine', repere: 'KA1' })]))).toMatchObject({
      genre: 'relais',
      charges: [],
    });
    expect(un(bp(1, [n('source-sonore')])).genre).toBe('boutons');
  });

  it('détecteur, horloge qui commande un contacteur', () => {
    expect(un(n('detecteur-mouvement', {}, lampes(2))).genre).toBe('serie');
    const horloge = n('relais', { type: 'horaire' }, [n('relais', { type: 'contacteur', partie: 'bobine', repere: 'KM1' })]);
    expect(un(horloge)).toMatchObject({ genre: 'serie', contacts: { length: 1 }, charges: [{ sorte: 'bobine' }] });
  });

  it('prise puis interrupteur : la prise reste sous tension, l’interrupteur a son barreau', () => {
    expect(barreaux(n('prise', {}, [inter('simple', lampes(1))]))).toMatchObject([{ genre: 'serie' }]);
    expect(barreaux(n('cable', {}, [n('prise'), n('prise')]))).toEqual([]);
  });
});

describe('jamais un câblage deviné', () => {
  const cas: [string, Noeud, string][] = [
    ['domotique', n('module', {}, [bp(1, [n('relais', { type: 'relais' }, lampes(1))])]), 'domotique'],
    ['va-et-vient seul', inter('va-et-vient', lampes(1)), 'incomplet'],
    ['deux va-et-vient et un simple', chaine(['va-et-vient', 'va-et-vient', 'simple'], lampes(1)), 'montage'],
    ['deux interrupteurs simples à la suite', chaine(['simple', 'simple'], lampes(1)), 'montage'],
    ['permutateur au bout', chaine(['va-et-vient', 'permutateur'], lampes(1)), 'montage'],
    ['va-et-vient à deux pôles', inter('va-et-vient', [inter('va-et-vient', lampes(1), { poles: 2 })], { poles: 2 }), 'montage'],
    ['double allumage à trois lampes', inter('double-allumage', lampes(3)), 'montage'],
    ['interrupteur sans rien', inter('simple'), 'incomplet'],
    ['bouton sans rien', bp(2, []), 'incomplet'],
    ['télérupteur sans lampe', bp(1, [n('relais', { type: 'telerupteur' })]), 'incomplet'],
    ['bobine 24 V', bp(1, [n('relais', { type: 'telerupteur', bobine: '24 V' }, lampes(1))]), 'tension'],
    ['volet sans moteur', inter('simple', lampes(1), { volets: true }), 'montage'],
    ['variateur', bp(1, [n('relais', { type: 'variateur' }, lampes(1))]), 'montage'],
    ['commande derrière une lampe commandée', inter('simple', [n('point-lumineux', {}, [inter('simple', lampes(1))])]), 'montage'],
  ];
  it.each(cas)('%s', (_, ligne, raison) => {
    const b = un(ligne);
    expect(b).toMatchObject({ genre: 'bloc', raison });
  });
});
