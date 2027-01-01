// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Essai de la version du Play Store sur un émulateur : le fichier .aab est transformé comme le fait Google
// (bundletool, déjà là avec Gradle), installé, ouvert. Vérifié : l'appli démarre, elle NE propose PAS la version de
// GitHub, et la politique de confidentialité est dans Extra. Témoin : une version de GitHub plus ancienne que celle
// en ligne doit, elle, proposer la mise à jour (sinon l'essai ne prouve rien).
// Le fichier doit avoir un numéro plus petit que la version en ligne :
//   node outils/android-publication.mjs --play --emulateur --version=0.1.1
//   node outils/emulateur.mjs unipos-tablette-android16
//   node outils/essai-play.mjs emulator-5554 <fichier-play.aab> <témoin-emulateur.apk>

import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PAQUET, adb, env } from './android-projet.mjs';
import { lireEcran } from './lire-ecran.mjs';

const [serie, aab, temoin] = process.argv.slice(2);
if (!serie?.startsWith('emulator-') || !aab || !temoin)
  throw new Error('usage : node outils/essai-play.mjs emulator-5554 fichier-play.aab temoin-emulateur.apk');
const sh = (...a) => execFileSync(adb, ['-s', serie, ...a], { encoding: 'utf8', timeout: 180000 }).trim();
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
let rates = 0;
const controle = (ok, texte) => {
  if (!ok) rates++;
  console.log(`${ok ? 'BON ' : 'RATÉ'} ${texte}`);
};

// bundletool et ce dont il a besoin, pris dans la réserve de Gradle (rien à télécharger).
const reserve = path.join(os.homedir(), '.gradle', 'caches', 'modules-2', 'files-2.1');
const VOULUS =
  /^(bundletool|aapt2-proto|protobuf-java|protobuf-java-util|guava|dagger|javax\.inject|jose4j|slf4j-api|failureaccess|gson|kotlin-stdlib|jakarta\.inject-api)-\d/;
const jars = new Map();
for (const groupe of readdirSync(reserve))
  for (const artefact of readdirSync(path.join(reserve, groupe)))
    for (const version of readdirSync(path.join(reserve, groupe, artefact)))
      for (const empreinte of readdirSync(path.join(reserve, groupe, artefact, version)))
        for (const f of readdirSync(path.join(reserve, groupe, artefact, version, empreinte)))
          if (f.endsWith('.jar') && VOULUS.test(f) && !/sources/.test(f))
            jars.set(artefact, path.join(reserve, groupe, artefact, version, empreinte, f));
const bundletool = (...a) =>
  execFileSync(
    path.join(env.JAVA_HOME, 'bin', 'java.exe'),
    ['-cp', [...jars.values()].join(';'), 'com.android.tools.build.bundletool.BundleToolMain', ...a],
    { encoding: 'utf8', timeout: 600000, maxBuffer: 2 ** 26 },
  );

// Émulateur lent : « … ne répond pas » (le système simulé, pas l'appli) cache l'écran ; on touche « Attendre ».
const ecran = async () => {
  for (let i = 0; i < 4; i++) {
    const e = lireEcran(sh);
    const attendre = e.find((x) => /^(Attendre|Wait|Wachten|Warten)$/.test(x.texte));
    if (!attendre) return e;
    sh('shell', `input tap ${attendre.x} ${attendre.y}`);
    await dormir(2000);
  }
  return [];
};
/** Ouvre l'appli ; rend « proposée », « rien » (l'appli bien visible après 30 secondes) ou « pas vue ». */
const ouvrir = async () => {
  sh('shell', `monkey -p ${PAQUET} -c android.intent.category.LAUNCHER 1`);
  // Première recherche 8 secondes après le démarrage.
  let vue = false;
  for (let s = 0; s < 40; s += 5) {
    await dormir(5000);
    const e = await ecran();
    if (e.some((x) => /nouvelle version|nieuwe versie|neue Version/i.test(x.texte))) return 'proposée';
    if (s >= 25) vue ||= e.some((x) => x.texte === 'Extra');
  }
  return vue ? 'rien' : 'pas vue';
};
const retirer = () => {
  try {
    sh('uninstall', PAQUET);
  } catch {
    /* pas installée */
  }
};

retirer();
bundletool('validate', `--bundle=${aab}`);
controle(true, 'fichier accepté par l’outil de Google');
const apks = path.join(os.tmpdir(), 'unipos-play.apks');
if (existsSync(apks)) rmSync(apks);
bundletool(
  'build-apks',
  `--bundle=${aab}`,
  `--output=${apks}`,
  `--aapt2=${path.join(env.ANDROID_HOME, 'build-tools', '36.0.0', 'aapt2.exe')}`,
  '--connected-device',
  `--device-id=${serie}`,
  `--adb=${adb}`,
);
bundletool('install-apks', `--apks=${apks}`, `--device-id=${serie}`, `--adb=${adb}`);
rmSync(apks);
controle(sh('shell', `pm list packages ${PAQUET}`).includes(PAQUET), 'installée à partir du fichier du Play Store');
const play = await ouvrir();
controle(play === 'rien', `mise à jour de GitHub : ${play} (attendu : rien)`);
const extra = (await ecran()).find((e) => e.texte === 'Extra');
controle(!!extra, 'appli ouverte, onglets visibles');
if (extra) {
  sh('shell', `input tap ${extra.x} ${extra.y}`);
  await dormir(3000);
  let trouve = false;
  for (let i = 0; i < 15 && !trouve; i++) {
    trouve = (await ecran()).some((e) => /^(Politique de confidentialité|Privacybeleid|Datenschutzerklärung)$/.test(e.texte));
    if (!trouve) sh('shell', 'input swipe 800 800 800 300 300');
  }
  // Image à regarder : rien sous la barre d'état ni coupé.
  sh('shell', 'screencap -p /sdcard/play.png');
  sh('pull', '/sdcard/play.png', path.join(os.tmpdir(), 'unipos-play.png'));
  controle(trouve, 'politique de confidentialité visible dans Extra');
}
retirer();
sh('install', '-r', temoin);
controle((await ouvrir()) === 'proposée', 'témoin : la version de GitHub propose bien la mise à jour');
retirer();
console.log(rates ? `${rates} RATÉ` : 'TOUT BON');
process.exitCode = rates ? 1 : 0;
