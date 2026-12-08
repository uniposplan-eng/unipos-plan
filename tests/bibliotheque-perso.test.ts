// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Mes symboles (demande de l'utilisateur du 11/11/2026) : rangés dans les dossiers de la
// bibliothèque, à la place d'un symbole prévu modifié, dans un nouveau dossier ; originaux cachés
// et remis ; export et import ; anciens favoris rangés tout seuls.

import { afterEach, describe, expect, it } from 'vitest';
import { CATEGORIES, ENTREES, lignesDe, type Modele } from '../src/editeur/bibliotheque';
import {
  DOSSIER_PERSO,
  cacherOriginal,
  categorieDeType,
  dossierToutFait,
  dossiersDe,
  entreesAvecPerso,
  exporterMaBibliotheque,
  groupesAvecPerso,
  importerMaBibliotheque,
  lireMaBibliotheque,
  placeDuCircuit,
  rangerSymbole,
  reglerMaBibliothequeEssai,
  remisAJour,
  retirerSymbole,
  type SymbolePerso,
} from '../src/editeur/bibliotheque-perso';

const vide = () => reglerMaBibliothequeEssai({ symboles: [], caches: [] });
afterEach(() => {
  vide();
  delete (globalThis as { window?: unknown }).window;
});

const relais = CATEGORIES.find((c) => c.id === 'relais')!;
const groupe = relais.groupes.find((g) => g.nom === 'Relais et contacteurs')!;
const premier = groupe.elements[0]!;
const mien = (x: Partial<SymbolePerso>): SymbolePerso => ({
  id: 'perso-1',
  nom: 'Contacteur cuisine',
  modele: { type: premier.modele.type, proprietes: { repere: 'KM9' } },
  categorie: 'relais',
  groupe: 'Relais et contacteurs',
  ...x,
});
const groupeDe = (nom: string) => groupesAvecPerso(relais, lireMaBibliotheque()).find((g) => g.nom === nom);

