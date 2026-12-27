// @vitest-environment happy-dom
// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Relecture neuve des corrections du 25/12/2026 : un essai par défaut trouvé (il échoue tant qu'il est là).

import { act, createElement, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { enregistrer } from '../src/editeur/commandes-fichier';
import { choisirOutil, lireEtat, ouvrirDocument } from '../src/editeur/etat';
import { OngletSchema } from '../src/editeur/OngletSchema';
import { proposerReprise, repondreReprise } from '../src/editeur/sauvegardes';
import { choixPoint, ponterDepuisAvant } from '../src/editeur/cables-module';
import { deplacerBranche, parcourir, supprimer, trouver } from '../src/modele/arbre';
import { lireTexte, versTexte } from '../src/modele/fichier';
import { creerNoeud, nouveauDocument } from '../src/modele/document';
import type { ElementPlan } from '../src/modele/plan';
import type { Noeud } from '../src/modele/types';
import { MesurePiece } from '../src/plan/MesurePiece';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const N = creerNoeud;
const maison = (...departs: Noeud[]) => N('origine', {}, [N('compteur', {}, [N('tableau', {}, departs)])]);
const circuit = (n: Noeud) => N('disjoncteur', {}, [N('cable', {}, [n])]);
const propriete = (id: string, cle: string) => trouver(lireEtat().document.schema, id)!.noeud.proprietes[cle];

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
  act(() => choisirOutil(null));
  vi.useRealTimers();
  vi.restoreAllMocks();
  delete (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
  window.localStorage.clear();
});
const taper = (champ: HTMLInputElement, valeur: string) =>
  act(() => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(champ), 'value')!.set!.call(champ, valeur);
    champ.dispatchEvent(new Event('input', { bubbles: true }));
  });
const quitter = (champ: Element) => act(() => void champ.dispatchEvent(new FocusEvent('focusout', { bubbles: true })));

describe('case « Nombre » des propriétés, tablette', () => {
  /** Deux prises ; celle de gauche choisie d'un clic, « 3 » tapé dans « Nombre de prises », la case garde le curseur. */
  function deuxPrises() {
    const a = N('prise', { nombre: 1 });
    const b = N('prise', { nombre: 1 });
    ouvrirDocument({ ...nouveauDocument(), schema: maison(circuit(a), circuit(b)) }, null);
    const ecran = afficher(createElement(OngletSchema));
    const symbole = (n: Noeud) => ecran.querySelector(`[data-noeud="${n.id}"]`)!;
    act(() => void symbole(a).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })));
    const champ = () => ecran.querySelector<HTMLInputElement>('#option-nombre')!;
    taper(champ(), '3');
    expect([propriete(a.id, 'nombre'), propriete(b.id, 'nombre')]).toEqual([3, 1]);
    return { a, b, symbole, champ };
  }
  /** Appui long du doigt : l'écran ne simule aucune souris, donc la case ne perd pas le curseur. */
  function appuiLong(el: Element) {
    vi.useFakeTimers();
    document.elementFromPoint = () => el;
    act(() => {
      el.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true,
          cancelable: true,
          pointerId: 1,
          pointerType: 'touch',
          isPrimary: true,
          button: 0,
          clientX: 5,
          clientY: 5,
        }),
      );
      vi.advanceTimersByTime(600);
    });
  }

  it('appui long sur une autre prise : la case montre le nombre de cette autre prise', () => {
    const { b, symbole, champ } = deuxPrises();
    appuiLong(symbole(b));
    expect(lireEtat().selection?.id).toBe(b.id);
    expect(champ().value).toBe('1');
  });

  it('appui long sur une autre prise, puis la case est quittée : l’autre prise ne reçoit pas ce nombre', () => {
    const { b, symbole, champ } = deuxPrises();
    appuiLong(symbole(b));
    expect(lireEtat().selection?.id).toBe(b.id);
    quitter(champ());
    expect(propriete(b.id, 'nombre')).toBe(1);
  });
});

describe('mesure d’une pièce', () => {
  it('« 385 » sans virgule, puis clic sur un autre élément du plan (la règle disparaît) : 38 m ne reste pas', () => {
    const d = nouveauDocument();
    const page = d.plan.pages[0]!;
    const texte = { type: 'texte', id: 't1', position: { x: 0, y: 0 }, texte: 'Salon', angle: 0, longueur: 3.8 } as unknown as ElementPlan;
    ouvrirDocument({ ...d, plan: { ...d.plan, pages: [{ ...page, elements: [texte] }] } }, null);
    type Texte = Extract<ElementPlan, { type: 'texte' }>;
    const actuel = () => lireEtat().document.plan.pages[0]!.elements[0] as Texte;
    const regle = () =>
      createElement(MesurePiece, {
        e: actuel(),
        page: lireEtat().document.plan.pages[0]!,
        gauche: 0,
        haut: 0,
        largeurZone: 0,
        hauteurZone: 0,
        ouvertDepart: true,
      });
    const champ = afficher(regle()).querySelector('input')!;
    for (const s of ['3', '38', '385']) {
      taper(champ, s);
      act(() => racineReact!.render(regle()));
    }
    // CanevasPlan choisit l'autre élément dès l'appui : la règle est retirée avant que la case perde le curseur.
    act(() => racineReact!.render(null));
    expect(actuel().longueur).toBe(3.8);
  });
});

