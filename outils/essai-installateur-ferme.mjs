// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// L'installateur d'une mise à jour démarre pendant que le programme se ferme (27/12/2026 : « Failed to kill
// UniPos Plan », mise à jour abandonnée). Sur CE PC, avec le programme installé, plusieurs fois :
//   - programme fermé juste avant, pendant ou après le départ de l'installateur : il doit aller au bout ;
//   - programme laissé ouvert : l'installateur doit s'arrêter seul, sans fermer le programme.
//   node outils/essai-installateur-ferme.mjs --installateur chemin.exe [--tours 6] [--depart ms] [--pas ms] [--sans-ouvert]
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { lireArguments } from './commun.mjs';

const { options } = lireArguments(['sans-ouvert']);
const installateur = path.resolve(String(options.installateur ?? ''));
const exe = path.join(process.env.LOCALAPPDATA ?? '', 'UniPos Plan', 'unipos-plan.exe');
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const ps = (code) => execFileSync('powershell', ['-NoProfile', '-Command', code], { encoding: 'utf8' }).trim();
// Hors du coin isolé de Claude (WMI), comme un double-clic.
const lancer = (ligne) =>
  Number(ps(`(Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = '${ligne}' }).ProcessId`));
const vivant = (id) => ps(`@(Get-Process -Id ${id} -ErrorAction SilentlyContinue).Count`) === '1';
const programmes = () =>
  ps(`@(Get-Process unipos-plan -ErrorAction SilentlyContinue | ForEach-Object { $_.Id }) -join ','`).split(',').filter(Boolean);
if (programmes().length) throw new Error('UniPos Plan est ouvert sur ce PC : le fermer avant.');

let rates = 0;
const noter = (bon, texte) => {
  if (!bon) rates++;
  console.log(`${bon ? '  bon  ' : '  ÉCHEC'} ${texte}`);
};
/** Attend la fin de l'installateur ; encore là après la limite : il affiche une erreur, on le ferme. */
const finir = async (id, limite) => {
  const debut = Date.now();
  while (Date.now() - debut < limite) {
    if (!vivant(id)) return Math.round((Date.now() - debut) / 1000);
    await attendre(500);
  }
  execFileSync('taskkill', ['/PID', String(id), '/F'], { stdio: 'ignore' });
  return null;
};

const tours = Number(options.tours ?? 6);
for (let i = 0; i < tours; i++) {
  lancer(`"${exe}"`);
  await attendre(6000);
  const avance = Number(options.depart ?? 0) + i * Number(options.pas ?? 400); // millisecondes entre le départ de l'installateur et la fermeture du programme
  // Tout dans la même commande : sinon le démarrage de PowerShell (une demi-seconde) mange la course.
  const id = Number(
    ps(
      `$r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = '"${installateur}" /P /UPDATE' }; Start-Sleep -Milliseconds ${avance}; Get-Process unipos-plan -ErrorAction SilentlyContinue | ForEach-Object { [void]$_.CloseMainWindow() }; $r.ProcessId`,
    )
      .split(/\s+/)
      .pop(),
  );
  const duree = await finir(id, 60_000);
  noter(duree !== null, `fermé ${avance} ms après le départ de l'installateur : ${duree === null ? 'BLOQUÉ' : `fini en ${duree} s`}`);
  for (const p of programmes()) execFileSync('taskkill', ['/PID', p], { stdio: 'ignore' });
  await attendre(2000);
}
if (!options['sans-ouvert']) {
  lancer(`"${exe}"`);
  await attendre(6000);
  const [avant] = programmes();
  const duree = await finir(lancer(`"${installateur}" /P /UPDATE`), 70_000);
  noter(duree !== null && duree >= 25, `programme laissé ouvert : l'installateur s'arrête seul (${duree} s)`);
  noter(!!avant && programmes().includes(avant), 'programme laissé ouvert : pas fermé de force');
  for (const p of programmes()) execFileSync('taskkill', ['/PID', p], { stdio: 'ignore' });
}
console.log(rates ? `${rates} échec(s)` : 'Tout est bon');
process.exit(rates ? 1 : 0);
