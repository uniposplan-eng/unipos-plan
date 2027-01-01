// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// « Relier » : cet interrupteur commande cette lampe, avant de connaître le circuit (22/12/2026).

import { beforeEach, describe, expect, it } from 'vitest';
import { creerNoeud, nouveauDocument } from '../src/modele/document';
import { parcourir, trouver } from '../src/modele/arbre';
import { numeroter } from '../src/modele/numerotation';
import { lireTexte, versTexte } from '../src/modele/fichier';
import { attribuer, LIGNE_ENSEMBLE } from '../src/plan/raccorder';
import {
  delierCommande,
  figerCommandes,
  membresCommande,
  NUMERO_COMMANDE,
  numerosCommandes,
  relierCommande,
} from '../src/plan/relier-commande';
import { placables, repereTexte, dessinerPoses, couleurCommande } from '../src/plan/symboles-plan';
import { annuler, lireEtat, modifierDocument, ouvrirDocument } from '../src/editeur/etat';
import { construirePages, OPTIONS_PAR_DEFAUT } from '../src/impression/pages';
import {
  changerPage,
  commandeEnCours,
  commencerRelation,
  finirRelation,
  lireEtatPlan,
  saCommande,
  selectionnerPlan,
  supprimerSelectionPlan,
  toucherPendantRelation,
} from '../src/plan/etat-plan';
import type { SymbolePlace } from '../src/modele/plan';
import type { DocumentUnipos, Noeud } from '../src/modele/types';

const DEFAUTS = { calibrePrises: 20, calibreEclairage: 16, typeCable: 'XVB' };
const pose = (type: string, proprietes: Record<string, unknown> = {}) => creerNoeud(type, { ...proprietes, aRaccorder: true });
const inter = (type = 'simple') => pose('interrupteur', type === 'simple' ? {} : { type });
const lampe = () => pose('point-lumineux');

function dossier(libres: Noeud[]): DocumentUnipos {
  const d = nouveauDocument({ differentiels30: 1 });
  const symboles = libres.map((n, i): SymbolePlace => ({
    id: `s-${n.id}`,
    noeudId: n.id,
    position: { x: 1000 * i, y: 1000 },
    rotation: 0,
    texte: 'auto',
    miroirH: false,
    miroirV: false,
    couleur: '',
    verrouille: false,
  }));
  return { ...d, plan: { pages: [{ ...d.plan.pages[0]!, symboles }], libres } };
}
const numero = (d: DocumentUnipos, n: Noeud) => numerosCommandes(d.plan.libres).get(n.id);
const circuitDe = (d: DocumentUnipos, n: Noeud) => {
  const r = numeroter(d.schema).get(n.id);
  return `${r?.circuit}${r?.numero}`;
};

