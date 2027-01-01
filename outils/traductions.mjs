// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Traductions néerlandaises et allemandes (src/langues/nl.json et de.json), rangées par empreinte
// du texte français (voir src/langues/index.ts).
//
//   node outils/traductions.mjs                  → bilan : textes, traduits, manquants, en trop
//   node outils/traductions.mjs --manquants 200  → les 200 premiers textes sans traduction
//                                                   (empreinte, tabulation, texte français)
//   node outils/traductions.mjs --ajouter f.tsv  → ajoute les traductions d'un fichier : une ligne
//                                                   par texte, « empreinte<TAB>néerlandais<TAB>allemand »
//                                                   (« = » : même texte qu'en français)
//   node outils/traductions.mjs --nettoyer       → retire les traductions de textes disparus du code
//   node outils/traductions.mjs --tableau f.tsv  → écrit un tableau français / néerlandais / allemand
//                                                   (pour une relecture par un traducteur)
//   node outils/traductions.mjs --texte nl       → écrit les textes d'une langue, un par ligne (relecture)
import fs from 'node:fs';
import path from 'node:path';
import { empreinteTexte, racine, textesATraduire } from './textes-commun.mjs';

const LANGUES = ['nl', 'de'];
const fichierLangue = (l) => path.join(racine, 'src/langues', `${l}.json`);
const lire = (l) => JSON.parse(fs.readFileSync(fichierLangue(l), 'utf8'));
const ecrire = (l, d) =>
  fs.writeFileSync(
    fichierLangue(l),
    JSON.stringify(Object.fromEntries(Object.entries(d).sort(([a], [b]) => a.localeCompare(b))), null, 1) + '\n',
  );

/** Valeurs {nom} d'un texte (doivent être les mêmes dans la traduction). */
export const valeursDe = (s) =>
  [...s.matchAll(/\{(\w+)\}/g)]
    .map((m) => m[1])
    .sort()
    .join(',');

/** Bilan complet, aussi utilisé par le test des traductions. */
export function bilan() {
  const textes = textesATraduire();
  const parEmpreinte = new Map();
  const collisions = [];
  for (const fr of textes.keys()) {
    const e = empreinteTexte(fr);
    if (parEmpreinte.has(e) && parEmpreinte.get(e) !== fr) collisions.push([parEmpreinte.get(e), fr]);
    parEmpreinte.set(e, fr);
  }
  const res = { textes, parEmpreinte, collisions, langues: {} };
  for (const l of LANGUES) {
    const d = lire(l);
    const manquants = [...parEmpreinte.keys()].filter((e) => !(e in d));
    const enTrop = Object.keys(d).filter((e) => !parEmpreinte.has(e));
    const valeurs = [...parEmpreinte]
      .filter(([e, fr]) => e in d && valeursDe(fr) !== valeursDe(d[e]))
      .map(([e, fr]) => `${e} « ${fr} » → « ${d[e]} »`);
    res.langues[l] = { d, manquants, enTrop, valeurs };
  }
  return res;
}

const args = process.argv.slice(2);
if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}` || process.argv[1].endsWith('traductions.mjs')) {
  const b = bilan();
  const option = args[0];
  if (option === '--manquants') {
    const n = Number(args[1] ?? 200);
    const manquants = [...new Set(LANGUES.flatMap((l) => b.langues[l].manquants))];
    for (const e of manquants.slice(0, n)) console.log(`${e}\t${b.parEmpreinte.get(e).replace(/\n/g, '\\n')}`);
    console.log(`(${Math.min(n, manquants.length)} sur ${manquants.length})`);
  } else if (option === '--ajouter') {
    const lignes = fs
      .readFileSync(args[1], 'utf8')
      .split(/\r?\n/)
      .filter((x) => x.trim());
    const dicos = Object.fromEntries(LANGUES.map((l) => [l, b.langues[l].d]));
    const problemes = [];
    for (const ligne of lignes) {
      // Séparateur : tabulation ou « || » ; un « ␣ » au bout garde une espace finale.
      const [e, ...tr] = ligne.split(/\t| \|\| /).map((x) => x.trim().replace(/␣/g, ' '));
      const fr = b.parEmpreinte.get(e);
      if (!fr) {
        problemes.push(`empreinte inconnue : ${ligne.slice(0, 80)}`);
        continue;
      }
      LANGUES.forEach((l, i) => {
        let v = (tr[i] ?? '').replace(/\\n/g, '\n');
        if (!v) return problemes.push(`${l} vide : ${e} ${fr.slice(0, 60)}`);
        if (v === '=') v = fr;
        if (valeursDe(v) !== valeursDe(fr)) return problemes.push(`${l} : valeurs différentes : ${e} « ${fr} » → « ${v} »`);
        dicos[l][e] = v;
      });
    }
    for (const l of LANGUES) ecrire(l, dicos[l]);
    console.log(
      `${lignes.length} lignes lues${problemes.length ? `, ${problemes.length} problèmes :\n` + problemes.join('\n') : ', aucun problème'}`,
    );
  } else if (option === '--nettoyer') {
    for (const l of LANGUES) {
      const d = b.langues[l].d;
      for (const e of b.langues[l].enTrop) delete d[e];
      ecrire(l, d);
      console.log(`${l} : ${b.langues[l].enTrop.length} retirées`);
    }
  } else if (option === '--tableau') {
    // Tableau CSV pour Excel ou LibreOffice (séparateur « ; », marque UTF-8 pour les accents).
    const champ = (x) => `"${String(x).replace(/\n/g, '\\n').replace(/"/g, '""')}"`;
    const lignes = [['Empreinte', 'Français', 'Nederlands', 'Deutsch', 'Où (fichier du code)'].map(champ).join(';')];
    for (const [e, fr] of b.parEmpreinte)
      lignes.push([e, fr, b.langues.nl.d[e] ?? '', b.langues.de.d[e] ?? '', b.textes.get(fr)].map(champ).join(';'));
    fs.writeFileSync(args[1], '\ufeff' + lignes.join('\r\n') + '\r\n');
    console.log(`${lignes.length - 1} lignes écrites dans ${args[1]}`);
  } else if (option === '--texte') {
    const d = b.langues[args[1]].d;
    for (const e of b.parEmpreinte.keys()) if (d[e]) console.log(`${e}\t${d[e].replace(/\n/g, '\\n')}`);
  } else {
    console.log(
      `${b.textes.size} textes français à traduire${b.collisions.length ? ` ; ${b.collisions.length} empreintes en double !` : ''}`,
    );
    for (const l of LANGUES) {
      const x = b.langues[l];
      console.log(
        `${l} : ${b.textes.size - x.manquants.length} traduits, ${x.manquants.length} manquants, ${x.enTrop.length} en trop, ${x.valeurs.length} avec des valeurs {…} différentes`,
      );
    }
    const car = [...b.textes.keys()].reduce((s, x) => s + x.length, 0);
    console.log(`${car} caractères en français`);
  }
}
