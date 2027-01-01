// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Demandes de l'utilisateur du 21/11/2026 : tous les symboles du schéma qui ont leur place dans une
// pièce sont dans « À raccorder » (domotique comprise), et un bouton « Vérifier » sur le plan.

import { describe, expect, it } from 'vitest';
import { creerNoeud, nouveauDocument } from '../src/modele/document';
import { numeroter } from '../src/modele/numerotation';
import { attribuer, GROUPES_RACCORDER } from '../src/plan/raccorder';
import { placables } from '../src/plan/symboles-plan';
import { verifierPlan } from '../src/plan/verifier-plan';
import type { DocumentUnipos, Noeud } from '../src/modele/types';
import type { SymbolePlace } from '../src/modele/plan';

const DEFAUTS = { calibrePrises: 20, calibreEclairage: 16, typeCable: 'XVB' };

const place = (n: Noeud, i: number): SymbolePlace => ({
  id: `p-${n.id}`,
  noeudId: n.id,
  position: { x: 800 * i, y: 0 },
  rotation: 0,
  texte: 'bas',
  miroirH: false,
  miroirV: false,
  couleur: '',
  verrouille: false,
});

/** Nouveau dossier dont la 1re page porte les nœuds `poses`, libres « à raccorder ». */
function dossier(libres: Noeud[], poses: Noeud[] = libres): DocumentUnipos {
  const d = nouveauDocument({ differentiels30: 1 });
  const pages = d.plan.pages.map((p, i) => (i === 0 ? { ...p, symboles: poses.map(place) } : p));
  return { ...d, plan: { ...d.plan, pages, libres } };
}
const libre = (type: string, proprietes: Record<string, unknown> = {}) => creerNoeud(type, { ...proprietes, aRaccorder: true });

describe('« À raccorder » : tout ce qui a sa place dans une pièce', () => {
  const entrees = GROUPES_RACCORDER.flatMap((g) => g.entrees);

  it('domotique, boutons-poussoirs, détecteurs, sonnerie, bornes et autres appareils proposés', () => {
    const ids = new Set(entrees.map((e) => e.id.replace('raccorder:', '')));
    for (const id of [
      'domo-bouton',
      'ecran-tactile',
      'domo-point-lumineux',
      'bouton-poussoir',
      'detecteur-mouvement',
      'sonnerie',
      'parlophone',
      'borne-recharge',
      'pompe-chaleur',
      'prise-rasoir',
      'bloc-autonome',
    ])
      expect(ids.has(id), id).toBe(true);
  });

  it.each(entrees.map((e) => [e.id, e] as const))('%s reste sur le plan une fois attribué (il a un numéro)', (_, e) => {
    const n = creerNoeud(e.type, e.proprietes);
    const d = attribuer(dossier([n]), [n.id], null, DEFAUTS);
    expect(placables(d.schema, d.plan.libres, numeroter(d.schema)).some((p) => p.noeud.id === n.id && !p.libre)).toBe(true);
  });

  it('un détecteur attribué avec sa lampe la commande, comme un interrupteur', async () => {
    const { trouver } = await import('../src/modele/arbre');
    const det = libre('detecteur-mouvement');
    const lampe = libre('point-lumineux');
    const d = attribuer(dossier([det, lampe]), [det.id, lampe.id], null, DEFAUTS);
    expect(trouver(d.schema, lampe.id)!.ancetres.map((x) => x.id)).toContain(det.id);
  });
});