describe('mes symboles dans la bibliothèque', () => {
  it('rangé à la fin du dossier choisi, sur sa propre ligne', () => {
    vide();
    rangerSymbole(mien({}));
    const g = groupeDe('Relais et contacteurs')!;
    expect(g.elements.at(-1)).toMatchObject({ id: 'perso-1', nom: 'Contacteur cuisine', perso: true });
    expect(g.elements.length).toBe(groupe.elements.length + 1);
    // Même type qu'un symbole prévu : pas caché derrière sa flèche de variantes.
    expect(lignesDe(g).some((l) => l.tete.id === 'perso-1')).toBe(true);
    // Les autres catégories ne bougent pas.
    const autre = CATEGORIES.find((c) => c.id !== 'relais')!;
    expect(groupesAvecPerso(autre, lireMaBibliotheque())).toBe(autre.groupes);
  });

  it('dans un nouveau dossier : un dossier de plus, proposé ensuite dans la liste', () => {
    vide();
    rangerSymbole(mien({ groupe: 'Mes contacteurs' }));
    const groupes = groupesAvecPerso(relais, lireMaBibliotheque());
    expect(groupes.at(-1)).toMatchObject({ nom: 'Mes contacteurs', perso: true });
    expect(dossiersDe('relais', lireMaBibliotheque())).toEqual(
      expect.arrayContaining(['Relais et contacteurs', 'Mes contacteurs', DOSSIER_PERSO]),
    );
    // Pas les menus en cascade (câbles).
    const cables = CATEGORIES.find((c) => c.groupes.some((g) => g.cascade))!;
    const cascade = cables.groupes.find((g) => g.cascade)!;
    expect(dossiersDe(cables.id, lireMaBibliotheque())).not.toContain(cascade.nom);
  });

  it('« Modifier » un symbole prévu : le mien prend sa place, l’original revient quand on retire le mien', () => {
    vide();
    rangerSymbole(mien({ remplace: premier.id }));
    let g = groupeDe('Relais et contacteurs')!;
    expect(g.elements[0]!.id).toBe('perso-1');
    expect(g.elements.some((e) => e.id === premier.id)).toBe(false);
    expect(g.elements.length).toBe(groupe.elements.length);
    expect(lireMaBibliotheque().caches).toEqual([premier.id]);
    retirerSymbole('perso-1');
    g = groupeDe('Relais et contacteurs')!;
    expect(g.elements[0]!.id).toBe(premier.id);
    expect(lireMaBibliotheque().caches).toEqual([]);
  });

  it('modifier un de mes symboles : réécrit à la même place, même identifiant', () => {
    vide();
    rangerSymbole(mien({}));
    rangerSymbole(mien({ nom: 'Contacteur cuisine (4 pôles)' }));
    expect(lireMaBibliotheque().symboles).toHaveLength(1);
    expect(groupeDe('Relais et contacteurs')!.elements.at(-1)!.nom).toBe('Contacteur cuisine (4 pôles)');
  });

  it('cacher un symbole prévu, puis le faire revenir ; un dossier vide disparaît', () => {
    vide();
    for (const e of groupe.elements) cacherOriginal(e.id, true);
    expect(groupeDe('Relais et contacteurs')).toBeUndefined();
    expect(entreesAvecPerso(lireMaBibliotheque()).some((e) => e.id === premier.id)).toBe(false);
    cacherOriginal(premier.id, false);
    expect(groupeDe('Relais et contacteurs')!.elements.map((e) => e.id)).toEqual([premier.id]);
  });

  it('un circuit entier va d’office dans « Circuits tout faits » de la catégorie de ses appareils', () => {
    expect(dossierToutFait('protections')).toBe('Circuits tout faits');
    expect(dossierToutFait('sources')).toBe('Installations toutes faites');
    expect(placeDuCircuit({ type: 'disjoncteur', enfants: [{ type: 'cable', enfants: [{ type: 'prise' }] }] })).toEqual({
      categorie: 'protections',
      groupe: 'Circuits tout faits',
    });
    // Circuit d'éclairage : pas dans les raccourcis « avec une lampe » (sans disjoncteur).
    expect(
      placeDuCircuit({
        type: 'disjoncteur',
        enfants: [{ type: 'cable', enfants: [{ type: 'interrupteur', enfants: [{ type: 'point-lumineux' }] }] }],
      }),
    ).toEqual({ categorie: 'protections', groupe: 'Circuits tout faits' });
    expect(placeDuCircuit({ type: 'interrupteur', enfants: [{ type: 'point-lumineux' }] }).groupe).toBe('Raccourcis (avec une lampe)');
    const appareils = CATEGORIES.find((c) => c.id === 'appareils')!;
    const circuit = appareils.groupes.find((g) => g.nom === 'Circuits tout faits')!.elements[0]!;
    expect(placeDuCircuit(circuit.modele)).toEqual({ categorie: 'appareils', groupe: 'Circuits tout faits' });
    // Rangé là, il est dans le dossier avec les circuits prévus ; un circuit prévu supprimé en sort.
    vide();
    rangerSymbole(mien({ categorie: 'appareils', groupe: 'Circuits tout faits' }));
    cacherOriginal(circuit.id, true);
    const g = groupesAvecPerso(appareils, lireMaBibliotheque()).find((x) => x.nom === 'Circuits tout faits')!;
    expect(g.dossier).toBe(true);
    expect(g.elements.at(-1)!.id).toBe('perso-1');
    expect(g.elements.some((e) => e.id === circuit.id)).toBe(false);
  });

  it('mes symboles rangés avant le nouveau rangement des tiroirs suivent (11/11/2026)', () => {
    const place = (categorie: string, groupe: string) => {
      const r = remisAJour(mien({ categorie, groupe }));
      return `${r.categorie} / ${r.groupe}`;
    };
    expect(place('boutons', 'Boutons-poussoirs')).toBe('interrupteurs / Boutons-poussoirs');
    expect(place('recharge', 'Bornes et gestion')).toBe('appareils / Recharge de véhicules');
    expect(place('recharge', 'Circuits tout faits')).toBe('appareils / Circuits tout faits');
    expect(place('relais', 'Circuits tout faits')).toBe('relais / Circuits tout faits');
    // Chaque catégorie et chaque dossier ainsi obtenus existent dans la bibliothèque.
    for (const [c, g] of [
      ['interrupteurs', 'Boutons-poussoirs'],
      ['appareils', 'Recharge de véhicules'],
      ['appareils', 'Circuits tout faits'],
    ])
      expect(CATEGORIES.find((x) => x.id === c)?.groupes.some((x) => x.nom === g)).toBe(true);
    // Les circuits de recharge sont avec ceux des appareils, dans le même dossier.
    const circuits = CATEGORIES.find((x) => x.id === 'appareils')!.groupes.filter((x) => x.nom === 'Circuits tout faits');
    expect(circuits).toHaveLength(1);
    const contient = (m: Modele): boolean => m.type === 'borne-recharge' || !!m.enfants?.some(contient);
    expect(circuits[0]!.elements.some((e) => contient(e.modele))).toBe(true);
  });

  it('la recherche trouve mes symboles', () => {
    vide();
    rangerSymbole(mien({}));
    const toutes = entreesAvecPerso(lireMaBibliotheque());
    expect(toutes.find((e) => e.id === 'perso-1')?.nom).toBe('Contacteur cuisine');
    expect(toutes.length).toBe(ENTREES.length + 1);
  });

  it('export puis import sur un autre appareil ; un autre fichier est refusé', () => {
    vide();
    rangerSymbole(mien({ remplace: premier.id }));
    rangerSymbole(mien({ id: 'perso-2', nom: 'Ligne volets', groupe: 'Mes volets' }));
    const fichier = exporterMaBibliotheque();
    vide();
    rangerSymbole(mien({ id: 'perso-3', nom: 'Déjà là' }));
    expect(importerMaBibliotheque(fichier)).toBe(2);
    const b = lireMaBibliotheque();
    expect(b.symboles.map((s) => s.id).sort()).toEqual(['perso-1', 'perso-2', 'perso-3']);
    expect(b.caches).toEqual([premier.id]);
    // Réimporter le même fichier ne double rien.
    expect(importerMaBibliotheque(fichier)).toBe(2);
    expect(lireMaBibliotheque().symboles).toHaveLength(3);
    expect(importerMaBibliotheque('{"format":"unipos-plan","versionFormat":2}')).toBeNull();
    expect(importerMaBibliotheque('pas du JSON')).toBeNull();
  });

  it('anciens favoris : rangés tout seuls dans la catégorie de leur premier symbole, dossier « Mes symboles »', () => {
    const stock = new Map<string, string>([
      [
        'unipos-plan.favoris',
        JSON.stringify([
          { id: 'favori-a', nom: 'Contacteur jour/nuit', modele: { type: premier.modele.type } },
          { id: 'favori-b', nom: 'abîmé', modele: { pas: 'un modèle' } },
        ]),
      ],
    ]);
    (globalThis as { window?: unknown }).window = {
      localStorage: {
        getItem: (k: string) => stock.get(k) ?? null,
        setItem: (k: string, v: string) => void stock.set(k, v),
      },
    };
    reglerMaBibliothequeEssai(null);
    const b = lireMaBibliotheque();
    expect(b.symboles).toEqual([
      { id: 'favori-a', nom: 'Contacteur jour/nuit', modele: { type: premier.modele.type }, categorie: 'relais', groupe: DOSSIER_PERSO },
    ]);
    // Écrits tout de suite : au prochain démarrage, la bibliothèque est relue telle quelle.
    expect(JSON.parse(stock.get('unipos-plan.bibliotheque-perso')!).symboles).toHaveLength(1);
    expect(categorieDeType(premier.modele.type)).toBe('relais');
  });
});
