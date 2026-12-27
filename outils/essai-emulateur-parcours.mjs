// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Essai du vrai parcours d'un utilisateur sur un appareil Android simulé (émulateur) ou d'essai :
// télécharger l'APK depuis une page web avec Chrome, autoriser l'installation, installer, ouvrir.
// Les boutons sont touchés d'après ce qui est écrit à l'écran (comme une personne), et chaque
// écran rencontré est noté : c'est la liste des étapes que verront les gens.
// Ne jamais lancer sur un vrai appareil de l'utilisateur : l'essai efface Chrome et l'appli et
// change le réglage « sources inconnues » (réservé aux émulateurs).
//
//   node outils/essai-emulateur-parcours.mjs <émulateur, ex. emulator-5554> <fichier.apk> [--garder]
//   --garder : ne désinstalle pas l'appli avant (essai de mise à jour par-dessus)
//   --depuis-fichiers : l'APK est touché dans l'appli « Fichiers » (sans Chrome)

import { execFileSync } from 'node:child_process';
import { createReadStream, statSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { PAQUET, adb } from './android-projet.mjs';

const [serie, apk] = process.argv.slice(2);
const garder = process.argv.includes('--garder');
// --depuis-fichiers : l'APK est déjà dans Téléchargements (copié par câble, autre navigateur) et on le
// touche dans l'appli « Fichiers » au lieu de passer par Chrome.
const depuisFichiers = process.argv.includes('--depuis-fichiers');
if (!serie?.startsWith('emulator-') || !apk)
  throw new Error('usage : node outils/essai-emulateur-parcours.mjs emulator-5554 fichier.apk [--garder]');
// Limite de temps : un appareil figé arrête l'essai au lieu de le bloquer.
const sh = (...a) => execFileSync(adb, ['-s', serie, ...a], { encoding: 'utf8', timeout: 60000 }).trim();
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

/** Éléments visibles à l'écran : texte, description, case cochée, centre. */
export function lireEcran(s = sh) {
  s('shell', 'timeout 25 uiautomator dump /sdcard/ecran.xml >/dev/null 2>&1 || true');
  const xml = s('exec-out', 'cat /sdcard/ecran.xml');
  return [...xml.matchAll(/<node [^>]*?>/g)].map(([n]) => {
    const att = (k) => n.match(new RegExp(` ${k}="([^"]*)"`))?.[1] ?? '';
    const [x1, y1, x2, y2] = (att('bounds').match(/\d+/g) ?? [0, 0, 0, 0]).map(Number);
    const deco = (t) =>
      t
        .replace(/&amp;/g, '&')
        .replace(/&#39;|&apos;/g, "'")
        .replace(/&quot;/g, '"');
    return {
      texte: deco(att('text') || att('content-desc')),
      id: att('resource-id'),
      cochable: att('checkable') === 'true',
      coche: att('checked') === 'true',
      x: (x1 + x2) >> 1,
      y: (y1 + y2) >> 1,
    };
  });
}

// Ce qu'une personne touche, dans l'ordre de préférence (anglais et français).
const BOUTONS = [
  /^(Use without an account|Utiliser sans compte|Utiliser l'appli sans compte)$/i,
  /^(Accept & continue|Accepter et continuer|J'accepte|Accepter)$/i,
  /^(No thanks|Non merci|Non, merci|Plus tard|Not now|Pas maintenant)$/i,
  /^(Allow|Autoriser|ALLOW|AUTORISER)$/,
  /^(Open|Ouvrir)$/i,
  /^(Got it|OK|J'ai compris)$/i,
  /^(Download|Télécharger)$/i,
  /^(Download anyway|Télécharger quand même|Keep|Conserver)$/i,
  /^(Settings|Paramètres)$/i,
  /^(Install|Installer|Update|Mettre à jour)$/i,
  /^(Install anyway|Installer quand même|Update anyway)$/i,
  /^(Don't send|Ne pas envoyer)$/i,
  /^(Continue|Continuer)$/i,
];

// Petite page de téléchargement servie par le PC (vu de l'émulateur : 10.0.2.2).
const nom = path.basename(apk);
const serveur = http
  .createServer((req, res) => {
    if (req.url === `/${encodeURIComponent(nom)}`) {
      res.writeHead(200, { 'Content-Type': 'application/vnd.android.package-archive', 'Content-Length': statSync(apk).size });
      createReadStream(apk).pipe(res);
    } else {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(
        `<!doctype html><meta name="viewport" content="width=device-width"><h1>UniPos Plan</h1><p><a id="apk" href="/${encodeURIComponent(nom)}" style="font-size:40px">Télécharger</a></p>`,
      );
    }
  })
  .listen(8765);

const etapes = [];
try {
  if (!garder) execFileSync(adb, ['-s', serie, 'uninstall', PAQUET], { stdio: 'ignore' });
} catch {
  /* pas installée */
}
const versionAvant = sh('shell', `dumpsys package ${PAQUET} | grep versionName || true`);
sh('logcat', '-b', 'crash', '-c');
sh('shell', 'pm clear com.android.chrome');
sh('shell', 'rm -f /sdcard/Download/*.apk');
sh('shell', 'appops set com.android.chrome REQUEST_INSTALL_PACKAGES default');
let fichierTouche = false;
if (depuisFichiers) {
  sh('push', apk, `/sdcard/Download/${nom}`);
  sh('shell', `am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d file:///sdcard/Download/${nom} > /dev/null`);
  const fichiers = sh('shell', 'pm list packages documentsui').split(/\s+/)[0].replace('package:', '').trim();
  sh('shell', `monkey -p ${fichiers} -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1`);
  etapes.push('Appli « Fichiers » ouverte');
} else sh('shell', 'am start -a android.intent.action.VIEW -d http://10.0.2.2:8765/ com.android.chrome');
let fini = false;
let dernier = '';
let page = false;
// Limite en temps : un gros fichier se télécharge lentement dans un émulateur.
const finEssai = Date.now() + 12 * 60000;
for (let tour = 0; Date.now() < finEssai && !fini; tour++) {
  await dormir(2500);
  const ecran = lireEcran();
  const devant = sh('shell', 'dumpsys window | grep mCurrentFocus || true');
  if (devant.includes(PAQUET)) {
    const version = sh('shell', `dumpsys package ${PAQUET} | grep versionName || true`);
    if (!garder || version !== versionAvant) {
      fini = true;
      break;
    }
  }
  const textes = ecran.map((e) => e.texte).filter(Boolean);
  if (depuisFichiers && !fichierTouche) {
    const f = ecran.find((e) => e.texte === nom);
    const dossier = ecran.find((e) => /^(Téléchargements|Downloads)$/.test(e.texte));
    if (f) {
      fichierTouche = true;
      etapes.push(`Fichiers : toucher « ${nom} »`);
      sh('shell', `input tap ${f.x} ${f.y}`);
      continue;
    }
    if (dossier) {
      etapes.push(`Fichiers : toucher « ${dossier.texte} »`);
      sh('shell', `input tap ${dossier.x} ${dossier.y}`);
      continue;
    }
  }
  // Page de téléchargement affichée : toucher le lien.
  const lien = ecran.find((e) => e.texte === 'Télécharger' && !page);
  if (lien && textes.includes('UniPos Plan')) {
    page = true;
    etapes.push('Page web : toucher « Télécharger »');
    sh('shell', `input tap ${lien.x} ${lien.y}`);
    continue;
  }
  // Page d'essai en http (pas https comme GitHub) : Chrome demande une confirmation de plus.
  if (textes.some((x) => /façon sécurisée|can't be downloaded securely|securely/i.test(x))) {
    const garderFichier = ecran.find((e) => /^(Enregistrer|Keep|Conserver)$/i.test(e.texte));
    if (garderFichier) {
      etapes.push('(propre à l’essai, page en http) Chrome : « Enregistrer » le fichier quand même');
      sh('shell', `input tap ${garderFichier.x} ${garderFichier.y}`);
      continue;
    }
  }
  // Réglage « Autoriser cette source » : l'interrupteur, puis retour.
  const autoriser = ecran.find((e) => /^(Allow from this source|Autoriser cette source|Autoriser depuis cette source)$/i.test(e.texte));
  if (autoriser) {
    const inter = ecran.find((e) => (/switch/i.test(e.id) || e.cochable) && !e.coche);
    if (inter) {
      etapes.push(`Réglage : « ${autoriser.texte} » activé`);
      sh('shell', `input tap ${inter.x} ${inter.y}`);
      await dormir(2500);
    }
    // Android récent revient seul à l'installation après l'activation : « retour » l'annulerait.
    if (lireEcran().some((e) => /^(Allow from this source|Autoriser cette source|Autoriser depuis cette source)$/i.test(e.texte))) {
      etapes.push('Réglage encore affiché : toucher « retour »');
      sh('shell', 'input keyevent KEYCODE_BACK');
    }
    continue;
  }
  let touche = null;
  // Le lien de la page n'est touché qu'une fois (plus haut) : ici, seulement les boutons de Chrome et d'Android.
  const surPage = textes.includes('UniPos Plan');
  for (const motif of BOUTONS) {
    touche = ecran.find((e) => motif.test(e.texte.trim()) && !(surPage && e.texte.trim() === 'Télécharger'));
    if (touche) break;
  }
  const resume = textes
    .filter((t) => t.length > 3 && t.length < 160)
    .slice(0, 6)
    .join(' | ');
  if (touche) {
    etapes.push(`Écran « ${resume} » : toucher « ${touche.texte} »`);
    sh('shell', `input tap ${touche.x} ${touche.y}`);
    dernier = '';
  } else if (resume !== dernier) {
    etapes.push(`(attente) ${resume}`);
    dernier = resume;
  }
}
serveur.close();
console.log('Étapes vues :');
for (const [i, e] of etapes.entries()) console.log(`${i + 1}. ${e}`);
if (!fini) {
  console.log('ÉCHEC : l’appli n’a pas été ouverte après le parcours');
  process.exitCode = 1;
} else {
  await dormir(6000);
  const plantage = sh('logcat', '-d', '-b', 'crash');
  const textes = lireEcran().map((e) => e.texte);
  const version = sh('shell', `dumpsys package ${PAQUET} | grep versionName`).trim();
  console.log(`Appli ouverte (${version}) ; plantages : ${plantage ? plantage.split('\n').length + ' lignes' : 'aucun'}`);
  console.log(
    `Écran de l’appli : ${textes
      .filter((t) => t && t.length < 40)
      .slice(0, 12)
      .join(' | ')}`,
  );
}
