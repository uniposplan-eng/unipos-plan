// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Suppr sur le plan d'un symbole qui est aussi dans le schéma unifilaire (retour de l'utilisateur du
// 21/11/2026 : supprimé du plan, il restait dans le schéma). « Aussi du schéma » l'ôte des deux.

import { describe, expect, it } from 'vitest';
import { creerNoeud, nouveauDocument } from '../src/modele/document';
import { trouver } from '../src/modele/arbre';
import { lireEtat, ouvrirDocument } from '../src/editeur/etat';
import { noeudsSchemaChoisis, selectionnerPlan, supprimerSelectionPlan } from '../src/plan/etat-plan';
import { attribuer } from '../src/plan/raccorder';
import type { DocumentUnipos } from '../src/modele/types';
import type { SymbolePlace } from '../src/modele/plan';

const DEFAUTS = { calibrePrises: 20, calibreEclairage: 16, typeCable: 'XVB' };

/** Deux va-et-vient et une lampe posés sur le plan, puis attribués à un nouveau circuit. */
function dossier(): { d: DocumentUnipos; ids: string[]; places: string[] } {
  const base = nouveauDocument({ differentiels30: 1 });
  const noeuds = [
    creerNoeud('interrupteur', { type: 'va-et-vient', aRaccorder: true }),
    creerNoeud('interrupteur', { type: 'va-et-vient', aRaccorder: true }),
    creerNoeud('point-lumineux', { aRaccorder: true }),
  ];
  const places: SymbolePlace[] = noeuds.map((n, i) => ({
    id: `place-${i}`,
    noeudId: n.id,
    position: { x: 1000 * i, y: 0 },
    rotation: 0,
    texte: 'bas',
    miroirH: false,
    miroirV: false,
    couleur: '',
    verrouille: false,
  }));
  const pages = base.plan.pages.map((p, i) => (i === 0 ? { ...p, symboles: places } : p));
  const d = attribuer(
    { ...base, plan: { ...base.plan, pages, libres: noeuds } },
    noeuds.map((n) => n.id),
    null,
    DEFAUTS,
  );
  return { d, ids: noeuds.map((n) => n.id), places: places.map((p) => p.id) };
}

describe('supprimer du plan un symbole du schéma', () => {
  it('« Du plan seulement » : il reste dans le schéma (comme avant)', () => {
    const { d, ids, places } = dossier();
    ouvrirDocument(d, null);
    selectionnerPlan([places[0]!]);
    expect(noeudsSchemaChoisis()).toEqual([ids[0]]);
    supprimerSelectionPlan(false);
    const apres = lireEtat().document;
    expect(trouver(apres.schema, ids[0]!)).toBeTruthy();
    expect(apres.plan.pages[0]!.symboles.map((s) => s.id)).toEqual([places[1], places[2]]);
  });

  it('« Aussi du schéma » : ôté des deux, la lampe reste raccordée à l’autre va-et-vient', () => {
    const { d, ids, places } = dossier();
    ouvrirDocument(d, null);
    selectionnerPlan([places[0]!]);
    supprimerSelectionPlan(true);
    const apres = lireEtat().document;
    expect(trouver(apres.schema, ids[0]!)).toBeNull();
    expect(trouver(apres.schema, ids[2]!)!.ancetres.map((n) => n.id)).toContain(ids[1]);
    expect(apres.plan.pages[0]!.symboles.map((s) => s.id)).toEqual([places[1], places[2]]);
  });
});

describe('un clic choisit toute la commande complète pas encore attribuée (21/11/2026)', () => {
  it('2x2D posé : un de ses symboles donne les six ; un symbole seul reste seul', async () => {
    const { ENSEMBLES_RACCORDER, symboleEtape } = await import('../src/plan/raccorder');
    const { saCommande } = await import('../src/plan/etat-plan');
    const ens = ENSEMBLES_RACCORDER.find((x) => x.id === '2x2d')!;
    const noeuds = ens.etapes.flatMap((et, etape) =>
      (et.double ? [1, 2] : [undefined]).map((l) => {
        const s = symboleEtape({ id: '2x2d', etape, cle: 'k', poses: [] }, l)!;
        return creerNoeud(s.type, s.proprietes);
      }),
    );
    const autre = creerNoeud('prise', { aRaccorder: true });
    const base = nouveauDocument({ differentiels30: 1 });
    const symboles = [...noeuds, autre].map((n, i) => ({
      id: `p${i}`,
      noeudId: n.id,
      position: { x: 500 * i, y: 0 },
      rotation: 0,
      texte: 'bas' as const,
      miroirH: false,
      miroirV: false,
      couleur: '',
      verrouille: false,
    }));
    const pages = base.plan.pages.map((p, i) => (i === 0 ? { ...p, symboles } : p));
    ouvrirDocument({ ...base, plan: { ...base.plan, pages, libres: [...noeuds, autre] } }, null);
    expect(saCommande('p3').sort()).toEqual(['p0', 'p1', 'p2', 'p3', 'p4', 'p5']);
    expect(saCommande('p6')).toEqual(['p6']);
  });
});
