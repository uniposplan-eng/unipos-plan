// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Essai de « Poser une question au RGIE » comme dans le programme installé : le programme fabriqué (vite build)
// est servi avec la même règle de sécurité (CSP) que tauri.conf.json, et toute demande hors du programme est
// bloquée et comptée (l'IA doit être locale). Les sept questions de l'auteur, NL et DE, hors sujet, sujet à
// choisir, citation touchée, numéro tapé, fenêtre étroite ; temps et mémoire.
//   node outils/essai-rgie-ia.mjs [--grand] [--sans-fabrication]
// --images dossier : garde trois captures (réponse, sujets à choisir, fenêtre étroite) pour les regarder.
// --grand : avec le grand modèle (../sources/ia/dist/ia-grand), sinon le petit.

import { execSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { build } from 'vite';
import { racine } from './commun.mjs';

const GRAND = process.argv.includes('--grand');
const DIST = path.join(racine, 'dist-essai-ia');
const DOSSIER_GRAND = path.join(racine, '..', 'sources', 'ia', 'dist', 'ia-grand');
if (!process.argv.includes('--sans-fabrication') || !fs.existsSync(DIST)) {
  await build({
    root: racine,
    logLevel: 'warn',
    mode: GRAND ? 'essai-ia-grande' : 'production',
    build: { outDir: DIST, emptyOutDir: true },
  });
}
// Comme Tauri : les scripts écrits dans la page sont permis par leur empreinte, ajoutée à script-src.
const empreintes = [
  ...fs.readFileSync(path.join(DIST, 'index.html'), 'utf8').matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g),
].map((m) => `'sha256-${crypto.createHash('sha256').update(m[1]).digest('base64')}'`);
const csp = JSON.parse(fs.readFileSync(path.join(racine, 'src-tauri', 'tauri.conf.json'), 'utf8')).app.security.csp.replace(
  "script-src 'self'",
  `script-src 'self' ${empreintes.join(' ')}`,
);
const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.pdf': 'application/pdf',
};
const serveur = http.createServer((req, res) => {
  const chemin = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let f = GRAND && chemin.startsWith('/ia-grand/') ? path.join(DOSSIER_GRAND, path.basename(chemin)) : path.join(DIST, chemin);
  if (!(f.startsWith(DIST) || f.startsWith(DOSSIER_GRAND)) || !fs.existsSync(f) || fs.statSync(f).isDirectory())
    f = path.join(DIST, 'index.html');
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] ?? 'application/octet-stream', 'Content-Security-Policy': csp });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => serveur.listen(0, '127.0.0.1', r));
const adresse = `http://127.0.0.1:${serveur.address().port}`;

const nav = await (await import('./navigateur-essai.mjs')).lancerNavigateur();
const page = await nav.newPage({ viewport: { width: 1366, height: 800 } });
const dehors = [];
const erreurs = [];
await page.route('**/*', (r) =>
  r.request().url().startsWith(adresse) || r.request().url().startsWith('data:') || r.request().url().startsWith('blob:')
    ? r.continue()
    : (dehors.push(r.request().url()), r.abort()),
);
page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && erreurs.push(m.text().slice(0, 200)));
await page.addInitScript(() =>
  document.addEventListener('securitypolicyviolation', (e) => console.error(`CSP refusée : ${e.violatedDirective} ${e.blockedURI}`)),
);

let bons = 0;
let rates = 0;
const verifier = (nom, ok, detail = '') => {
  ok ? bons++ : rates++;
  console.log(`${ok ? 'bon  ' : 'RATÉ '}  ${nom}${detail ? ` (${detail})` : ''}`);
};

await page.goto(adresse);
await page.waitForSelector('nav[aria-label] button', { timeout: 30000 });
// Fenêtre « Reprendre le travail » éventuelle : non.
await page
  .locator('.fenetre button')
  .first()
  .click({ timeout: 2000 })
  .catch(() => {});
await page.keyboard.press('Control+7');
const champ = page.locator('.rgie-question input');
await page.waitForFunction(
  () =>
    !document.querySelector('.rgie-question button[type=submit]')?.hasAttribute('disabled') ||
    document.querySelector('.rgie-question input')?.value === '',
  null,
  { timeout: 60000 },
);

