// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Commandes complètes posées depuis le plan (2D, 3D, 4D, 2x2D) et symboles hermétiques
// (demande de l'utilisateur du 20/11/2026).

import { describe, expect, it } from 'vitest';
import { creerNoeud, nouveauDocument } from '../src/modele/document';
import { parcourir, trouver } from '../src/modele/arbre';
import { numeroter } from '../src/modele/numerotation';
import { attribuer, ENSEMBLES_RACCORDER, GROUPES_RACCORDER, LIGNE_ENSEMBLE, poseAppareil, symboleEtape } from '../src/plan/raccorder';
import { estBoiteDAppareil, estPriseDAppareil } from '../src/modele/elements';
import type { DocumentUnipos, Noeud } from '../src/modele/types';

const DEFAUTS = { calibrePrises: 20, calibreEclairage: 16, typeCable: 'XVB' };

/** Les nœuds que poserait chaque clic de la commande complète `id` (deux pour un clic « double »). */
function poser(id: string): Noeud[] {
  const ens = ENSEMBLES_RACCORDER.find((x) => x.id === id)!;
  return ens.etapes.flatMap((et, etape) => {
    const pose = { id, etape, cle: 'k', poses: [] };
    const lignes = et.double ? [1, 2] : [undefined];
    return lignes.map((l) => {
      const s = symboleEtape(pose, l)!;
      return creerNoeud(s.type, s.proprietes);
    });
  });
}

function dossier(libres: Noeud[]): DocumentUnipos {
  const d = nouveauDocument({ differentiels30: 1 });
  return { ...d, plan: { ...d.plan, libres } };
}

/** Types des interrupteurs d'une ligne, de la tête jusqu'à la lampe. */
function chaine(n: Noeud): string[] {
  const r: string[] = [];
  for (let x: Noeud | undefined = n; x; x = x.enfants[0]) r.push(x.type === 'interrupteur' ? String(x.proprietes.type) : x.type);
  return r;
}

