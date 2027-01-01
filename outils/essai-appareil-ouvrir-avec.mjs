// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// « Ouvrir avec » sur le vrai appareil Android (13/11/2026) : un dossier .unipos mis dans
// Téléchargements est ouvert comme le ferait « Mes fichiers » ou une pièce jointe (fenêtre
// « Ouvrir avec » d'Android, toucher « UniPos Plan », « Une seule fois ») :
// 1. Android propose UniPos Plan pour un fichier sans type connu ;
// 2. programme fermé : il démarre sur ce dossier ;
// 3. programme ouvert : il passe à ce dossier ;
// 4. travail pas enregistré : la question vient d'abord, « Annuler » garde le travail.
// À la fin : fichier d'essai, sauvegardes d'essai et note de reprise effacés, programme relancé.
//   node outils/essai-appareil-ouvrir-avec.mjs
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { racine } from './commun.mjs';
import { ADB, PAQUET, effacerSauvegardesEssai, listerSauvegardes, relierAppareil, serieAppareil } from './appareil.mjs';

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
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
let echecs = 0;
let etape = 0;
const controle = (ok, texte) => {
  etape++;
  if (!ok) echecs++;
  console.log(`  ${ok ? 'OK    ' : 'ÉCHEC '} ${etape}. ${texte}`);
};
const ecran = () =>
  [...sh('uiautomator dump /sdcard/u.xml > /dev/null 2>&1; cat /sdcard/u.xml; rm -f /sdcard/u.xml').matchAll(/<node [^>]*>/g)].map(
    ([x]) => {
      const a = (k) => new RegExp(` ${k}="([^"]*)"`).exec(x)?.[1] ?? '';
      const b = /\[(\d+),(\d+)\]\[(\d+),(\d+)\]/.exec(a('bounds'));
      return { texte: a('text'), x: b ? (+b[1] + +b[3]) / 2 : 0, y: b ? (+b[2] + +b[4]) / 2 : 0 };
    },
  );
const tap = (n) => sh(`input tap ${Math.round(n.x)} ${Math.round(n.y)}`);

// Le premier exemple, mis dans Téléchargements sous un nom d'essai.
const NOM = 'essai-ouvrir-avec.unipos';
const doc = JSON.parse(fs.readFileSync(path.join(racine, 'src', 'guides', 'exemples', 'maison-dupont.unipos'), 'utf8'));
let total = 0;
const compter = (x) => (total++, (x.enfants ?? []).forEach(compter));
compter(doc.schema);
adb('push', path.join(racine, 'src', 'guides', 'exemples', 'maison-dupont.unipos'), `/sdcard/Download/${NOM}`);
sh(`am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d file:///sdcard/Download/${NOM} > /dev/null`);
await dormir(2000);
const id = /_id=(\d+)/.exec(sh(`content query --uri content://media/external/file --projection _id --where "_display_name='${NOM}'"`))?.[1];
const URI = `content://media/external/file/${id}`;

let { nav, page } = await relierAppareil({ serie, langue: null, relancer: sh(`pidof ${PAQUET} || true`).trim() === '' });
const titreDepart = await page.title();
if (titreDepart.includes('•')) {
  console.log(`Le dossier ouvert (« ${titreDepart} ») a du travail non enregistré : essai arrêté pour ne rien perdre.`);
  sh(`rm -f /sdcard/Download/${NOM}`);
  await nav.close();
  process.exit(1);
}
const sauvegardes = await listerSauvegardes(page);
await nav.close();

/** Envoie le fichier par la fenêtre « Ouvrir avec » d'Android, puis relie la page. */
async function envoyer() {
  sh(`am start -a android.intent.action.VIEW -d ${URI} -t application/octet-stream --grant-read-uri-permission`);
  await dormir(2500);
  let e = ecran();
  const choix = e.find((x) => x.texte === 'UniPos Plan');
  if (choix) {
    tap(choix);
    await dormir(1500);
    e = ecran();
    const une = e.find((x) => /^(Une seule fois|Juste une fois|Just once)$/i.test(x.texte));
    if (une) tap(une);
  }
  await dormir(4000);
  ({ nav, page } = await relierAppareil({ serie, langue: null, relancer: false }));
  await dormir(800);
  return !!choix;
}
const resultat = async () => `« ${await page.title()} », ${await page.locator('g.symbole-schema').count()} symboles`;

try {
  const offert = sh(`cmd package query-activities --brief -a android.intent.action.VIEW -d ${URI} -t application/octet-stream`).includes(
    PAQUET,
  );
  controle(offert, 'Android propose UniPos Plan pour un fichier .unipos sans type connu');

  sh(`am force-stop ${PAQUET}`);
  const propose = await envoyer();
  const froid = await page.title();
  controle(
    propose && froid.startsWith(NOM),
    `programme fermé : « Ouvrir avec » › UniPos Plan le démarre sur ce dossier (${await resultat()})`,
  );

  await page.evaluate(() => document.querySelectorAll('nav.onglets-principaux button')[0].click());
  await dormir(500);
  await page.evaluate(() =>
    [...document.querySelectorAll('.gros-bouton')].find((b) => b.textContent.trim().startsWith('Nouveau'))?.click(),
  );
  await dormir(800);
  await nav.close();
  await envoyer();
  controle((await page.title()).startsWith(NOM), `programme ouvert sur un autre dossier : il passe à ce dossier (${await resultat()})`);

  await page.evaluate(() => document.querySelectorAll('nav.onglets-principaux button')[0].click());
  await dormir(500);
  const champ = page.locator('.onglet-document input:not([type]), .onglet-document input[type="text"]').first();
  await champ.fill('Essai pas enregistré');
  await dormir(500);
  sh(`am start -a android.intent.action.VIEW -d ${URI} -t application/octet-stream --grant-read-uri-permission -n ${PAQUET}/.MainActivity`);
  await dormir(3000);
  const e = ecran();
  const question = e.find((x) => /pas enregistré/.test(x.texte));
  const annuler = e.filter((x) => x.texte === 'Annuler').at(-1);
  if (annuler) tap(annuler);
  await dormir(1500);
  controle(
    !!question && (await champ.inputValue()) === 'Essai pas enregistré',
    `travail pas enregistré : la question « ${question?.texte ?? 'aucune'} » vient d'abord, « Annuler » garde le travail`,
  );
} catch (e) {
  controle(false, `arrêt de l’essai : ${e.message.split('\n')[0]}`);
}

// Remise en état : sauvegardes et note de reprise de l'essai, fichier d'essai, programme relancé.
const effacees = await effacerSauvegardesEssai(page, sauvegardes).catch(() => 0);
await page
  .evaluate(() => Object.keys(localStorage).forEach((k) => k.startsWith('unipos-plan.reprise') && localStorage.removeItem(k)))
  .catch(() => {});
await dormir(5000); // laisser Android écrire le stockage avant l'arrêt
await nav.close().catch(() => {});
sh(`rm -f /sdcard/Download/${NOM}`);
sh(`am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d file:///sdcard/Download/${NOM} > /dev/null`);
({ nav, page } = await relierAppareil({ serie, langue: null, relancer: true }));
console.log(
  `\nRemis comme avant : fichier d’essai effacé, ${effacees} sauvegarde(s) d’essai effacée(s) ; ouvert : « ${await page.title()} ».`,
);
console.log(echecs ? `${echecs} échec(s) sur ${etape} vérifications.` : `Tout est bon (${etape} vérifications).`);
await nav.close();
process.exit(echecs ? 1 : 0);
