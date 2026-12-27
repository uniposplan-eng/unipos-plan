// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Essai des mises à jour comme les gens les feront, sur un émulateur :
//   version d'essai (signée avec la clé de l'auteur) → version publiée → version suivante → retour
//   à la version d'essai, chaque fois installée par-dessus, en plein travail pas enregistré.
// Vérifié à chaque fois : pas de plantage, la question « Reprendre le travail » arrive dans la
// langue choisie (néerlandais pour l'essai), et à la fin, dans la version d'essai : même dossier,
// mêmes symboles, réglages et sauvegardes automatiques gardés.
// La version publiée n'est pas débogable : on la lit par ce qui est écrit à l'écran (uiautomator).
//
//   node outils/essai-emulateur-mise-a-jour.mjs <émulateur> <publiée.apk> <suivante.apk>

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PAQUET, adb, android, racine } from './android-projet.mjs';
import { relierAppareil, listerSauvegardes } from './appareil.mjs';

const [serie, publiee, suivante] = process.argv.slice(2);
if (!serie?.startsWith('emulator-') || !publiee || !suivante)
  throw new Error('usage : node outils/essai-emulateur-mise-a-jour.mjs emulator-5554 publiée.apk suivante.apk');
const essai = path.join(android, 'app', 'build', 'outputs', 'apk', 'universal', 'debug', 'app-universal-debug.apk');
const sh = (...a) => execFileSync(adb, ['-s', serie, ...a], { encoding: 'utf8', timeout: 120000 }).trim();
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const nl = JSON.parse(fs.readFileSync(path.join(racine, 'src', 'langues', 'nl.json'), 'utf8'));
const empreinte = (fr) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < fr.length; i++) h = Math.imul(h ^ fr.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(36);
};
const NL = (fr) => nl[empreinte(fr)] ?? fr;
const resultats = [];
const controle = (ok, texte) => {
  resultats.push(ok);
  console.log(`${ok ? 'BON ' : 'RATÉ'} ${texte}`);
};
const ecran = () => {
  sh('shell', 'timeout 25 uiautomator dump /sdcard/ecran.xml >/dev/null 2>&1 || true');
  const xml = sh('exec-out', 'cat /sdcard/ecran.xml');
  return [...xml.matchAll(/<node [^>]*?>/g)].map(([n]) => {
    const att = (k) => n.match(new RegExp(` ${k}="([^"]*)"`))?.[1] ?? '';
    const [x1, y1, x2, y2] = (att('bounds').match(/\d+/g) ?? [0, 0, 0, 0]).map(Number);
    return {
      texte: (att('text') || att('content-desc'))
        .replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'"),
      x: (x1 + x2) >> 1,
      y: (y1 + y2) >> 1,
    };
  });
};
const installer = (apk) => {
  const r = sh('install', '-r', '-d', apk);
  if (!/Success/.test(r)) throw new Error(`installation refusée : ${r}`);
};

// 0. Départ : version d'essai, néerlandais, sauvegarde chaque minute, un dossier reçu pas enregistré.
installer(essai);
let { nav, page } = await relierAppareil({ serie, langue: null });
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
// Réglages écrits avant de recharger la page : ils ne sont lus qu'au démarrage.
await page.evaluate(() => {
  const r = JSON.parse(localStorage.getItem('unipos-plan.reglages') ?? '{}');
  localStorage.setItem('unipos-plan.reglages', JSON.stringify({ ...r, sauvegardes: { actif: true, minutes: 1 } }));
  localStorage.setItem('unipos-plan.langue', 'nl');
  Object.keys(localStorage).forEach((k) => k.startsWith('unipos-plan.reprise') && localStorage.removeItem(k));
});
await page.reload();
await dormir(3000);
await page.waitForSelector('nav.onglets-principaux', { timeout: 30000 });
const brouillon = fs.mkdtempSync(path.join(os.tmpdir(), 'unipos-maj-'));
fs.copyFileSync(path.join(racine, 'src', 'guides', 'exemples', 'maison-dupont.unipos'), path.join(brouillon, 'essai-maj.unipos'));
sh('push', path.join(brouillon, 'essai-maj.unipos'), '/sdcard/Download/essai-maj.unipos');
fs.rmSync(brouillon, { recursive: true, force: true });
sh('shell', 'am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d file:///sdcard/Download/essai-maj.unipos > /dev/null');
await dormir(2500);
const id = /_id=(\d+)/.exec(
  sh('shell', `content query --uri content://media/external/file --projection _id --where "_display_name='essai-maj.unipos'"`),
)?.[1];
await nav.close();
sh(
  'shell',
  `am start -a android.intent.action.VIEW -d content://media/external/file/${id} -t application/octet-stream --grant-read-uri-permission -n ${PAQUET}/.MainActivity`,
);
await dormir(4000);
({ nav, page } = await relierAppareil({ serie, langue: null, relancer: false }));
page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
await page.evaluate(() => document.querySelectorAll('nav.onglets-principaux button')[1]?.click());
await dormir(800);
// Un vrai changement pas enregistré : choisir le dernier symbole et appuyer sur « Suppr ».
const symbolesRecus = await page.evaluate(() => document.querySelectorAll('g.symbole-schema').length);
await page.evaluate(async () => {
  const g = [...document.querySelectorAll('g.symbole-schema')].pop();
  const r = g.getBoundingClientRect();
  const ou = { bubbles: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, pointerId: 1, isPrimary: true, button: 0 };
  for (const type of ['pointerdown', 'pointerup']) g.dispatchEvent(new PointerEvent(type, ou));
  g.dispatchEvent(new MouseEvent('click', ou));
  await new Promise((f) => setTimeout(f, 400));
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
});
await dormir(800);
const symboles = await page.evaluate(() => document.querySelectorAll('g.symbole-schema').length);
// Le dernier symbole est l'onduleur : son câble de sortie part avec lui (deux symboles, 18/12/2026).
if (symboles >= symbolesRecus || symboles < symbolesRecus - 2)
  throw new Error(`la modification d'essai n'a pas pris (${symbolesRecus} → ${symboles} symboles)`);
