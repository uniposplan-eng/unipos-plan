// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Fichiers reçus et mise à jour, sur le vrai appareil Android (13/11/2026) :
// 1. « Partager » : Android propose UniPos Plan, et le dossier partagé s'ouvre (vraie liste
//    « Partager » d'Android, programme fermé) ;
// 2. « Enregistrer » d'un dossier reçu ouvre la fenêtre « Enregistrer sous » d'Android au lieu
//    d'écrire en silence (Annuler n'écrit rien) ;
// 3. fichier abîmé reçu : message clair, le dossier ouvert reste ;
// 4. fichier Trikker reçu par « Ouvrir avec » : importé ;
// 5. mise à jour du programme en plein travail pas enregistré (comme npm run android : arrière-plan
//    puis installation par-dessus) : réglages et sauvegardes gardés, « Reprendre » rend tout.
// À la fin : fichiers, sauvegardes et note de reprise d'essai effacés, stockage remis, programme relancé.
//   node outils/essai-appareil-reception.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { racine } from './commun.mjs';
import {
  ADB,
  PAQUET,
  effacerSauvegardesEssai,
  listerSauvegardes,
  lireStockage,
  relierAppareil,
  remettreStockage,
  serieAppareil,
} from './appareil.mjs';

const serie = serieAppareil();
if (!serie) {
  console.log('Aucun appareil branché et autorisé (adb devices).');
  process.exit(1);
}
const adb = (...a) => execFileSync(ADB, ['-s', serie, ...a], { encoding: 'utf8', timeout: 300000 });
const sh = (c) => adb('shell', c);
if (/isKeyguardShowing=true/.test(sh('dumpsys window | grep isKeyguardShowing || true'))) {
  console.log('L’appareil est verrouillé : le déverrouiller et laisser l’écran allumé.');
  process.exit(1);
}
sh('input keyevent KEYCODE_WAKEUP');
const APK = path.join(
  racine,
  'src-tauri',
  'gen',
  'android',
  'app',
  'build',
  'outputs',
  'apk',
  'universal',
  'debug',
  'app-universal-debug.apk',
);
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
let echecs = 0;
let etape = 0;
const controle = (ok, texte) => {
  etape++;
  if (!ok) echecs++;
  console.log(`  ${ok ? 'OK    ' : 'ÉCHEC '} ${etape}. ${texte}`);
};
const vue = () => sh('uiautomator dump /sdcard/u.xml > /dev/null 2>&1; cat /sdcard/u.xml; rm -f /sdcard/u.xml');
const ecran = (xml = vue()) =>
  [...xml.matchAll(/<node [^>]*>/g)].map(([x]) => {
    const a = (k) => new RegExp(` ${k}="([^"]*)"`).exec(x)?.[1] ?? '';
    const b = /\[(\d+),(\d+)\]\[(\d+),(\d+)\]/.exec(a('bounds'));
    return { texte: a('text'), x: b ? (+b[1] + +b[3]) / 2 : 0, y: b ? (+b[2] + +b[4]) / 2 : 0 };
  });
const tap = (n) => sh(`input tap ${Math.round(n.x)} ${Math.round(n.y)}`);

// Fichiers d'essai dans Téléchargements : un dossier, un fichier abîmé, un fichier Trikker inventé
// (celui des tests, aucune donnée de client).
const brouillon = fs.mkdtempSync(path.join(os.tmpdir(), 'unipos-reception-'));
const essaiTrik = /const ESSAI = `([\s\S]*?)`;/.exec(fs.readFileSync(path.join(racine, 'tests', 'import-trik.test.ts'), 'utf8'))[1];
fs.writeFileSync(path.join(brouillon, 'essai-reception.trik'), essaiTrik);
fs.writeFileSync(path.join(brouillon, 'essai-abime.unipos'), 'Ceci n’est pas un dossier UniPos Plan.');
fs.copyFileSync(path.join(racine, 'src', 'guides', 'exemples', 'maison-dupont.unipos'), path.join(brouillon, 'essai-partage.unipos'));
const FICHIERS = ['essai-partage.unipos', 'essai-abime.unipos', 'essai-reception.trik'];
const uri = {};
for (const f of FICHIERS) {
  adb('push', path.join(brouillon, f), `/sdcard/Download/${f}`);
  sh(`am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d file:///sdcard/Download/${f} > /dev/null`);
}
await dormir(2500);
for (const f of FICHIERS) {
  const id = /_id=(\d+)/.exec(sh(`content query --uri content://media/external/file --projection _id --where "_display_name='${f}'"`))?.[1];
  uri[f] = `content://media/external/file/${id}`;
}
fs.rmSync(brouillon, { recursive: true, force: true });

