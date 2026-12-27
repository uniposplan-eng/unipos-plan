// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Fait passer UniPos Plan d'un appareil branché à une autre signature (ancienne clé d'essai →
// clé de l'auteur, 14/11/2026) SANS RIEN PERDRE. Android refuse d'installer par-dessus une appli
// signée autrement : il faut désinstaller, ce qui efface ses données. Donc :
//   1. copie complète des données de l'appli sur le PC (essais\donnees-appareils, gardée) ;
//   2. désinstallation, installation de la nouvelle version d'essai (débogable) ;
//   3. remise des données, puis vérification qu'elles sont toutes revenues.
// Les fichiers enregistrés par l'utilisateur hors de l'appli (Documents, Téléchargements…) ne
// sont pas touchés par la désinstallation.
//
//   node outils/changer-signature.mjs <numéro de l'appareil> [fichier.apk]
//   (sans fichier : la version d'essai fabriquée par npm run android)

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { PAQUET, adb, android, racine } from './android-projet.mjs';

const [serie, apkVoulu] = process.argv.slice(2);
if (!serie) throw new Error('usage : node outils/changer-signature.mjs <numéro de l’appareil> [fichier.apk]');
const apk = apkVoulu ?? path.join(android, 'app', 'build', 'outputs', 'apk', 'universal', 'debug', 'app-universal-debug.apk');
if (!existsSync(apk)) throw new Error(`APK introuvable : ${apk}`);
const DONNEES = `/data/user/0/${PAQUET}`;
const sh = (...a) => execFileSync(adb, ['-s', serie, ...a], { encoding: 'utf8' }).trim();
const binaire = (a, input) =>
  execFileSync(adb, ['-s', serie, ...a], { input, maxBuffer: 2 ** 31 - 1, stdio: [input ? 'pipe' : 'ignore', 'pipe', 'pipe'] });
const dormir = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
// Liste « taille chemin » de tous les fichiers de l'appli (caches exceptés), pour comparer avant/après.
const inventaire = () =>
  sh(
    'shell',
    `run-as ${PAQUET} sh -c 'cd ${DONNEES} && find . -type f ! -path "./cache/*" ! -path "./code_cache/*" -exec ls -l {} + 2>/dev/null'`,
  )
    .split('\n')
    .map((l) => l.trim().split(/\s+/))
    .filter((c) => c.length >= 8)
    .map((c) => `${c[4]} ${c.slice(7).join(' ')}`)
    .filter((l) => !/\/(Cache|Code Cache|GPUCache|ShaderCache|GrShaderCache|GraphiteDawnCache)\//.test(l))
    .sort();

// 1. L'appli doit être une version débogable, sinon Android interdit de lire ses données.
try {
  sh('shell', `run-as ${PAQUET} true`);
} catch {
  throw new Error('appli absente ou pas débogable : impossible de copier ses données, rien n’a été touché');
}
if (sh('shell', `pidof ${PAQUET} || true`)) {
  sh('shell', 'input keyevent KEYCODE_HOME'); // passage en arrière-plan : le travail en cours est sauvegardé
  dormir(4000);
}
sh('shell', `am force-stop ${PAQUET}`);
const avant = inventaire();
const archive = binaire(['exec-out', `run-as ${PAQUET} tar cf - -C ${DONNEES} --exclude=./cache --exclude=./code_cache .`]);
const dossier = path.resolve(racine, '..', 'essais', 'donnees-appareils');
mkdirSync(dossier, { recursive: true });
const horodatage = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
const copie = path.join(dossier, `${serie}-${horodatage}.tar`);
writeFileSync(copie, archive);
writeFileSync(`${copie}.liste.txt`, avant.join('\n'));
if (archive.length < 10240 || !avant.length)
  throw new Error(`copie des données suspecte (${archive.length} octets) : rien n’a été désinstallé`);
console.log(`1/3 Données copiées : ${avant.length} fichiers, ${(archive.length / 1048576).toFixed(1)} Mo → ${copie}`);

// 2. Désinstallation et nouvelle version.
sh('uninstall', PAQUET);
const reponse = sh('install', apk);
if (!/Success/.test(reponse)) throw new Error(`installation refusée (${reponse}) ; données gardées dans ${copie}`);
console.log('2/3 Nouvelle version installée');

// 3. Remise des données (appli pas encore lancée), puis vérification.
try {
  sh('shell', `run-as ${PAQUET} true`);
} catch {
  throw new Error(`la nouvelle version n'est pas débogable : données à remettre à la main, gardées dans ${copie}`);
}
binaire(['exec-in', `run-as ${PAQUET} tar xf - -C ${DONNEES}`], readFileSync(copie));
const apres = inventaire();
const manquants = avant.filter((l) => !apres.includes(l));
if (manquants.length) {
  console.log(`ATTENTION : ${manquants.length} fichiers pas revenus à l'identique (copie gardée : ${copie}) :`);
  for (const l of manquants.slice(0, 10)) console.log(`  ${l}`);
  process.exitCode = 1;
} else console.log(`3/3 Données remises : ${apres.length} fichiers, tous identiques (taille et nom)`);
sh('shell', `monkey -p ${PAQUET} -c android.intent.category.LAUNCHER 1`);
console.log(`Fait. Copie de sécurité gardée : ${copie} (${(statSync(copie).size / 1048576).toFixed(1)} Mo)`);