describe('fichiers', () => {
  type Args = Record<string, unknown>;
  const NOTE = 'unipos-plan.reprise';
  let reponses: Record<string, (a: Args) => unknown>;
  beforeEach(() => {
    reponses = {};
    let n = 0;
    Object.assign(window, {
      __TAURI_INTERNALS__: {
        invoke: async (c: string, a: Args = {}) => (reponses[c] ? await reponses[c]!(a) : null),
        transformCallback: () => ++n,
        metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main', windowLabel: 'main' } },
      },
    });
  });

  it('Ctrl + S répété : jamais deux écritures en même temps (même fichier provisoire)', async () => {
    let enCours = 0;
    let maximum = 0;
    reponses.fichier_ecrire = async () => {
      maximum = Math.max(maximum, ++enCours);
      await new Promise((r) => setTimeout(r, 30));
      enCours--;
    };
    ouvrirDocument(nouveauDocument(), { nom: 'M.unipos', chemin: 'C:\\Plans\\M.unipos' });
    await act(async () => void (await Promise.all([enregistrer(false), enregistrer(false)])));
    expect(maximum).toBe(1);
  });

  const sauvegarde = { fichier: 'S.unipos', dossier: 'Maison', horodatage: '2026-12-25 10.00.00', cle: 'k1' };

  it('« Non » à la reprise : la note écrite entre-temps par une autre fenêtre reste', async () => {
    reponses.fenetre_seule = () => true;
    reponses.sauvegarde_lister = () => [sauvegarde];
    window.localStorage.setItem(NOTE, JSON.stringify({ cle: 'k1', dossier: 'Maison' }));
    await proposerReprise();
    // Deuxième fenêtre ouverte pendant que la question attend : elle note son propre travail.
    const autre = JSON.stringify({ cle: 'k2', dossier: 'Chantier' });
    window.localStorage.setItem(NOTE, autre);
    await repondreReprise(null);
    expect(window.localStorage.getItem(NOTE)).toBe(autre);
  });

  it('fichier Trikker au démarrage, « Reprendre » puis « Annuler » à la question : la reprise sera reproposée', async () => {
    reponses.fenetre_seule = () => true;
    reponses.sauvegarde_lister = () => [sauvegarde];
    reponses['plugin:dialog|ask'] = () => false;
    reponses['plugin:dialog|message'] = () => 'Annuler';
    const note = JSON.stringify({ cle: 'k1', dossier: 'Maison' });
    window.localStorage.setItem(NOTE, note);
    ouvrirDocument(nouveauDocument(), { nom: 'Import.unipos' }, true);
    await proposerReprise();
    await repondreReprise({ ...sauvegarde });
    expect(lireEtat().fichier?.nom).toBe('Import.unipos');
    expect(window.localStorage.getItem(NOTE)).toBe(note);
  });
});

describe('vérifié sans défaut', () => {
  /** Module avec des câbles, des points, des modules en série et des câbles vides, au hasard (suite toujours la même). */
  function auHasard(graine: number): Noeud {
    let g = graine * 7919 + 1;
    const de = (n: number) => (g = (g * 48271) % 2147483647) % n;
    const point = () => N(['point-lumineux', 'bouton-poussoir', 'prise'][de(3)]!);
    const suite = (p: number): Noeud =>
      p > 0 && de(5) === 0 ? N('module', {}, ligne(p - 1)) : de(8) === 0 ? N('relais', {}, [N('cable', {}, [point()])]) : point();
    const ligne = (p: number): Noeud[] =>
      Array.from({ length: 1 + de(4) }, () =>
        de(4) === 0
          ? suite(p)
          : N(
              'cable',
              {},
              Array.from({ length: de(4) }, () => suite(p)),
            ),
      );
    return maison(N('disjoncteur', {}, [N('module', {}, ligne(2))]));
  }
  const appareils = (r: Noeud) => {
    const l: string[] = [];
    parcourir(r, (n) => void (n.type !== 'cable' && l.push(n.id)));
    return l.sort();
  };

  it('ponter un point depuis celui d’avant ne perd ni ne double jamais un appareil', () => {
    let essayes = 0;
    for (let i = 1; i < 400; i++) {
      const r = auHasard(i);
      for (const id of appareils(r)) {
        if (!choixPoint(r, id)?.ponter) continue;
        essayes++;
        expect(appareils(ponterDepuisAvant(r, id))).toEqual(appareils(r));
      }
    }
    expect(essayes).toBeGreaterThan(200);
  });

  it('déplacer une branche : à sa place, le même dossier ; ailleurs, rien ne se perd', () => {
    for (let i = 1; i < 60; i++) {
      const r = auHasard(i);
      for (const id of appareils(r)) {
        const pos = trouver(r, id)!;
        if (!pos.parent) continue;
        for (let k = 0; k <= pos.parent.enfants.length; k++) {
          const apres = deplacerBranche(r, id, { type: 'enfant', parent: pos.parent.id, index: k });
          expect(appareils(apres)).toEqual(appareils(r));
          if (k === pos.index || k === pos.index + 1) expect(apres).toBe(r);
        }
      }
    }
  });
});

it('double 2D dont un interrupteur est effacé : le dossier est écrit tel qu’il sera relu', () => {
  const a = N('interrupteur');
  const b = N('interrupteur', { jumeau: a.id });
  const paire = maison({ ...a, proprietes: { ...a.proprietes, jumeau: b.id } }, b);
  const ecrit = (schema: Noeud) => versTexte({ ...nouveauDocument(), schema });
  expect(ecrit(paire)).toContain('"jumeau"');
  const seul = ecrit(supprimer(paire, a.id, false));
  expect(seul).not.toContain('"jumeau"');
  expect(versTexte(lireTexte(seul).document)).toBe(seul);
});
