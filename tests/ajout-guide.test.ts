// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Ajout guidé (11/11/2026) : la ligne construite à partir des réponses, les questions passées
// laissées vides (rien d'inventé), la ligne sans équipement, les prises côte à côte.

import { describe, expect, it } from 'vitest';
import { appareilsParDossier, choixDe, construireLigne, etapes, PASSE, type Reponses } from '../src/editeur/ajout-guide';
import { instancier } from '../src/editeur/bibliotheque';
import { nouveauDocument } from '../src/modele/document';
import { insererEnfant, parcourir } from '../src/modele/arbre';
import { numeroter } from '../src/modele/numerotation';
import { disposer } from '../src/schema/disposition';
import { nomPrecis } from '../src/editeur/description';
import type { Noeud } from '../src/modele/types';

/** Pose la ligne sous le différentiel d'un nouveau dossier, comme le bouton « Poser la ligne ». */
const poser = (r: Reponses) => {
  const doc = nouveauDocument();
  let diff: Noeud | undefined;
  parcourir(doc.schema, (n) => {
    if (n.type === 'differentiel') diff = n;
  });
  const ligne = instancier(construireLigne(r));
  const racine = insererEnfant(doc.schema, diff!.id, ligne);
  return { racine, ligne };
};

const complet: Reponses = {
  poles: 2,
  calibre: 32,
  courbe: 'C',
  pouvoirCoupure: 3,
  cable: true,
  pose: 'encastre-tube',
  typeCable: 'XVB',
  nbConducteurs: 3,
  section: 2.5,
  equipements: [{ genre: 'prise', nombre: 2 }, { genre: 'prise', nombre: 2 }, { genre: 'prise', nombre: 2 }, { genre: 'lampe' }],
};

describe('ajout guidé', () => {
  it('l’exemple de l’utilisateur : 2 pôles, 32 A, courbe C, 3 kA, XVB 3G2,5 encastré sous tube', () => {
    const { racine, ligne } = poser(complet);
    expect(ligne.type).toBe('disjoncteur');
    expect(ligne.proprietes).toMatchObject({ poles: 2, calibre: 32, courbe: 'C', pouvoirCoupure: 3 });
    const cable = ligne.enfants[0]!;
    expect(cable.proprietes).toMatchObject({ typeCable: 'XVB', nbConducteurs: 3, section: 2.5, pose: 'encastree', conduit: true });
    // Les prises côte à côte sous le câble (A1, A2, A3), jamais l'une derrière l'autre ; la lampe après.
    expect(cable.enfants.map((n) => n.type)).toEqual(['prise', 'prise', 'prise', 'interrupteur']);
    expect(cable.enfants[3]!.enfants.map((n) => n.type)).toEqual(['point-lumineux']);
    const reperes = numeroter(racine);
    expect(cable.enfants.slice(0, 3).map((p) => `${reperes.get(p.id)?.circuit}${reperes.get(p.id)?.numero}`)).toEqual(['A1', 'A2', 'A3']);
    expect(() => disposer(racine)).not.toThrow();
  });

  it('« Je ne sais pas » : la valeur reste vide, rien n’est inventé, et le schéma se dessine', () => {
    const r: Reponses = {
      poles: PASSE,
      calibre: PASSE,
      courbe: PASSE,
      pouvoirCoupure: PASSE,
      cable: true,
      pose: PASSE,
      typeCable: PASSE,
      nbConducteurs: PASSE,
      section: PASSE,
      equipements: [],
    };
    const { racine, ligne } = poser(r);
    expect(ligne.proprietes).toMatchObject({ poles: '', calibre: '', courbe: '', pouvoirCoupure: '' });
    expect(ligne.enfants[0]!.proprietes).toMatchObject({ typeCable: '', nbConducteurs: '', section: '', pose: 'indeterminee' });
    expect(ligne.enfants[0]!.enfants).toEqual([]);
    expect(() => disposer(racine)).not.toThrow();
    expect(() => nomPrecis(ligne)).not.toThrow();
    expect(nomPrecis(ligne)).not.toMatch(/16|undefined|NaN/);
  });

  it('sans équipement : disjoncteur et câble seuls ; « Rien pour l’instant » : le disjoncteur seul', () => {
    expect(construireLigne({ ...complet, equipements: [] }).enfants![0]!.enfants).toEqual([]);
    const seul = construireLigne({ poles: 2, calibre: 16, courbe: 'C', pouvoirCoupure: 3, cable: false, equipements: [] });
    expect(seul.enfants).toBeUndefined();
    expect(etapes({ cable: false, equipements: [] })).not.toContain('pose');
  });

  it('les câbles proposés suivent le mode de pose (comme la bibliothèque)', () => {
    expect(choixDe('typeCable', { pose: 'encastre', equipements: [] })).not.toContain('VOB');
    expect(choixDe('typeCable', { pose: 'encastre-tube', equipements: [] })).toContain('VOB');
    expect(choixDe('typeCable', { pose: 'souterrain', equipements: [] })).toEqual(['EXVB', 'XVB']);
    expect(choixDe('pose', { equipements: [] })).toHaveLength(6);
  });

  it('un appareil de la bibliothèque au bout du câble', () => {
    const dossiers = appareilsParDossier();
    expect(dossiers.map((d) => d.dossier)).toContain('Cuisine');
    const four = dossiers.flatMap((d) => d.entrees).find((e) => e.id === 'four')!;
    const ligne = construireLigne({ ...complet, equipements: [{ genre: 'entree', id: four.id }] });
    expect(ligne.enfants![0]!.enfants![0]).toMatchObject({ type: 'appareil', proprietes: { type: 'four' } });
  });
});
