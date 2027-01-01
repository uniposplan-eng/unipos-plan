// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Le programme vraiment installé sur ce PC (WebView2, règle de sécurité de Tauri), essai du 18/12/2026 :
// lancé hors du coin isolé de Claude, page lue par le port de débogage. Un exemple est ouvert depuis
// l'onglet Extra (son dossier est rendu à la fin par « Fermer l'exemple »), les huit onglets sont
// parcourus, le RGIE est lu en trois langues, le matériel et son aperçu du PDF s'affichent, et aucune
// règle de sécurité ne bloque rien. Aucun fichier n'est enregistré ; la mémoire du programme est remise
// comme avant. S'arrête sans rien choisir si une fenêtre (« Reprendre le travail ») est là.
//   node outils/essai-installe.mjs [--attendue 1.0.83]
import { execFileSync, execSync } from 'node:child_process';
import path from 'node:path';
import { chromium } from 'playwright';
import { lireArguments } from './commun.mjs';

const { options } = lireArguments();
const exe = path.join(process.env.LOCALAPPDATA ?? '', 'UniPos Plan', 'unipos-plan.exe');
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const ps = (code) => execFileSync('powershell', ['-NoProfile', '-Command', code], { encoding: 'utf8' }).trim();
const processus = () =>
  ps(
    `@(Get-CimInstance Win32_Process -Filter "Name='unipos-plan.exe'" | Where-Object { $_.ExecutablePath -eq '${exe}' } | ForEach-Object { $_.ProcessId }) -join ','`,
  )
    .split(',')
    .filter(Boolean);
