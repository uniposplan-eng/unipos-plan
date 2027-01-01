// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Relecture de nuit (25/12/2026) : plan de position et bibliothèque personnelle. Chaque essai montre un
// défaut : ses premières vérifications installent la situation, la dernière est celle qui échouait.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ENTREES } from '../src/editeur/bibliotheque';
import {
  cacherOriginal,
  entreesAvecPerso,
  lireMaBibliotheque,
  rangerSymbole,
  reglerMaBibliothequeEssai,
  type SymbolePerso,
} from '../src/editeur/bibliotheque-perso';
import { annuler, lireEtat, ouvrirDocument, retablir } from '../src/editeur/etat';
import { creerNoeud, nouveauDocument } from '../src/modele/document';
import type { SymbolePlace } from '../src/modele/plan';
import type { DocumentUnipos, Noeud } from '../src/modele/types';
import {
  changerPage,
  deplacerPointSelectionPlan,
  deplacerSelectionPlan,
  modifierPage,
  selectionnerPlan,
  supprimerPage,
  supprimerSelectionPlan,
} from '../src/plan/etat-plan';
import { symboleEtape } from '../src/plan/raccorder';
import { numerosCommandes } from '../src/plan/relier-commande';

const viderBibliotheque = () => reglerMaBibliothequeEssai({ symboles: [], caches: [] });
beforeEach(() => {
  viderBibliotheque();
  changerPage(0);
  selectionnerPlan([]);
});
afterEach(viderBibliotheque);

const place = (n: Noeud, i: number, plus: Partial<SymbolePlace> = {}): SymbolePlace => ({
  id: `s-${n.id}`,
  noeudId: n.id,
  position: { x: 1000 * (i + 1), y: 1000 },
  rotation: 0,
  texte: 'auto',
  miroirH: false,
  miroirV: false,
  couleur: '',
  verrouille: false,
  ...plus,
});
const pose = (type: string) => creerNoeud(type, { aRaccorder: true });
/** Une page de plan par groupe de symboles « à raccorder ». */
function dossier(...pages: Noeud[][]): DocumentUnipos {
  const d = nouveauDocument({ differentiels30: 1 });
  const modele = d.plan.pages[0]!;
  return {
    ...d,
    plan: {
      ...d.plan,
      pages: pages.map((l, i) => ({ ...modele, id: `page-${i}`, titre: `Page ${i + 1}`, symboles: l.map((n, j) => place(n, j)) })),
      libres: pages.flat(),
    },
  };
}
const symbole = (id: string) =>
  lireEtat()
    .document.plan.pages.flatMap((p) => p.symboles)
    .find((s) => s.id === id)!;

describe('bibliothèque personnelle', () => {
  it('renommer mon symbole ne recache pas le symbole prévu que j’ai fait revenir', () => {
    const prevu = ENTREES.find((e) => e.id === 'telerupteur')!;
    const mien: SymbolePerso = {
      id: 'perso-1',
      nom: 'Mon télérupteur',
      modele: prevu.modele,
      categorie: 'relais',
      groupe: 'Relais et contacteurs',
      remplace: prevu.id,
    };
    const visible = () => entreesAvecPerso(lireMaBibliotheque()).some((e) => e.id === prevu.id);
    rangerSymbole(mien);
    expect(visible()).toBe(false);
    // Configuration › Bibliothèque › « Faire revenir ».
    cacherOriginal(prevu.id, false);
    expect(visible()).toBe(true);
    // Clic droit sur mon symbole, nouveau nom, « Enregistrer » (FenetreMien).
    rangerSymbole({ ...mien, nom: 'Télérupteur cave' });
    expect(lireMaBibliotheque().symboles.map((s) => s.nom)).toEqual(['Télérupteur cave']);
    expect(visible()).toBe(true);
  });
});

