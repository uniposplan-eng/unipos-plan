// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Sa règle du 26/11/2026, pour toutes les façons de faire la domotique : les boutons-poussoirs et les
// lampes posés sur le plan y restent « à raccorder » (« ? ») ; c'est au moment où un bouton est relié
// à sa lampe qu'ils entrent dans le schéma unifilaire (bouton → relais ou télérupteur → lampe sur une
// ligne, ou bouton sur le bus et lampe derrière la sortie, par son télérupteur si on l'a choisi). Un
// point délié ressort du schéma. Quelle que soit la façon de relier (toucher sur le plan, bouton
// « Relier » du plan, « Ce bouton commande : », adresse tapée), par le magasin de l'éditeur.

import { beforeAll, describe, expect, it } from 'vitest';
import { lireEtat, modifierDocument, ouvrirDocument } from '../src/editeur/etat';
import { creerNoeud, nouveauDocument } from '../src/modele/document';
import { modifierProprietes, trouver } from '../src/modele/arbre';
import { numeroter } from '../src/modele/numerotation';
import type { DomotiquePrevue } from '../src/modele/plan';
import type { DocumentUnipos, Noeud } from '../src/modele/types';
import { basculerCommande, basculerDansDossier } from '../src/editeur/commande-domotique';
import { CIBLE_DOMOTIQUE, construireDomotique, domotiqueDuPlan } from '../src/plan/domotique-plan';
import { commencerLiaison, finirLiaison, noterPoseDomotique, toucherPendantLiaison } from '../src/plan/etat-plan';
import type { SymbolePlace } from '../src/modele/plan';
import { domotiqueDuSchema } from '../src/plan/raccorder';
import { relier, sansAdresseMontree } from '../src/plan/relier-adresse';
import { textesAdresses } from '../src/schema/disposition';
import { lireTexte, versTexte } from '../src/modele/fichier';

// Ces essais gardent en état la domotique créée depuis le plan, cachée le 30/11/2026.
beforeAll(() => {
  domotiqueDuPlan.visible = true;
});

const FORMES: Record<string, DomotiquePrevue> = {
  'alimentation seule': { alimentation: 'un', boutons: 'alimentation', circuitsLampes: 1, telerupteur: true },
  'bus à part, 1 disjoncteur, télérupteur': { alimentation: 'un', boutons: 'bus-apart', circuitsLampes: 1, telerupteur: true },
  'carte, bus à part, lampes à part': { alimentation: 'separe', boutons: 'bus-apart', circuitsLampes: 1, telerupteur: false },
  'une alimentation, bus du module': { alimentation: 'un', boutons: 'bus-module', circuitsLampes: 1, telerupteur: false },
  'sans fil': { alimentation: 'separe', boutons: 'sans-fil', circuitsLampes: 1, telerupteur: false },
};

const doc = (): DocumentUnipos => lireEtat().document;
const dansSchema = (id: string) => !!trouver(doc().schema, id);
const surPlan = (id: string) => doc().plan.libres.find((n) => n.id === id);

/** La domotique créée dans le schéma, puis une lampe et une commande posées sur le plan (comme OngletPlan). */
function preparer(p: DomotiquePrevue): { lampe: string; bouton: string } {
  const d0 = nouveauDocument({ differentiels30: 1 });
  ouvrirDocument(construireDomotique({ ...d0, plan: { ...d0.plan, domotique: p } })!.doc, null);
  const poser = (n: Noeud) => {
    // Le symbole sur la page du plan (seuls id et noeudId servent ici).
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
  };
  const lampe = poser(creerNoeud('point-lumineux', { aRaccorder: true }));
  const bouton = poser(
    p.boutons === 'sans-fil'
      ? creerNoeud('unite-commande', { aRaccorder: true, commandes: ['sans-fil'], base: 'aucune' })
      : creerNoeud('bouton-poussoir', { aRaccorder: true }),
  );
  return { lampe, bouton };
}

/** Geste du plan : choisir le bouton, toucher la lampe (relier ou délier), « Terminé ». */
function toucher(bouton: string, lampe: string): void {
  commencerLiaison(bouton);
  toucherPendantLiaison(`p-${lampe}`);
  finirLiaison();
}

/** Ce qui sépare la lampe du module ou du bouton : 'telerupteur', 'relais' ou le type du parent. */
function avantLampe(lampe: string): string {
  const a = trouver(doc().schema, lampe)!.ancetres;
  const p = a[a.length - 1]!;
  return p.type === 'relais' ? String(p.proprietes.type) : p.type;
}

