// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Étage de chaque page d'après son nom (17/12/2026) : la cave en dernière page n'est plus comptée
// trois étages sous le rez.
import { describe, expect, it } from 'vitest';
import { etageDuNom, etagesDesPages } from '../src/materiel/etages';
import { creerNoeud, infosVides } from '../src/modele/document';
import { nouvellePage, planVide, type SymbolePlace } from '../src/modele/plan';
import type { DocumentUnipos } from '../src/modele/types';
import { longueursDuPlan } from '../src/materiel/longueurs';

describe('étage d’après le nom de la page', () => {
  it.each([
    ['Rez-de-chaussée', 0],
    ['Plan du rez de chaussée', 0],
    ['Cave', -1],
    ['Plan des caves', -1],
    ['Sous-sol', -1],
    ['1er étage', 1],
    ['Étage', 1],
    ['2e étage', 2],
    ['3e étage', 3],
    ['Étage 2', 2],
    ['Deuxième étage', 2],
    ['Gelijkvloers', 0],
    ['1ste verdieping', 1],
    ['Kelder', -1],
    ['Erdgeschoss', 0],
    ['1. OG', 1],
    ['Keller', -1],
    ['Page 2', null],
  ])('%s', (titre, etage) => expect(etageDuNom(titre)).toBe(etage));

  const pages = (...p: [string, ...string[]][]) =>
    p.map(([titre, ...t]) => ({ titre, elements: t.map((texte) => ({ type: 'texte', texte })) }));
  it('grenier au-dessus du plus haut étage ; pages sans nom d’étage', () => {
    expect(etagesDesPages(pages(['Rez-de-chaussée'], ['1er étage'], ['3e étage'], ['Cave']))).toEqual([0, 1, 3, -1]);
    expect(etagesDesPages(pages(['Rez-de-chaussée'], ['1er étage'], ['Grenier'], ['Cave']))).toEqual([0, 1, 2, -1]);
    // Aucune page nommée : d'après leur ordre.
    expect(etagesDesPages(pages(['Page 1'], ['Page 2']))).toEqual([0, 1]);
    // Étage écrit sur la page elle-même.
    expect(etagesDesPages(pages(['Page 1', 'Cave'], ['Page 2', 'Rez-de-chaussée']))).toEqual([-1, 0]);
    // Garage, remise : au niveau du rez.
    expect(etagesDesPages(pages(['Cave'], ['Rez-de-chaussée'], ['2e étage'], ['Page 5', 'Garage'], ['Page 6', 'Remise']))).toEqual([
      -1, 0, 2, 0, 0,
    ]);
    // Page de chambres après le rez : 1er étage.
    expect(etagesDesPages(pages(['Plan des caves', 'Garage'], ['Plan du rez de chaussée', 'Cuisine'], ['Page 3', 'Chambre 1']))).toEqual([
      -1, 0, 1,
    ]);
    expect(etagesDesPages(pages(['Page 1', 'Salon'], ['Cave']))).toEqual([0, -1]);
  });

  it('câble du coffret de la cave (dernière page) vers le rez : un seul étage', () => {
    const prise = creerNoeud('prise');
    const cable = creerNoeud('cable', { typeCable: 'VOB', nbConducteurs: 3, section: 2.5 }, [prise]);
    const tableau = creerNoeud('tableau', {}, [creerNoeud('disjoncteur', { calibre: 20 }, [cable])]);
    const plan = {
      ...planVide(),
      pages: [nouvellePage('Rez-de-chaussée'), nouvellePage('1er étage'), nouvellePage('Grenier'), nouvellePage('Cave')],
    };
    const d: DocumentUnipos = {
      format: 'unipos-plan',
      versionFormat: 2,
      infos: infosVides(),
      schema: creerNoeud('origine', {}, [tableau]),
      plan,
    };
    const poser = (page: number, noeudId: string) =>
      d.plan.pages[page]!.symboles.push({ id: 's' + noeudId, noeudId, position: { x: 0, y: 0 } } as SymbolePlace);
    poser(3, tableau.id);
    poser(0, prise.id);
    // 1 m de montée, un étage (2,5 + 0,3), 2,2 m de descente.
    expect(longueursDuPlan(d, { margeCables: 0 }).get(cable.id)).toBe(6);
  });
});
