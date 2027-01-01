// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Libère la place prise par les restes de fabrication (28/12/2026 : 92 Go, disque plein). Lancé à la fin de chaque
// « npm run mise-a-jour », ou seul :
//   node outils/menage.mjs            ce qui serait libéré, sans rien effacer
//   node outils/menage.mjs --faire
// - fabrications d'essai et Android : refaites seules quand il le faut (la fabrication Windows, elle, est gardée) ;
// - installateurs de target\…\nsis : seulement ceux qui ont leur copie identique dans publication\mises-a-jour ;
// - « Sauvegarde code » de OneDrive : gardée en ligne, plus en double sur ce PC. Rien n'y est effacé, et OneDrive ne
//   libère un fichier qu'après l'avoir envoyé.
import { execFile, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const RACINE = path.resolve(import.meta.dirname, '..');
const TAURI = path.join(RACINE, 'src-tauri');
const NSIS = path.join(TAURI, 'target', 'release', 'bundle', 'nsis');
const VERSIONS = path.resolve(RACINE, '..', 'publication', 'mises-a-jour');
const REFAITS = [
  'target/aarch64-linux-android',
  'target/armv7-linux-androideabi',
  'target/x86_64-linux-android',
  'target/debug',
  'target/essai',
  'gen/android/app/build/intermediates',
].map((d) => path.join(TAURI, d));
const GARDES = 3;

const libre = () => {
  const s = fs.statfsSync(RACINE);
  return `${((s.bavail * s.bsize) / 2 ** 30).toFixed(1)} Go libres`;
};
const empreinte = (f) => createHash('sha256').update(fs.readFileSync(f)).digest('hex');

/** Les installateurs en double, sauf les derniers : le même fichier, octet pour octet, est dans publication. */
function doubles() {
  if (!fs.existsSync(NSIS)) return [];
  const nombre = (v) => v.split('.').reduce((s, x) => s * 1000 + Number(x), 0);
  return fs
    .readdirSync(NSIS)
    .flatMap((f) => (/_(\d+\.\d+\.\d+)_x64-setup\.exe$/.test(f) ? [{ f, v: f.match(/_(\d+\.\d+\.\d+)_/)[1] }] : []))
    .sort((a, b) => nombre(b.v) - nombre(a.v))
    .slice(GARDES)
    .filter(({ f, v }) => {
      const copie = path.join(VERSIONS, `v${v}`, `UniPos-Plan-${v}-setup.exe`);
      const ici = path.join(NSIS, f);
      return fs.existsSync(copie) && fs.statSync(copie).size === fs.statSync(ici).size && empreinte(copie) === empreinte(ici);
    })
    .flatMap(({ f }) => [f, `${f}.sig`].map((x) => path.join(NSIS, x)).filter((x) => fs.existsSync(x)));
}

export async function menage(faire = true) {
  const avant = libre();
  // Une fabrication en cours se sert de ces dossiers.
  const taches = execFileSync('tasklist', ['/fo', 'csv', '/nh'], { encoding: 'utf8' });
  if (/"(cargo|rustc)\.exe"/i.test(taches)) return `Ménage remis à plus tard : une fabrication est en cours (${avant}).`;
  const dossiers = REFAITS.filter((d) => fs.existsSync(d));
  const fichiers = doubles();
  if (!faire) return [avant, ...dossiers, `${fichiers.length} fichiers d'installateurs en double`].join('\n');
  try {
    os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);
  } catch {
    // Sans importance : seulement moins poli avec les autres programmes.
  }
  await Promise.all(dossiers.map((d) => fs.promises.rm(d, { recursive: true, force: true, maxRetries: 3 })));
  for (const f of fichiers) fs.rmSync(f);
  const sauvegarde = path.join(process.env.OneDrive ?? path.join(os.homedir(), 'OneDrive'), 'Sauvegarde code');
  if (fs.existsSync(sauvegarde))
    await promisify(execFile)('attrib', ['+U', '-P', path.join(sauvegarde, '*'), '/S', '/D'], { maxBuffer: 2 ** 26 });
  return `Ménage : ${dossiers.length} dossiers refaits seuls et ${fichiers.length} doubles effacés ; ${avant} avant, ${libre()} après (OneDrive continue de libérer la suite).`;
}

if (process.argv[1]?.endsWith('menage.mjs')) console.log(await menage(process.argv.includes('--faire')));
