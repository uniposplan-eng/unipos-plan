// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Les feuilles du multifilaire en néerlandais et en allemand : des mots plus longs, mais rien l'un sur l'autre ni
// hors de la feuille, et des renvois qui mènent au bon endroit.

import { readFileSync } from 'node:fs';
import { afterAll, describe, expect, it } from 'vitest';
import { choisirLangue } from '../src/langues';
import { lireTexte } from '../src/modele/fichier';
import { avecSymboles, controler, fichiersEssai } from './multifilaire-controles';

afterAll(() => choisirLangue('fr'));

describe.each(['nl', 'de'] as const)('multifilaire en %s', (langue) => {
  it.each(fichiersEssai.map((f, i) => [String(i), f]))('dossier %s', async (_, f) => {
    await choisirLangue(langue);
    const doc = lireTexte(readFileSync(f, 'utf8')).document;
    expect(controler(doc).feuilles.length).toBeGreaterThan(0);
    controler(avecSymboles(doc));
    controler(avecSymboles({ ...doc, multifilaire: { borniers: true } }));
    controler(avecSymboles(doc), 'A3');
  });
});