describe('bouton « Vérifier » du plan', () => {
  const genres = (d: DocumentUnipos) =>
    verifierPlan(d).filter((r) => r.genre !== 'pas-sur-plan' || !/tableau|compteur|terre/i.test(r.texte));

  it('symboles posés pas encore attribués : groupés par nom, un clic les choisit tous', () => {
    const a = libre('prise');
    const b = libre('prise');
    const c = libre('point-lumineux');
    const r = verifierPlan(dossier([a, b, c])).filter((x) => x.genre === 'pas-dans-schema');
    expect(r).toHaveLength(2);
    expect(r[0]!.places).toEqual([`p-${a.id}`, `p-${b.id}`]);
    expect(r[0]!.texte).toMatch(/^2 × /);
    expect(r[0]!.page).toBe(0);
  });

  it('2D complet attribué et posé : rien à signaler sur cette ligne', () => {
    const v1 = libre('interrupteur', { type: 'va-et-vient' });
    const v2 = libre('interrupteur', { type: 'va-et-vient' });
    const l = libre('point-lumineux');
    const d = attribuer(dossier([v1, v2, l]), [v1.id, v2.id, l.id], null, DEFAUTS);
    expect(genres(d)).toEqual([]);
  });

  it('va-et-vient seul, interrupteur sans rien derrière, lampe sans interrupteur : à vérifier', () => {
    const v = libre('interrupteur', { type: 'va-et-vient' });
    const l = libre('point-lumineux');
    let d = attribuer(dossier([v, l]), [v.id, l.id], null, DEFAUTS);
    expect(genres(d).map((r) => [r.genre, r.texte])).toEqual([['a-verifier', expect.stringContaining('un seul va-et-vient')]]);
    expect(genres(d)[0]!.places).toEqual([`p-${v.id}`]);

    const i = libre('interrupteur', { type: 'simple' });
    const seule = libre('point-lumineux');
    d = attribuer(dossier([i]), [i.id], null, DEFAUTS);
    expect(genres(d).map((r) => r.texte)).toEqual([expect.stringContaining('rien derrière')]);
    d = attribuer(dossier([seule]), [seule.id], null, DEFAUTS);
    expect(genres(d).map((r) => r.texte)).toEqual([expect.stringContaining('aucun interrupteur')]);
  });

  it('point du schéma pas encore posé sur le plan', () => {
    const p = libre('prise');
    const d = attribuer(dossier([p], []), [p.id], null, DEFAUTS);
    const r = verifierPlan(d).filter((x) => x.genre === 'pas-sur-plan' && x.noeud === p.id);
    expect(r).toHaveLength(1);
    expect(r[0]!.texte).toMatch(/^A1 /);
  });

  it('éclairage de sécurité et lampe domotique (adresse) : pas d’interrupteur demandé', () => {
    const s = libre('point-lumineux', { secours: 'autonome' });
    const x = libre('point-lumineux', { adresse: 'X1' });
    const d = attribuer(dossier([s, x]), [s.id, x.id], null, DEFAUTS);
    expect(genres(d).filter((r) => r.texte.includes('aucun interrupteur'))).toEqual([]);
  });
});

// Exemple du 6/12/2026 : derrière un module, l'adresse est sur le relais (sortie du module) ; chaque
// bouton relié était signalé « adresse X1, mais aucun point n'a cette adresse ».
describe('bouton « Vérifier » du plan : relais derrière un module', () => {
  it('bouton relié à un relais (adresse X1) devant la lampe : rien à signaler sur l’adresse', async () => {
    const { remplacer, trouver } = await import('../src/modele/arbre');
    const bp = libre('bouton-poussoir');
    const lampe = libre('point-lumineux');
    let d = attribuer(dossier([bp, lampe]), [bp.id, lampe.id], null, DEFAUTS);
    const cable = trouver(d.schema, bp.id)!.parent!;
    const b = { ...trouver(d.schema, bp.id)!.noeud, proprietes: { ...trouver(d.schema, bp.id)!.noeud.proprietes, adresse: 'X1' } };
    const l = trouver(d.schema, lampe.id)!.noeud;
    const m = creerNoeud('module', {}, [{ ...b, enfants: [creerNoeud('relais', { type: 'relais', adresse: 'X1' }, [l])] }]);
    d = { ...d, schema: remplacer(d.schema, cable.id, (c) => ({ ...c, enfants: [m] })) };
    expect(verifierPlan(d).filter((r) => r.texte.includes('aucun point n’a cette adresse'))).toEqual([]);
  });
});

// Sa règle du 16/12/2026 : un relais avec adresse ne compte comme sortie domotique que derrière un module.
// Exemple Lambert : télérupteurs KA1 et KA3 commandés par des boutons câblés, signalés à tort.
describe('bouton « Vérifier » du plan : relais hors d’un module', () => {
  it('télérupteur avec adresse, sans module : rien à signaler ; derrière un module sans bouton : signalé', async () => {
    const { remplacer, trouver } = await import('../src/modele/arbre');
    const bp = libre('bouton-poussoir');
    const lampe = libre('point-lumineux');
    let d = attribuer(dossier([bp, lampe]), [bp.id, lampe.id], null, DEFAUTS);
    const cable = trouver(d.schema, bp.id)!.parent!;
    const l = trouver(d.schema, lampe.id)!.noeud;
    const b = trouver(d.schema, bp.id)!.noeud;
    const tele = creerNoeud('relais', { type: 'telerupteur', adresse: 'K3' }, [l]);
    const sans = { ...d, schema: remplacer(d.schema, cable.id, (c) => ({ ...c, enfants: [{ ...b, enfants: [tele] }] })) };
    expect(verifierPlan(sans).filter((r) => r.texte.includes('aucun bouton n’a cette adresse'))).toEqual([]);
    d = {
      ...d,
      schema: remplacer(d.schema, cable.id, (c) => ({ ...c, enfants: [creerNoeud('module', {}, [{ ...b, enfants: [tele] }])] })),
    };
    expect(verifierPlan(d).filter((r) => r.texte.includes('aucun bouton n’a cette adresse')).length).toBe(1);
  });
});