describe('relier un interrupteur et ses lampes', () => {
  it('chaque commande a son numéro et sa couleur ; ce qui n’est pas relié garde « ? » en noir', () => {
    const [i1, i2, l1, l2, l3, seule] = [inter(), inter(), lampe(), lampe(), lampe(), lampe()];
    let d = dossier([i1, i2, l1, l2, l3, seule]);
    d = relierCommande(d, [i1.id, l1.id]);
    d = relierCommande(d, [i2.id, l2.id, l3.id]);
    expect([i1, l1, i2, l2, l3, seule].map((n) => numero(d, n))).toEqual([1, 1, 2, 2, 2, undefined]);
    const liste = placables(d.schema, d.plan.libres, numeroter(d.schema));
    const index = new Map(liste.map((p) => [p.noeud.id, p]));
    expect([i1, l2, seule].map((n) => repereTexte(index.get(n.id)!, { lettrer: true, numeroter: true }))).toEqual(['?1', '?2', '?']);
    const dessins = dessinerPoses(d.plan.pages[0]!, index, new Set(d.plan.pages[0]!.symboles.map((s) => s.id)));
    const svg = (n: Noeud) => dessins.find((x) => x.place.noeudId === n.id)!.svg;
    expect(svg(l1)).toContain(couleurCommande(1));
    expect(svg(i2)).toContain(couleurCommande(2));
    expect(svg(seule)).toContain('#111111');
  });

  it('attribuer une seule lampe emmène son interrupteur ; même point du circuit ; les autres gardent leur numéro', () => {
    const [i1, i2, l1, l2] = [inter(), inter(), lampe(), lampe()];
    let d = dossier([i1, i2, l1, l2]);
    d = relierCommande(relierCommande(d, [i1.id, l2.id]), [i2.id, l1.id]);
    const apres = attribuer(d, [l2.id], null, DEFAUTS);
    expect(circuitDe(apres, i1)).toBe(circuitDe(apres, l2));
    expect(trouver(apres.schema, l2.id)!.parent!.id).toBe(i1.id);
    expect(apres.plan.libres.map((n) => n.id)).toEqual([i2.id, l1.id]);
    expect(numero(apres, l1)).toBe(2);
    parcourir(apres.schema, (n) => {
      expect(n.proprietes[LIGNE_ENSEMBLE]).toBeUndefined();
      expect(n.proprietes[NUMERO_COMMANDE]).toBeUndefined();
    });
  });

  it('tout attribué d’un coup : une ligne par commande, chaque lampe derrière son interrupteur', () => {
    const [i1, i2, v1, v2, l1, l2, l3, l4] = [
      inter(),
      inter(),
      inter('va-et-vient'),
      inter('va-et-vient'),
      lampe(),
      lampe(),
      lampe(),
      lampe(),
    ];
    let d = dossier([i1, i2, v1, v2, l1, l2, l3, l4]);
    d = relierCommande(d, [i1.id, l3.id]);
    d = relierCommande(d, [i2.id, l1.id, l4.id]);
    d = relierCommande(d, [v1.id, v2.id, l2.id]);
    const a = attribuer(
      d,
      d.plan.libres.map((n) => n.id),
      null,
      DEFAUTS,
    );
    expect(circuitDe(a, i1)).toBe(circuitDe(a, l3));
    expect(new Set([i2, l1, l4].map((n) => trouver(a.schema, n.id)!.ancetres.length))).toHaveLength(2);
    expect(trouver(a.schema, l1.id)!.parent!.id).toBe(i2.id);
    expect(trouver(a.schema, l4.id)!.parent!.id).toBe(i2.id);
    expect(trouver(a.schema, l2.id)!.ancetres.map((x) => x.id)).toEqual(expect.arrayContaining([v1.id, v2.id]));
    expect(a.plan.libres).toEqual([]);
  });

  it('prise ou ventilateur commandé : derrière son interrupteur, au même numéro', () => {
    for (const type of ['prise', 'appareil']) {
      const [i, x] = [inter(), pose(type)];
      const a = attribuer(relierCommande(dossier([i, x]), [i.id, x.id]), [i.id], null, DEFAUTS);
      expect(trouver(a.schema, x.id)!.parent!.id, type).toBe(i.id);
      expect(circuitDe(a, x), type).toBe(circuitDe(a, i));
    }
  });

  it('délier, changer de commande, effacer : personne d’autre ne change de numéro', () => {
    const [i1, i2, i3, l1, l2, l3] = [inter(), inter(), inter(), lampe(), lampe(), lampe()];
    let d = dossier([i1, i2, i3, l1, l2, l3]);
    d = relierCommande(relierCommande(relierCommande(d, [i1.id, l1.id]), [i2.id, l2.id]), [i3.id, l3.id]);
    d = delierCommande(d, [l1.id]);
    expect([i1, l1, i2, i3].map((n) => numero(d, n))).toEqual([undefined, undefined, 2, 3]);
    expect(d.plan.libres.find((n) => n.id === i1.id)!.proprietes[LIGNE_ENSEMBLE]).toBeUndefined();
    d = relierCommande(d, [i3.id, l2.id]);
    expect([i2, l2, i3, l3].map((n) => numero(d, n))).toEqual([undefined, 3, 3, 3]);
    d = relierCommande(d, [i1.id, l1.id]);
    expect(numero(d, i1)).toBe(1);
    expect(figerCommandes(d.plan.libres).every((n, i) => n === d.plan.libres[i])).toBe(true);
  });

  it('gardé dans le fichier', () => {
    const [i, l] = [inter(), lampe()];
    const d = relierCommande(dossier([i, l]), [i.id, l.id]);
    const relu = lireTexte(versTexte(d)).document;
    expect(membresCommande(relu.plan.libres, i.id).sort()).toEqual([i.id, l.id].sort());
    expect(numero(relu, l)).toBe(1);
  });
});

