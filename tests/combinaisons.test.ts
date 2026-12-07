// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Toutes les combinaisons d'options de chaque symbole (ou un grand échantillon fixe) :
// le dessin se calcule sans erreur et aucun texte ne touche un trait ou un autre texte.

import { describe, expect, it } from 'vitest';
import { SYMBOLES, trouverSymbole } from '../src/symboles/catalogue';
import { ELEMENTS } from '../src/modele/elements';
import { transformerDessin } from '../src/symboles/geometrie';
import { combinaisons } from '../src/symboles/combinaisons';
import { chevauchements } from '../src/symboles/controle';
import { Crayon } from '../src/symboles/crayon';

describe('description des options', () => {
  it.each(SYMBOLES.map((s) => [s.id, s] as const))('%s : chaque option a sa description, et seulement elle', (_id, def) => {
    const cles = Object.keys(def.optionsParDefaut).sort();
    const decrites = def.champs.map((c: { cle: string }) => c.cle).sort();
    expect(decrites).toEqual(cles);
  });

  it.each(SYMBOLES.map((s) => [s.id, s] as const))('%s : la valeur par défaut fait partie des valeurs proposées', (_id, def) => {
    for (const champ of def.champs) {
      const defaut = def.optionsParDefaut[champ.cle];
      if (champ.type === 'choix')
        expect(
          champ.choix.map((c: { valeur: unknown }) => c.valeur),
          champ.cle,
        ).toContain(defaut);
      if (champ.type === 'nombre') {
        expect(defaut, champ.cle).toBeGreaterThanOrEqual(champ.min);
        expect(defaut, champ.cle).toBeLessThanOrEqual(champ.max);
      }
    }
  });
});

describe('contrôle des chevauchements', () => {
  it('repère un texte posé sur un trait', () => {
    const d = new Crayon().ligne(0, 0, 10, 0).texte(5, 0, 'h').dessin();
    expect(chevauchements(d)).toEqual([{ texte: 'h', avec: 'trait' }]);
  });

  it('accepte un texte à côté du dessin', () => {
    const d = new Crayon().ligne(0, 0, 10, 0).texte(5, -1, 'h', { base: 'bas' }).dessin();
    expect(chevauchements(d)).toEqual([]);
  });
});

describe.each(SYMBOLES.map((s) => [s.id, s] as const))('combinaisons de %s', (_id, def) => {
  it('se dessinent sans erreur et sans texte qui touche le dessin', () => {
    const problemes: string[] = [];
    for (const options of combinaisons(def)) {
      const dessin = def.dessiner(options);
      // Un calcul raté (NaN, infini) devient « null » une fois écrit en JSON.
      if (JSON.stringify(dessin.primitives).includes('null')) problemes.push(`calcul raté : ${JSON.stringify(options)}`);
      for (const c of chevauchements(dessin))
        problemes.push(`« ${c.texte} » touche ${c.avec === 'trait' ? 'un trait' : `« ${c.avec} »`} : ${JSON.stringify(options)}`);
      if (problemes.length >= 5) break;
    }
    expect(problemes).toEqual([]);
  });
});

// Bug vu le 5/10 : dans une colonne (symbole tourné à la verticale), les deux lignes de texte du
// transformateur se superposaient sur ses cercles. Même contrôle, symbole tourné comme dans le schéma.
const EN_COLONNE = [...new Set(ELEMENTS.filter((t) => t.places.includes('colonne')).map((t) => t.symbole))];
describe.each(EN_COLONNE.map((id) => [id] as const))('%s tourné à la verticale (colonne du schéma)', (id) => {
  it('garde ses textes lisibles et loin du dessin', () => {
    const def = trouverSymbole(id)!;
    const problemes: string[] = [];
    for (const options of combinaisons(def)) {
      const dessin = transformerDessin(def.dessiner(options), { rotation: -90 });
      for (const c of chevauchements(dessin))
        problemes.push(`« ${c.texte} » touche ${c.avec === 'trait' ? 'un trait' : `« ${c.avec} »`} : ${JSON.stringify(options)}`);
      if (problemes.length >= 3) break;
    }
    expect(problemes).toEqual([]);
  });
});

// Bug vu le 5/10 : sur une ligne (symbole couché, fil arrivant par la gauche), le texte du
// parafoudre « 4L + PE » chevauchait son boîtier et sa terre.
const EN_LIGNE = [...new Set(ELEMENTS.filter((t) => t.places.includes('ligne')).map((t) => t.symbole))];
describe.each(EN_LIGNE.map((id) => [id] as const))('%s posé sur une ligne (fil arrivant par la gauche)', (id) => {
  it('garde ses textes loin du dessin', () => {
    const def = trouverSymbole(id)!;
    const problemes: string[] = [];
    for (const options of combinaisons(def)) {
      const brut = def.dessiner(options);
      const cote = brut.connexions.find((c) => c.id === 'entree')?.cote ?? 'gauche';
      const rotation = cote === 'haut' ? -90 : cote === 'bas' ? 90 : cote === 'droite' ? 180 : 0;
      if (rotation === 0) break; // déjà dessiné couché : contrôlé plus haut
      for (const c of chevauchements(transformerDessin(brut, { rotation })))
        problemes.push(`« ${c.texte} » touche ${c.avec === 'trait' ? 'un trait' : `« ${c.avec} »`} : ${JSON.stringify(options)}`);
      if (problemes.length >= 3) break;
    }
    expect(problemes).toEqual([]);
  });
});
