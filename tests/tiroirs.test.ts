// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Essai du 11/11/2026 : nouveau rangement des tiroirs (chaque symbole à un seul endroit), tiroirs
// réglables (disjoncteur, différentiel, câble).

import { describe, expect, it } from 'vitest';
import { CATEGORIES, ENTREES, TEXTE_LIBRE, instancier } from '../src/editeur/bibliotheque';
import { CHAMPS, corriger, entreeReglee } from '../src/editeur/reglages-bibliotheque';

describe('nouveau rangement des tiroirs', () => {
  it('moins de tiroirs, dans l’ordre du schéma ; les circuits tout faits dans leur catégorie', () => {
    expect(CATEGORIES.map((c) => c.id)).toEqual([
      'alimentation',
      'protections',
      'cables',
      'prises',
      'interrupteurs',
      'eclairage',
      'relais',
      'appareils',
      'signalisation',
      'domotique',
      'sources',
    ]);
    // Pas de tiroir à part pour les circuits (refusé le 11/11/2026) : chacun reste avec ses appareils.
    for (const id of ['protections', 'relais', 'appareils', 'domotique'])
      expect(CATEGORIES.find((c) => c.id === id)!.groupes.filter((g) => g.nom === 'Circuits tout faits')).toHaveLength(1);
  });

  it('chaque symbole est dans un seul tiroir (sauf les commandes classiques de la domotique)', () => {
    const vus = new Map<string, string[]>();
    for (const c of CATEGORIES)
      for (const g of c.groupes)
        if (!(c.id === 'domotique' && g.nom === 'Commandes classiques'))
          for (const x of g.elements) vus.set(x.id, [...(vus.get(x.id) ?? []), `${c.id} / ${g.nom}`]);
    expect([...vus].filter(([, l]) => l.length > 1)).toEqual([]);
  });

  it('« Texte » n’est plus en bas de chaque tiroir, mais la recherche le trouve encore', () => {
    for (const c of CATEGORIES) expect(c.groupes.map((g) => g.nom)).not.toContain('Texte');
    expect(ENTREES).toContain(TEXTE_LIBRE);
  });
});

describe('tiroirs réglables', () => {
  it('disjoncteur : les réglages donnent le modèle posé', () => {
    const e = entreeReglee('disjoncteur', { poles: 4, calibre: 32, courbe: 'D', pouvoirCoupure: 6 });
    expect(e.modele).toEqual({ type: 'disjoncteur', proprietes: { poles: 4, calibre: 32, courbe: 'D', pouvoirCoupure: 6 } });
    expect(e.nom).toBe('Disjoncteur 4P 32 A D 6 kA');
    expect(instancier(e.modele).proprietes).toMatchObject({ poles: 4, calibre: 32 });
  });

  it('différentiel et câble ; un câble qui ne se pose pas ainsi est remplacé', () => {
    expect(entreeReglee('differentiel', { sensibilite: 300, typeDiff: 'A', calibre: 63, poles: 4 }).modele.proprietes).toEqual({
      sensibilite: 300,
      typeDiff: 'A',
      calibre: 63,
      poles: 4,
    });
    const cable = entreeReglee('cable', { pose: 'paroi-tube', typeCable: 'XVB', nbConducteurs: 5, section: 6 });
    expect(cable.modele.proprietes).toEqual({
      pose: 'apparente',
      conduit: true,
      typeCable: 'XVB',
      nbConducteurs: 5,
      section: 6,
      terre: true,
    });
    // VOB sans tube n'existe pas : le premier câble qui convient le remplace.
    expect(corriger('cable', { pose: 'encastre', typeCable: 'VOB' }).typeCable).toBe('XVB');
    expect(corriger('cable', { pose: 'souterrain', typeCable: 'XVB' }).typeCable).toBe('XVB');
  });

  it('différentiel : le choix « Disjoncteur différentiel » ajoute la courbe et le pouvoir de coupure', () => {
    const choix = (v: Record<string, string | number>) => CHAMPS.differentiel.filter((c) => !c.visible || c.visible(v)).map((c) => c.cle);
    expect(choix({ appareil: 'interrupteur' })).not.toContain('courbe');
    expect(choix({ appareil: 'disjoncteur' })).toEqual(expect.arrayContaining(['courbe', 'pouvoirCoupure']));
    const e = entreeReglee('differentiel', {
      appareil: 'disjoncteur',
      sensibilite: 30,
      typeDiff: 'A',
      calibre: 16,
      poles: 2,
      courbe: 'C',
      pouvoirCoupure: 6,
    });
    expect(e.modele.proprietes).toEqual({
      sensibilite: 30,
      typeDiff: 'A',
      calibre: 16,
      poles: 2,
      courbe: 'C',
      pouvoirCoupure: 6,
      disjoncteur: true,
    });
    expect(e.nom).toBe('Disjoncteur différentiel 30 mA type A 16 A 2P C 6 kA');
    expect(entreeReglee('differentiel', {}).nom).toBe('Interrupteur différentiel 30 mA type A 40 A 2P');
  });

  it('deux réglages différents donnent deux éléments différents', () => {
    const ids = new Set(
      CHAMPS.disjoncteur[1]!.choix({}).map(
        (calibre) => entreeReglee('disjoncteur', { poles: 2, calibre, courbe: 'C', pouvoirCoupure: 3 }).id,
      ),
    );
    expect(ids.size).toBe(CHAMPS.disjoncteur[1]!.choix({}).length);
  });

  it('les tiroirs Disjoncteurs, Différentiels et Câbles sont réglables, leurs modèles courants gardés', () => {
    const groupes = CATEGORIES.flatMap((c) => c.groupes).filter((g) => g.reglage);
    expect(groupes.map((g) => `${g.nom} : ${g.reglage}`)).toEqual([
      'Disjoncteurs : disjoncteur',
      'Différentiels : differentiel',
      'Câbles : cable',
    ]);
    expect(groupes.every((g) => g.elements.length > 0)).toBe(true);
  });
});
