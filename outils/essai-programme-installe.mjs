// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Après « npm run mise-a-jour » : le programme vraiment installé sur ce PC est lancé (hors du coin
// isolé de Claude, par WMI), on lit sa version, sa page et ses erreurs, sans rien cliquer ni ouvrir,
// puis on le ferme normalement.
//   node outils/essai-programme-installe.mjs --attendue 1.0.86 --textes "Composer une prise|Recoller"
//     [--scan oui] : un plan scanné choisi comme fond de plan, regardé puis abandonné (rien n'est placé)
//     [--essai multifilaire|aucun] : nouveautés montrées ici, ou pas (src/config/a-l-essai.ts)
import { execFileSync, execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { lireArguments, racine } from './commun.mjs';
import { partFoncee, pdfFax } from './pdf-fax.mjs';

const { options } = lireArguments([]);
const exe = path.join(process.env.LOCALAPPDATA ?? '', 'UniPos Plan', 'unipos-plan.exe');
const sortie = path.join(racine, 'outils', '_essai-installe.txt');
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const ps = (code) => execFileSync('powershell', ['-NoProfile', '-Command', code], { encoding: 'utf8' }).trim();
const horsIsolement = (ligne) =>
  ps(
    `(Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = '${ligne.replace(/'/g, "''")}' }).ProcessId`,
  );
const processus = () =>
  ps(`@(Get-CimInstance Win32_Process -Filter "Name='unipos-plan.exe'" | ForEach-Object { $_.ProcessId }) -join ','`)
    .split(',')
    .filter(Boolean);
let rates = 0;
/** Quelqu'un se sert du programme pendant l'essai : on s'arrête, sans le fermer. */
let prisEnMain = false;
const noter = (bon, texte) => {
  if (!bon) rates++;
  console.log(`${bon ? '  bon  ' : '  ÉCHEC'} ${texte}`);
};

if (processus().length) throw new Error('UniPos Plan est déjà ouvert sur ce PC : le fermer avant.');
fs.rmSync(sortie, { force: true });
horsIsolement(`powershell -NoProfile -Command "(Get-Item '${exe}').VersionInfo.ProductVersion | Out-File -Encoding ascii '${sortie}'"`);
for (let i = 0; i < 30 && !fs.existsSync(sortie); i++) await attendre(500);
await attendre(500);
const version = fs.existsSync(sortie) ? fs.readFileSync(sortie, 'utf8').trim() : '?';
fs.rmSync(sortie, { force: true });
noter(version === String(options.attendue), `version installée : ${version}`);

horsIsolement(`cmd /c set WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9333&& start "" "${exe}"`);
try {
  let nav;
  for (let i = 0; i < 40 && !nav; i++) {
    await attendre(1000);
    nav = await chromium.connectOverCDP('http://127.0.0.1:9333').catch(() => undefined);
  }
  if (!nav) throw new Error('Page du programme injoignable (port 9333)');
  const page = nav.contexts()[0].pages()[0];
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message));
  await attendre(6000);
  // Il s'ouvre toujours sur l'unifilaire : un autre onglet, c'est que quelqu'un a cliqué (vécu le 23/12/2026).
  const ouvert = await page.locator('.onglets-principaux [aria-current=page]').getAttribute('title');
  if (ouvert !== 'Ctrl + 2') {
    prisEnMain = true;
    throw new Error(`Quelqu'un se sert du programme (${ouvert}) : essai arrêté, programme laissé ouvert. À refaire quand il est fermé.`);
  }
  const vu = await page.evaluate(async () => {
    const scripts = [...document.querySelectorAll('script[src],link[rel=modulepreload]')].map((s) => s.src || s.href);
    const code = await Promise.all(scripts.map((u) => fetch(u).then((r) => r.text())));
    return { boutons: document.querySelectorAll('button').length, code: code.join('\n') };
  });
  noter(vu.boutons > 5, `page affichée (${vu.boutons} boutons)`);
  noter(!erreurs.length, `erreurs dans la page : ${erreurs.length} ${erreurs[0] ?? ''}`);
  for (const t of String(options.textes ?? '')
    .split('|')
    .filter(Boolean))
    noter(vu.code.includes(t), `dans le programme installé : « ${t} »`);
  if (options.scan) {
    const scan = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'unipos-fax-')), 'fax.pdf');
    fs.writeFileSync(scan, pdfFax());
    await page.keyboard.press('Control+3');
    const champ = page.locator('input[type=file][accept*="dxf"]');
    await attendre(1000);
    if (!(await champ.count())) await page.locator('nav.proprietes-rail button').first().click();
    await champ.setInputFiles(scan, { timeout: 10_000 });
    const image = page.locator('.import-zone image');
    await image.waitFor({ timeout: 20_000 });
    const part = await image.evaluate(partFoncee);
    noter(Math.abs(part - 0.5) < 0.02, `plan scanné : ${(part * 100).toFixed(0)} % de noir (50 attendus)`);
    await page.keyboard.press('Escape');
  }
  // Nouveautés à l'essai : « --essai multifilaire » (montré ici) ou « --essai aucun » (comme chez les autres).
  if (options.essai) {
    const essai = (nom) => (String(options.essai).split(' ').includes(nom) ? 1 : 0);
    const dites = await page.evaluate(() => window.__TAURI_INTERNALS__.invoke('a_l_essai'));
    noter((dites.join(' ') || 'aucun') === options.essai, `à l'essai sur cet ordinateur : ${dites.join(' ') || 'aucun'}`);
    await page
      .getByRole('button', { name: /^(Schéma unifilaire|Schéma)$/ })
      .first()
      .click({ timeout: 5000 })
      .catch(() => undefined);
    await page
      .getByRole('tab', { name: 'Schéma unifilaire' })
      .first()
      .click({ timeout: 2000 })
      .catch(() => undefined);
    await attendre(1500);
    const languette = await page.locator('.languette-multifilaire').count();
    const onglet = await page.getByRole('button', { name: /^(Schéma multifilaire|Meerdraads schema|Mehrstrich-Schema)$/ }).count();
    noter(onglet === essai('multifilaire'), `onglet « Schéma multifilaire » : ${onglet}`);
    const coffrets = await page.locator('.coffrets').count();
    noter(coffrets > 0 && languette === essai('multifilaire'), `onglet du schéma ouvert, bouton « Multifilaire » : ${languette}`);
    await page.keyboard.press('Control+6');
    await attendre(800);
    const videos = await page.getByRole('button', { name: /^(Vidéos|Video’s|Videos)$/ }).count();
    noter(videos === 1, `onglet Extra, bouton « Vidéos » : ${videos}`);
    // Une adresse interdite est refusée : la commande est bien là, sans ouvrir de navigateur.
    const refus = await page.evaluate(() =>
      window.__TAURI_INTERNALS__.invoke('videos_ouvrir', { adresse: 'https://exemple.be/' }).then(
        () => 'acceptée',
        (e) => String(e),
      ),
    );
    noter(refus === 'adresse refusée', `adresse interdite : ${refus}`);
  }
  await nav.close().catch(() => undefined);
} finally {
  // Fermeture normale (comme la croix), jamais un arrêt forcé.
  if (!prisEnMain) for (const id of processus()) execSync(`taskkill /PID ${id}`, { stdio: 'ignore' });
}
for (let i = 0; i < 15 && processus().length; i++) await attendre(1000);
noter(!processus().length, 'programme refermé');
process.exit(rates ? 1 : 0);
