// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Jeu de barres (bornier) : ses caractéristiques écrites sur le schéma, ses départs dessinés, et
// jamais posé sur le plan (demande de l'utilisateur du 3/11/2026) ; cadre en pointillés autour de son
// trait de répartition, chaque départ part du trait (pas d'un même point).

import { describe, expect, it } from 'vitest';
import { creerNoeud, nouveauDocument } from '../src/modele/document';
import { insererEnfant, parcourir } from '../src/modele/arbre';
import type { Noeud } from '../src/modele/types';
import { disposer } from '../src/schema/disposition';
import { dispositionVersSvg } from '../src/schema/rendu-svg';
import { numeroter } from '../src/modele/numerotation';
import { placables } from '../src/plan/symboles-plan';
import { legende } from '../src/impression/pages';

describe('jeu de barres', () => {
  it('écrit pôles, courant, connexions et référence, et ne va pas sur le plan', () => {
    const doc = nouveauDocument();
    let d300!: Noeud;
    parcourir(doc.schema, (x) => x.type === 'differentiel' && (d300 = x));
    const depart = () => creerNoeud('disjoncteur', {}, [creerNoeud('cable', {}, [creerNoeud('prise')])]);
    const jdb = creerNoeud('jeu-de-barres', { reference: 'Legrand 400409' }, [depart(), depart()]);
    const schema = insererEnfant(doc.schema, d300.id, jdb);
    const svg = dispositionVersSvg(disposer(schema), 4, 1);
    for (const t of ['Jeu de barres 4P - 125A', '15 connexions', 'à vis', 'Legrand 400409']) expect(svg).toContain(t);
    expect(placables(schema, [], numeroter(schema)).some((p) => p.noeud.type === 'jeu-de-barres')).toBe(false);
    // Légende : le nom du dessin, marqué * (pas de bornier dans le RGIE).
    expect(legende(schema).find((e) => /barres/.test(e.nom))).toMatchObject({ nom: 'Jeu de barres', rgie: false });
  });

  it('le bornier garde son petit rond et ses caractéristiques, distinct du jeu de barres', () => {
    const doc = nouveauDocument();
    let d300!: Noeud;
    parcourir(doc.schema, (x) => x.type === 'differentiel' && (d300 = x));
    const depart = () => creerNoeud('disjoncteur', {}, [creerNoeud('cable', {}, [creerNoeud('prise')])]);
    const b = creerNoeud('bornier', { poles: 4, calibre: 63 }, [depart(), depart()]);
    const schema = insererEnfant(doc.schema, d300.id, b);
    const d = disposer(schema);
    const s = d.symboles.filter((x) => x.noeud === b.id);
    expect(s).toHaveLength(1);
    expect(s[0]!.dessin.primitives.some((p) => p.type === 'cercle')).toBe(true);
    expect(dispositionVersSvg(d, 4, 1)).toContain('Bornier 4P - 63A');
    expect(legende(schema).map((e) => e.nom)).toContain('Bornier');
  });

  it('entoure son trait de répartition d’un cadre en pointillés, d’où partent les départs', () => {
    const doc = nouveauDocument();
    let d300!: Noeud;
    parcourir(doc.schema, (x) => x.type === 'differentiel' && (d300 = x));
    const depart = () => creerNoeud('disjoncteur', {}, [creerNoeud('cable', {}, [creerNoeud('prise')])]);
    for (const n of [1, 3]) {
      const jdb = creerNoeud('jeu-de-barres', {}, Array.from({ length: n }, depart));
      const d = disposer(insererEnfant(doc.schema, d300.id, jdb));
      const cadres = d.symboles.filter((s) => s.noeud === jdb.id && s.dessin.primitives[0]?.type === 'rect');
      expect(cadres).toHaveLength(1);
      const c = cadres[0]!;
      expect(c.dessin.primitives).toEqual([expect.objectContaining({ type: 'rect', tirets: true })]);
      // Un point plein (connexion) à chaque départ, sur le trait de répartition.
      const points = d.symboles
        .filter((s) => s.noeud === jdb.id)
        .flatMap((s) => s.dessin.primitives)
        .filter((p) => p.type === 'cercle' && p.plein);
      expect(points).toHaveLength(n);
      // Le trait de répartition est dans le cadre, et chaque disjoncteur part de lui, au-dessus.
      const ligne = d.traits.find((t) => t.bus && t.y1 > c.boite.y && t.y1 < c.boite.y + c.boite.h)!;
      expect(ligne.x1).toBeGreaterThan(c.boite.x);
      expect(ligne.x2).toBeLessThan(c.boite.x + c.boite.l);
      const disj = d.symboles.filter((s) => jdb.enfants.some((e) => e.id === s.noeud));
      expect(disj).toHaveLength(n);
      for (const s of disj) expect(s.boite.y + s.boite.h).toBeLessThan(c.boite.y);
      expect(new Set(disj.map((s) => Math.round(s.boite.x))).size).toBe(n);
      for (const p of points) {
        if (p.type !== 'cercle') continue;
        expect(p.cy).toBeCloseTo(ligne.y1, 2);
        expect(p.cx).toBeGreaterThan(ligne.x1);
        expect(p.cx).toBeLessThan(ligne.x2);
        // Le fil d'un départ monte depuis ce point.
        const monte = d.traits.some((t) => t.x1 === t.x2 && Math.abs(t.x1 - p.cx) < 0.01 && Math.abs(Math.max(t.y1, t.y2) - p.cy) < 0.01);
        expect(monte).toBe(true);
      }
      // Le premier départ est décalé à droite du fil qui arrive (pas dans son prolongement).
      const arrivee = d.traits.find(
        (t) => t.x1 === t.x2 && Math.max(t.y1, t.y2) > c.boite.y + c.boite.h && Math.min(t.y1, t.y2) <= ligne.y1,
      )!;
      expect(Math.min(...disj.map((s) => s.boite.x))).toBeGreaterThan(arrivee.x1 + 1);
    }
  });
});