if (processus().length) throw new Error('UniPos Plan est déjà ouvert sur ce PC : le fermer avant.');
ps(
  `(Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = 'cmd /c set WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9346&& start "" "${exe}"' }).ProcessId`,
);
let nav;
for (let i = 0; i < 60 && !nav; i++) {
  await attendre(1000);
  nav = await chromium.connectOverCDP('http://127.0.0.1:9346').catch(() => undefined);
}
let n = 0;
let rates = 0;
const noter = (ok, texte, detail = '') => {
  n++;
  if (!ok) rates++;
  console.log(`${ok ? 'bon   ' : 'RATÉ  '} ${texte}${detail ? ` (${String(detail).slice(0, 250)})` : ''}`);
};
let memoire;
let page;
try {
  if (!nav) throw new Error('Page du programme injoignable (port 9346)');
  // Port à part : 9334 sert aux essais de la tablette (18/12/2026, cet essai avait piloté la tablette).
  if (!(await (await fetch('http://127.0.0.1:9346/json/version')).text()).includes('Edg/'))
    throw new Error('la page jointe n’est pas celle de Windows : rien touché');
  page = nav.contexts()[0].pages()[0];
  page.setDefaultTimeout(30000);
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
  page.on('console', (m) => m.type() === 'error' && erreurs.push(m.text().slice(0, 200)));
  const onglets = page.locator('nav.onglets-principaux .onglets-liste button');
  await onglets.first().waitFor({ timeout: 60000 });
  await attendre(2000);
  if (await page.locator('.fenetre').count())
    throw new Error('Une fenêtre est ouverte (peut-être « Reprendre le travail ») : rien touché.');
  memoire = await page.evaluate(() => Object.fromEntries(Object.entries(localStorage)));
  const langue = memoire['unipos-plan.langue'] ?? 'fr';
  if (langue !== 'fr') throw new Error('programme pas en français : essai prévu en français');
  noter(
    (await onglets.count()) === 8,
    'programme installé ouvert, huit onglets',
    await page.evaluate(() => navigator.userAgent.match(/Edg\/[\d.]+/)?.[0]),
  );
  const titre = await page.title();
  // Exemple ouvert depuis l'aide.
  await onglets.nth(5).click();
  const retour = page.getByRole('button', { name: 'Retour à l’aide', exact: true });
  if (await retour.count()) await retour.first().click();
  if (options.attendue) {
    const aide = await page.locator('.onglet-extra').first().innerText();
    noter(aide.includes(String(options.attendue)), `version ${options.attendue} affichée dans « À propos »`);
  }
  await page.locator('button[title^="Guide : "]').first().click();
  await page.getByRole('button', { name: 'Ouvrir cet exemple', exact: true }).first().click();
  const fermer = page.getByRole('button', { name: 'Fermer l’exemple', exact: true });
  await fermer.first().waitFor();
  await onglets.nth(1).click();
  await attendre(800);
  const symboles = await page.locator('g.symbole-schema').count();
  noter(symboles > 20, 'exemple ouvert, schéma dessiné', `${symboles} symboles`);
  await onglets.nth(2).click();
  await attendre(800);
  noter(await page.locator('.canevas-plan').first().isVisible(), 'plan de position dessiné');
  await onglets.nth(3).click();
  await attendre(800);
  if (await page.locator('.fenetre').count()) await page.keyboard.press('Escape');
  const lignes = await page.locator('.metre-table input.metre-designation').count();
  const texte = await page.locator('.onglet-materiel').innerText();
  noter(lignes > 20 && !/NaN|undefined/.test(texte), 'matériel calculé', `${lignes} lignes`);
  await page.getByRole('button', { name: 'PDF', exact: true }).first().click();
  noter(
    await page
      .locator('.apercu-materiel')
      .waitFor()
      .then(
        () => true,
        () => false,
      ),
    'aperçu du PDF du matériel',
  );
  await page
    .locator('.apercu-materiel')
    .getByRole('button', { name: /Fermer|Annuler/ })
    .first()
    .click();
  await onglets.nth(4).click();
  await attendre(1200);
  noter((await page.locator('.onglet-imprimer svg, .imprimer svg, main svg, .editeur svg').count()) > 5, 'aperçu avant impression');
  await onglets.nth(7).click();
  noter((await page.locator('.onglet-personnalisation select, .onglet-personnalisation summary').count()) > 4, 'Personnalisation');
  await onglets.nth(6).click();
  for (const l of ['nl', 'de', 'fr']) {
    await page.locator('.rgie-langue select').selectOption(l);
    await attendre(500);
    const ok = await page
      .waitForFunction(() => !document.querySelector('.rgie-chargement') && document.querySelector('.rgie-lecture canvas'), null, {
        timeout: 60000,
      })
      .then(
        () => true,
        () => false,
      );
    noter(ok, `RGIE lu en ${l}`);
  }
  await page.locator('.rgie-question input').fill('Combien de circuits sur un même différentiel 30 mA ?');
  await page.locator('.rgie-question button[type=submit]').click();
  await page.locator('.rgie-reponses, .rgie-volet .message-erreur').first().waitFor({ timeout: 120000 });
  const reponses = await page.locator('.rgie-reponses .rgie-trouve strong').allTextContents();
  noter(reponses[0]?.includes('4.2.4.3'), 'question au RGIE : phrase et article 4.2.4.3', reponses.join(', ').slice(0, 120));
  await page.locator('.rgie-reponses .lien').click();
  await onglets.nth(1).click();
  await fermer.first().click();
  await attendre(500);
  noter((await page.title()) === titre, '« Fermer l’exemple » rend son dossier', await page.title());
  noter(!erreurs.length, 'aucune erreur ni règle de sécurité refusée', erreurs.slice(0, 3).join(' | '));
} catch (e) {
  noter(false, 'essai jusqu’au bout', String(e.message).split('\n').slice(0, 2).join(' '));
} finally {
  if (memoire && page)
    await page
      .evaluate((m) => {
        localStorage.clear();
        for (const [k, v] of Object.entries(m)) localStorage.setItem(k, v);
      }, memoire)
      .catch(() => {});
  await nav?.close().catch(() => undefined);
  // Fermeture normale de la fenêtre (comme la croix), pas un arrêt forcé.
  for (const id of processus()) execSync(`taskkill /PID ${id}`, { stdio: 'ignore' });
}
for (let i = 0; i < 20 && processus().length; i++) await attendre(500);
console.log(processus().length ? 'Le programme est encore ouvert.' : 'Programme refermé.');
console.log(rates ? `${rates} échec(s) sur ${n}.` : `Tout est bon (${n} vérifications).`);
process.exit(rates ? 1 : 0);