const titre = (await page.title()).split(' – ')[0];
const reglages = await page.evaluate(() => localStorage.getItem('unipos-plan.reglages'));
const avant = await listerSauvegardes(page);
let sauvee = null;
for (let t = 0; t < 24 && !sauvee; t++) {
  await dormir(5000);
  sauvee = (await listerSauvegardes(page)).find((s) => !avant.some((a) => a.fichier === s.fichier));
}
controle(
  symboles > 3 && !!sauvee,
  `départ (version d'essai, néerlandais) : « ${titre} », ${symboles} symboles, sauvegarde automatique ${sauvee ? 'écrite' : 'PAS écrite'}`,
);
await nav.close();

// 1 et 2. Version publiée puis version suivante, par-dessus, en plein travail.
const reponseReprise = NL('Reprendre');
for (const [nom, apk] of [
  ['version publiée', publiee],
  ['version suivante', suivante],
]) {
  sh('shell', 'input keyevent KEYCODE_HOME');
  await dormir(3000);
  sh('logcat', '-b', 'crash', '-c');
  installer(apk);
  const version = sh('shell', `dumpsys package ${PAQUET} | grep versionName`).trim();
  sh('shell', `monkey -p ${PAQUET} -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1`);
  let vu = [];
  let bouton = null;
  for (let t = 0; t < 10 && !bouton; t++) {
    await dormir(2000);
    vu = ecran();
    bouton = vu.find((e) => e.texte.trim() === reponseReprise);
  }
  const question = vu.find((e) => e.texte.includes('essai-maj'))?.texte ?? '';
  const titreNl = vu.some((e) => e.texte.trim() === NL('Reprendre le travail'));
  const plantage = sh('logcat', '-d', '-b', 'crash');
  controle(
    !!bouton && titreNl && !plantage,
    `${nom} (${version}) installée par-dessus : ${plantage ? 'PLANTAGE' : 'pas de plantage'}, fenêtre « ${NL('Reprendre le travail')} » ${titreNl ? 'en néerlandais' : 'ABSENTE'}${question ? ` (« ${question.slice(0, 90)}… »)` : ''}`,
  );
  if (bouton) sh('shell', `input tap ${bouton.x} ${bouton.y}`);
  await dormir(70000); // une sauvegarde automatique de plus avant la mise à jour suivante
}

// 3. Retour à la version d'essai par-dessus : tout vérifier de près.
sh('shell', 'input keyevent KEYCODE_HOME');
await dormir(3000);
installer(essai);
({ nav, page } = await relierAppareil({ serie, langue: null, relancer: true }));
page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
await page.waitForSelector('.fenetre-reprise', { timeout: 10000 }).catch(() => {});
await page.evaluate(
  (nom) => [...document.querySelectorAll('.fenetre-reprise button')].find((b) => b.textContent.trim() === nom)?.click(),
  reponseReprise,
);
await dormir(1500);
await page.evaluate(() => document.querySelectorAll('nav.onglets-principaux button')[1]?.click());
await dormir(800);
const symbolesFin = await page.evaluate(() => document.querySelectorAll('g.symbole-schema').length);
const titreFin = (await page.title()).split(' – ')[0];
const langueFin = await page.evaluate(() => localStorage.getItem('unipos-plan.langue'));
const reglagesFin = await page.evaluate(() => localStorage.getItem('unipos-plan.reglages'));
const sauvegardesFin = await listerSauvegardes(page);
const net = (s) => s.replace(' •', '').replace(/\.unipos$/, '');
controle(
  symbolesFin === symboles &&
    net(titreFin) === net(titre) &&
    langueFin === 'nl' &&
    reglagesFin === reglages &&
    sauvegardesFin.length > avant.length,
  `retour à la version d'essai : « ${titreFin} », ${symbolesFin} symboles sur ${symboles}, langue ${langueFin}, réglages ${reglagesFin === reglages ? 'identiques' : 'CHANGÉS'}, ${sauvegardesFin.length} sauvegardes (départ ${avant.length})`,
);
controle(!erreurs.length, `erreurs de la page : ${erreurs.length ? erreurs.join(' ; ') : 'aucune'}`);

// Rangement : fichier d'essai, langue française, note de reprise.
await page.evaluate(() => {
  localStorage.setItem('unipos-plan.langue', 'fr');
  Object.keys(localStorage).forEach((k) => k.startsWith('unipos-plan.reprise') && localStorage.removeItem(k));
});
await dormir(3000);
await nav.close();
sh('shell', 'rm -f /sdcard/Download/essai-maj.unipos');
console.log(`\n${resultats.filter(Boolean).length} sur ${resultats.length} bons`);
if (resultats.includes(false)) process.exitCode = 1;
