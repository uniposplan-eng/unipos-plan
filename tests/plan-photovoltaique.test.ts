// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Onduleur et panneaux photovoltaïques posés sur le plan dans leur circuit (16/12/2026) : le câble du
// coffret à l'onduleur puis celui des panneaux sont mesurés pour le métré.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { lireTexte } from '../src/modele/fichier';
import { numeroter } from '../src/modele/numerotation';
import { placables } from '../src/plan/symboles-plan';
import { metreDuDossier } from '../src/materiel/dossier';

describe('photovoltaïque sur le plan', () => {
  const d = lireTexte(fs.readFileSync('src/guides/exemples/maison-dupont.unipos', 'utf8')).document;
  const reperes = numeroter(d.schema);
  const pv = placables(d.schema, d.plan.libres, reperes).filter((p) => p.noeud.type === 'onduleur' || p.noeud.type === 'panneau-solaire');

  it('onduleur et panneaux à poser, dans leur circuit', () => {
    expect(pv.map((p) => p.noeud.type).sort()).toEqual(['onduleur', 'panneau-solaire']);
    for (const p of pv) expect(p.circuit).toBe(reperes.get(p.noeud.id)?.circuit);
    expect(pv.every((p) => p.circuit)).toBe(true);
  });

  it('posés dans l’exemple : tous les câbles du circuit ont une longueur', () => {
    const poses = new Set(d.plan.pages.flatMap((p) => p.symboles.map((s) => s.noeudId)));
    expect(pv.every((p) => poses.has(p.noeud.id))).toBe(true);
    expect(metreDuDossier(d).lignes.filter((l) => l.categorie === 'cables' && l.quantite === null)).toEqual([]);
  });
});