async function demander(q) {
  await champ.fill(q);
  const t0 = Date.now();
  await page.locator('.rgie-question button[type=submit]').click();
  await page.waitForFunction(() => !document.querySelector('.rgie-ia-attente'), null, { timeout: 120000 });
  await page.waitForSelector('.rgie-reponses, .rgie-volet .message-erreur', { timeout: 120000 });
  return page.evaluate(
    (ms) => ({
      ms,
      phrases: [...document.querySelectorAll('.rgie-reponse-phrase')].map((x) => x.textContent),
      citations: [...document.querySelectorAll('.rgie-citation strong')].map((x) => x.textContent),
      sujets: [...document.querySelectorAll('.rgie-sujet')].map((x) => x.textContent),
      articles: [...document.querySelectorAll('.rgie-trouve:not(.rgie-citation):not(.rgie-sujet) strong')].map((x) => x.textContent),
      message: document.querySelector('.rgie-reponses > p[role=status]')?.textContent ?? '',
    }),
    Date.now() - t0,
  );
}
/** Mémoire de tous les processus du navigateur d'essai, en Mo. */
const memoire = () => {
  if (process.platform !== 'win32') {
    const l = execSync('ps -eo rss=,comm=', { encoding: 'utf8' })
      .split('\n')
      .filter((x) => /chrom|headless_shell|msedge/i.test(x));
    return Math.round(l.reduce((a, x) => a + (parseInt(x, 10) || 0), 0) / 1024);
  }
  const r = execSync('tasklist /FO CSV /NH', { encoding: 'utf8' })
    .split('\n')
    .filter((x) => /^"(chrome|chrome-headless-shell|headless_shell|msedge)\.exe/i.test(x));
  return Math.round(r.reduce((a, x) => a + Number(x.split('","')[4]?.replace(/[^\d]/g, '') ?? 0), 0) / 1024);
};
const choisirTexte = async (l) => {
  await page.locator('.rgie-langue select').selectOption(l);
  await page.waitForFunction(
    () => !document.querySelector('.rgie-chargement') && document.querySelector('.rgie-lecture canvas, .rgie-lecture .message-erreur'),
    null,
    { timeout: 60000 },
  );
  if (await page.locator('.rgie-lecture .message-erreur').count()) throw new Error(`RGIE ${l} pas ouvert : ${erreurs.join(' | ')}`);
};

// [langue du texte, question, mots attendus dans la phrase ; le petit modèle peut proposer le sujet au lieu de répondre]
const QUESTIONS = [
  ['fr', 'Pour une installation d’une nouvelle terre avec des piquets de terre, quelle est la section à utiliser?', /16 mm².*25 mm²/],
  ['fr', 'Pour un circuit de disjoncteur 16 ou 20 ampères, combien de poids de prise maximum je peux mettre?', /8 prises/],
  ['fr', 'Et combien de poids je peux mettre maximum pour un circuit mixte, prise et éclairage?', /8 points/],
  [
    'fr',
    'Quelle est la tolérance de défaut d’isolement sur un circuit ou pour une habitation datant d’après ou d’avant 1981?',
    /500 000 ohms/,
  ],
  ['fr', 'Quelle est la résistance de la dispersion de la Terre pour qu’elle passe au niveau réception?', /100 ohms/],
  ['fr', 'Quelle est la section que l’on doit mettre pour un disjoncteur 32 ampères?', /32 A.*6 mm²/],
  ['fr', 'Quel est le volume d’un appareil électrique doit être par rapport à une douche?', /1,20 m/],
  ['nl', 'Laadpaal voor elektrische wagen: is een aparte kring nodig?', /eigen stroombaan/],
  ['de', 'Badezimmer: welche Bereiche um die Dusche?', /Volumen 1 bis 1,20 m/],
];
const images = process.argv.includes('--images') ? process.argv[process.argv.indexOf('--images') + 1] : null;
const capture = async (nom) => images && (await page.screenshot({ path: path.join(images, `${nom}.png`) }));
const depart = memoire();
for (const [n, [l, q, attendu]] of QUESTIONS.entries()) {
  if (n === 0 || l !== QUESTIONS[n - 1][0]) await choisirTexte(l);
  let r = await demander(q);
  const ms = r.ms;
  let comment = 'réponse directe';
  if (!r.phrases.length) {
    // Sujets proposés : le bon est dedans, une touche donne la réponse.
    comment = 'sujet proposé';
    for (let i = 0; i < r.sujets.length && !attendu.test(r.phrases.join(' ')); i++) {
      if (i) await demander(q);
      await page.locator('.rgie-sujet').nth(i).click();
      r = {
        ...r,
        phrases: await page.locator('.rgie-reponse-phrase').allTextContents(),
        citations: await page.locator('.rgie-citation strong').allTextContents(),
      };
    }
  }
  verifier(
    `${l} : « ${q.slice(0, 60)}… »`,
    attendu.test(r.phrases.join(' ')) && r.citations.length > 0,
    `${ms} ms, ${comment} ; ${r.citations.join(', ')}`,
  );
  console.log(`       ${r.phrases.join(' ')}`);
  if (n === 0) console.log(`       mémoire du navigateur : ${depart} Mo avant, ${memoire()} Mo après la première question`);
}
console.log(`       mémoire à la fin : ${memoire()} Mo`);
await choisirTexte('fr');
await demander('section du câble de la sonnette et du transformateur');
await capture('choix');
// Hors sujet et prix : jamais de phrase sûre.
for (const [q, message] of [
  ['combien coûte un tableau électrique', /ni prix ni marque/],
  ['quelle température pour cuire un poulet', /Pas de réponse toute prête/],
]) {
  const r = await demander(q);
  verifier(`« ${q} » : pas de réponse inventée`, !r.phrases.length && message.test(r.message), r.message.slice(0, 60));
}
// Toucher le texte officiel : la lecture va à sa page.
const { citations } = await demander('combien de prises sur un circuit');
await page.locator('.rgie-citation').first().click();
await page.waitForTimeout(1500);
const ou = await page.locator('.rgie-ou').textContent();
verifier(
  'toucher le texte officiel ouvre son article',
  citations[0]?.includes('5.3.5.2') && ou.startsWith('5.3.5'),
  `${citations[0]} → ${ou.slice(0, 40)}`,
);
// Rien ne déborde, fenêtre large ou étroite (les boutons en longueur aussi).
for (const [w, h] of [
  [1366, 800],
  [900, 600],
  [1920, 1080],
  [412, 900],
]) {
  await page.setViewportSize({ width: w, height: h });
  await page.waitForTimeout(300);
  await capture(`reponse-${w}`);
  const trop = await page.evaluate(() =>
    [...document.querySelectorAll('.rgie-reponses, .rgie-reponses *')]
      .filter((x) => x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).display !== 'inline' && x.clientWidth > 0)
      .map((x) => x.className || x.tagName),
  );
  verifier(`rien ne déborde à ${w} sur ${h}`, trop.length === 0, trop.slice(0, 4).join(', '));
}
// Numéro tapé : droit à l'article, sans l'IA.
await choisirTexte('fr');
await champ.fill('4.2.3.3');
await page.locator('.rgie-question button[type=submit]').click();
await page.waitForTimeout(1500);
verifier('« 4.2.3.3 » tapé va à l’article 4.2.3.3', (await page.locator('.rgie-ou').textContent()).startsWith('4.2.3'));
// « Revenir au sommaire ».
await demander('Hauteur des prises dans une cuisine');
await page.locator('.rgie-reponses .lien').click();
verifier(
  '« Revenir au sommaire » remet le sommaire',
  (await page.locator('.rgie-sommaire').count()) === 1 && (await champ.inputValue()) === '',
);

verifier('rien demandé hors du programme', dehors.length === 0, dehors.slice(0, 3).join(' | '));
verifier('aucune erreur ni règle de sécurité refusée', erreurs.length === 0, erreurs.slice(0, 3).join(' | '));
console.log(`${bons} bons, ${rates} ratés`);
await nav.close();
serveur.close();
fs.rmSync(DIST, { recursive: true, force: true });
process.exit(rates ? 1 : 0);
