// @vitest-environment happy-dom
// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Relecture de l'éditeur du schéma avant publication (nuit du 25/12/2026) : un essai par défaut trouvé.
import { act, createElement, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { FormulaireOptions } from '../src/atelier/FormulaireOptions';
import { copierSelection } from '../src/editeur/copies-favoris';
import { deplacerVers, inserer, supprimerSelection } from '../src/editeur/actions';
import { ENTREE_GUIDE, construireLigne } from '../src/editeur/ajout-guide';
import type { ElementPalette } from '../src/editeur/bibliotheque';
import { choixPoint, ponterDepuisAvant } from '../src/editeur/cables-module';
import { FenetreNouveauCoffret } from '../src/editeur/Coffrets';
import { EditeurValeur } from '../src/editeur/EditeurValeur';
import { annuler, choisirOutil, lireEtat, modifierSchema, ouvrirDocument, retablir, selectionner } from '../src/editeur/etat';
import { OngletSchema } from '../src/editeur/OngletSchema';
import { apercu } from '../src/editeur/Palette';
import { idsBranche, modifierProprietes, trouver } from '../src/modele/arbre';
import { creerNoeud, nouveauDocument } from '../src/modele/document';
import { proprietesCompletes, typeElement } from '../src/modele/elements';
import { lirePouvoirCoupure } from '../src/modele/format';
import { lettresEnDouble } from '../src/modele/numerotation';
import type { Noeud } from '../src/modele/types';
import { disposer, emplacementAccepte } from '../src/schema/disposition';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const N = creerNoeud;
const maison = (...departs: Noeud[]) => N('origine', {}, [N('compteur', {}, [N('tableau', {}, departs)])]);
const ouvrir = (schema: Noeud) => ouvrirDocument({ ...nouveauDocument(), schema }, null);
const schema = () => lireEtat().document.schema;
const de = (id: string) => trouver(schema(), id);

let racineReact: Root | null = null;
let boite: HTMLElement | null = null;
function afficher(e: ReactElement): HTMLElement {
  boite = document.body.appendChild(document.createElement('div'));
  racineReact = createRoot(boite);
  act(() => racineReact!.render(e));
  return boite;
}
afterEach(() => {
  act(() => racineReact?.unmount());
  boite?.remove();
  racineReact = boite = null;
  choisirOutil(null);
});
const clic = (el: Element | null | undefined) => {
  if (!el) throw new Error('rien à cliquer');
  act(() => void el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })));
};
const bouton = (texte: string) => [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === texte);
/** Une frappe : la case contient `valeur`, comme après une touche du clavier. */
const taper = (champ: HTMLInputElement, valeur: string) =>
  act(() => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(champ), 'value')!.set!.call(champ, valeur);
    champ.dispatchEvent(new Event('input', { bubbles: true }));
  });

describe('Ajout guidé', () => {
  it('point orange devant un circuit existant : ce circuit ne se retrouve pas derrière la première prise', () => {
    const ancien = N('disjoncteur', { calibre: 20 }, [N('cable', {}, [N('prise')])]);
    ouvrir(maison(ancien));
    choisirOutil(ENTREE_GUIDE);
    const ecran = afficher(createElement(OngletSchema));
    const point = ecran.querySelector(`circle.emplacement[data-action="entre"][data-enfant="${ancien.id}"]`);
    if (point) {
      const ligne = construireLigne({
        poles: 2,
        calibre: 16,
        cable: true,
        equipements: [{ genre: 'prise', nombre: 1 }, { genre: 'lampe' }],
      });
      act(() =>
        inserer({ type: 'entre', parent: de(ancien.id)!.parent!.id, enfant: ancien.id }, { id: 'ajout-guide', nom: 'x', modele: ligne }),
      );
    }
    expect(de(ancien.id)!.ancetres.map((a) => a.type)).toEqual(['origine', 'compteur', 'tableau']);
  });
});

describe('Rétablir', () => {
  it('valeur validée sans rien changer : le dossier ne change pas, Rétablir reste possible', () => {
    const d = N('disjoncteur', { calibre: 16 });
    ouvrir(maison(d));
    modifierSchema((r) => modifierProprietes(r, d.id, { calibre: 20 }));
    annuler();
    const futur = lireEtat().futur.length;
    afficher(createElement(EditeurValeur, { ouverte: { noeud: d.id, cle: 'calibre', x: 0, y: 0 }, racine: schema(), fermer: () => {} }));
    clic(bouton('OK'));
    expect([futur, lireEtat().futur.length, lireEtat().passe.length]).toEqual([1, 1, 0]);
    retablir();
    expect(de(d.id)!.noeud.proprietes.calibre).toBe(20);
  });
});

