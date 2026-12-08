// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Premier démarrage de la version publiée sur un émulateur, comme sur un appareil neuf : appli
// installée de zéro, aucune donnée. Vérifié : installation acceptée, pas de plantage, l'écran
// principal s'affiche, dans la langue de l'appareil (français, néerlandais ou allemand), et
// rien ne déborde avec le texte d'Android agrandi (--texte=1.3 par exemple).
// La version publiée n'est pas débogable : on lit ce qui est écrit à l'écran (uiautomator).
//
//   node outils/essai-emulateur-demarrage.mjs <émulateur> <fichier.apk> [--texte=1.3] [--langue-appli=de-DE]

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { PAQUET, adb, racine } from './android-projet.mjs';

const [serie, apk] = process.argv.slice(2);
if (!serie?.startsWith('emulator-') || !apk)
  throw new Error('usage : node outils/essai-emulateur-demarrage.mjs emulator-5554 fichier.apk [--texte=1.3]');
const texte = process.argv.find((a) => a.startsWith('--texte='))?.slice(8);
// --langue-appli=de-DE : langue propre à l'appli (Android 13 et plus), quand changer celle de
// l'émulateur entier ne prend pas.
const langueAppli = process.argv.find((a) => a.startsWith('--langue-appli='))?.slice(15);
const sh = (...a) => execFileSync(adb, ['-s', serie, ...a], { encoding: 'utf8', timeout: 180000 }).trim();
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const traductions = {
  nl: JSON.parse(fs.readFileSync(path.join(racine, 'src', 'langues', 'nl.json'), 'utf8')),
  de: JSON.parse(fs.readFileSync(path.join(racine, 'src', 'langues', 'de.json'), 'utf8')),
};
const empreinte = (fr) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < fr.length; i++) h = Math.imul(h ^ fr.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(36);
};
const ecran = () => {
  sh('shell', 'timeout 25 uiautomator dump /sdcard/ecran.xml >/dev/null 2>&1 || true');
  return [...sh('exec-out', 'cat /sdcard/ecran.xml').matchAll(/<node [^>]*?>/g)].map(([n]) => {
    const att = (k) => n.match(new RegExp(` ${k}="([^"]*)"`))?.[1] ?? '';
    const [x1, y1, x2, y2] = (att('bounds').match(/\d+/g) ?? [0, 0, 0, 0]).map(Number);
    return { texte: (att('text') || att('content-desc')).replace(/&amp;/g, '&'), x1, x2, y: (y1 + y2) >> 1 };
  });
};

const android = sh('shell', 'getprop ro.build.version.release');
// Langue réelle d'Android 7 et plus : la liste « system_locales » (persist.sys.locale peut dire autre chose).
const liste = sh('shell', 'settings get system system_locales').split(',')[0].trim();
const locale = langueAppli || (liste && liste !== 'null' ? liste : '') || sh('shell', 'getprop persist.sys.locale') || 'en-US';
const langue = /^nl/.test(locale) ? 'nl' : /^de/.test(locale) ? 'de' : 'fr';
const attendu = (fr) => (langue === 'fr' ? fr : (traductions[langue][empreinte(fr)] ?? fr));
const largeur = Number(/(\d+)x\d+/.exec(sh('shell', 'wm size'))[1]);
const webview =
  sh('shell', 'dumpsys package com.google.android.webview | grep versionName | head -1').replace('versionName=', '').trim() ||
  sh('shell', 'dumpsys package com.android.webview | grep versionName | head -1').replace('versionName=', '').trim();
try {
  execFileSync(adb, ['-s', serie, 'uninstall', PAQUET], { stdio: 'ignore' }); // appareil « neuf »
} catch {
  /* pas installée */
}
const reponse = sh('install', apk);
if (texte) sh('shell', `settings put system font_scale ${texte}`);
if (langueAppli) sh('shell', `cmd locale set-app-locales ${PAQUET} --locales ${langueAppli}`);
sh('logcat', '-b', 'crash', '-c');
sh('shell', `monkey -p ${PAQUET} -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1`);
let vu = [];
const onglets = ['Schéma unifilaire', 'Plan de position', 'Imprimer', 'Extra'].map(attendu);
for (let t = 0; t < 20; t++) {
  await dormir(3000);
  vu = ecran();
  // Fenêtre « … s'arrête » d'une autre appli d'Android (Bluetooth de l'émulateur) : la fermer.
  const fermer = vu.find((e) => /^(App sluiten|Close app|Fermer l'application|App schließen)$/.test(e.texte.trim()));
  if (fermer) execFileSync(adb, ['-s', serie, 'shell', 'input', 'tap', String((fermer.x1 + fermer.x2) >> 1), String(fermer.y)]);
  if (onglets.every((o) => vu.some((e) => e.texte.trim() === o))) break;
}
// Seulement les plantages d'UniPos Plan (pas ceux des autres applis de l'émulateur).
const journal = sh('logcat', '-d', '-b', 'crash');
const plantage = journal.includes(`Process: ${PAQUET}`) ? journal : '';
const presents = onglets.filter((o) => vu.some((e) => e.texte.trim() === o));
const deborde = vu.filter((e) => e.texte && (e.x1 < 0 || e.x2 > largeur + 2)).map((e) => e.texte);
if (texte) sh('shell', 'settings put system font_scale 1.0');
const bon = /Success/.test(reponse) && !plantage && presents.length === onglets.length && !deborde.length;
console.log(
  `${bon ? 'BON ' : 'RATÉ'} Android ${android} (${locale}, WebView ${webview || '?'}${texte ? `, texte d'Android à ${Math.round(texte * 100)} %` : ''}) : installation ${/Success/.test(reponse) ? 'acceptée' : `REFUSÉE (${reponse})`}, ${plantage ? 'PLANTAGE' : 'pas de plantage'}, onglets ${presents.length} sur ${onglets.length} en ${langue} (${presents.join(', ')})${deborde.length ? `, hors de l'écran : ${deborde.slice(0, 5).join(', ')}` : ''}`,
);
if (!bon) {
  if (plantage) console.log(plantage.split('\n').slice(0, 12).join('\n'));
  console.log(
    `Écran : ${vu
      .map((e) => e.texte)
      .filter(Boolean)
      .slice(0, 20)
      .join(' | ')}`,
  );
  process.exitCode = 1;
}