describe('mode « Relier » du plan', () => {
  const [i1, i2, v1, v2, p, l1, l2, l3] = [
    inter(),
    inter(),
    inter('va-et-vient'),
    inter('va-et-vient'),
    inter('permutateur'),
    lampe(),
    lampe(),
    lampe(),
  ];
  const toucher = (...n: Noeud[]) => n.forEach((x) => toucherPendantRelation(`s-${x.id}`));
  const ensemble = (n: Noeud) => membresCommande(lireEtat().document.plan.libres, n.id).sort();
  beforeEach(() => {
    finirRelation();
    ouvrirDocument(dossier([i1, i2, v1, v2, p, l1, l2, l3]), null);
    commencerRelation();
  });

  it('interrupteur, lampe, interrupteur suivant, sa lampe : deux commandes sans autre clic', () => {
    toucher(i1, l1, l2, i2, l3);
    expect(ensemble(i1)).toEqual([i1.id, l1.id, l2.id].sort());
    expect(ensemble(i2)).toEqual([i2.id, l3.id].sort());
    expect([...lireEtatPlan().selection].sort()).toEqual([`s-${i2.id}`, `s-${l3.id}`].sort());
  });

  it('deux va-et-vient et un permutateur vont ensemble, un troisième va-et-vient non', () => {
    toucher(v1, l1, p, v2);
    expect(ensemble(v1)).toEqual([v1.id, v2.id, p.id, l1.id].sort());
    toucher(i1);
    expect(ensemble(v1)).toHaveLength(4);
    expect(commandeEnCours(lireEtat().document)).toEqual([i1.id]);
  });

  it('touchée encore : la lampe quitte la commande ; annuler la remet et on continue', () => {
    toucher(i1, l1, l2, l1);
    expect(ensemble(i1)).toEqual([i1.id, l2.id].sort());
    annuler();
    expect(ensemble(i1)).toEqual([i1.id, l1.id, l2.id].sort());
    toucher(l3);
    expect(ensemble(i1)).toHaveLength(4);
  });

  it('chacun se choisit seul ; effacer l’interrupteur rend sa lampe ordinaire', () => {
    toucher(i1, l1);
    expect(saCommande(`s-${i1.id}`)).toEqual([`s-${i1.id}`]);
    finirRelation();
    selectionnerPlan([`s-${i1.id}`]);
    supprimerSelectionPlan();
    const l = lireEtat().document.plan.libres.find((n) => n.id === l1.id)!;
    expect(l.proprietes[LIGNE_ENSEMBLE]).toBeUndefined();
  });

  it('escalier : un va-et-vient et la lampe à l’étage, l’autre va-et-vient au rez', () => {
    const [bas, haut, l] = [inter('va-et-vient'), inter('va-et-vient'), lampe()];
    const d = dossier([bas, haut, l]);
    const [rez] = d.plan.pages;
    const etage = { ...rez!, id: 'etage', titre: '1er étage', symboles: rez!.symboles.slice(1) };
    ouvrirDocument({ ...d, plan: { ...d.plan, pages: [{ ...rez!, symboles: rez!.symboles.slice(0, 1) }, etage] } }, null);
    changerPage(0);
    commencerRelation();
    toucher(bas);
    changerPage(1);
    expect(lireEtatPlan().relation).not.toBeNull();
    toucher(haut, l);
    expect(ensemble(bas)).toEqual([bas.id, haut.id, l.id].sort());
    // Sur la feuille imprimée de chaque étage : même numéro, même couleur, pas encore de circuit.
    const pages = construirePages(lireEtat().document, { ...OPTIONS_PAR_DEFAUT, plan: true }).map((x) => x.svg);
    const imprimees = pages.filter((x) => x.includes('?1'));
    expect(imprimees).toHaveLength(2);
    for (const x of imprimees) expect(x).toContain(couleurCommande(1));
    // Attribuer la lampe de l'étage emmène aussi le va-et-vient du rez.
    const a = attribuer(lireEtat().document, [l.id], null, DEFAUTS);
    expect(a.plan.libres).toEqual([]);
    expect(circuitDe(a, bas)).toBe(circuitDe(a, l));
    changerPage(0);
  });

  it('symbole déjà dans le schéma : refusé, rien ne change', () => {
    modifierDocument((d) => attribuer(d, [l1.id], null, DEFAUTS));
    const avant = lireEtat().document;
    toucher(i1, l1);
    expect(lireEtat().document).toBe(avant);
  });
});
