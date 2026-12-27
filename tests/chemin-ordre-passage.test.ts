// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Câbles du Matériel (26/12/2026) : dans l'ordre des numéros d'office, au plus proche au choix ; par le plafond d'office,
// par le sol au choix.
// Longueurs calculées à la main : plafond 2,50 m ; coffret à 1,50 m, prise à 0,30 m, interrupteur à 1,10 m.
import { describe, expect, it } from 'vitest';
import { creerNoeud, infosVides } from '../src/modele/document';
import { versTexte, lireTexte } from '../src/modele/fichier';
import { numeroter } from '../src/modele/numerotation';
import { planVide, type SymbolePlace } from '../src/modele/plan';
import type { DocumentUnipos, Noeud } from '../src/modele/types';
import type { ChoixMetre } from '../src/materiel/metre';
import { longueursDuPlan } from '../src/materiel/longueurs';

const pose = (n: Noeud, metres: number): SymbolePlace => ({
  id: `s-${n.id}`,
  noeudId: n.id,
  position: { x: metres * 1000, y: 0 },
  rotation: 0,
  texte: 'auto',
  miroirH: false,
  miroirV: false,
  couleur: '',
  verrouille: false,
});
/** Coffret à 0 m, un circuit : chaque point à sa distance, dans l'ordre du schéma. */
const maison = (points: [Noeud, number][], lignes: Noeud[], choix?: Partial<ChoixMetre>, libres: [Noeud, number][] = []) => {
  const cable = creerNoeud('cable', { typeCable: 'XVB', nbConducteurs: 3, section: 2.5 }, lignes);
  const tableau = creerNoeud('tableau', {}, [creerNoeud('disjoncteur', { calibre: 20, courbe: 'C', poles: 2 }, [cable])]);
  const plan = planVide();
  plan.pages[0]!.symboles = [pose(tableau, 0), ...[...points, ...libres].map(([n, m]) => pose(n, m))];
  plan.libres = libres.map(([n]) => n);
  const d: DocumentUnipos = {
    format: 'unipos-plan',
    versionFormat: 2,
    infos: infosVides(),
    schema: creerNoeud('origine', {}, [tableau]),
    plan,
    ...(choix ? { metre: { choix } } : {}),
  };
  return { d, metres: longueursDuPlan(d).get(cable.id)! };
};
const prises = (ou: number[], choix?: Partial<ChoixMetre>) => {
  const p = ou.map((m): [Noeud, number] => [creerNoeud('prise'), m]);
  return maison(
    p,
    p.map(([n]) => n),
    choix,
  );
};

describe('ordre des points d’un circuit', () => {
  // Cuisine : A1 à 5 m et A3 à 6 m ; salon : A2 à 12 m.
  const ou = [5, 12, 6];
  it('au plus proche, au choix : A1, A3, puis A2', () => {
    expect(prises(ou, { ordreCables: 'proche' }).metres).toBeCloseTo(1 + 12 + 5 * 2.2, 1);
  });
  it('d’office dans l’ordre des numéros : A1, A2, puis retour à A3', () => {
    const { d, metres } = prises(ou);
    expect(prises(ou, { ordreCables: 'numeros' }).metres).toBe(metres);
    expect(metres).toBeCloseTo(1 + 5 + 7 + 6 + 5 * 2.2, 1);
    const reperes = numeroter(d.schema);
    expect(d.plan.pages[0]!.symboles.slice(1).map((s) => reperes.get(s.noeudId)?.numero)).toEqual([1, 2, 3]);
  });
  it('un interrupteur reste avant sa lampe, même si la lampe est plus près du coffret', () => {
    const lampe = creerNoeud('point-lumineux');
    const inter = creerNoeud('interrupteur', {}, [lampe]);
    const { metres } = maison(
      [
        [inter, 8],
        [lampe, 5],
      ],
      [inter],
      { ordreCables: 'numeros' },
    );
    // Coffret, 8 m, interrupteur (1,40 m pour descendre), remontée, 3 m en arrière jusqu'à la lampe au plafond.
    expect(metres).toBeCloseTo(1 + 8 + 1.4 + 1.4 + 3, 1);
  });
});

describe('passage par le sol', () => {
  it('de prise en prise : au sol, puis remonter à 30 cm', () => {
    expect(prises([20], { passageCables: 'sol' }).metres).toBeCloseTo(1.5 + 20 + 0.3, 1);
    expect(prises([20, 22, 24, 26], { passageCables: 'sol' }).metres).toBeCloseTo(1.5 + 26 + 7 * 0.3, 1);
    expect(prises([20, 22, 24, 26]).metres).toBeCloseTo(1 + 26 + 7 * 2.2, 1);
  });
  it('interrupteur alimenté par en bas, puis le câble monte au plafond vers la lampe', () => {
    const lampe = creerNoeud('point-lumineux');
    const inter = creerNoeud('interrupteur', {}, [lampe]);
    const { metres } = maison(
      [
        [inter, 8],
        [lampe, 10],
      ],
      [inter],
      { passageCables: 'sol' },
    );
    expect(metres).toBeCloseTo(1.5 + 8 + 1.1 + 1.4 + 2, 1);
  });
  it('parlophone et moniteur : chacun au coffret, par le sol aussi', () => {
    const libres = (): [Noeud, number][] => [
      [creerNoeud('parlophone'), 10],
      [creerNoeud('parlophone', { type: 'moniteur' }), 4],
    ];
    const utp = (c?: Partial<ChoixMetre>) => longueursDuPlan(maison([], [], c, libres()).d).get('sonnerie:utp');
    expect(utp()).toBeCloseTo(14 + 2 * (1 + 1.4), 1);
    expect(utp({ passageCables: 'sol' })).toBeCloseTo(14 + 2 * (1.5 + 1.1), 1);
  });
});

it('choix gardés dans le fichier ; une valeur inconnue est ignorée', () => {
  const relire = (choix: unknown) => {
    const { d } = prises([5]);
    return lireTexte(versTexte({ ...d, metre: { choix: choix as Partial<ChoixMetre> } })).document.metre?.choix;
  };
  expect(relire({ ordreCables: 'numeros', passageCables: 'sol' })).toMatchObject({ ordreCables: 'numeros', passageCables: 'sol' });
  expect(relire({ ordreCables: 'x', passageCables: 3 })?.ordreCables).toBeUndefined();
});
