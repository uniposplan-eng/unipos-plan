// Page « Liste du matériel » du dossier imprimé : le métré de l'onglet Matériel, avec les changements.
import { describe, expect, it } from 'vitest';
import { creerNoeud, infosVides } from '../src/modele/document';
import { planVide } from '../src/modele/plan';
import type { DocumentUnipos } from '../src/modele/types';
import { construirePages, OPTIONS_PAR_DEFAUT } from '../src/impression/pages';
import { csvMetre, metreDuDossier } from '../src/materiel/dossier';
import { lireTexte } from '../src/modele/fichier';

const doc: DocumentUnipos = {
  format: 'unipos-plan',
  versionFormat: 2,
  infos: infosVides(),
  schema: creerNoeud('origine', {}, [
    creerNoeud('tableau', {}, [
      creerNoeud('disjoncteur', { calibre: 20 }, [creerNoeud('cable', { longueur: 12.5 }, [creerNoeud('prise', { nombre: 2 })])]),
    ]),
  ]),
  plan: planVide(),
  metre: {
    quantites: { 'prise:terre-enfant': 3 },
    retirees: ['plaque:2'],
    ajouts: [{ id: 'a', designation: 'Rouleau de gaine "spéciale"', quantite: 2, unite: 'piece' }],
  },
};

describe('liste du matériel imprimée et pour tableur', () => {
  it('page seulement si demandée, avec les changements à la main', () => {
    expect(construirePages(doc, { ...OPTIONS_PAR_DEFAUT, plan: false }).some((p) => p.genre === 'materiel')).toBe(false);
    const page = construirePages(doc, { ...OPTIONS_PAR_DEFAUT, plan: false, materiel: true }).find((p) => p.genre === 'materiel')!;
    expect(page.svg).toContain('12,5');
    expect(page.svg).toContain('Rouleau de gaine');
    expect(page.svg).toContain('à la main');
  });

  it('fichier pour tableur : point-virgule, guillemets, virgule décimale, ligne retirée absente', () => {
    const csv = csvMetre(metreDuDossier(doc).lignes);
    expect(csv.startsWith('﻿Catégorie;Désignation;Quantité;Unité;Remarque')).toBe(true);
    expect(csv).toContain(';12,5;m;');
    expect(csv).toContain('"Rouleau de gaine ""spéciale""";2;');
    expect(csv).not.toContain('Plaque de finition double');
  });

  it('gardé dans le dossier : enregistré puis relu à l’identique ; valeur abîmée laissée de côté', () => {
    const relu = lireTexte(JSON.stringify(doc)).document;
    expect(relu.metre).toEqual(doc.metre);
    const abime = lireTexte(
      JSON.stringify({
        ...doc,
        metre: { quantites: { a: 'x', b: 2 }, retirees: [3, 'c'], reglages: { hauteurPlafond: -1, margeCables: 10 } },
      }),
    ).document;
    expect(abime.metre).toEqual({ quantites: { b: 2 }, retirees: ['c'], reglages: { margeCables: 10 } });
    expect(lireTexte(JSON.stringify({ ...doc, metre: 'n’importe quoi' })).document.metre).toBeUndefined();
  });
});