let { nav, page } = await relierAppareil({ serie, langue: null, relancer: sh(`pidof ${PAQUET} || true`).trim() === '' });
const titreDepart = await page.title();
if (titreDepart.includes('•')) {
  console.log(`Le dossier ouvert (« ${titreDepart} ») a du travail non enregistré : essai arrêté pour ne rien perdre.`);
  for (const f of FICHIERS) sh(`rm -f /sdcard/Download/${f}`);
  await nav.close();
  process.exit(1);
}
const stockage = await lireStockage(page);
const sauvegardesAvant = await listerSauvegardes(page);
const erreurs = [];
const brancher = () => page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
// Sauvegarde automatique chaque minute pendant l'essai (remis à la fin).
await page.evaluate(() => {
  const r = JSON.parse(localStorage.getItem('unipos-plan.reglages') ?? '{}');
  localStorage.setItem('unipos-plan.reglages', JSON.stringify({ ...r, sauvegardes: { actif: true, minutes: 1 } }));
});
await dormir(4000); // laisser Android écrire le stockage avant l'arrêt
await nav.close();

const titre = async () => (await page.title()).split(' – ')[0];
const symboles = async () => {
  await page.evaluate(() => document.querySelectorAll('nav.onglets-principaux button')[1]?.click());
  await dormir(500);
  return page.locator('g.symbole-schema').count();
};
const message = async () =>
  (
    (await page
      .locator('.message')
      .last()
      .textContent({ timeout: 3000 })
      .catch(() => '')) ?? ''
  ).trim();
const relier = async (relancer = false) => {
  ({ nav, page } = await relierAppareil({ serie, langue: null, relancer }));
  brancher();
  await dormir(800);
};
/** « Ouvrir avec » sur un fichier de Téléchargements, UniPos Plan déjà ouvert. */
async function ouvrirAvec(f) {
  await nav.close();
  sh(
    `am start -a android.intent.action.VIEW -d ${uri[f]} -t application/octet-stream --grant-read-uri-permission -n ${PAQUET}/.MainActivity`,
  );
  await dormir(3500);
  await relier();
}

