// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Détail des remarques d'une règle RGIE sur un fichier Trikker ou UniPos (comme une installation nouvelle) : chemin depuis la racine et
// éléments qui suivent (pour comprendre une remarque).
//   node outils/rgie-detail.mjs ../exemples/client.trik prise-terre [profondeur]

import { readFile } from 'node:fs/promises';
import { createServer } from 'vite';
import { Window } from 'happy-dom';
globalThis.DOMParser ??= new Window().DOMParser;
const s = await createServer({ root: process.cwd(), logLevel: 'error', server: { middlewareMode: true } });
const { importerTrik } = await s.ssrLoadModule('/src/import/trik.ts');
const { lireTexte } = await s.ssrLoadModule('/src/modele/fichier.ts');
const { verifier } = await s.ssrLoadModule('/src/verification/regles.ts');
const f = process.argv[2],
  regle = process.argv[3],
  prof = Number(process.argv[4] ?? 3);
const texte = await readFile(f, 'utf8');
const doc = f.toLowerCase().endsWith('.trik') ? importerTrik(texte).document : lireTexte(texte).document;
const parent = new Map();
const idx = new Map();
const tour = (n) => {
  idx.set(n.id, n);
  for (const e of n.enfants) {
    parent.set(e.id, n);
    tour(e);
  }
};
tour(doc.schema);
const court = (n) => {
  const p = n.proprietes;
  const k = ['calibre', 'sensibilite', 'typeDiff', 'section', 'type', 'terre', 'nombre', 'poles', 'repere', 'lettre']
    .filter((x) => p[x] !== undefined)
    .map((x) => `${x}=${p[x]}`)
    .join(' ');
  return `${n.type}(${k})`;
};
const arbre = (n, d, pre = '') => {
  if (d < 0) return;
  console.log(pre + court(n) + (n.enfants.length && d === 0 ? ` …${n.enfants.length}` : ''));
  for (const e of n.enfants) arbre(e, d - 1, pre + '  ');
};
for (const r of verifier(doc.schema, 'nouvelle').filter((r) => r.regle === regle)) {
  console.log('\n=== ' + r.message);
  const n = idx.get(r.noeuds[0]);
  const chemin = [];
  let x = n;
  while (x) {
    chemin.unshift(court(x));
    x = parent.get(x.id);
  }
  console.log('chemin: ' + chemin.join(' > '));
  if (r.noeuds[1]) console.log('2e: ' + court(idx.get(r.noeuds[1])));
  arbre(n, prof);
}
await s.close();
