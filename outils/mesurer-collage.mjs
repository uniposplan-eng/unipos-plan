// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Mesure, pour chaque symbole posé d'un dossier, l'écart entre son dessin et la face du mur le plus
// proche (mm réels) : 0 = il touche, positif = il flotte, négatif = il entre dans le mur. Lecture seule.
//
//   node outils/mesurer-collage.mjs dossier.unipos [--tout]

import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [entree, ...options] = process.argv.slice(2);
const serveur = await createServer({ root: racine, logLevel: 'error', server: { middlewareMode: true }, appType: 'custom' });
try {
  const charger = (f) => serveur.ssrLoadModule(f);
  const sp = await charger('/src/plan/symboles-plan.ts');
  const geo = await charger('/src/plan/geometrie.ts');
  const { numeroter } = await charger('/src/modele/numerotation.ts');
  const { lireTexte } = await charger('/src/modele/fichier.ts');
  const doc = lireTexte(await readFile(path.resolve(entree), 'utf8')).document;
  const liste = sp.placables(doc.schema, doc.plan.libres ?? [], numeroter(doc.schema));
  const index = new Map(liste.map((p) => [p.noeud.id, p]));
  for (const page of doc.plan.pages) {
    const f = sp.facteurSymboles(page);
    const murs = page.elements.filter((e) => e.type === 'mur');
    const parType = new Map();
    for (const s of page.symboles) {
      const p = index.get(s.noeudId);
      const d = p && sp.dessinerPose(s, p, f, '');
      if (!d) continue;
      const milieu = { x: d.coins.reduce((t, c) => t + c.x, 0) / 4, y: d.coins.reduce((t, c) => t + c.y, 0) / 4 };
      const proche = geo.murProche(milieu, murs, 700, true);
      if (!proche) continue;
      const { mur, projection } = proche;
      const n = geo.direction(projection.point, milieu);
      const recul =
        Math.min(...d.coins.map((c) => (c.x - projection.point.x) * n.x + (c.y - projection.point.y) * n.y)) - mur.epaisseur / 2;
      const cle = `${p.noeud.type}${p.mural ? '' : ' (non mural)'}`;
      if (!parType.has(cle)) parType.set(cle, []);
      parType.get(cle).push(`${Math.round(recul)}${s.orientation ? `o${s.orientation}` : ''}${s.taille ? `t${s.taille}` : ''}`);
    }
    console.log(
      `\nPage : ${murs.length} murs, épaisseurs ${[...new Set(murs.map((m) => m.epaisseur))].join(', ')}, facteur ${Math.round(f * 10) / 10}, ${murs.filter((m) => m.fleche).length} ronds`,
    );
    for (const [c, v] of parType) console.log(`  ${c} : ${v.slice(0, options.includes('--tout') ? undefined : 40).join(' ')}`);
  }
} finally {
  await serveur.close();
}
