// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Arrêt brutal du programme vraiment installé sur ce PC (25/12/2026) : un nouveau dossier modifié, jamais
// enregistré, sauvegardé d'office, puis le programme tué net ; au démarrage suivant la reprise est proposée et
// rend le travail. Aussi : tué deux fois de suite, et deux fenêtres tuées ensemble (aussi avec le même fichier). La sauvegarde et la note d'essai sont effacées à la fin, celles de l'auteur restent.
//   node outils/essai-reprise-installee.mjs
import { execFileSync, execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { effacerSauvegardesEssai, listerSauvegardes } from './appareil.mjs';

const exe = path.join(process.env.LOCALAPPDATA ?? '', 'UniPos Plan', 'unipos-plan.exe');
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const ps = (code) => execFileSync('powershell', ['-NoProfile', '-Command', code], { encoding: 'utf8' }).trim();
const processus = () =>
  ps(`@(Get-CimInstance Win32_Process -Filter "Name='unipos-plan.exe'" | ForEach-Object { $_.ProcessId }) -join ','`)
    .split(',')
    .filter(Boolean);
let rates = 0;
const noter = (bon, texte) => {
  if (!bon) rates++;
  console.log(`${bon ? '  bon  ' : '  ÉCHEC'} ${texte}`);
};
if (processus().length) throw new Error('UniPos Plan est déjà ouvert sur ce PC : le fermer avant.');

let nav;
/** Démarre le programme et renvoie sa page ; `deja` : la page de la fenêtre déjà ouverte, on rend l'autre. */
async function ouvrir(deja, fichier) {
  const ligne = `cmd /c set WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9333&& start "" "${exe}"${fichier ? ` "${fichier}"` : ''}`;
  ps(`(Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = '${ligne}' }).ProcessId`);
  for (let i = 0; i < 40; i++) {
    await attendre(1000);
    if (deja) {
      const autre = nav
        .contexts()[0]
        .pages()
        .find((p) => p !== deja);
      if (!autre) continue;
      await attendre(4000);
      return autre;
    }
    nav = await chromium.connectOverCDP('http://127.0.0.1:9333').catch(() => undefined);
    if (nav) break;
  }
  if (deja) throw new Error('Deuxième fenêtre injoignable');
  if (!nav) throw new Error('Page du programme injoignable (port 9333)');
  await attendre(4000);
  return nav.contexts()[0].pages()[0];
}
async function tuer() {
  for (const id of processus()) execSync(`taskkill /F /PID ${id}`, { stdio: 'ignore' });
  await nav.close().catch(() => {});
  nav = undefined;
  await attendre(3000);
}
/** Écrit dans la première case du document, puis la sauvegarde d'office est faite. */
async function travailler(page, texte) {
  await page.keyboard.press('Control+1');
  const champ = page.locator('input[type=text]:visible').first();
  await champ.fill(texte);
  await champ.press('Tab');
  await page.evaluate(() => window.dispatchEvent(new Event('unipos-arriere-plan')));
  await attendre(1200);
}
async function lireCases(page) {
  await page.keyboard.press('Control+1');
  await attendre(300);
  return page.locator('input[type=text]:visible').evaluateAll((l) => l.map((i) => i.value));
}
const TEXTE = 'Essai arrêt brutal';
const dossierEssai = fs.mkdtempSync(path.join(os.tmpdir(), 'unipos-reprise-'));
const FICHIER = path.join(dossierEssai, 'essai-reprise.unipos');
let avant = [];
try {
  let page = await ouvrir();
  if (await page.locator('.fenetre-reprise').count()) throw new Error('Une reprise de travail attend une réponse : pas touché.');
  avant = await listerSauvegardes(page);
  await travailler(page, TEXTE);
  await tuer();

  page = await ouvrir();
  const fenetre = () => page.locator('.fenetre-reprise');
  noter((await fenetre().count()) === 1, 'reprise proposée au démarrage suivant');
  await fenetre().getByRole('button').last().click();
  await attendre(1500);
  noter((await lireCases(page)).includes(TEXTE), 'travail rendu');
  await tuer();

  page = await ouvrir();
  noter((await fenetre().count()) === 1, 'arrêté de nouveau juste après « Reprendre » : reproposée');
  await fenetre().getByRole('button').first().click(); // Non

  // Deux fenêtres, chacune son travail, tuées ensemble.
  await travailler(page, `${TEXTE} un`);
  const page2 = await ouvrir(page);
  noter((await page2.locator('.fenetre-reprise').count()) === 0, 'deuxième fenêtre : le travail de la première n’est pas proposé');
  await travailler(page2, `${TEXTE} deux`);
  await tuer();
  page = await ouvrir();
  noter((await fenetre().locator('li').count()) === 2, 'deux fenêtres tuées : les deux travaux proposés');
  await fenetre().locator('li button').first().click();
  await attendre(1500);
  noter((await lireCases(page)).includes(`${TEXTE} deux`), 'le plus récent est rendu');
  await tuer();
  page = await ouvrir();
  await fenetre().locator('li button').nth(1).click();
  await attendre(1500);
  noter((await lireCases(page)).includes(`${TEXTE} un`), 'l’autre est rendu au démarrage suivant');
  await page.evaluate(() => Object.keys(localStorage).forEach((k) => k.startsWith('unipos-plan.reprise') && localStorage.removeItem(k)));
  await tuer();

  // Le même fichier dans deux fenêtres, ouvertes avant la première sauvegarde (essai sous Linux du 25/12/2026).
  fs.copyFileSync(new URL('../src/guides/exemples/maison-classique.unipos', import.meta.url), FICHIER);
  const contenu = fs.readFileSync(FICHIER, 'utf8');
  page = await ouvrir(undefined, FICHIER);
  const memeFichier = await ouvrir(page, FICHIER);
  await travailler(page, `${TEXTE} A`);
  await travailler(memeFichier, `${TEXTE} B`);
  await tuer();
  const rendus = [];
  for (const rang of [0, 1]) {
    page = await ouvrir();
    if (!rang) noter((await fenetre().locator('li').count()) === 2, 'même fichier dans deux fenêtres tuées : les deux travaux proposés');
    await fenetre().locator('li button').nth(rang).click();
    await attendre(1500);
    rendus.push(...(await lireCases(page)).filter((c) => c.startsWith(TEXTE)));
    if (!rang) await tuer();
  }
  noter(rendus.sort().join() === `${TEXTE} A,${TEXTE} B`, `même fichier : les deux travaux rendus (${rendus.join(', ')})`);
  noter(fs.readFileSync(FICHIER, 'utf8') === contenu, 'même fichier : intact sur le disque');
  await page.evaluate(() => Object.keys(localStorage).forEach((k) => k.startsWith('unipos-plan.reprise') && localStorage.removeItem(k)));
  await effacerSauvegardesEssai(page, avant);
  noter(JSON.stringify(await listerSauvegardes(page)) === JSON.stringify(avant), 'sauvegardes de l’auteur inchangées');
} finally {
  for (const id of processus()) execSync(`taskkill /F /PID ${id}`, { stdio: 'ignore' });
  await nav?.close().catch(() => {});
  fs.rmSync(dossierEssai, { recursive: true, force: true });
}
console.log(rates ? `${rates} échec(s).` : 'Tout est bon.');
process.exit(rates ? 1 : 0);