describe('commandes complètes du plan', () => {
  it.each([
    ['2d', ['va-et-vient', 'va-et-vient', 'point-lumineux']],
    ['3d', ['va-et-vient', 'permutateur', 'va-et-vient', 'point-lumineux']],
    ['4d', ['va-et-vient', 'permutateur', 'permutateur', 'va-et-vient', 'point-lumineux']],
  ])('%s : une seule ligne, permutateurs entre les deux va-et-vient, lampe au bout', (id, attendu) => {
    const noeuds = poser(id);
    const d = attribuer(
      dossier(noeuds),
      noeuds.map((n) => n.id),
      null,
      DEFAUTS,
    );
    const dj = trouver(d.schema, noeuds[0]!.id)!.ancetres.find((n) => n.type === 'disjoncteur')!;
    expect(dj.proprietes.calibre).toBe(16);
    const lignes = dj.enfants[0]!.enfants;
    expect(lignes).toHaveLength(1);
    expect(chaine(lignes[0]!)).toEqual(attendu);
    const reperes = numeroter(d.schema);
    expect(new Set(noeuds.map((n) => reperes.get(n.id)?.numero)).size).toBe(1);
  });

  it('2x2D : deux lignes (deux points), chacune deux va-et-vient et sa lampe ; marque retirée', () => {
    const noeuds = poser('2x2d');
    expect(noeuds).toHaveLength(6);
    const d = attribuer(
      dossier(noeuds),
      noeuds.map((n) => n.id),
      null,
      DEFAUTS,
    );
    const dj = trouver(d.schema, noeuds[0]!.id)!.ancetres.find((n) => n.type === 'disjoncteur')!;
    const lignes = dj.enfants[0]!.enfants;
    expect(lignes.map(chaine)).toEqual([
      ['va-et-vient', 'va-et-vient', 'point-lumineux'],
      ['va-et-vient', 'va-et-vient', 'point-lumineux'],
    ]);
    // Le 1er va-et-vient de chaque endroit commande la lampe 1, le 2e la lampe 2.
    const [a1, a2, b1, b2, l1, l2] = noeuds.map((n) => n.id);
    expect(trouver(d.schema, l1!)!.ancetres.map((n) => n.id)).toEqual(expect.arrayContaining([a1, b1]));
    expect(trouver(d.schema, l2!)!.ancetres.map((n) => n.id)).toEqual(expect.arrayContaining([a2, b2]));
    const reperes = numeroter(d.schema);
    expect(reperes.get(l1!)?.numero).not.toBe(reperes.get(l2!)?.numero);
    parcourir(d.schema, (n) => {
      expect(n.proprietes[LIGNE_ENSEMBLE]).toBeUndefined();
      expect(n.proprietes.aRaccorder).toBeUndefined();
    });
  });

  // Retours de l'utilisateur du 21/11/2026 : attribuer plus tard, et en plusieurs fois.
  const lignesDuCircuit = (d: DocumentUnipos, id: string) =>
    trouver(d.schema, id)!.ancetres.find((n) => n.type === 'disjoncteur')!.enfants[0]!.enfants;
  const ajouterLibres = (d: DocumentUnipos, libres: Noeud[]): DocumentUnipos => ({
    ...d,
    plan: { ...d.plan, libres: [...d.plan.libres, ...libres] },
  });
  const disjoncteurDe = (d: DocumentUnipos, id: string) => trouver(d.schema, id)!.ancetres.find((n) => n.type === 'disjoncteur')!.id;

  it('2x2D attribué plus tard en choisissant un seul de ses symboles : tous suivent, bien rangés', () => {
    const noeuds = poser('2x2d');
    const d = attribuer(dossier(noeuds), [noeuds[5]!.id], null, DEFAUTS);
    expect(d.plan.libres).toHaveLength(0);
    expect(lignesDuCircuit(d, noeuds[0]!.id).map(chaine)).toEqual([
      ['va-et-vient', 'va-et-vient', 'point-lumineux'],
      ['va-et-vient', 'va-et-vient', 'point-lumineux'],
    ]);
    const [a1, , b1, , l1] = noeuds.map((n) => n.id);
    expect(trouver(d.schema, l1!)!.ancetres.map((n) => n.id)).toEqual(expect.arrayContaining([a1, b1]));
  });

  it('2x2D : lampes attribuées après les interrupteurs, chacune derrière les siens', () => {
    const noeuds = poser('2x2d');
    const [a1, a2, b1, b2, l1, l2] = noeuds;
    let d = attribuer(dossier([a1!, a2!, b1!, b2!]), [a1!.id], null, DEFAUTS);
    const dj = disjoncteurDe(d, a1!.id);
    // La lampe 2 d'abord : elle va quand même derrière les va-et-vient de la lampe 2.
    d = attribuer(ajouterLibres(d, [l2!]), [l2!.id], dj, DEFAUTS);
    d = attribuer(ajouterLibres(d, [l1!]), [l1!.id], dj, DEFAUTS);
    const lignes = lignesDuCircuit(d, a1!.id);
    expect(lignes.map(chaine)).toEqual([
      ['va-et-vient', 'va-et-vient', 'point-lumineux'],
      ['va-et-vient', 'va-et-vient', 'point-lumineux'],
    ]);
    expect(trouver(d.schema, l1!.id)!.ancetres.map((n) => n.id)).toEqual(expect.arrayContaining([a1!.id, b1!.id]));
    expect(trouver(d.schema, l2!.id)!.ancetres.map((n) => n.id)).toEqual(expect.arrayContaining([a2!.id, b2!.id]));
    parcourir(d.schema, (n) => expect(n.proprietes[LIGNE_ENSEMBLE]).toBeUndefined());
  });

  it('2x2D : interrupteurs attribués après les lampes, ils les reprennent', () => {
    const noeuds = poser('2x2d');
    const [a1, a2, b1, b2, l1, l2] = noeuds;
    let d = attribuer(dossier([l1!, l2!]), [l1!.id], null, DEFAUTS);
    d = attribuer(ajouterLibres(d, [a1!, a2!, b1!, b2!]), [a1!.id], disjoncteurDe(d, l1!.id), DEFAUTS);
    expect(lignesDuCircuit(d, a1!.id).map(chaine)).toEqual([
      ['va-et-vient', 'va-et-vient', 'point-lumineux'],
      ['va-et-vient', 'va-et-vient', 'point-lumineux'],
    ]);
    expect(trouver(d.schema, l2!.id)!.ancetres.map((n) => n.id)).toEqual(expect.arrayContaining([a2!.id, b2!.id]));
  });

  it('symboles posés un à un : la lampe attribuée après ses va-et-vient va derrière eux', () => {
    const libre = (type: string, proprietes: Record<string, unknown>) => creerNoeud(type, { ...proprietes, aRaccorder: true });
    const v1 = libre('interrupteur', { type: 'va-et-vient' });
    const v2 = libre('interrupteur', { type: 'va-et-vient' });
    const lampe = libre('point-lumineux', {});
    let d = attribuer(dossier([v1, v2]), [v1.id, v2.id], null, DEFAUTS);
    d = attribuer(ajouterLibres(d, [lampe]), [lampe.id], disjoncteurDe(d, v1.id), DEFAUTS);
    expect(lignesDuCircuit(d, v1.id).map(chaine)).toEqual([['va-et-vient', 'va-et-vient', 'point-lumineux']]);
  });

  it('les symboles hermétiques demandés sont dans « À raccorder », avec le « h » du RGIE', () => {
    const ids = GROUPES_RACCORDER.flatMap((g) => g.entrees);
    for (const id of [
      'prise-etanche',
      'prise-double-etanche',
      'prise-triple-etanche',
      'interrupteur-etanche',
      'interrupteur-bipolaire-etanche',
      'va-et-vient-etanche',
    ]) {
      const e = ids.find((x) => x.id === `raccorder:${id}`);
      expect(e, id).toBeDefined();
      expect(e!.proprietes.semiEtanche).toBe(true);
    }
  });
});

