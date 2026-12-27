// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Panne « Failed to kill UniPos Plan » provoquée à volonté (27/12/2026) : un gardien tient le fichier du
// programme 9 secondes sans pouvoir être fermé (essai-installateur-tenu.ps1, comme un antivirus). Un installateur
// d'avant abandonne, celui d'aujourd'hui attend et va au bout.
//   node outils/essai-installateur-tenu.mjs <ancien.exe> <nouveau.exe>
import { execFileSync } from 'node:child_process';
import path from 'node:path';
const exe = path.join(process.env.LOCALAPPDATA, 'UniPos Plan', 'unipos-plan.exe');
const ps = (c) => execFileSync('powershell', ['-NoProfile', '-Command', c], { encoding: 'utf8' }).trim();
const wmi = (l) =>
  Number(ps(`(Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = '${l}' }).ProcessId`));
const att = (ms) => new Promise((r) => setTimeout(r, ms));
const vivant = (id) => ps(`@(Get-Process -Id ${id} -ErrorAction SilentlyContinue).Count`) === '1';
for (const [nom, inst] of [
  ['ANCIEN', process.argv[2]],
  ['NOUVEAU', process.argv[3]],
])
  for (let i = 0; i < 2; i++) {
    const g = wmi(
      `powershell -NoProfile -ExecutionPolicy Bypass -File "${path.resolve('outils/essai-installateur-tenu.ps1')}" -fichier "${exe}" -secondes 9`,
    );
    await att(3000);
    const tenait = vivant(g),
      t0 = Date.now(),
      id = wmi(`"${path.resolve(inst)}" /P /UPDATE`);
    await att(3500);
    const encore = vivant(g);
    while (vivant(id) && Date.now() - t0 < 40000) await att(700);
    const bloque = vivant(id);
    if (bloque) execFileSync('taskkill', ['/PID', String(id), '/F'], { stdio: 'ignore' });
    console.log(
      `${nom} : gardien ${tenait ? 'présent' : 'ABSENT'}, ${encore ? 'pas fermé par l’installateur' : 'fermé'} ; ${bloque ? 'ABANDON (panne reproduite)' : `installé en ${Math.round((Date.now() - t0) / 1000)} s`}`,
    );
    while (vivant(g)) await att(500);
  }
