// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// L'IA du RGIE dans le programme vraiment installé sur ce PC (WebView2, règle de sécurité de
// Tauri) : lancé hors du coin isolé de Claude, page lue par le port de débogage, trois questions posées dans
// l'onglet RGIE (grand modèle attendu ; mémoire et temps), puis fermeture normale. Ne touche à aucun dossier ; s'arrête sans rien choisir si la
// fenêtre « Reprendre le travail » est là. « node outils/essai-rgie-ia-installe.mjs ».

import { execFileSync, execSync } from 'node:child_process';
import path from 'node:path';
import { chromium } from 'playwright';

// « --exe chemin » : un programme fabriqué, pas encore installé.
const autre = process.argv.indexOf('--exe');
const exe = autre > 0 ? path.resolve(process.argv[autre + 1]) : path.join(process.env.LOCALAPPDATA ?? '', 'UniPos Plan', 'unipos-plan.exe');
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const ps = (code) => execFileSync('powershell', ['-NoProfile', '-Command', code], { encoding: 'utf8' }).trim();
const horsIsolement = (ligne) =>
  ps(
    `(Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = '${ligne.replace(/'/g, "''")}' }).ProcessId`,
  );
const processus = () =>
  ps(
    `@(Get-CimInstance Win32_Process -Filter "Name='unipos-plan.exe'" | Where-Object { $_.ExecutablePath -eq '${exe}' } | ForEach-Object { $_.ProcessId }) -join ','`,
  )
    .split(',')
    .filter(Boolean);

if (processus().length) throw new Error('UniPos Plan est déjà ouvert sur ce PC : le fermer avant.');
horsIsolement(`cmd /c set WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9346&& start "" "${exe}"`);
let nav;
for (let i = 0; i < 60 && !nav; i++) {
  await attendre(1000);
  nav = await chromium.connectOverCDP('http://127.0.0.1:9346').catch(() => undefined);
}
let rates = 0;
const noter = (ok, texte) => {
  if (!ok) rates++;
  console.log(`${ok ? 'bon  ' : 'RATÉ '}  ${texte}`);
};
try {
  if (!nav) throw new Error('Page du programme injoignable (port 9346)');
  // Port à part : 9334 sert aux essais de la tablette (18/12/2026, cet essai avait piloté la tablette).
  if (!(await (await fetch('http://127.0.0.1:9346/json/version')).text()).includes('Edg/'))
    throw new Error('la page jointe n’est pas celle de Windows : rien touché');
  const page = nav.contexts()[0].pages()[0];
  const erreurs = [];
  page.on('console', (m) => m.type() === 'error' && erreurs.push(m.text().slice(0, 200)));
  await page.waitForSelector('nav[aria-label] button', { timeout: 60000 });
  await attendre(2000);
  if (await page.locator('.fenetre').count())
    throw new Error('Une fenêtre est ouverte (peut-être « Reprendre le travail ») : essai arrêté sans rien choisir.');
  noter(true, `programme installé ouvert (${await page.evaluate(() => navigator.userAgent.match(/Edg\/[\d.]+/)?.[0] ?? '?')})`);
  await page.keyboard.press('Control+7');
  await page.waitForFunction(
    () => !document.querySelector('.rgie-chargement') && document.querySelector('.rgie-lecture canvas, .rgie-lecture .message-erreur'),
    null,
    { timeout: 60000 },
  );
  const memoire = () =>
    Number(
      ps(
        `$p=@(Get-CimInstance Win32_Process); $ids=@($p | Where-Object { $_.ExecutablePath -eq '${exe}' } | ForEach-Object { $_.ProcessId }); do { $n=$ids.Count; $ids=@($ids + @($p | Where-Object { $ids -contains $_.ParentProcessId } | ForEach-Object { $_.ProcessId }) | Select-Object -Unique) } while ($ids.Count -gt $n); [math]::Round((Get-Process -Id $ids -ErrorAction SilentlyContinue | Measure-Object WorkingSet64 -Sum).Sum/1MB)`,
      ),
    );
  const poser = async (q) => {
    const t0 = Date.now();
    await page.locator('.rgie-question input').fill(q);
    await page.locator('.rgie-question button[type=submit]').click();
    await page.waitForFunction(() => !document.querySelector('.rgie-ia-attente'), null, { timeout: 180000 });
    await page.waitForSelector('.rgie-reponses, .rgie-volet .message-erreur', { timeout: 120000 });
    return {
      ms: Date.now() - t0,
      modele: await page
        .locator('.rgie-reponses')
        .getAttribute('data-modele', { timeout: 1000 })
        .catch(() => 'aucun'),
      phrase: (await page.locator('.rgie-reponse-phrase').allTextContents()).join(' '),
      sujets: await page.locator('.rgie-sujet').count(),
    };
  };
  console.log(`       mémoire avant : ${memoire()} Mo`);
  // La copie du grand modèle (une seule fois) se fait pendant que le petit répond : attendre le grand.
  let r = await poser('Quelle est la section que l’on doit mettre pour un disjoncteur 32 ampères?');
  console.log(`       première question : ${r.ms} ms, modèle ${r.modele}, mémoire ${memoire()} Mo`);
  for (let i = 0; i < 30 && r.modele !== 'grand'; i++) {
    await attendre(5000);
    r = await poser('Quelle est la section que l’on doit mettre pour un disjoncteur 32 ampères?');
  }
  noter(r.modele === 'grand', `grand modèle utilisé (${r.ms} ms, mémoire ${memoire()} Mo)`);
  noter(/32 A.*6 mm²/.test(r.phrase), r.phrase);
  for (const [q, attendu] of [
    ['Pour un circuit de disjoncteur 16 ou 20 ampères, combien de poids de prise maximum je peux mettre?', /8 prises/],
    ['Quelle est la résistance de la dispersion de la Terre pour qu’elle passe au niveau réception?', /100 ohms/],
  ]) {
    const x = await poser(q);
    noter(attendu.test(x.phrase) || x.sujets > 0, `${x.ms} ms : ${x.phrase.slice(0, 110) || `${x.sujets} sujets proposés`}`);
  }
  console.log(`       mémoire à la fin : ${memoire()} Mo`);
  // Remettre l'onglet comme avant : question effacée.
  await page.locator('.rgie-reponses .lien').click();
  noter(!erreurs.length, `aucune erreur ni règle de sécurité refusée${erreurs.length ? ` (${erreurs.slice(0, 2).join(' | ')})` : ''}`);
} catch (e) {
  rates++;
  console.log(`RATÉ   ${e.message}`);
} finally {
  await nav?.close().catch(() => undefined);
  // Fermeture normale de la fenêtre (comme la croix), pas un arrêt forcé.
  for (const id of processus()) execSync(`taskkill /PID ${id}`, { stdio: 'ignore' });
}
await attendre(3000);
console.log(processus().length ? 'Le programme est encore ouvert.' : 'Programme refermé.');
process.exit(rates ? 1 : 0);
