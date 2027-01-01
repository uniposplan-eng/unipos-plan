// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Noms des pièces des exemples traduits (demande du 11/11/2026 : « Waschküche » sur le coffret,
// « Treppenabsatz » à travers les murs) : jamais plus larges que le nom français, qui tient en place.

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error outil en JavaScript, sans types
import { largeurTexte } from '../outils/largeur-texte.mjs';
import { elementsVersSvg } from '../src/plan/rendu';
import type { ElementPlan } from '../src/modele/plan';

const dossier = path.join(__dirname, '../src/guides/exemples');
type Texte = { id: string; type: 'texte'; texte: string; reduction?: number };
const textes = (fichier: string): Map<string, Texte> => {
  const d = JSON.parse(fs.readFileSync(fichier, 'utf8')) as { plan?: { pages?: { elements: Texte[] }[] } };
  const pages = d.plan?.pages ?? (d as { document?: { plan?: { pages?: { elements: Texte[] }[] } } }).document?.plan?.pages ?? [];
  return new Map(pages.flatMap((p) => p.elements.filter((e) => e.type === 'texte').map((e) => [e.id, e])));
};

describe('textes du plan des exemples traduits', () => {
  const exemples = fs.readdirSync(dossier).filter((f) => f.endsWith('.unipos'));
  it.each(exemples.flatMap((f) => ['nl', 'de'].map((l) => [f, l])))('%s en %s : pas plus large que le français', (f, l) => {
    const fr = textes(path.join(dossier, f));
    const tr = textes(path.join(dossier, l, f));
    for (const [id, e] of fr) {
      const x = tr.get(id);
      if (!x) continue;
      const w = (largeurTexte(x.texte) as number) * (x.reduction ?? 1);
      expect(w, `${e.texte} -> ${x.texte}`).toBeLessThanOrEqual((largeurTexte(e.texte) as number) * 1.01);
    }
  });

  it('la réduction rapetisse les lettres du texte dessiné', () => {
    const texte = (reduction?: number): ElementPlan => ({
      id: 't',
      type: 'texte',
      position: { x: 0, y: 0 },
      texte: 'Waschküche',
      taille: 2,
      angle: 0,
      ...(reduction ? { reduction } : {}),
    });
    const taille = (svg: string) => Number(/font-size="([\d.]+)"/.exec(svg)![1]);
    expect(taille(elementsVersSvg([texte(0.79)], { k: 50 }))).toBeCloseTo(taille(elementsVersSvg([texte()], { k: 50 })) * 0.79, 1);
  });
});
