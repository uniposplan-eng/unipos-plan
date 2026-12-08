// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Démarre un appareil Android simulé (émulateur) pour les essais, sans fenêtre, et attend qu'il
// soit prêt. Lancé par WMI : il ne s'arrête pas avec la commande qui l'a démarré.
// Appareils créés le 14/11/2026 (avdmanager) : unipos-tablette-android16 (2560×1600),
// unipos-telephone-android11 (pixel_3a), unipos-petite-tablette-android7 (7 pouces, 1024×600),
// unipos-tablette-android8 (10 pouces, 1280×800, Android 8.0 : le plus ancien accepté).
//
//   node outils/emulateur.mjs <nom> [--langue=fr-BE] [--port=5554]
//   node outils/emulateur.mjs --arreter [--port=5554]

import { execFileSync, execSync } from 'node:child_process';
import { adb, env } from './android-projet.mjs';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const port = arg('port', '5554');
const serie = `emulator-${port}`;
const sh = (...a) =>
  execFileSync(adb, ['-s', serie, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 30000 }).trim();
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
async function attendreDemarrage(limite = 300) {
  for (let s = 0; s < limite; s += 3) {
    try {
      if (sh('shell', 'getprop sys.boot_completed') === '1') return true;
    } catch {
      /* pas encore là */
    }
    await dormir(3000);
  }
  return false;
}

if (process.argv.includes('--arreter')) {
  try {
    sh('emu', 'kill');
  } catch {
    /* déjà arrêté */
  }
  console.log(`${serie} arrêté`);
  process.exit(0);
}
const nom = process.argv[2];
if (!nom || nom.startsWith('--')) throw new Error('usage : node outils/emulateur.mjs <nom> [--langue=fr-BE] [--port=5554]');
const emulateur = `${env.ANDROID_HOME}\\emulator\\emulator.exe`;
const langue = arg('langue');
// Langue réglée par l'émulateur lui-même au démarrage (le passage en administrateur dérègle Android 11) ;
// elle ne prend que sur un appareil neuf : avec une langue, l'appareil simulé repart de zéro (-wipe-data).
// Mémoire de l'appareil simulé : 2 Go (2047 Mo, le plus grand permis) suffisent aux essais (le disque du PC est presque plein, 14/11).
const ligne = `"${emulateur}" -avd ${nom} -port ${port} -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect -partition-size 2047${langue ? ` -wipe-data -change-locale ${langue}` : ''}`;
const r = execSync(
  `powershell -NoProfile -Command "(Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{CommandLine='${ligne.replace(/'/g, "''")}'}).ReturnValue"`,
  { encoding: 'utf8' },
).trim();
if (r !== '0') throw new Error(`démarrage refusé (${r})`);
if (!(await attendreDemarrage())) throw new Error(`${serie} pas prêt après 5 minutes`);
// L'option de langue fait redémarrer Android une fois juste après le démarrage : attendre
// qu'il soit resté debout 40 secondes d'affilée.
if (langue) {
  let debout = 0;
  for (let s = 0; s < 300 && debout < 40; s += 5) {
    await dormir(5000);
    try {
      const uptime = Number(sh('shell', 'cat /proc/uptime').split(' ')[0] || 0);
      debout = sh('shell', 'getprop sys.boot_completed') === '1' && sh('shell', 'pidof system_server') ? debout + 5 : 0;
      if (uptime < 60) debout = Math.min(debout, 5);
    } catch {
      debout = 0; // pendant le redémarrage, Android ne répond pas
    }
  }
  if (!(await attendreDemarrage())) throw new Error(`${serie} pas prêt après le changement de langue`);
}
console.log(
  `${serie} prêt : ${nom}, Android ${sh('shell', 'getprop ro.build.version.release')}, langue ${sh('shell', 'getprop persist.sys.locale') || 'anglais'}`,
);
