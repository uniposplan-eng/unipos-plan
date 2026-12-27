// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Câble d'un tableau divisionnaire (rappel de l'auteur du 17/12/2026) : il va du TGBT au tableau
// divisionnaire posé sur le plan, et les circuits du tableau divisionnaire partent de lui.
import { describe, expect, it } from 'vitest';
import { creerNoeud, infosVides } from '../src/modele/document';
import { planVide, type SymbolePlace } from '../src/modele/plan';
import type { DocumentUnipos } from '../src/modele/types';
import { longueursDuPlan, manquantsSurLePlan, posesDuPlan } from '../src/materiel/longueurs';
import { metreDuDossier } from '../src/materiel/dossier';

describe('tableau divisionnaire', () => {
  it('câble du TGBT au tableau divisionnaire mesuré, ses circuits partent de lui', () => {
    const prise = creerNoeud('prise');
    const cablePrise = creerNoeud('cable', { typeCable: 'XVB', section: 2.5 }, [prise]);
    const td = creerNoeud('tableau', { marque: '2/' }, [creerNoeud('disjoncteur', { calibre: 20 }, [cablePrise])]);
    const cableTd = creerNoeud('cable', { typeCable: 'XVB', section: 6, nbConducteurs: 5 }, [td]);
    const tgbt = creerNoeud('tableau', {}, [creerNoeud('disjoncteur', { calibre: 32 }, [cableTd])]);
    const d: DocumentUnipos = {
      format: 'unipos-plan',
      versionFormat: 2,
      infos: infosVides(),
      schema: creerNoeud('origine', {}, [tgbt]),
      plan: planVide(),
    };
    const poser = (noeudId: string, x: number) =>
      d.plan.pages[0]!.symboles.push({ id: 's' + noeudId, noeudId, position: { x, y: 0 } } as SymbolePlace);
    poser(tgbt.id, 0);
    poser(td.id, 6000);
    poser(prise.id, 8000);
    const l = longueursDuPlan(d, { margeCables: 0 });
    // 6 m entre les deux coffrets, plus les montées et descentes : jamais moins de 6 m.
    expect(l.get(cableTd.id)).toBeGreaterThanOrEqual(6);
    expect(l.get(cableTd.id)).toBeLessThan(10);
    // La prise est à 2 m du tableau divisionnaire : mesurée depuis lui, pas depuis le TGBT (8 m).
    expect(l.get(cablePrise.id)).toBeLessThan(l.get(cableTd.id)!);
    expect(l.get(cablePrise.id)).toBeGreaterThanOrEqual(2);
  });
});

// Plans convertis de Trikker (17/12/2026) : coffrets du schéma pas posés, un seul coffret « libre » posé.
describe('tableau divisionnaire pas posé', () => {
  function maison() {
    const prise = creerNoeud('prise');
    const priseTd = creerNoeud('prise');
    const cablePrise = creerNoeud('cable', { typeCable: 'VOB', nbConducteurs: 3, section: 2.5 }, [prise]);
    const cablePriseTd = creerNoeud('cable', { typeCable: 'VOB', nbConducteurs: 3, section: 2.5 }, [priseTd]);
    const td = creerNoeud('tableau', {}, [creerNoeud('disjoncteur', { calibre: 20 }, [cablePriseTd])]);
    const cableTd = creerNoeud('cable', { typeCable: 'XVB', nbConducteurs: 5, section: 6 }, [td]);
    const tgbt = creerNoeud('tableau', {}, [
      creerNoeud('disjoncteur', { calibre: 32 }, [cableTd]),
      creerNoeud('disjoncteur', { calibre: 20 }, [cablePrise]),
    ]);
    const libre = creerNoeud('tableau');
    const d: DocumentUnipos = {
      format: 'unipos-plan',
      versionFormat: 2,
      infos: infosVides(),
      schema: creerNoeud('origine', {}, [tgbt]),
      plan: { ...planVide(), libres: [libre] },
    };
    const poser = (noeudId: string, x: number) =>
      d.plan.pages[0]!.symboles.push({ id: 's' + noeudId, noeudId, position: { x, y: 0 } } as SymbolePlace);
    poser(libre.id, 0);
    poser(prise.id, 3000);
    poser(priseTd.id, 9000);
    return { d, tgbt, td, cableTd, cablePrise, cablePriseTd, poser };
  }

  it('le seul coffret libre posé est le TGBT ; le tableau divisionnaire reste à poser', () => {
    const { d, tgbt, td } = maison();
    const r = posesDuPlan(d);
    expect(r.libreUtilise).toBe(true);
    expect(r.poses.has(tgbt.id)).toBe(true);
    expect(r.poses.has(td.id)).toBe(false);
    expect(r.nonPoses).toBe(1);
    expect(manquantsSurLePlan(d)).toContain('divisionnaire');
    expect(manquantsSurLePlan(d)).not.toContain('coffret');
  });

  it('circuits du tableau divisionnaire pas posé : vides avec la raison, jamais mesurés depuis le TGBT', () => {
    const { d, cableTd, cablePrise, cablePriseTd } = maison();
    const l = longueursDuPlan(d, { margeCables: 0 });
    expect(l.get(cablePrise.id)).toBeGreaterThan(3);
    expect(l.has(cablePriseTd.id)).toBe(false);
    expect(l.has(cableTd.id)).toBe(false);
    const notes = metreDuDossier(d)
      .lignes.map((x) => x.note ?? '')
      .join(' ; ');
    expect(notes).toContain('le tableau divisionnaire n’est pas posé sur le plan');
    expect(notes).toContain('son coffret n’est pas posé sur le plan');
  });

  it('une fois posé, tout est mesuré', () => {
    const { d, td, cableTd, cablePriseTd, poser } = maison();
    poser(td.id, 8000);
    const l = longueursDuPlan(d, { margeCables: 0 });
    // 8 m en équerre, plus 1 m de montée depuis le TGBT et 1 m de descente au tableau divisionnaire.
    expect(l.get(cableTd.id)).toBe(10);
    // Du tableau divisionnaire à la prise : 1 m de montée, 1 m, 2,2 m de descente.
    expect(l.get(cablePriseTd.id)).toBe(4.2);
    expect(manquantsSurLePlan(d)).not.toContain('divisionnaire');
  });

  it('câble sans type ni section : pas « Câble Câble »', () => {
    const { d, cablePrise } = maison();
    cablePrise.proprietes = { typeCable: '', classeFeu: '', nbConducteurs: 2, terre: false, section: '' };
    const noms = metreDuDossier(d).lignes.map((x) => x.designation);
    expect(noms).toContain('Câble (type et section à préciser)');
    expect(noms).not.toContain('Câble Câble');
  });
});
