// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Sur l'appareil Android branché : « Poser une question au RGIE » (petit modèle, 22/12/2026).
// Le modèle (118 Mo) se charge dans la WebView : la page ne doit pas planter, le programme doit
// rester ouvert, les réponses doivent arriver en moins de 2 minutes. Une question par langue du texte.
// Réglages remis comme avant.
//   node outils/essai-appareil-rgie-ia.mjs
import { execFileSync } from 'node:child_process';
import { ADB, PAQUET, lireStockage, relierAppareil, remettreStockage, serieAppareil } from './appareil.mjs';

const serie = serieAppareil();
if (!serie) {
  console.log('Aucun appareil branché et autorisé (adb devices).');
  process.exit(1);
}
const sh = (c) => execFileSync(ADB, ['-s', serie, 'shell', c], { encoding: 'utf8', timeout: 300000 });
if (/isKeyguardShowing=true/.test(sh('dumpsys window | grep isKeyguardShowing || true'))) {
  console.log('L’appareil est verrouillé : le déverrouiller et laisser l’écran allumé.');
  process.exit(1);
}
sh('input keyevent KEYCODE_WAKEUP');
let echecs = 0;
let etape = 0;
const controle = (ok, texte) => {
  etape++;
  if (!ok) echecs++;
  console.log(`  ${ok ? 'OK    ' : 'ÉCHEC '} ${etape}. ${texte}`);
};
const ouvert = sh(`pidof ${PAQUET} || true`).trim() !== '';
const { nav, page } = await relierAppareil({ serie, langue: null, relancer: !ouvert });
const pid = sh(`pidof ${PAQUET} || true`).trim();
const stockage = await lireStockage(page);
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
page.on('console', (m) => m.type() === 'error' && erreurs.push(m.text().slice(0, 200)));

await page.keyboard.press('Control+7');
await page.waitForSelector('.rgie-question input', { timeout: 60000 });
controle(true, 'onglet RGIE ouvert');
const choisirTexte = async (l) => {
  await page.locator('.rgie-langue select').selectOption(l);
  await page.waitForFunction(
    () => !document.querySelector('.rgie-chargement') && document.querySelector('.rgie-lecture canvas, .rgie-lecture .message-erreur'),
    null,
    { timeout: 110000 },
  );
};
// La phrase est donnée, ou le bon sujet est proposé : une touche donne la phrase.
const QUESTIONS = [
  ['fr', 'Pour un circuit de disjoncteur 16 ou 20 ampères, combien de poids de prise maximum je peux mettre?', /8 prises/],
  ['nl', 'Laadpaal voor elektrische wagen: is een aparte kring nodig?', /eigen stroombaan/],
  ['de', 'Badezimmer: welche Bereiche um die Dusche?', /Volumen 1 bis 1,20 m/],
];
const langueAvant = await page.locator('.rgie-langue select').inputValue();
for (const [l, q, attendu] of QUESTIONS) {
  await choisirTexte(l);
  await page.locator('.rgie-question input').fill(q);
  const t0 = Date.now();
  await page.locator('.rgie-question button[type=submit]').click();
  let phrases = [];
  let s = '?';
  try {
    await page.waitForSelector('.rgie-reponses, .rgie-volet .message-erreur', { timeout: 115000 });
    s = ((Date.now() - t0) / 1000).toFixed(1);
    const lire = () => page.locator('.rgie-reponse-phrase').allTextContents();
    phrases = await lire();
    const n = phrases.length ? 0 : await page.locator('.rgie-sujet').count();
    for (let i = 0; i < n && !attendu.test(phrases.join(' ')); i++) {
      if (i) {
        await page.locator('.rgie-question button[type=submit]').click();
        await page.waitForFunction(() => !document.querySelector('.rgie-reponse'), null, { timeout: 60000 });
      }
      await page.locator('.rgie-sujet').nth(i).click();
      phrases = await lire();
    }
  } catch {}
  controle(attendu.test(phrases.join(' ')), `${l} : bonne phrase (${s} s ; ${phrases.join(' ').slice(0, 70) || 'aucune réponse'})`);
}
controle(sh(`pidof ${PAQUET} || true`).trim() === pid, 'programme toujours ouvert (WebView pas plantée)');
const mem = sh(`dumpsys meminfo ${PAQUET} | grep -i "TOTAL PSS" || true`).trim().replace(/\s+/g, ' ').slice(0, 80);
console.log(`  NOTE      mémoire du programme : ${mem}`);
controle(!erreurs.length, `aucune erreur dans la page${erreurs.length ? ` : ${erreurs.slice(0, 3).join(' | ')}` : ''}`);

await choisirTexte(langueAvant).catch(() => {});
await page.keyboard.press('Control+1').catch(() => {});
await remettreStockage(page, stockage, { recharger: false });
await nav.close();
console.log(echecs ? `\n  ${echecs} échec(s).` : `\n  Tout est bon (${etape} vérifications).`);
process.exit(echecs ? 1 : 0);
