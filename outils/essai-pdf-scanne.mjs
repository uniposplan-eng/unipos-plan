// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Plans scannés comme fond de plan (29/12/2026 : ils s'ouvraient blancs) : la page fabriquée (dist/), avec les mêmes
// interdictions que le programme Windows (csp de tauri.conf.json), doit montrer l'image d'un PDF en fax, JBIG2, JPEG 2000.
//   npx vite build && node outils/essai-pdf-scanne.mjs [autres.pdf…]
// Un PDF au format fax est fabriqué ici ; pour chaque autre PDF donné, on dit la part de points foncés avec et sans les décodeurs.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { preview } from 'vite';
import { racine } from './commun.mjs';
import { lancerNavigateur } from './navigateur-essai.mjs';
import { partFoncee, pdfFax } from './pdf-fax.mjs';

const { csp } = JSON.parse(fs.readFileSync(path.join(racine, 'src-tauri', 'tauri.conf.json'), 'utf8')).app.security;
const fax = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'unipos-fax-')), 'fax.pdf');
fs.writeFileSync(fax, pdfFax());
const serveur = await preview({
  root: racine,
  logLevel: 'error',
  preview: { port: 4188 + Math.floor(Math.random() * 200), headers: { 'Content-Security-Policy': csp } },
});
const nav = await lancerNavigateur();
let echecs = 0;
const verifier = (nom, ok, detail = '') => {
  console.log(`  ${ok ? 'OK    ' : 'ÉCHEC '} ${nom}${detail ? ` (${detail})` : ''}`);
  if (!ok) echecs++;
};

/** Ouvre le PDF comme fond de plan ; `sansDecodeurs` : comme avant la correction. */
async function ouvrir(fichier, sansDecodeurs = false) {
  const page = await nav.newPage({ viewport: { width: 1500, height: 950 } });
  await page.addInitScript(() => delete window.showOpenFilePicker);
  if (sansDecodeurs) await page.route('**/pdfjs/**', (r) => r.abort());
  await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  await page.keyboard.press('Control+3');
  await page.locator('nav.proprietes-rail button').first().click();
  const champ = page.locator('input[type=file][accept*="dxf"]');
  await champ.waitFor({ state: 'attached', timeout: 10_000 });
  await champ.setInputFiles(fichier);
  const premiere = page.locator('.import-page').first();
  const image = page.locator('.import-zone image');
  await premiere.or(image).first().waitFor({ timeout: 30_000 });
  // Un PDF d’une seule page passe tout seul au recadrage.
  if (await premiere.count()) await Promise.race([premiere.click().catch(() => {}), image.waitFor({ timeout: 40_000 })]);
  await image.waitFor({ timeout: 40_000 });
  const fonce = await image.evaluate(partFoncee);
  const message = await page.locator('.fenetre-import [role=alert]').count();
  await page.close();
  return { fonce, message };
}

const pc = (x) => `${(x * 100).toFixed(1)} % de points foncés`;
const [bon, sans] = await Promise.all([ouvrir(fax), ouvrir(fax, true)]);
verifier('page de fax : la bande noire est là, sans message', Math.abs(bon.fonce - 0.5) < 0.02 && !bon.message, pc(bon.fonce));
verifier('décodeurs absents : page blanche, mais le programme le dit', sans.fonce < 0.01 && sans.message === 1, pc(sans.fonce));
for (const f of process.argv.slice(2)) {
  const [r, avant] = await Promise.all([ouvrir(path.resolve(f)), ouvrir(path.resolve(f), true)]);
  verifier(
    path.basename(f),
    !r.message,
    `${pc(r.fonce)} ; sans décodeurs : ${avant.message ? pc(avant.fonce) : 'pareil, page non scannée'}`,
  );
}
await nav.close();
await serveur.close();
console.log(echecs ? `${echecs} problème(s)` : 'Tout est bon.');
process.exit(echecs ? 1 : 0);
