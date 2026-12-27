// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Robustesse (essai en masse du 2/11/2026) : une option d'un genre inattendu (fichier abîmé, ancien,
// modifié à la main ou importé) ne doit jamais faire planter le dessin ni bloquer le programme.

import { describe, expect, it } from 'vitest';
import { creerNoeud, nouveauDocument } from '../src/modele/document';
import { ELEMENTS, proprietesCompletes, typeElement } from '../src/modele/elements';
import { lireTexte, versTexte } from '../src/modele/fichier';
import { dessinerNoeud } from '../src/schema/disposition';
import { boiteEnglobante } from '../src/symboles/geometrie';

const BIZARRES: unknown[] = [
  '',
  ' ',
  0,
  -1,
  1e6,
  4.5,
  '4,5',
  'abc',
  'x'.repeat(120),
  '<&"\'>',
  true,
  false,
  null,
  ['a', 'b'],
  [],
  {},
  { texte: 'x' },
];

describe('options inattendues', () => {
  it('chaque option de chaque élément, avec une valeur bizarre : dessin et texte sans plantage', { timeout: 60000 }, () => {
    const problemes: string[] = [];
    for (const t of ELEMENTS)
      for (const c of t.champs)
        for (const v of BIZARRES) {
          const n = creerNoeud(t.id, { [c.cle]: v });
          try {
            const r = dessinerNoeud(n, 'gauche');
            if (r) {
              const b = boiteEnglobante(r.dessin);
              if (![b.x, b.y, b.l, b.h].every(Number.isFinite)) throw new Error('boîte fausse');
            }
            const texte = (t.etiquette?.(proprietesCompletes(t, n.proprietes)) ?? [])
              .flat()
              .map((m) => m.texte)
              .join('');
            if (/undefined|NaN|\[object/.test(texte)) throw new Error(texte);
          } catch (e) {
            problemes.push(`${t.id}.${c.cle} = ${JSON.stringify(v)} : ${(e as Error).message}`);
          }
        }
    expect(problemes).toEqual([]);
  });

  it('« 1000000 prises » est ramené à la limite du panneau (10)', () => {
    const t = typeElement('prise')!;
    expect(proprietesCompletes(t, { nombre: 1e6 }).nombre).toBe(10);
    expect(proprietesCompletes(t, { nombre: -3 }).nombre).toBe(1);
  });

  it('une option à choix hors de sa liste (« 1000000000 phases ») reprend sa valeur par défaut', () => {
    const t = typeElement('prise')!;
    expect(proprietesCompletes(t, { phases: 1e9 }).phases).toBe(t.proprietesParDefaut.phases);
  });

  it('un fichier avec des options du mauvais genre se rouvre propre', () => {
    const doc = nouveauDocument();
    doc.schema.enfants.push(creerNoeud('prise', { texte: 12, nombre: 'beaucoup' }), creerNoeud('module', { sorties: 'A, B' }));
    const relu = lireTexte(versTexte(doc)).document;
    const [prise, module] = relu.schema.enfants.slice(-2);
    expect(prise!.proprietes.texte).toBe('12');
    expect(prise!.proprietes.nombre).toBe(typeElement('prise')!.proprietesParDefaut.nombre);
    expect(module!.proprietes.sorties).toEqual(['A', 'B']);
  });
});
