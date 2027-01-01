// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// La longueur d'un câble s'écrit sur le schéma seulement si on le coche, et seulement si elle est remplie.

import { expect, it } from 'vitest';
import { nouveauDocument, creerNoeud } from '../src/modele/document';
import { typeElement } from '../src/modele/elements';
import { formatAEcrire } from '../src/modele/version-format';

const ecrit = (p: Record<string, unknown>) =>
  typeElement('cable')!.etiquette!(creerNoeud('cable', p as never).proprietes)
    .map((l) => l.map((m) => m.texte).join(''))
    .join('/');

it('longueur du câble : au choix, jamais d’office', () => {
  const sans = ecrit({ longueur: 15 });
  expect(sans).not.toContain('15');
  expect(ecrit({ longueur: 15, ecrireLongueur: true })).toBe(`${sans} - 15 m`);
  expect(ecrit({ longueur: 12.5, ecrireLongueur: true })).toBe(`${sans} - 12,5 m`);
  expect(ecrit({ longueur: 0, ecrireLongueur: true })).toBe(sans);
  expect(ecrit({ longueur: '', ecrireLongueur: true })).toBe(sans);
});

it('un dossier sans cette case garde son format', () => {
  const d = nouveauDocument();
  const avant = formatAEcrire(d);
  d.schema.enfants.push(creerNoeud('cable', { longueur: 15 }));
  expect(formatAEcrire(d)).toBe(avant);
  d.schema.enfants.push(creerNoeud('cable', { longueur: 15, ecrireLongueur: true }));
  expect(formatAEcrire(d)).toBe(3);
});