describe('plan : annuler et rétablir', () => {
  /** Une lampe déplacée puis « Annuler » : « Rétablir » doit la remettre à sa nouvelle place. */
  function deplaceePuisAnnulee(verrouille = false) {
    const lampe = pose('point-lumineux');
    const autre = pose('prise');
    ouvrirDocument(dossier([lampe, autre]), null);
    const id = `s-${lampe.id}`;
    const idAutre = `s-${autre.id}`;
    if (verrouille) modifierPage((p) => ({ ...p, symboles: p.symboles.map((s) => (s.id === idAutre ? { ...s, verrouille: true } : s)) }));
    selectionnerPlan([id]);
    deplacerSelectionPlan({ x: 500, y: 0 });
    expect(symbole(id).position.x).toBe(1500);
    annuler();
    expect(symbole(id).position.x).toBe(1000);
    return { id, idAutre };
  }

  it('contrôle : sans rien entre les deux, « Rétablir » remet la lampe', () => {
    const { id } = deplaceePuisAnnulee();
    retablir();
    expect(symbole(id).position.x).toBe(1500);
  });

  it('Maj + flèche sur un symbole (rien ne bouge) ne fait pas perdre « Rétablir »', () => {
    const { id } = deplaceePuisAnnulee();
    deplacerPointSelectionPlan({ x: 50, y: 0 }, 'p1');
    expect(symbole(id).position.x).toBe(1000);
    retablir();
    expect(symbole(id).position.x).toBe(1500);
  });

  it('flèche sur un symbole verrouillé (rien ne bouge) ne fait pas perdre « Rétablir »', () => {
    const { id, idAutre } = deplaceePuisAnnulee(true);
    selectionnerPlan([idAutre]);
    const avant = symbole(idAutre).position;
    deplacerSelectionPlan({ x: 50, y: 0 }, 'plan-fleches');
    expect(symbole(idAutre).position).toEqual(avant);
    retablir();
    expect(symbole(id).position.x).toBe(1500);
  });

  it('Maj + flèche sur un symbole (rien ne bouge) n’ajoute pas une étape vide à « Annuler »', () => {
    const lampe = pose('point-lumineux');
    ouvrirDocument(dossier([lampe]), null);
    selectionnerPlan([`s-${lampe.id}`]);
    deplacerSelectionPlan({ x: 500, y: 0 });
    deplacerPointSelectionPlan({ x: 50, y: 0 }, 'p1');
    expect(symbole(`s-${lampe.id}`).position.x).toBe(1500);
    annuler();
    expect(symbole(`s-${lampe.id}`).position.x).toBe(1000);
  });
});

describe('plan : supprimer une page', () => {
  /** Deux « 2D complets » du tiroir « À raccorder », un par page : commande 1, commande 2. */
  function deuxCommandes() {
    const complet = (cle: string): Noeud[] =>
      [0, 1, 2].map((etape) => {
        const e = symboleEtape({ id: '2d', etape, cle, poses: [] })!;
        return creerNoeud(e.type, e.proprietes);
      });
    const [un, deux] = [complet('premier'), complet('second')];
    ouvrirDocument(dossier(un, deux), null);
    const numero = (n: Noeud) => numerosCommandes(lireEtat().document.plan.libres).get(n.id);
    expect(un.map(numero)).toEqual([1, 1, 1]);
    expect(deux.map(numero)).toEqual([2, 2, 2]);
    changerPage(0);
    return { un, deux, numero };
  }

  it('contrôle : les symboles de la commande 1 effacés à la main, la commande 2 reste la 2', () => {
    const { un, deux, numero } = deuxCommandes();
    selectionnerPlan(un.map((n) => `s-${n.id}`));
    supprimerSelectionPlan();
    expect(un.map(numero)).toEqual([undefined, undefined, undefined]);
    expect(deux.map(numero)).toEqual([2, 2, 2]);
  });

  it('page de la commande 1 supprimée : la commande 2 reste la 2 (numéro et couleur)', () => {
    const { un, deux, numero } = deuxCommandes();
    expect(supprimerPage()).toBe(true);
    expect(un.map(numero)).toEqual([undefined, undefined, undefined]);
    expect(deux.map(numero)).toEqual([2, 2, 2]);
  });
});
