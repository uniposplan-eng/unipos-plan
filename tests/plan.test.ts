// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Plan de position : données, enregistrement et relecture.

import { describe, expect, it } from 'vitest';
import { nouveauDocument } from '../src/modele/document';
import { lireTexte, versTexte } from '../src/modele/fichier';
import { nouvellePage, type ElementPlan } from '../src/modele/plan';
import { elementsVersSvg } from '../src/plan/rendu';

describe('plan de position : fichier', () => {
  it('un nouveau dossier a une page vide « Rez-de-chaussée »', () => {
    const doc = nouveauDocument();
    expect(doc.versionFormat).toBe(2);
    expect(doc.plan.pages).toHaveLength(1);
    expect(doc.plan.pages[0]!.titre).toBe('Rez-de-chaussée');
  });

  it('un dossier de la version 1 (sans plan) s’ouvre avec un plan vide', () => {
    const brut = JSON.parse(versTexte(nouveauDocument()));
    brut.versionFormat = 1;
    delete brut.plan;
    const lu = lireTexte(JSON.stringify(brut));
    expect(lu.document.plan.pages).toHaveLength(1);
    expect(lu.avertissements).toEqual([]);
  });

  it('enregistre et relit tous les éléments à l’identique', () => {
    const doc = nouveauDocument();
    const p = { x: 0, y: 0 };
    const q = { x: 4000, y: 0 };
    const elements: ElementPlan[] = [
      { id: 'm', type: 'mur', p1: p, p2: q, epaisseur: 100, fleche: 0 },
      { id: 'mr', type: 'mur', p1: p, p2: q, epaisseur: 200, fleche: 600 },
      { id: 'f', type: 'fenetre', p1: p, p2: q, epaisseur: 100 },
      { id: 'po', type: 'porte', p1: p, p2: q, epaisseur: 100, modele: 'coulissante', sens: 'gauche', retournee: true },
      { id: 'g', type: 'garage', p1: p, p2: q, epaisseur: 100, retournee: false },
      { id: 'e', type: 'escalier', p1: p, p2: q, largeur: 900 },
      { id: 'et', type: 'escalier-tournant', centre: p, rayon: 900, sensHoraire: false },
      { id: 'r', type: 'rectangle', centre: p, largeur: 1400, hauteur: 800, angle: 10 },
      { id: 'z', type: 'zone', centre: p, largeur: 3200, hauteur: 1600, angle: 0, couleur: '#c0c0c0', transparence: 50 },
      { id: 'l', type: 'ligne', p1: p, p2: q, epaisseur: 0.5, couleur: '#ff0000' },
      { id: 'c', type: 'cote', p1: p, p2: q, decalage: -500, unite: 'cm', avecUnite: true, valeurFixe: '' },
      { id: 't', type: 'texte', position: p, texte: 'Salon', taille: 3, angle: 0 },
      {
        id: 'i',
        type: 'image',
        centre: p,
        largeur: 600,
        hauteur: 900,
        angle: -90,
        source: 'data:image/png;base64,AA',
        fond: true,
        bloquee: true,
        opacite: 0.5,
      },
    ];
    const page = { ...nouvellePage('1er étage'), elements };
    page.symboles.push({
      id: 's',
      noeudId: doc.schema.enfants[0]!.id,
      position: { x: 10, y: 20 },
      rotation: 90,
      texte: 'gauche',
      miroirH: true,
      miroirV: false,
      couleur: '#0000ff',
      verrouille: true,
    });
    doc.plan.pages.push(page);
    const lu = lireTexte(versTexte(doc));
    expect(lu.document.plan).toEqual(doc.plan);
    expect(lu.avertissements).toEqual([]);
  });

  it('ignore un élément abîmé sans perdre le reste, et le signale', () => {
    const doc = nouveauDocument();
    doc.plan.pages[0]!.elements.push({ id: 'm', type: 'mur', p1: { x: 0, y: 0 }, p2: { x: 1, y: 0 }, epaisseur: 100, fleche: 0 });
    const brut = JSON.parse(versTexte(doc));
    brut.plan.pages[0].elements.push({ type: 'mur', p1: { x: 'a' } }, { type: 'fusee' });
    const lu = lireTexte(JSON.stringify(brut));
    expect(lu.document.plan.pages[0]!.elements).toHaveLength(1);
    expect(lu.avertissements.join()).toMatch(/2 élément/);
  });
});

describe('escalier démesuré (essai de la nuit du 2/11/2026)', () => {
  it('un escalier de 100 000 km se dessine sans planter, avec 400 marches au plus', () => {
    const svg = elementsVersSvg([{ id: 'e', type: 'escalier', p1: { x: 0, y: 0 }, p2: { x: 99999999999, y: 0 }, largeur: 900 }], { k: 50 });
    expect((svg.match(/<line/g) ?? []).length).toBeLessThanOrEqual(410);
  });
});
