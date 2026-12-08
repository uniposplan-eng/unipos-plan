// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Code propre (essai du 9/11/2026) : aucun caractère invisible de contrôle dans le code. Un « \b »
// écrit par un outil était devenu un vrai caractère « retour arrière » dans une expression : les
// erreurs de Windows (disque plein…) n'étaient plus reconnues, sans que rien ne se voie à l'écran.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
function fichiers(d: string): string[] {
  return readdirSync(d).flatMap((n) => {
    const f = path.join(d, n);
    if (statSync(f).isDirectory()) return n === 'node_modules' || n === 'target' || n === '__snapshots__' ? [] : fichiers(f);
    return /\.(ts|tsx|mjs|css|rs|json|html)$/.test(n) ? [f] : [];
  });
}

// Aussi : le caractère de remplacement (U+FFFD) ou « Ã » suivi de « © » ou « ¨ », traces d'un texte
// relu dans le mauvais encodage (accents abîmés).
it('aucun caractère de contrôle invisible ni accent abîmé dans le code', () => {
  const trouves = ['src', 'outils', 'tests', 'src-tauri/src']
    .flatMap((d) => fichiers(path.join(racine, d)))
    .flatMap((f) =>
      readFileSync(f, 'utf8')
        .split('\n')
        .map((l, i) => [l, i] as const)
        .filter(([l]) => /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\ufffd]|\u00c3[\u00a9\u00a8]/.test(l))
        .map(([, i]) => `${path.relative(racine, f)}:${i + 1}`),
    );
  expect(trouves).toEqual([]);
});
