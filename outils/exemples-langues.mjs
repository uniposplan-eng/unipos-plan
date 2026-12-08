// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Dossiers d'exemple des guides en néerlandais et en allemand (demande du 8/11/2026 : « plus
// professionnel »). Chaque exemple français de src/guides/exemples est recopié dans
// src/guides/exemples/nl et de, avec ses textes (noms de circuits, de pièces, de modules…)
// traduits : d'abord par les traductions du logiciel, sinon par src/guides/exemples/traductions.json
// (textes propres aux exemples : { "français": ["néerlandais", "allemand"] }).
//   node outils/exemples-langues.mjs              → écrit les copies traduites
//   node outils/exemples-langues.mjs --manquants  → textes des exemples encore sans traduction
// À relancer après chaque changement d'un exemple français (et avant npm run images-guide).
import fs from 'node:fs';
import path from 'node:path';
import { empreinteTexte, racine } from './textes-commun.mjs';
import { reductionTraduction } from './largeur-texte.mjs';

const dossier = path.join(racine, 'src/guides/exemples');
const fichierPropres = path.join(dossier, 'traductions.json');
const propres = fs.existsSync(fichierPropres) ? JSON.parse(fs.readFileSync(fichierPropres, 'utf8')) : {};
const dicos = Object.fromEntries(
  ['nl', 'de'].map((l) => [l, JSON.parse(fs.readFileSync(path.join(racine, 'src/langues', `${l}.json`), 'utf8'))]),
);
/** Champs dont la valeur est un texte écrit (pas un identifiant ni une valeur de liste). */
const TEXTES = new Set([
  'nom',
  'texte',
  'nomCircuit',
  'commande',
  'sorties',
  'titre',
  'pays',
  'qualite',
  'priseTerre',
  'rue',
  'commune',
  'inscription',
  'description',
  'nomCoffret',
]);

const manquants = new Map();
function traduire(fr, l, fichier) {
  const i = l === 'nl' ? 0 : 1;
  if (propres[fr]?.[i] !== undefined) return propres[fr][i] === '=' ? fr : propres[fr][i];
  const tr = dicos[l][empreinteTexte(fr)];
  if (tr !== undefined) return tr;
  if (/[A-Za-zÀ-ÿ]{2}/.test(fr)) manquants.set(fr, fichier);
  return fr;
}
function parcourir(v, l, fichier, cle = '') {
  if (typeof v === 'string') return TEXTES.has(cle) ? traduire(v, l, fichier) : v;
  if (Array.isArray(v)) return v.map((x) => parcourir(x, l, fichier, cle));
  if (v && typeof v === 'object') {
    const r = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, parcourir(x, l, fichier, k)]));
    // Texte du plan (nom de pièce…) : pas plus large que le français, qui tient entre les murs.
    if (v.type === 'texte' && typeof v.texte === 'string' && v.position) {
      const reduction = reductionTraduction(v.texte, r.texte);
      if (reduction < 1) r.reduction = reduction;
    }
    return r;
  }
  return v;
}

for (const f of fs.readdirSync(dossier).filter((f) => f.endsWith('.unipos'))) {
  const doc = JSON.parse(fs.readFileSync(path.join(dossier, f), 'utf8'));
  for (const l of ['nl', 'de']) {
    const tr = parcourir(doc, l, f);
    if (!process.argv.includes('--manquants')) {
      fs.mkdirSync(path.join(dossier, l), { recursive: true });
      fs.writeFileSync(path.join(dossier, l, f), JSON.stringify(tr, null, 2) + '\n');
    }
  }
}
if (process.argv.includes('--manquants')) for (const [fr, f] of manquants) console.log(`${fr.replace(/\n/g, '\\n')}\t(${f})`);
console.log(`${manquants.size} textes des exemples sans traduction`);
