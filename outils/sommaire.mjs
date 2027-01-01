// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Lit un fichier Markdown (.md) par morceaux, pour ne pas l'ouvrir en entier.
//
//   npm run sommaire -- RECAP_FINAL.md            → liste des titres, avec leur ligne
//   npm run sommaire -- RECAP_FINAL.md 12         → seulement la partie « 12. … » (et ses sous-parties)
//   npm run sommaire -- recherche/Dossier_5_format_trik.md "plan"  → la première partie dont le titre contient « plan »
//
// Les chemins se donnent depuis le dossier du projet (ou depuis le dossier courant).

import { readFileSync } from 'node:fs';
import { afficherLignes, arreter, lireArguments, normaliser, trouverFichier } from './commun.mjs';

const { options, libres } = lireArguments();
if (!libres[0]) arreter('Exemple : npm run sommaire -- RECAP_FINAL.md 12');
const lignes = readFileSync(trouverFichier(libres[0]), 'utf8').split(/\r?\n/);

// Titres Markdown, en ignorant les blocs de code.
const titres = [];
let dansCode = false;
lignes.forEach((l, i) => {
  if (l.startsWith('```')) dansCode = !dansCode;
  const m = !dansCode && /^(#{1,6})\s+(.*)$/.exec(l);
  if (m) titres.push({ ligne: i, niveau: m[1].length, texte: m[2].trim() });
});

const voulu = libres[1];
if (!voulu) {
  console.log(`${libres[0]} : ${lignes.length} lignes, ${titres.length} titres`);
  afficherLignes(
    titres.map((t) => `${String(t.ligne + 1).padStart(5)}  ${'  '.repeat(t.niveau - 1)}${t.texte}`),
    Number(options.max ?? 100),
    '--max',
  );
} else {
  // Un numéro (« 12 », « 6.2 ») désigne le titre qui commence par ce numéro ; sinon on cherche le texte.
  const cherche = normaliser(voulu);
  const numero = /^\d+(\.\d+)*$/.test(voulu);
  const debut = titres.find((t) =>
    numero ? new RegExp(`^${voulu.replace(/\./g, '\\.')}(\\.|\\s|$)`).test(t.texte) : normaliser(t.texte).includes(cherche),
  );
  if (!debut) arreter(`Aucun titre ne correspond à « ${voulu} ». Liste des titres : npm run sommaire -- ${libres[0]}`);
  const suivant = titres.find((t) => t.ligne > debut.ligne && t.niveau <= debut.niveau);
  const fin = suivant?.ligne ?? lignes.length;
  console.log(`${libres[0]}, lignes ${debut.ligne + 1} à ${fin} :`);
  afficherLignes(lignes.slice(debut.ligne, fin), Number(options.max ?? 200), '--max');
}
