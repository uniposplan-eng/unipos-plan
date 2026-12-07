// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Annuler / Rétablir poussés à bout (essai de la nuit du 2/11/2026) : 250 modifications, puis
// Annuler bien plus de fois que l'historique n'en garde, puis Rétablir autant : le dossier revient
// exactement où il était, sans plantage.

import { describe, expect, it } from 'vitest';
import {
  annuler,
  fermerExemple,
  lireEtat,
  modifierDocument,
  ouvrirDocument,
  ouvrirExemple,
  retablir,
  travailNonEnregistre,
} from '../src/editeur/etat';
import { nouveauDocument } from '../src/modele/document';

describe('historique', () => {
  it('Annuler 300 fois puis Rétablir 300 fois', () => {
    ouvrirDocument(nouveauDocument(), null);
    for (let i = 0; i < 250; i++)
      modifierDocument((d) => ({ ...d, infos: { ...d.infos, client: { ...d.infos.client, nom: `Client ${i}` } } }));
    const fin = lireEtat().document;
    expect(lireEtat().passe.length).toBe(200);
    for (let i = 0; i < 300; i++) annuler();
    // L'historique garde les 200 dernières étapes : on revient à la 50e modification.
    expect(lireEtat().document.infos.client.nom).toBe('Client 49');
    for (let i = 0; i < 300; i++) retablir();
    expect(lireEtat().document).toBe(fin);
    expect(lireEtat().futur.length).toBe(0);
  });

  it('un dossier non enregistré mis de côté par un exemple compte encore comme non enregistré', () => {
    ouvrirDocument(nouveauDocument(), null);
    modifierDocument((d) => ({ ...d, infos: { ...d.infos, client: { ...d.infos.client, nom: 'Dupont' } } }));
    ouvrirExemple(nouveauDocument(), 'Exemple', 'schema');
    expect(lireEtat().modifie).toBe(false);
    expect(travailNonEnregistre()).toBe(true);
    fermerExemple();
    expect(lireEtat().document.infos.client.nom).toBe('Dupont');
  });
});