describe('Glisser', () => {
  it('symbole relâché à sa propre place : rien ne change, Rétablir reste possible', () => {
    const d = N('disjoncteur', { calibre: 16 });
    ouvrir(maison(d, N('disjoncteur')));
    modifierSchema((r) => modifierProprietes(r, d.id, { calibre: 20 }));
    annuler();
    const tableau = de(d.id)!.parent!.id;
    expect(
      disposer(schema()).emplacements.some((e) => e.action.type === 'enfant' && e.action.parent === tableau && e.action.index === 1),
    ).toBe(true);
    deplacerVers(d.id, { type: 'enfant', parent: tableau, index: 1 });
    expect([lireEtat().futur.length, lireEtat().passe.length]).toEqual([1, 0]);
  });

  it('doigt annulé par le système sur le fond : la vue ne suit pas ensuite le stylet ou la souris sans appui', () => {
    ouvrir(maison(N('disjoncteur')));
    const svg = afficher(createElement(OngletSchema)).querySelector<SVGSVGElement>('.canevas-svg')!;
    svg.setPointerCapture = () => {};
    const evt = (type: string, x: number, pointerType: string, buttons: number) =>
      act(
        () =>
          void svg.dispatchEvent(
            new PointerEvent(type, {
              bubbles: true,
              cancelable: true,
              pointerId: 1,
              pointerType,
              clientX: x,
              clientY: 9,
              button: 0,
              buttons,
            }),
          ),
      );
    evt('pointerdown', 10, 'touch', 1);
    evt('pointercancel', 10, 'touch', 0);
    const avant = svg.querySelector('g')!.getAttribute('transform');
    evt('pointermove', 200, 'pen', 0);
    expect(svg.querySelector('g')!.getAttribute('transform')).toBe(avant);
  });
});

describe('Fenêtres', () => {
  it('« Nouveau tableau divisionnaire » se ferme avec Échap, comme le dit sa croix', () => {
    ouvrir(maison(N('disjoncteur')));
    let ferme = false;
    const f = afficher(createElement(FenetreNouveauCoffret, { racine: schema(), fermer: () => (ferme = true) }));
    expect(f.querySelector('header button')!.getAttribute('title')).toContain('Échap');
    act(() => void f.querySelector('input')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    expect(ferme).toBe(true);
  });

  it('menu du clic droit ouvert, touche Suppr, puis Annuler : le menu ne revient pas tout seul', () => {
    const prise = N('prise');
    ouvrir(maison(N('disjoncteur', {}, [N('cable', {}, [prise])])));
    const ecran = afficher(createElement(OngletSchema));
    act(
      () =>
        void ecran
          .querySelector(`[data-noeud="${prise.id}"]`)!
          .dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 50, clientY: 50 })),
    );
    expect(document.querySelectorAll('.menu-rapide').length).toBe(1);
    act(() => supprimerSelection());
    act(() => annuler());
    expect(document.querySelectorAll('.menu-rapide').length).toBe(0);
  });
});

describe('Supprimer', () => {
  it('lampe seule sur son câble derrière un module : la sélection ne vise pas le câble parti avec elle', () => {
    const lampe = N('point-lumineux');
    ouvrir(
      maison(N('disjoncteur', {}, [N('cable', {}, [N('module', {}, [N('cable', {}, [lampe]), N('cable', {}, [N('point-lumineux')])])])])),
    );
    selectionner({ id: lampe.id, branche: false });
    supprimerSelection();
    const s = lireEtat().selection;
    expect(s === null || !!de(s.id)).toBe(true);
  });

  it('clic droit sur un symbole dont la branche était choisie : « Supprimer » garde ce qui suit', () => {
    const prise = N('prise');
    const d = N('disjoncteur', {}, [N('cable', {}, [prise])]);
    ouvrir(maison(d));
    selectionner({ id: d.id, branche: true });
    const ecran = afficher(createElement(OngletSchema));
    act(
      () =>
        void ecran
          .querySelector(`[data-noeud="${d.id}"]`)!
          .dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 50, clientY: 50 })),
    );
    clic(document.querySelector('.menu-rapide .menu-actions button.danger'));
    expect([de(d.id), !!de(prise.id)]).toEqual([null, true]);
  });
});

