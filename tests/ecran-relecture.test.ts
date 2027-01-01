// @vitest-environment happy-dom
// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Relecture de nuit (25/12/2026) : défauts vus à l'écran (plan, fenêtres, champs), gardés ici sans navigateur.
import { act, createElement, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { ENTREES } from '../src/editeur/bibliotheque';
import { dansUnChamp } from '../src/editeur/champs';
import { boutDuCoffret } from '../src/editeur/Coffrets';
import { EtiquettesCoffret } from '../src/editeur/EtiquettesCoffret';
import { lireEtat, ouvrirDocument } from '../src/editeur/etat';
import { FenetreMonSymbole, ouvrirFenetreSymbole } from '../src/editeur/FenetreMonSymbole';
import { RappelMateriel } from '../src/editeur/RappelMateriel';
import { creerNoeud as N, nouveauDocument } from '../src/modele/document';
import type { ElementPlan } from '../src/modele/plan';
import { modifierPage } from '../src/plan/etat-plan';
import { MesurePiece } from '../src/plan/MesurePiece';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let racine: Root | null = null;
let boite: HTMLElement | null = null;
function afficher(e: ReactElement): HTMLElement {
  boite = document.body.appendChild(document.createElement('div'));
  racine = createRoot(boite);
  act(() => racine!.render(e));
  return boite;
}
afterEach(() => {
  act(() => racine?.unmount());
  boite?.remove();
  racine = boite = null;
});
const taper = (c: HTMLInputElement, v: string) =>
  act(() => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(c), 'value')!.set!.call(c, v);
    c.dispatchEvent(new Event('input', { bubbles: true }));
  });
const quitter = (c: HTMLElement) => act(() => void c.dispatchEvent(new FocusEvent('focusout', { bubbles: true })));

describe('fenêtre ouverte', () => {
  it('Suppr ne va pas au dessin derrière une fenêtre, et y retourne une fois fermée', () => {
    const f = document.body.appendChild(document.createElement('div'));
    f.setAttribute('aria-modal', 'true');
    expect(dansUnChamp(document.body)).toBe(true);
    f.remove();
    expect(dansUnChamp(document.body)).toBe(false);
  });
  it('« Ne plus me le rappeler » puis Échap : gardé', () => {
    localStorage.clear();
    ouvrirDocument(nouveauDocument(), null);
    const b = afficher(createElement(RappelMateriel));
    act(() => b.querySelector<HTMLInputElement>('input[type=checkbox]')!.click());
    act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    expect(b.querySelector('[aria-modal]')).toBeNull();
    expect(Object.values({ ...localStorage })).toContain('oui');
  });
});

describe('nouveau tableau divisionnaire', () => {
  const cable = () => N('cable');
  const bout = (...departs: ReturnType<typeof N>[]) => {
    const td = N('tableau', {}, departs);
    return { td, parent: boutDuCoffret(N('origine', {}, [N('compteur', {}, [td])]), td)?.parent };
  };
  it('pas derrière le 30 mA de la salle de bain', () => {
    const { td, parent } = bout(N('disjoncteur'), N('differentiel', { sensibilite: 30 }, [cable()]), N('disjoncteur'));
    expect(parent).toBe(td.id);
  });
  it('toujours derrière le différentiel général, 300 mA ou seul', () => {
    const general = N('differentiel', { sensibilite: 300 });
    expect(bout(N('disjoncteur'), general).parent).toBe(general.id);
    const seul = N('differentiel', { sensibilite: 30 });
    expect(bout(seul).parent).toBe(seul.id);
  });
});

describe('champs de nombres', () => {
  it('étiquettes : 250 se tape chiffre par chiffre, une valeur hors limites revient en arrière', () => {
    localStorage.clear();
    ouvrirDocument(nouveauDocument(), null);
    const b = afficher(createElement(EtiquettesCoffret));
    const c = b.querySelector<HTMLInputElement>('label.option input[type=number]')!;
    expect(c.value).toBe('320');
    for (const v of ['2', '25', '250']) taper(c, v);
    quitter(c);
    expect(c.value).toBe('250');
    taper(c, '2');
    quitter(c);
    expect(c.value).toBe('250');
  });
  it('mesure d’une pièce : « 385 » veut dire 3,85 m, une frappe pas finie ne laisse pas 38 m', () => {
    const texte = { id: 't1', type: 'texte', position: { x: 0, y: 0 }, texte: 'Salon', taille: 200, longueur: 4 } as unknown as Extract<
      ElementPlan,
      { type: 'texte' }
    >;
    ouvrirDocument(nouveauDocument(), null);
    modifierPage((p) => ({ ...p, elements: [texte] }));
    const lire = () => lireEtat().document.plan.pages[0]!.elements[0] as typeof texte;
    const vue = () =>
      createElement(MesurePiece, {
        e: lire(),
        page: lireEtat().document.plan.pages[0]!,
        gauche: 0,
        haut: 0,
        largeurZone: 0,
        hauteurZone: 0,
        ouvertDepart: true,
      });
    const b = afficher(vue());
    const c = b.querySelector<HTMLInputElement>('input')!;
    for (const v of ['3', '38', '385']) {
      taper(c, v);
      act(() => racine!.render(vue()));
    }
    quitter(c);
    expect(lire().longueur).toBe(3.85);
    for (const v of ['3', '38', '38x']) {
      taper(c, v);
      act(() => racine!.render(vue()));
    }
    quitter(c);
    expect(lire().longueur).toBe(3.85);
    for (const v of ['3', '3,', '3,85']) {
      taper(c, v);
      act(() => racine!.render(vue()));
    }
    quitter(c);
    expect(lire().longueur).toBe(3.85);
  });
});

it('double 2D prévu : pas de « Modifier », qui en perdait la moitié ; un symbole simple le garde', () => {
  const b = afficher(createElement(FenetreMonSymbole));
  const boutons = () => [...b.querySelectorAll('footer button')].map((x) => x.textContent);
  act(() => ouvrirFenetreSymbole({ genre: 'prevu', entree: ENTREES.find((e) => e.freres?.length)! }));
  expect(boutons()).toHaveLength(2);
  act(() => ouvrirFenetreSymbole({ genre: 'prevu', entree: ENTREES.find((e) => !e.freres?.length)! }));
  expect(boutons()).toHaveLength(3);
});
