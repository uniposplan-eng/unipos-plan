// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Configuration : nouveau dossier réglé (différentiel principal, différentiels 30 mA,
// installateur) et valeurs par défaut appliquées aux éléments placés depuis la bibliothèque.

import { describe, expect, it } from 'vitest';
import { REGLAGES_PAR_DEFAUT } from '../src/config/reglages';
import { ENTREES, appliquerDefauts } from '../src/editeur/bibliotheque';
import { nouveauDocument } from '../src/modele/document';
import { parcourir } from '../src/modele/arbre';
import type { Noeud } from '../src/modele/types';

const entree = (id: string) => ENTREES.find((e) => e.id === id)!;

describe('configuration', () => {
  it('le nouveau dossier suit les réglages : différentiel principal, différentiels 30 mA, installateur', () => {
    const installateur = { ...REGLAGES_PAR_DEFAUT.installateur, nom: 'Électricité Exemple', tva: 'BE 0123.456.789' };
    const doc = nouveauDocument({ calibrePrincipal: 63, polesPrincipal: 4, differentiels30: 2, installateur });
    const differentiels: Noeud[] = [];
    parcourir(doc.schema, (n) => {
      if (n.type === 'differentiel') differentiels.push(n);
    });
    expect(differentiels[0]!.proprietes).toMatchObject({ sensibilite: 300, calibre: 63, poles: 4 });
    expect(differentiels.slice(1).map((d) => d.proprietes.sensibilite)).toEqual([30, 30]);
    expect(doc.infos.installateur.nom).toBe('Électricité Exemple');
    // Le dossier a sa propre copie : modifier l'un ne change pas l'autre.
    doc.infos.installateur.nom = 'Autre';
    expect(installateur.nom).toBe('Électricité Exemple');
  });

  it('sans réglage, le nouveau dossier : câble, compteur, câble vers le coffret (pose à choisir), 40 A bipolaire, aucun 30 mA', () => {
    const types: string[] = [];
    parcourir(nouveauDocument().schema, (n) => types.push(n.type));
    expect(types).toEqual(['origine', 'cable', 'compteur', 'cable', 'tableau', 'barrette-terre', 'terre', 'differentiel']);
    const vers = nouveauDocument().schema.enfants[0]!.enfants[0]!.enfants[0]!;
    // De la rue au compteur, le câble est enterré : EXVB, jamais XVB (sa correction du 27/12/2026).
    expect(nouveauDocument().schema.enfants[0]!.proprietes).toMatchObject({
      typeCable: 'EXVB',
      nbConducteurs: 4,
      section: 10,
      pose: 'souterraine',
    });
    // Pont de colonne : toujours quatre conducteurs, même en monophasé (sa règle du 20/12/2026).
    expect(vers.proprietes).toMatchObject({ typeCable: 'XVB', nbConducteurs: 4, section: 10, pose: 'indeterminee' });
  });

  it('applique pouvoir de coupure, courbe, calibre et câble des circuits tout faits', () => {
    const d = { ...REGLAGES_PAR_DEFAUT.defauts, pouvoirCoupure: 6, courbe: 'B', calibrePrises: 16, typeCable: 'XVB' };
    const prises = appliquerDefauts(entree('circuit-prises'), d);
    expect(prises.proprietes).toMatchObject({ calibre: 16, pouvoirCoupure: 6, courbe: 'B' });
    expect(prises.enfants![0]!.proprietes).toMatchObject({ typeCable: 'XVB' });
    // Un disjoncteur dont l'entrée impose la valeur la garde.
    expect(appliquerDefauts(entree('disjoncteur-20'), d).proprietes).toMatchObject({ calibre: 20, pouvoirCoupure: 6 });
    // L'entrée de la bibliothèque elle-même n'est pas modifiée.
    expect(entree('circuit-prises').modele.proprietes).toEqual({ calibre: 20 });
  });
});
