// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Enregistrement dans le programme vraiment installé sur ce PC (25/12/2026) : un dossier d'essai ouvert comme par un
// double-clic (hors du coin isolé de Claude, par WMI), modifié, Ctrl + S, relu sur le disque ; deux Ctrl + S de suite ;
// puis le fichier mis en lecture seule : refusé avec un message, l'ancien reste entier. Aucun dossier de l'auteur touché.
//   node outils/essai-enregistrer-installe.mjs
import { execFileSync, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { racine } from './commun.mjs';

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

const dossier = path.join(racine, '..', 'essais', 'enregistrer-installe');
fs.mkdirSync(dossier, { recursive: true });
const fichier = path.join(dossier, 'Essai é accents.unipos');
fs.rmSync(fichier, { force: true });
const { createServer } = await import('vite');
const serveur = await createServer({ root: racine, logLevel: 'error', server: { middlewareMode: true, hmr: false }, appType: 'custom' });
const { nouveauDocument } = await serveur.ssrLoadModule('/src/modele/document.ts');
const { versTexte } = await serveur.ssrLoadModule('/src/modele/fichier.ts');
fs.writeFileSync(fichier, versTexte(nouveauDocument()));
await serveur.close();
const contenu = () => fs.readFileSync(fichier, 'utf8');
const depart = contenu();

const ligne = `cmd /c set WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9333&& start "" "${exe}" "${fichier}"`;
ps(`(Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = '${ligne.replace(/'/g, "''")}' }).ProcessId`);
let nav;
try {
  for (let i = 0; i < 40 && !nav; i++) {
    await attendre(1000);
    nav = await chromium.connectOverCDP('http://127.0.0.1:9333').catch(() => undefined);
  }
  if (!nav) throw new Error('Page du programme injoignable (port 9333)');
  const page = nav.contexts()[0].pages()[0];
  await attendre(5000);
  const reprise = page.locator('.fenetre-reprise');
  if (await reprise.count()) throw new Error('Une reprise de travail attend une réponse : pas touché.');
  noter((await page.title()).includes('Essai é accents'), `dossier ouvert : « ${await page.title()} »`);
  await page.keyboard.press('Control+1');
  const champ = page.locator('main input[type=text]:visible, .onglet-document input[type=text]:visible, input[type=text]:visible').first();
  const ecrire = async (texte) => {
    await champ.fill(texte);
    await champ.press('Tab');
  };
  await ecrire('Premier essai');
  await page.keyboard.press('Control+s');
  await attendre(1500);
  noter(contenu().includes('Premier essai'), 'Ctrl + S : le fichier contient la modification');
  await ecrire('Second essai');
  await page.keyboard.press('Control+s');
  await page.keyboard.press('Control+s');
  await attendre(1500);
  noter(contenu().includes('Second essai') && contenu().trimEnd().endsWith('}'), 'deux Ctrl + S de suite : fichier entier');
  noter(fs.readdirSync(dossier).length === 1, `rien laissé à côté : ${fs.readdirSync(dossier).join(', ')}`);
  const bon = contenu();
  fs.chmodSync(fichier, 0o444);
  await ecrire('Troisième essai');
  await page.keyboard.press('Control+s');
  await attendre(1500);
  noter(contenu() === bon, 'lecture seule : ancien fichier intact');
  const message = await page.evaluate(
    () => document.body.innerText.split('\n').find((l) => /pas pu être enregistré|lecture seule|refus/i.test(l)) ?? '',
  );
  noter(!!message, `message montré : « ${message.slice(0, 160)} »`);
  fs.chmodSync(fichier, 0o666);
  await page.keyboard.press('Control+s');
  await attendre(1500);
  noter(contenu().includes('Troisième essai') && contenu() !== depart, 'lecture seule enlevée : enregistré');
} finally {
  if (fs.existsSync(fichier)) fs.chmodSync(fichier, 0o666);
  for (const id of processus()) execSync(`taskkill /PID ${id}`, { stdio: 'ignore' });
  await nav?.close().catch(() => undefined);
}
console.log(rates ? `${rates} échec(s).` : 'Tout est bon.');
process.exit(rates ? 1 : 0);