describe('Câbles depuis le module', () => {
  it('« Ponté depuis le point d’avant » : un module posé sur le même câble n’est pas effacé', () => {
    // Bus → câble → bouton ; bus → câble → module → câble → lampe. Un bouton est ajouté sur le 2e câble.
    const module2 = N('module', {}, [N('cable', {}, [N('point-lumineux')])]);
    const cable2 = N('cable', { typeCable: 'TGGF 4×2×0,8', section: '', nbConducteurs: '' }, [module2]);
    ouvrir(maison(N('disjoncteur', {}, [N('module', {}, [N('cable', {}, [N('bouton-poussoir')]), cable2])])));
    const point = disposer(schema()).emplacements.find(
      (e) =>
        e.action.type === 'enfant' &&
        e.action.parent === cable2.id &&
        e.action.index === 1 &&
        emplacementAccepte(e, ['ligne'], false, false),
    );
    inserer(point!.action, { id: 'bp', nom: 'BP', modele: { type: 'bouton-poussoir' } });
    const bp = lireEtat().selection!.id;
    // Comme le menu du clic droit : seulement s'il le propose.
    if (choixPoint(schema(), bp)?.ponter) modifierSchema((r) => ponterDepuisAvant(r, bp));
    const restent = idsBranche(schema());
    expect([...idsBranche(module2)].filter((id) => !restent.has(id))).toEqual([]);
  });
});

describe('Propriétés', () => {
  function formulaire(type: string, cle: string, depart: Record<string, unknown>) {
    const ty = typeElement(type)!;
    const n = N(type, depart);
    ouvrir(maison(N('disjoncteur', {}, [N('cable', {}, [n])])));
    const dessiner = () =>
      createElement(FormulaireOptions, {
        champs: ty.champs.filter((c) => c.cle === cle),
        valeurs: proprietesCompletes(ty, de(n.id)!.noeud.proprietes),
        modifier: (k: string, v: unknown) => modifierSchema((r) => modifierProprietes(r, n.id, { [k]: v })),
      });
    const champ = afficher(dessiner()).querySelector('input')!;
    return {
      champ,
      touche: (c: string) => {
        taper(champ, c === 'Effacer' ? champ.value.slice(0, -1) : champ.value + c);
        act(() => racineReact!.render(dessiner()));
      },
      quitter: () => act(() => void champ.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))),
      valeur: () => de(n.id)!.noeud.proprietes[cle],
    };
  }

  it('noms des sorties d’un module : on peut taper une espace et une virgule', () => {
    const f = formulaire('module', 'sorties', { sorties: [] });
    for (const c of 'Salle de bain, Hall') f.touche(c);
    f.quitter();
    expect(f.valeur()).toEqual(['Salle de bain', 'Hall']);
  });

  it('nombre de prises : effacer 1 puis taper 2 donne 2', () => {
    const f = formulaire('prise', 'nombre', { nombre: 1 });
    f.touche('Effacer');
    f.touche('2');
    f.quitter();
    expect(f.valeur()).toBe(2);
  });

  it('pouvoir de coupure « 100 kA » : l’unité tapée est respectée', () => {
    expect(lirePouvoirCoupure('100 kA')).toBe(100);
  });
});

describe('Copier', () => {
  it('circuit à lettre imposée, copié et collé : pas deux circuits avec la même lettre', () => {
    const d = N('disjoncteur', { lettreFixe: 'F' }, [N('cable', {}, [N('prise')])]);
    ouvrir(maison(d));
    selectionner({ id: d.id, branche: true });
    copierSelection();
    inserer({ type: 'enfant', parent: de(d.id)!.parent!.id, index: 1 }, lireEtat().outil!);
    expect(lettresEnDouble(schema())).toEqual([]);
  });
});

describe('Bibliothèque', () => {
  it('mon symbole réécrit (même identifiant) : son dessin suit', () => {
    const entree = (nombre: number): ElementPalette => ({
      id: 'perso-1',
      nom: 'Ma prise',
      modele: { type: 'prise', proprietes: { nombre } },
      perso: true,
    });
    const avant = apercu(entree(1), 'moyen');
    const autre = apercu({ ...entree(3), id: 'perso-2' }, 'moyen');
    expect(avant).not.toBe(autre);
    expect(apercu(entree(3), 'moyen')).toBe(autre);
  });
});
