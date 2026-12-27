// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Tests du catalogue des symboles. Ils tournent à chaque « npm run verifier ».

import { describe, expect, it } from 'vitest';
import { FAMILLES, SYMBOLES, dessinerVariante, origineDe, toutesLesVariantes, trouverVariante } from '../src/symboles/catalogue';
import { TABLEAU_2_23 } from '../src/symboles/tableau-2-23';
import { boiteEnglobante } from '../src/symboles/geometrie';
import { dessinVersGroupeSvg, dessinVersSvg } from '../src/symboles/rendu-svg';
import type { Primitive } from '../src/symboles/types';

const variantes = toutesLesVariantes();

/** Tous les nombres d'une forme, pour repérer un calcul raté (NaN, infini). */
function nombres(p: Primitive): number[] {
  const res: number[] = [];
  const parcourir = (v: unknown) => {
    if (typeof v === 'number') res.push(v);
    else if (Array.isArray(v)) v.forEach(parcourir);
    else if (v && typeof v === 'object') Object.values(v).forEach(parcourir);
  };
  parcourir(p);
  return res;
}

describe('catalogue', () => {
  it('a des identifiants de symboles uniques', () => {
    const ids = SYMBOLES.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('a des identifiants de variantes uniques dans tout le catalogue', () => {
    const ids = variantes.map((v) => v.variante.id);
    const doublons = ids.filter((id, i) => ids.indexOf(id) !== i);
    expect(doublons).toEqual([]);
  });

  it('range chaque symbole dans une famille connue', () => {
    const familles = new Set(FAMILLES.map((f) => f.id));
    for (const s of SYMBOLES) expect(familles.has(s.famille), s.id).toBe(true);
  });

  it('donne au moins une variante à chaque symbole', () => {
    for (const s of SYMBOLES) expect(s.variantes.length, s.id).toBeGreaterThan(0);
  });
});

describe.each(variantes.map((v) => [v.variante.id, v] as const))('variante %s', (_id, { symbole, variante }) => {
  const dessin = dessinerVariante(symbole, variante);

  it('se dessine sans erreur de calcul', () => {
    expect(dessin.primitives.length).toBeGreaterThan(0);
    for (const p of dessin.primitives) for (const n of nombres(p)) expect(Number.isFinite(n)).toBe(true);
    const b = boiteEnglobante(dessin);
    expect(b.l + b.h).toBeGreaterThan(0);
    expect(b.l).toBeLessThan(60);
    expect(b.h).toBeLessThan(60);
  });

  it("a son point d'entrée en (0, 0) quand le fil arrive par la gauche", () => {
    const entree = dessin.connexions.find((c) => c.id === 'entree');
    if (symbole.id === 'courant') {
      expect(entree).toBeUndefined();
      return;
    }
    expect(entree).toBeDefined();
    if (entree!.cote === 'gauche') expect([entree!.x, entree!.y]).toEqual([0, 0]);
  });

  it('produit un SVG propre', () => {
    const svg = dessinVersSvg(dessin, { montrerConnexions: true });
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).not.toMatch(/NaN|undefined|Infinity/);
  });
});

describe('tableau 2.23 du RGIE', () => {
  it('a un dessin pour chacune de ses lignes', () => {
    const manquantes = TABLEAU_2_23.flatMap((l) =>
      l.variantes.filter((id) => !trouverVariante(id)).map((id) => `${l.partie} ${l.description} → ${id}`),
    );
    expect(manquantes).toEqual([]);
  });

  it("n'utilise que des dessins d'origine RGIE pour ses lignes", () => {
    for (const ligne of TABLEAU_2_23) {
      for (const id of ligne.variantes) {
        const v = trouverVariante(id)!;
        expect(origineDe(v.symbole, v.variante.options), id).toBe('rgie');
      }
    }
  });

  it('couvre les 9 parties du tableau', () => {
    expect(new Set(TABLEAU_2_23.map((l) => l.partie))).toEqual(new Set(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'J']));
  });
});

describe('dessins de référence', () => {
  // Photographie du dessin de chaque variante : un changement involontaire d'un symbole
  // fait échouer ce test. Après une modification voulue : « npx vitest run -u ».
  it('restent identiques', () => {
    const tout = Object.fromEntries(variantes.map((v) => [v.variante.id, dessinVersGroupeSvg(dessinerVariante(v.symbole, v.variante))]));
    expect(tout).toMatchSnapshot();
  });
});
