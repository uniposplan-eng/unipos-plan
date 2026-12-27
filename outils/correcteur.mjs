// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Relecture automatique des traductions par LanguageTool (correcteur libre d'orthographe et de
// grammaire, service gratuit api.languagetool.org). Seuls les textes du logiciel sont envoyés
// (jamais un dossier de client).
//   node outils/correcteur.mjs nl      → remarques sur le néerlandais (fichier captures/correcteur-nl.txt)
//   node outils/correcteur.mjs de      → remarques sur l'allemand
//   node outils/correcteur.mjs nl --fichier=outils/tutos/langues/nl.json   → les textes des vidéos
import fs from 'node:fs';
import path from 'node:path';
import { racine } from './textes-commun.mjs';

const langue = process.argv[2] ?? 'nl';
const code = { nl: 'nl-BE', de: 'de-DE' }[langue];
const source = process.argv.find((a) => a.startsWith('--fichier='))?.slice(10) ?? path.join('src/langues', `${langue}.json`);
const d = JSON.parse(fs.readFileSync(path.join(racine, source), 'utf8'));
// Règles sans intérêt ici : textes courts sans majuscule, guillemets « », espaces avant « : ».
const SANS = [
  'WHITESPACE_RULE',
  'UPPERCASE_SENTENCE_START',
  'COMMA_PARENTHESIS_WHITESPACE',
  'DOUBLE_PUNCTUATION',
  'PUNCTUATION_PARAGRAPH_END',
  'TYPOGRAFISCHE_ANFUEHRUNGSZEICHEN',
  'EINHEIT_LEERZEICHEN',
  'DE_CASE',
  'EN_QUOTES',
  'UNPAIRED_BRACKETS',
];

const entrees = Object.entries(d).filter(([, v]) => /[a-zA-Zà-ÿ]{3}/.test(v));
const paquets = [];
let courant = [];
let taille = 0;
for (const e of entrees) {
  const t = e[1].replace(/\{(\w+)\}/g, 'X').replace(/\n/g, ' ');
  if (taille + t.length > 15000) {
    paquets.push(courant);
    courant = [];
    taille = 0;
  }
  courant.push([e[0], t]);
  taille += t.length + 2;
}
if (courant.length) paquets.push(courant);

const sortie = [];
const parRegle = {};
for (const [i, p] of paquets.entries()) {
  const texte = p.map(([, t]) => t).join('\n\n');
  const debuts = [];
  let pos = 0;
  for (const [, t] of p) {
    debuts.push(pos);
    pos += t.length + 2;
  }
  const corps = new URLSearchParams({ text: texte, language: code, disabledRules: SANS.join(','), level: 'default' });
  let r;
  for (let essai = 0; essai < 4; essai++) {
    r = await fetch('https://api.languagetool.org/v2/check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'unipos-plan-relecture' },
      body: corps,
    });
    if (r.ok) break;
    await new Promise((f) => setTimeout(f, 20000));
  }
  if (!r.ok) throw new Error(`LanguageTool : ${r.status} ${await r.text()}`);
  const { matches } = await r.json();
  for (const m of matches) {
    let k = debuts.findLastIndex((x) => x <= m.offset);
    const [e, t] = p[k];
    const mot = texte.slice(m.offset, m.offset + m.length);
    parRegle[m.rule.id] = (parRegle[m.rule.id] ?? 0) + 1;
    sortie.push(
      `${e}\t${m.rule.id}\t« ${mot} » → ${m.replacements
        .slice(0, 3)
        .map((x) => x.value)
        .join(' / ')}\t${t.slice(0, 160)}`,
    );
  }
  console.log(`paquet ${i + 1}/${paquets.length} : ${matches.length} remarques`);
  await new Promise((f) => setTimeout(f, 4000));
}
fs.mkdirSync(path.join(racine, 'captures'), { recursive: true });
const fichier = path.join(racine, 'captures', `correcteur-${langue}.txt`);
fs.writeFileSync(fichier, sortie.join('\n') + '\n');
console.log(parRegle);
console.log(`${sortie.length} remarques dans ${fichier}`);
