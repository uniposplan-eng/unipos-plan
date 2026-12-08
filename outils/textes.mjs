// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Liste les textes français du code qui ne passent pas encore par la traduction (genre « libre »,
// voir outils/textes-commun.mjs). Liste de travail et contrôle.
//   node outils/textes.mjs              → nombre par fichier
//   node outils/textes.mjs --tout       → chaque texte, avec fichier:ligne
//   node outils/textes.mjs fichier.ts   → les textes d'un fichier
//   node outils/textes.mjs --genres     → nombre de textes de chaque genre
import path from 'node:path';
import { analyser, fichiersSource, racine } from './textes-commun.mjs';

const args = process.argv.slice(2);
const tout = args.includes('--tout');
const genres = args.includes('--genres');
const cibles = args.filter((a) => !a.startsWith('--'));

const compte = {};
const resultat = [];
for (const f of cibles.length ? cibles.map((c) => path.resolve(c)) : fichiersSource()) {
  const { trouves } = analyser(f);
  for (const x of trouves) compte[x.genre + (x.gabarit ? ' (gabarit)' : '')] = (compte[x.genre + (x.gabarit ? ' (gabarit)' : '')] ?? 0) + 1;
  const libres = trouves.filter((x) => x.genre === 'libre' || (x.gabarit && x.genre !== 'exclu'));
  if (libres.length) resultat.push({ f: path.relative(racine, f).split(path.sep).join('/'), libres });
}
if (genres) console.log(compte);
const total = resultat.reduce((s, r) => s + r.libres.length, 0);
if (tout || cibles.length)
  for (const r of resultat)
    for (const x of r.libres) console.log(`${r.f}:${x.ligne}\t${x.gabarit ? '[gabarit] ' : ''}${x.texte.replace(/\s+/g, ' ')}`);
else for (const r of resultat.sort((a, b) => b.libres.length - a.libres.length)) console.log(String(r.libres.length).padStart(5), r.f);
console.log(`${total} textes à traiter dans ${resultat.length} fichiers`);
