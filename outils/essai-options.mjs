// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Essai de chaque option de chaque élément du schéma avec des valeurs inattendues (vide, nombre à la
// place d'un texte, texte à la place d'un nombre, négatif, énorme, texte très long, caractères
// spéciaux) : le dessin, le texte affiché à côté et la boîte englobante ne doivent jamais planter
// ni donner un nombre faux.
//
//   node outils/essai-options.mjs

import { createServer } from 'vite';

const s = await createServer({ root: process.cwd(), logLevel: 'error', server: { middlewareMode: true } });
const { ELEMENTS, proprietesCompletes } = await s.ssrLoadModule('/src/modele/elements.ts');
const { creerNoeud } = await s.ssrLoadModule('/src/modele/document.ts');
const { dessinerNoeud } = await s.ssrLoadModule('/src/schema/disposition.ts');
const { boiteEnglobante } = await s.ssrLoadModule('/src/symboles/geometrie.ts');

const BIZARRES = ['', ' ', 0, -1, 1e6, 4.5, '4,5', 'abc', 'x'.repeat(120), '<&"\'>', true, false, null, ['a', 'b'], []];
const problemes = [];
let essais = 0;
for (const t of ELEMENTS) {
  for (const c of t.champs) {
    const valeurs = [...BIZARRES];
    if (c.type === 'choix' || c.type === 'plusieurs') valeurs.push(...c.choix.map((x) => x.valeur));
    if (c.type === 'valeur') valeurs.push(...c.suggestions);
    for (const v of valeurs) {
      essais++;
      if (process.env.TRACE) process.stderr.write(`${t.id}.${c.cle}=${JSON.stringify(v)?.slice(0, 20)}\n`);
      const n = creerNoeud(t.id, { [c.cle]: v });
      try {
        for (const arrivee of ['gauche', 'haut']) {
          const r = dessinerNoeud(n, arrivee);
          if (r) {
            const b = boiteEnglobante(r.dessin ?? r);
            if (b && ![b.x, b.y, b.l, b.h].every(Number.isFinite)) throw new Error(`boîte fausse ${JSON.stringify(b)}`);
          }
        }
        const lignes = t.etiquette?.(proprietesCompletes(t, n.proprietes)) ?? [];
        if (
          /undefined|NaN|\[object/.test(
            lignes
              .flat()
              .map((m) => m.texte)
              .join(''),
          )
        )
          throw new Error(`texte « ${JSON.stringify(lignes).slice(0, 100)} »`);
      } catch (e) {
        problemes.push({
          cle: `${t.id}.${c.cle} (${c.type})`,
          v: JSON.stringify(v)?.slice(0, 30),
          e: String(e.message).split('\n')[0].slice(0, 100),
        });
      }
    }
  }
}
console.log(`${ELEMENTS.length} éléments, ${essais} valeurs essayées.`);
const groupes = new Map();
for (const p of problemes) groupes.set(p.cle, [...(groupes.get(p.cle) ?? []), p]);
for (const [k, v] of groupes) console.log(`${k} : ${v.map((p) => p.v).join(' ')}  (${v[0].e})`);
console.log(problemes.length ? `${problemes.length} problème(s).` : 'Aucun problème.');
await s.close();
process.exitCode = problemes.length ? 1 : 0;