describe('domotique : posés sur le plan avec « ? », dans le schéma seulement une fois reliés', () => {
  for (const [nom, p] of Object.entries(FORMES)) {
    it(`${nom} : pose, liaison au toucher, puis déliaison`, () => {
      const { lampe, bouton } = preparer(p);
      // Posés : rien dans le schéma, « à raccorder » (« ? » sur le plan), la lampe garde son disjoncteur.
      expect(dansSchema(lampe) || dansSchema(bouton)).toBe(false);
      expect(surPlan(lampe)?.proprietes.aRaccorder).toBe(true);
      expect(surPlan(bouton)?.proprietes.aRaccorder).toBe(true);
      expect(surPlan(lampe)?.proprietes[CIBLE_DOMOTIQUE]).toBe(domotiqueDuSchema(doc().schema).sorties[0]!.protectionId);
      // Relié (toucher sur le plan) : les deux entrent, en une seule étape d'Annuler.
      const etapes = lireEtat().passe.length;
      toucher(bouton, lampe);
      expect(lireEtat().passe.length).toBe(etapes + 1);
      expect(dansSchema(lampe) && dansSchema(bouton)).toBe(true);
      expect(doc().plan.libres).toEqual([]);
      expect(trouver(doc().schema, lampe)!.noeud.proprietes[CIBLE_DOMOTIQUE]).toBeUndefined();
      if (p.telerupteur) expect(avantLampe(lampe)).toBe('telerupteur');
      if (p.boutons === 'alimentation' || p.boutons === 'sans-fil' || (p.alimentation === 'un' && p.boutons === 'bus-module')) {
        // En lignes : bouton → relais (ou télérupteur) → lampe.
        const b = trouver(doc().schema, bouton)!.noeud;
        expect(b.enfants.map((r) => [r.type, r.enfants.map((l) => l.id)])).toEqual([['relais', [lampe]]]);
      }
      const r = numeroter(doc().schema);
      expect(r.get(lampe)?.circuit).toBeTruthy();
      // Délié (toucher la lampe encore) : les deux ressortent et reprennent leur « ? ».
      toucher(bouton, lampe);
      expect(dansSchema(lampe) || dansSchema(bouton)).toBe(false);
      expect(surPlan(lampe)?.proprietes.aRaccorder).toBe(true);
      expect(surPlan(bouton)?.proprietes.aRaccorder).toBe(true);
      // Relié de nouveau : il revient à la même place.
      toucher(bouton, lampe);
      expect(dansSchema(lampe) && dansSchema(bouton)).toBe(true);
    });
  }

  it('par le bouton « Relier » du plan : bouton → télérupteur → lampe, sans adresse écrite (alimentation seule)', () => {
    const { lampe, bouton } = preparer(FORMES['alimentation seule']!);
    modifierDocument((d) => relier(d, [bouton, lampe]));
    const b = trouver(doc().schema, bouton)!.noeud;
    expect(b.enfants.map((r) => [r.type, r.proprietes.type, r.enfants.map((l) => l.id)])).toEqual([['relais', 'telerupteur', [lampe]]]);
    expect(sansAdresseMontree(doc(), [bouton, lampe])).toBe(true);
    const r = numeroter(doc().schema);
    expect(textesAdresses(doc().schema, r).size).toBe(0);
    expect(r.get(lampe)?.circuit).toBe(r.get(bouton)?.circuit);
  });

  it('onglet Schéma, « Ce bouton commande : » : décocher ne sort rien du schéma (pour cocher une autre lampe)', () => {
    const { lampe, bouton } = preparer(FORMES['alimentation seule']!);
    modifierDocument((d) => relier(d, [bouton, lampe]));
    modifierDocument((d) => ({
      ...d,
      schema: basculerCommande(d.schema, trouver(d.schema, bouton)!.noeud, trouver(d.schema, lampe)!.noeud),
    }));
    expect(dansSchema(lampe) && dansSchema(bouton)).toBe(true);
  });

  it('onglet Schéma, adresse retapée sur la lampe : elle reste dans le schéma pendant la frappe', () => {
    const { lampe, bouton } = preparer(FORMES['bus à part, 1 disjoncteur, télérupteur']!);
    toucher(bouton, lampe);
    for (const a of ['X', 'X2', 'X1'])
      modifierDocument((d) => ({ ...d, schema: modifierProprietes(d.schema, lampe, { adresse: a }) }), 'frappe');
    expect(dansSchema(lampe) && dansSchema(bouton)).toBe(true);
    expect(avantLampe(lampe)).toBe('telerupteur');
  });

  it('par une adresse tapée à la main sur le plan', () => {
    const { lampe, bouton } = preparer(FORMES['bus à part, 1 disjoncteur, télérupteur']!);
    const taper = (id: string) =>
      modifierDocument((d) => ({
        ...d,
        plan: { ...d.plan, libres: d.plan.libres.map((n) => (n.id === id ? { ...n, proprietes: { ...n.proprietes, adresse: 'X7' } } : n)) },
      }));
    taper(lampe);
    expect(dansSchema(lampe)).toBe(false); // pas encore de bouton sur X7
    taper(bouton);
    expect(dansSchema(lampe) && dansSchema(bouton)).toBe(true);
    expect(avantLampe(lampe)).toBe('telerupteur');
  });

  it('lampe posée « Hors domotique » : reliée, elle reste sur le plan ; le disjoncteur noté survit au fichier', () => {
    const { lampe } = preparer(FORMES['carte, bus à part, lampes à part']!);
    modifierDocument((d) => ({
      ...d,
      plan: {
        ...d.plan,
        libres: d.plan.libres.map((n) =>
          n.id === lampe ? { ...n, proprietes: { ...n.proprietes, [CIBLE_DOMOTIQUE]: 'hors-domotique' } } : n,
        ),
      },
    }));
    const relu = lireTexte(versTexte(doc())).document;
    expect(relu.plan.libres.find((n) => n.id === lampe)?.proprietes[CIBLE_DOMOTIQUE]).toBe('hors-domotique');
    const bouton = creerNoeud('bouton-poussoir', { aRaccorder: true });
    modifierDocument((d) => ({ ...d, plan: { ...d.plan, libres: [...d.plan.libres, bouton] } }));
    modifierDocument((d) => basculerDansDossier(d, bouton.id, lampe));
    expect(dansSchema(lampe)).toBe(false);
    expect(dansSchema(bouton.id)).toBe(true);
  });

  it('avec une carte de sorties, l’adresse reste écrite', () => {
    const { lampe, bouton } = preparer(FORMES['carte, bus à part, lampes à part']!);
    toucher(bouton, lampe);
    expect(sansAdresseMontree(doc(), [bouton, lampe])).toBe(false);
    expect(textesAdresses(doc().schema, numeroter(doc().schema)).size).toBe(2);
  });
});