try {
  // 1. « Partager », programme fermé, avec la vraie liste d'Android.
  console.log('\n1. Partager');
  const propose = sh(`cmd package query-activities --brief -a android.intent.action.SEND -t application/octet-stream`).includes(PAQUET);
  sh(`am force-stop ${PAQUET}`);
  sh(
    `am start -a android.intent.action.SEND -t application/octet-stream --eu android.intent.extra.STREAM ${uri['essai-partage.unipos']} --grant-read-uri-permission`,
  );
  await dormir(2500);
  // Taille de l'écran tel qu'il est tourné (« wm size » donne celle de l'appareil debout : écran couché,
  // la liste ne défilait pas et UniPos Plan restait caché, nuit du 16/11/2026).
  const taille = /cur=(\d+)x(\d+)/.exec(sh('dumpsys window displays')) ?? /(\d+)x(\d+)/.exec(sh('wm size'));
  const [l, h] = [+taille[1], +taille[2]];
  let choix;
  for (let i = 0; i < 8 && !choix; i++) {
    choix = ecran().find((x) => x.texte === 'UniPos Plan');
    if (!choix) {
      sh(`input swipe ${l / 2} ${h * 0.8} ${l / 2} ${h * 0.35} 400`);
      await dormir(900);
    }
  }
  if (choix) {
    tap(choix);
    await dormir(1500);
    const une = ecran().find((x) => /^(Une seule fois|Juste une fois|Just once)$/i.test(x.texte));
    if (une) tap(une);
  } else sh('input keyevent KEYCODE_BACK');
  await dormir(4000);
  await relier();
  const nPartage = await symboles();
  controle(
    propose && !!choix && (await titre()).startsWith('essai-partage'),
    `« Partager » › UniPos Plan (programme fermé) : ${propose ? 'proposé' : 'PAS proposé'}, ouvert sur « ${await titre()} » (${nPartage} symboles)`,
  );

  // 2. « Enregistrer » d'un dossier reçu : la fenêtre d'Android, jamais une écriture en silence.
  console.log('\n2. Enregistrer un dossier reçu');
  await page.evaluate(() => document.querySelectorAll('nav.onglets-principaux button')[0].click());
  await dormir(600);
  await page.evaluate(() => [...document.querySelectorAll('.gros-bouton')].find((b) => b.textContent.trim() === 'Enregistrer')?.click());
  await dormir(3500);
  const xml = vue();
  const fenetre = /documentsui/.test(xml);
  if (fenetre) sh('input keyevent KEYCODE_BACK');
  await dormir(2000);
  const apres = await message();
  controle(
    fenetre && !/enregistr/i.test(apres.replace(/pas enregistr/i, '')),
    `la fenêtre « Enregistrer sous » d’Android vient (${fenetre ? 'oui' : 'non'}) ; « Annuler » n’écrit rien${apres ? ` (message : « ${apres} »)` : ''}`,
  );

  // 3. Fichier abîmé reçu : message, le dossier ouvert reste.
  console.log('\n3. Fichier abîmé reçu');
  const avantAbime = await titre();
  await ouvrirAvec('essai-abime.unipos');
  const msgAbime = await message();
  controle(
    (await titre()) === avantAbime && msgAbime.length > 0,
    `message « ${msgAbime || 'aucun'} », le dossier « ${await titre()} » reste ouvert`,
  );

  // 4. Fichier Trikker reçu par « Ouvrir avec ».
  console.log('\n4. Fichier Trikker reçu');
  await ouvrirAvec('essai-reception.trik');
  const msgTrik = await message();
  const nTrik = await symboles();
  controle(/Trikker/.test(msgTrik) && nTrik > 3, `« ${await titre()} » : ${nTrik} symboles, message « ${msgTrik.split('\n')[0]} »`);

  // 5. Mise à jour en plein travail : l'import n'est pas enregistré. Comme npm run android :
  // arrière-plan, puis installation par-dessus (le programme est arrêté sans prévenir).
  console.log('\n5. Mise à jour en plein travail');
  const titreTravail = await titre();
  const avantMaj = await listerSauvegardes(page);
  const t0 = Date.now();
  let sauvee = null;
  while (Date.now() - t0 < 110000 && !sauvee) {
    await dormir(5000);
    sauvee = (await listerSauvegardes(page)).find((s) => !avantMaj.some((a) => a.fichier === s.fichier));
  }
  // Un changement de plus juste avant la mise à jour : supprimer le dernier symbole touché.
  const cible = page.locator('g.symbole-schema').last();
  await cible.click({ force: true }).catch(() => {});
  await page.keyboard.press('Delete');
  await dormir(600);
  const nAvantMaj = await page.locator('g.symbole-schema').count();
  const cles = await page.evaluate(() =>
    Object.keys(localStorage)
      .filter((k) => !k.startsWith('unipos-plan.reprise'))
      .sort()
      .join(','),
  );
  await nav.close();
  sh('input keyevent KEYCODE_HOME');
  await dormir(3000);
  adb('install', '-r', APK);
  const toujours = sh(`pidof ${PAQUET} || true`).trim();
  await relier(true);
  const reprise = page.locator('.fenetre-reprise');
  await reprise.waitFor({ timeout: 10000 }).catch(() => {});
  const question = await reprise
    .locator('.reprise-texte')
    .textContent()
    .catch(() => null);
  await reprise
    .getByRole('button', { name: 'Reprendre', exact: true })
    .click()
    .catch(() => {});
  await dormir(1500);
  const nRepris = await symboles();
  const clesApres = await page.evaluate(() =>
    Object.keys(localStorage)
      .filter((k) => !k.startsWith('unipos-plan.reprise'))
      .sort()
      .join(','),
  );
  const sauvegardesApres = await listerSauvegardes(page);
  controle(
    !toujours &&
      !!question &&
      nRepris === nAvantMaj &&
      (await titre()).replace(' •', '').replace(/.unipos$/, '') === titreTravail.replace(' •', '').replace(/.unipos$/, ''),
    `après la mise à jour${toujours ? ' (programme PAS arrêté)' : ''} : « ${question ?? 'aucune question'} » ; « Reprendre » rend « ${await titre()} » (avant : « ${titreTravail} »), ${nRepris} symboles sur ${nAvantMaj}, même le changement fait juste avant (sauvegarde auto ${sauvee ? 'écrite' : 'jamais écrite'})`,
  );
  controle(
    clesApres === cles && avantMaj.every((a) => sauvegardesApres.some((s) => s.fichier === a.fichier)),
    `réglages gardés (${cles.split(',').length} réglages) et sauvegardes d’avant toutes là (${sauvegardesApres.length})`,
  );
} catch (e) {
  controle(false, `arrêt de l’essai : ${e.message.split('\n')[0]}`);
}
controle(erreurs.length === 0, `aucune erreur dans la page${erreurs.length ? ` : ${[...new Set(erreurs)].join(' | ')}` : ''}`);

// Remise en état.
const effacees = await effacerSauvegardesEssai(page, sauvegardesAvant).catch(() => 0);
await remettreStockage(page, stockage).catch(() => {});
await page
  .evaluate(() => Object.keys(localStorage).forEach((k) => k.startsWith('unipos-plan.reprise') && localStorage.removeItem(k)))
  .catch(() => {});
await dormir(5000); // laisser Android écrire le stockage avant l'arrêt
await nav.close().catch(() => {});
for (const f of FICHIERS) {
  sh(`rm -f /sdcard/Download/${f}`);
  sh(`am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d file:///sdcard/Download/${f} > /dev/null`);
}
({ nav, page } = await relierAppareil({ serie, langue: null, relancer: true }));
await dormir(1500);
if ((await page.locator('.fenetre-reprise').count()) > 0)
  await page.locator('.fenetre-reprise').getByRole('button', { name: 'Non', exact: true }).click();
console.log(
  `\nRemis comme avant : fichiers d’essai et stockage, ${effacees} sauvegarde(s) d’essai effacée(s) ; ouvert : « ${await page.title()} » (au départ : « ${titreDepart} »).`,
);
console.log(echecs ? `${echecs} échec(s) sur ${etape} vérifications.` : `Tout est bon (${etape} vérifications).`);
await nav.close();
process.exit(echecs ? 1 : 0);
