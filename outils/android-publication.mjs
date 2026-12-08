// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Fabrique la version à publier de l'application Android : optimisée, signée avec la clé de
// l'auteur, pour toutes les tablettes et tous les téléphones (processeurs 64 et 32 bits ARM ; les
// Chromebook à processeur Intel les font tourner eux aussi). Rien n'est mis en ligne.
// Sans x86_64 depuis le 14/11/2026 : il ne sert qu'aux émulateurs du PC, et chaque type de
// processeur ajoute une copie complète du programme et du guide (98 Mo avec les trois).
// Résultat : C:\ProjetRGIE\publication\UniPos-Plan-<version>.apk (hors du dépôt Git).
//
//   node outils/android-publication.mjs                 (version de tauri.conf.json)
//   node outils/android-publication.mjs --version=0.1.1 (essai de mise à jour seulement)
//   --emulateur : ajoute x86_64, pour essayer cette version sur les émulateurs (fichier « -emulateur »)

import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { assembler, cleDisponible, compilerRust, env, preparerProjet, racine } from './android-projet.mjs';

const emulateur = process.argv.includes('--emulateur');
const CIBLES = ['aarch64', 'armv7', ...(emulateur ? ['x86_64'] : [])];
const voulue = process.argv.find((a) => a.startsWith('--version='))?.slice(10);
const version = voulue ?? JSON.parse(readFileSync(path.join(racine, 'src-tauri', 'tauri.conf.json'), 'utf8')).version;
if (!cleDisponible()) console.log('Attention : clé de signature absente, l’APK ne sera pas signé (pas installable tel quel).');

preparerProjet();
console.log(`1/3 Page et code Rust optimisés pour ${CIBLES.join(', ')} (long ; le lien final peut échouer : normal)…`);
compilerRust({ debug: false, cibles: CIBLES, version: voulue });
console.log('2/3 Fabrication de l’application (Gradle)…');
const apk = assembler({ debug: false, cibles: CIBLES });
console.log('3/3 Vérification de la signature…');
const dossier = path.resolve(racine, '..', 'publication');
mkdirSync(dossier, { recursive: true });
const final = path.join(dossier, `UniPos-Plan-${version}${voulue ? '-essai' : ''}${emulateur ? '-emulateur' : ''}.apk`);
copyFileSync(apk, final);
if (cleDisponible()) {
  const apksigner = path.join(env.ANDROID_HOME, 'build-tools', '36.0.0', 'lib', 'apksigner.jar');
  const sortie = execFileSync(path.join(env.JAVA_HOME, 'bin', 'java.exe'), ['-jar', apksigner, 'verify', '--print-certs', final], {
    encoding: 'utf8',
  });
  const empreinte = sortie.match(/certificate SHA-256 digest: (\w+)/)?.[1];
  console.log(`Signature : ${sortie.match(/certificate DN: (.*)/)?.[1]} ; empreinte ${empreinte}`);
}
const contenu = readFileSync(final);
console.log(`Fait : ${final}`);
console.log(`Taille : ${(statSync(final).size / 1048576).toFixed(1)} Mo ; SHA-256 : ${createHash('sha256').update(contenu).digest('hex')}`);
