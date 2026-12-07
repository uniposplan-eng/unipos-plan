// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Montre la structure d'un fichier XML (fichiers Trikker .trik) sans l'afficher en entier :
// l'arbre des éléments avec leur nombre, et quelques exemples de valeurs.
//
//   npm run structure -- exemples/client.trik                     → arbre des éléments
//   npm run structure -- exemples/client.trik --chemin Plan       → seulement sous les éléments nommés « Plan »
//   npm run structure -- exemples/client.trik --chemin Plan --exemples 2 → en plus, le XML des 2 premiers
//
// Options : --profondeur N (niveaux affichés, défaut 6), --max N (lignes affichées).
// Attention : les fichiers du dossier exemples\ contiennent des données de clients (ne rien publier).

import { readFileSync } from 'node:fs';
import { afficherLignes, arreter, lireArguments, trouverFichier } from './commun.mjs';

const { options, libres } = lireArguments();
if (!libres[0]) arreter('Exemple : npm run structure -- exemples/client.trik --chemin Plan');
const texte = readFileSync(trouverFichier(libres[0]), 'utf8');
const chemin = options.chemin ? String(options.chemin) : null;
const profondeurMax = Number(options.profondeur ?? 6);

// Lecture simple des balises : suffit pour décrire la structure (pas pour importer).
const BALISE = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<(\/?)([\w:.-]+)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g;
const noeuds = new Map(); // chemin complet → { nombre, attributs, valeurs }
const pile = [];
let debutTexte = 0;
const exemples = [];
let ouvertExemple = null;

for (const m of texte.matchAll(BALISE)) {
  const [, fermante, nom, attributs = '', autoFermante] = m;
  if (!nom) continue;
  if (fermante) {
    const parent = pile.at(-1);
    const valeur = texte.slice(debutTexte, m.index).trim();
    if (parent && parent.nom === nom && valeur && !valeur.includes('<')) {
      const n = noeuds.get(parent.cle);
      if (n.valeurs.size < 3) n.valeurs.add(valeur.slice(0, 40));
    }
    pile.pop();
    if (ouvertExemple && ouvertExemple.profondeur === pile.length) {
      exemples.push(texte.slice(ouvertExemple.debut, m.index + m[0].length));
      ouvertExemple = null;
    }
    debutTexte = m.index + m[0].length;
    continue;
  }
  const cle = [...pile.map((p) => p.nom), nom].join('/');
  if (!noeuds.has(cle)) noeuds.set(cle, { nombre: 0, attributs: new Set(), valeurs: new Set() });
  const n = noeuds.get(cle);
  n.nombre++;
  for (const a of attributs.matchAll(/([\w:.-]+)\s*=/g)) if (!a[1].startsWith('xmlns')) n.attributs.add(a[1]);
  const veutExemple = chemin && nom === chemin && !ouvertExemple && exemples.length < Number(options.exemples ?? 0);
  if (autoFermante) {
    if (veutExemple) exemples.push(m[0]);
  } else {
    if (veutExemple) ouvertExemple = { debut: m.index, profondeur: pile.length };
    pile.push({ nom, cle });
  }
  debutTexte = m.index + m[0].length;
}

// Arbre : chaque élément suivi de ses enfants, dans l'ordre où ils apparaissent.
const enfants = new Map();
for (const cle of noeuds.keys()) {
  const parent = cle.includes('/') ? cle.slice(0, cle.lastIndexOf('/')) : '';
  if (!enfants.has(parent)) enfants.set(parent, []);
  enfants.get(parent).push(cle);
}
const lignes = [];
function decrire(cle, niveau) {
  if (niveau >= profondeurMax) return;
  const n = noeuds.get(cle);
  const details = [
    n.attributs.size ? `attributs : ${[...n.attributs].join(', ')}` : '',
    n.valeurs.size ? `ex. ${[...n.valeurs].join(' | ')}` : '',
  ]
    .filter(Boolean)
    .join(' ; ');
  const nom = niveau === 0 && chemin ? cle : cle.split('/').at(-1);
  lignes.push(`${'  '.repeat(niveau)}${nom} ×${n.nombre}${details ? `  (${details})` : ''}`);
  for (const enfant of enfants.get(cle) ?? []) decrire(enfant, niveau + 1);
}
const departs = chemin ? [...noeuds.keys()].filter((cle) => cle.split('/').at(-1) === chemin) : (enfants.get('') ?? []);
for (const cle of departs) decrire(cle, 0);
console.log(`${libres[0]} : ${noeuds.size} sortes d'éléments${chemin ? `, vue depuis « ${chemin} » (${departs.length} endroit(s))` : ''}`);
afficherLignes(lignes, Number(options.max ?? 150), '--chemin, --profondeur ou --max');
for (const [i, e] of exemples.entries()) {
  console.log(`\nExemple ${i + 1} de « ${chemin} » :`);
  afficherLignes(e.split(/\r?\n/), 40, 'exemple tronqué');
}
