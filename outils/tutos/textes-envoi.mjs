// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Refait les descriptions de publication/videos/.envoi/textes.json (envoi sur YouTube, voir page-youtube.js) d'après
// les textes écrits par le dernier tournage. Les titres sont gardés. À lancer après chaque tournage, avant d'envoyer.
//   node outils/tutos/textes-envoi.mjs
import fs from 'node:fs';

const D = 'C:/ProjetRGIE/publication/videos';
const fichier = `${D}/.envoi/textes.json`;
const textes = JSON.parse(fs.readFileSync(fichier, 'utf8'));
let changes = 0;
for (const x of Object.values(textes)) {
  const dossier = x.l === 'fr' ? D : `${D}/${x.l}`;
  const nom = fs.readdirSync(dossier).find((f) => f.startsWith(String(x.n).padStart(2, '0') + '-') && f.endsWith('.txt'));
  if (!nom) throw new Error(`pas de texte pour ${x.l} ${x.n}`);
  // La première ligne du texte est le titre du fichier, pas la description.
  const d = fs.readFileSync(`${dossier}/${nom}`, 'utf8').replace(/\r/g, '').split('\n').slice(1).join('\n').trim();
  if (d !== x.d) changes++;
  x.d = d;
}
fs.writeFileSync(fichier, JSON.stringify(textes));
console.log(`${Object.keys(textes).length} textes, ${changes} refaits`);