describe('appareils avec prise ou boîte, moteur de volet (21/11/2026)', () => {
  const entree = (id: string) => GROUPES_RACCORDER.flatMap((g) => g.entrees).find((x) => x.id === `raccorder:${id}`)!;
  const libre = (p: ReturnType<typeof poseAppareil>) =>
    creerNoeud(
      p.type,
      p.proprietes,
      (p.enfants ?? []).map((x) => creerNoeud(x.type, x.proprietes)),
    );

  it('four avec une prise : un seul point, la prise et le four derrière elle (cordon)', () => {
    const p = poseAppareil(entree('four'), 'prise');
    expect(p.type).toBe('prise');
    const n = libre(p);
    const d = attribuer(dossier([n]), [n.id], null, DEFAUTS);
    const prise = trouver(d.schema, n.id)!.noeud;
    expect(prise.enfants.map((x) => [x.type, x.proprietes.type])).toEqual([['appareil', 'four']]);
    expect(estPriseDAppareil(prise)).toBe(true);
    expect(trouver(d.schema, n.id)!.ancetres.find((x) => x.type === 'disjoncteur')!.proprietes.calibre).toBe(20);
  });

  it('cuisinière avec une boîte de connexion ; « Rien » : l’appareil seul, comme avant', () => {
    const b = libre(poseAppareil(entree('cuisiniere'), 'boite'));
    expect(b.type).toBe('boite');
    expect(b.proprietes.derivation).toBe(false);
    expect(estBoiteDAppareil(b)).toBe(true);
    const seul = poseAppareil(entree('cuisiniere'), 'rien');
    expect([seul.type, seul.enfants]).toEqual(['appareil', undefined]);
  });

  it('interrupteur pour volets et moteur de volet attribués ensemble : le moteur derrière l’interrupteur', () => {
    const inter = creerNoeud(entree('interrupteur-volets').type, entree('interrupteur-volets').proprietes);
    const moteur = creerNoeud(entree('moteur').type, entree('moteur').proprietes);
    expect(entree('moteur').nom).toBe('Moteur de volet');
    const d = attribuer(dossier([inter, moteur]), [inter.id, moteur.id], null, DEFAUTS);
    expect(trouver(d.schema, moteur.id)!.ancetres.map((x) => x.id)).toContain(inter.id);
  });
});
