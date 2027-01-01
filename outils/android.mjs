// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Fabrique la version d'essai de l'application Android pour les appareils branchés en USB
// (débogage USB autorisé) ou les appareils simulés (émulateurs), l'installe et la lance.
// Seuls les processeurs des appareils branchés sont compilés (téléphone ou tablette : aarch64 ;
// émulateur : x86_64).
//
//   npm run android

import { execSync } from 'node:child_process';
import { PAQUET, adb, android, appareilsBranches, assembler, compilerRust, lancer, preparerProjet } from './android-projet.mjs';

const appareils = appareilsBranches();
const cibles = [...new Set(appareils.map((a) => a.cible))];
if (!cibles.length) cibles.push('aarch64');

preparerProjet();
console.log(`1/3 Page et code Rust pour ${cibles.join(', ')} (le lien final peut échouer : normal)…`);
compilerRust({ debug: true, cibles });
console.log('2/3 Fabrication de l’application (Gradle)…');
const apk = assembler({ debug: true, cibles });
console.log('3/3 Installation sur les appareils branchés…');
if (!appareils.length) console.log('Aucun appareil Android branché et autorisé : application fabriquée, pas installée.');
const installes = [];
for (const { id } of appareils) {
  // Programme ouvert : il passe d'abord en arrière-plan, ce qui lui fait sauvegarder le travail
  // pas enregistré ; l'installation l'arrête ensuite sans prévenir, et « Reprendre le travail »
  // rend tout au redémarrage (essai-appareil-reception.mjs, 13/11/2026).
  if (execSync(`"${adb}" -s ${id} shell pidof ${PAQUET} || exit 0`, { encoding: 'utf8' }).trim()) {
    execSync(`"${adb}" -s ${id} shell input keyevent KEYCODE_HOME`);
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 3000);
  }
  let reponse = '';
  try {
    reponse = execSync(`"${adb}" -s ${id} install -r "${apk}"`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    reponse = `${e.stdout ?? ''}${e.stderr ?? ''}`;
  }
  if (/INSTALL_FAILED_UPDATE_INCOMPATIBLE|signatures do not match/i.test(reponse)) {
    // Jamais de désinstallation d'office : elle effacerait les dossiers et réglages de l'appareil.
    console.log(
      `${id} : l'appli installée n'a pas la même signature (ancienne clé d'essai). Pour passer à la clé de l'auteur sans rien perdre : node outils/changer-signature.mjs ${id}`,
    );
    continue;
  }
  if (/INSTALL_FAILED_OLDER_SDK/.test(reponse)) {
    console.log(`${id} : Android trop ancien pour UniPos Plan (Android 8 au moins), installation refusée par Android.`);
    continue;
  }
  if (!/Success/.test(reponse)) throw new Error(`${id} : installation refusée\n${reponse}`);
  lancer(`"${adb}" -s ${id} shell monkey -p ${PAQUET} -c android.intent.category.LAUNCHER 1`, android);
  installes.push(id);
}
if (installes.length) console.log(`Fait : UniPos Plan est ouvert sur ${installes.length} appareil(s) : ${installes.join(', ')}.`);
