// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Essai réel de la mise à jour automatique sur CE PC (24/11/2026) : le programme installé est lancé
// pour de vrai (hors du coin isolé de Claude, par WMI, comme installer-pc.ps1), avec sa page
// ouverte aux essais (WebView2, port 9333) ; on attend le bandeau « nouvelle version », puis :
//   --fermeture   : on ferme le programme normalement ; la version doit s'installer seule ;
//   --maintenant  : on clique « Installer maintenant » ; elle s'installe et le programme se rouvre.
//   --deux        : le programme est ouvert deux fois ; fermer la première fenêtre n'installe rien, fermer la
//                   seconde installe.
// À la fin, le numéro de version du programme installé doit être celui attendu.
//   node outils/essai-mise-a-jour.mjs --attendue 1.0.2 --fermeture
import { execFileSync, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { lireArguments, racine } from './commun.mjs';

const { options } = lireArguments(['fermeture', 'maintenant', 'deux']);
const attendue = String(options.attendue ?? '');
if (!/^\d+\.\d+\.\d+$/.test(attendue)) throw new Error('--attendue x.y.z');
const exe = path.join(process.env.LOCALAPPDATA ?? '', 'UniPos Plan', 'unipos-plan.exe');
const sortie = path.join(racine, 'outils', '_essai-mise-a-jour.txt');
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const ps = (code) => execFileSync('powershell', ['-NoProfile', '-Command', code], { encoding: 'utf8' }).trim();
const horsIsolement = (ligne) =>
  ps(
    `(Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = '${ligne.replace(/'/g, "''")}' }).ProcessId`,
  );

/** Version du programme vraiment installé (lue hors du coin isolé). */
async function version() {
  fs.rmSync(sortie, { force: true });
  horsIsolement(`powershell -NoProfile -Command "(Get-Item '${exe}').VersionInfo.ProductVersion | Out-File -Encoding ascii '${sortie}'"`);
  for (let i = 0; i < 30 && !fs.existsSync(sortie); i++) await attendre(500);
  await attendre(500);
  const v = fs.existsSync(sortie) ? fs.readFileSync(sortie, 'utf8').trim() : '?';
  fs.rmSync(sortie, { force: true });
  return v;
}
const processus = () =>
  ps(
    `@(Get-CimInstance Win32_Process -Filter "Name='unipos-plan.exe'" | Where-Object { $_.ExecutablePath -eq '${exe}' } | ForEach-Object { $_.ProcessId }) -join ','`,
  )
    .split(',')
    .filter(Boolean);

const bilan = [];
const noter = (bon, texte) => {
  bilan.push(bon);
  console.log(`${bon ? '  bon  ' : '  ÉCHEC'} ${texte}`);
};

if (processus().length) throw new Error('UniPos Plan est déjà ouvert sur ce PC : le fermer avant.');
const avant = await version();
console.log(`Version installée au départ : ${avant} ; attendue après : ${attendue}`);
horsIsolement(`cmd /c set WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9333&& start "" "${exe}"`);

let nav;
for (let i = 0; i < 60 && !nav; i++) {
  await attendre(1000);
  nav = await chromium.connectOverCDP('http://127.0.0.1:9333').catch(() => undefined);
}
if (!nav) throw new Error('Page du programme injoignable (port 9333)');
const page = nav.contexts()[0]?.pages()[0];
const bandeau = page.locator('.bandeau-mise-a-jour');
const vu = await bandeau.waitFor({ timeout: 90_000 }).then(
  () => true,
  () => false,
);
const texte = vu ? (await bandeau.innerText()).replace(/\s+/g, ' ') : '';
noter(vu && texte.includes(attendue), `bandeau de la nouvelle version : « ${texte} »`);

if (options.maintenant) {
  await bandeau.getByRole('button', { name: /Installer maintenant/ }).click();
} else {
  if (options.deux) {
    const premiere = processus();
    horsIsolement(`cmd /c set WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9333&& start "" "${exe}"`);
    for (let i = 0; i < 30 && processus().length < 2; i++) await attendre(1000);
    await attendre(8000);
    noter(processus().length === 2, 'programme ouvert deux fois');
    for (const id of premiere) execSync(`taskkill /PID ${id}`, { stdio: 'ignore' });
    await attendre(25_000);
    noter((await version()) === avant && processus().length === 1, 'première fenêtre fermée : rien installé, la seconde reste ouverte');
    // La seconde a cherché la mise à jour de son côté.
    await attendre(20_000);
  }
  // Fermeture normale de la fenêtre (comme la croix), pas un arrêt forcé.
  for (const id of processus()) execSync(`taskkill /PID ${id}`, { stdio: 'ignore' });
}
await nav.close().catch(() => undefined);

let apres = avant;
for (let i = 0; i < 60 && apres !== attendue; i++) {
  await attendre(5000);
  apres = await version();
}
noter(apres === attendue, `version installée après : ${apres}`);
if (options.maintenant) {
  let rouvert = [];
  for (let i = 0; i < 20 && !rouvert.length; i++) {
    await attendre(1000);
    rouvert = processus();
  }
  noter(rouvert.length > 0, 'programme rouvert après l’installation');
  for (const id of rouvert) execSync(`taskkill /PID ${id}`, { stdio: 'ignore' });
} else {
  await attendre(3000);
  noter(processus().length === 0, 'programme pas rouvert (fermé par l’utilisateur)');
}
console.log(bilan.every(Boolean) ? 'Tout est bon.' : `${bilan.filter((b) => !b).length} échec(s).`);
process.exit(bilan.every(Boolean) ? 0 : 1);
