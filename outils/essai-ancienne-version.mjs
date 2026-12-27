// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Vrai passage d'une ancienne version à l'actuelle sur CE PC (22/12/2026), avant une publication : les
// réglages du programme sont copiés, l'ancienne version est installée pour de vrai, elle trouve la
// nouvelle, l'installe à la fermeture (essai-mise-a-jour.mjs), puis la nouvelle est ouverte et contrôlée
// (essai-programme-installe.mjs). À la fin, même en cas d'échec, les réglages sont remis comme avant.
// Tout ce qui touche AppData passe par WMI, hors du coin isolé de Claude.
// D'abord à blanc : copier puis remettre les réglages, sans rien installer.
//   node outils/essai-ancienne-version.mjs --attendue 1.0.90 --a-blanc
//   node outils/essai-ancienne-version.mjs --ancienne 1.0.37 --attendue 1.0.90 [--maintenant : bouton « Installer maintenant »]
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { lireArguments, racine } from './commun.mjs';

const { options } = lireArguments(['a-blanc', 'maintenant']);
const [ancienne, attendue] = [String(options.ancienne ?? '1.0.37'), String(options.attendue ?? '')];
if (!/^\d+\.\d+\.\d+$/.test(attendue)) throw new Error('--attendue x.y.z');
const publies = path.join(racine, '..', 'publication', 'mises-a-jour');
const installateur = (v) => path.join(publies, `v${v}`, `UniPos-Plan-${v}-setup.exe`);
for (const v of [ancienne, attendue]) if (!fs.existsSync(installateur(v))) throw new Error(`Absent : ${installateur(v)}`);
// Un dossier par essai : un deuxième lancement n'écrase jamais une bonne copie.
const travail = path.join(racine, '..', 'essais', `passage-${ancienne}-${new Date().toISOString().slice(0, 19).replace(/\D/g, '')}`);
const DONNEES = [
  ['roaming', path.join(process.env.APPDATA ?? '', 'be.uniposplan.app')],
  ['local', path.join(process.env.LOCALAPPDATA ?? '', 'be.uniposplan.app')],
];
/** Grand modèle de l'IA (559 Mo) : l'ancienne version ne le connaît pas, il reste en place sans copie. */
const SANS = '/XD ia-grand';
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const ps = (code) => execFileSync('powershell', ['-NoProfile', '-Command', code], { encoding: 'utf8' }).trim();
// Les pages du programme (WebView2) vivent encore un moment après lui et tiennent ses réglages.
const ouvert = () =>
  ps(
    "@(Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'unipos-plan.exe' -or ($_.Name -eq 'msedgewebview2.exe' -and $_.CommandLine -like '*be.uniposplan.app*') }).Count",
  ) !== '0';
const attendreFerme = async () => {
  for (let i = 0; i < 60 && ouvert(); i++) await attendre(1000);
  return !ouvert();
};

/** Lance un script PowerShell hors du coin isolé et attend ce qu'il écrit (« FIN » en dernier). */
async function dehors(nom, lignes) {
  const [script, sortie] = [path.join(travail, `${nom}.ps1`), path.join(travail, `${nom}.txt`)];
  fs.rmSync(sortie, { force: true });
  fs.writeFileSync(script, `\uFEFF$s = '${sortie}'\r\n${lignes.join('\r\n')}\r\n'FIN' | Out-File -Append -Encoding utf8 $s\r\n`);
  ps(
    `(Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = 'powershell -NoProfile -ExecutionPolicy Bypass -File "${script}"' }).ProcessId`,
  );
  for (let i = 0; i < 300; i++) {
    await attendre(1000);
    const t = fs.existsSync(sortie) ? fs.readFileSync(sortie, 'utf8').replace(/\uFEFF/g, '') : '';
    if (/^FIN\s*$/m.test(t)) return t;
  }
  throw new Error(`${nom} : pas de réponse`);
}
/** Empreinte de chaque fichier d'un dossier, chemins relatifs : deux dossiers pareils donnent le même texte. */
const inventaire = (titre, dossier) => [
  `'${titre}' | Out-File -Append -Encoding utf8 $s`,
  `if (Test-Path -LiteralPath '${dossier}') { Get-ChildItem -LiteralPath '${dossier}' -Recurse -File -Force | Where-Object { $_.FullName -notlike '*\\ia-grand\\*' } | Sort-Object FullName | ForEach-Object { $_.FullName.Substring(${dossier.length}) + ' ' + (Get-FileHash -LiteralPath $_.FullName).Hash } | Out-File -Append -Encoding utf8 -Width 600 $s }`,
];
const partie = (t, titre) => (t.split(new RegExp(`^${titre}\\s*$`, 'm'))[1] ?? '').split(/^(?:vrai|copie)-\w+\s*$|^FIN\s*$/m)[0].trim();
const inventaires = () => DONNEES.flatMap(([n, d]) => [...inventaire(`vrai-${n}`, d), ...inventaire(`copie-${n}`, path.join(travail, n))]);
const pareils = (t) => DONNEES.every(([n]) => partie(t, `vrai-${n}`) === partie(t, `copie-${n}`));
const node = (...args) => spawnSync(process.execPath, args, { cwd: racine, stdio: 'inherit' }).status === 0;
const lancerInstallateur = (v) =>
  spawnSync('powershell', ['-NoProfile', '-File', path.join('outils', 'installer-pc.ps1'), installateur(v)], {
    cwd: racine,
    stdio: 'inherit',
  }).status === 0;

const exe = path.join(process.env.LOCALAPPDATA ?? '', 'UniPos Plan', 'unipos-plan.exe');
/** Installe, puis lit la version vraiment en place : un installateur peut refuser sans rien dire. */
async function installer(v) {
  if (!lancerInstallateur(v)) return false;
  const lu = await dehors('version', [`(Get-Item -LiteralPath '${exe}').VersionInfo.ProductVersion | Out-File -Append -Encoding utf8 $s`]);
  console.log(`  version en place : ${lu.split('\n')[0].trim()}`);
  return lu.split('\n')[0].trim() === v;
}

if (ouvert()) throw new Error('UniPos Plan est ouvert sur ce PC : le fermer avant.');
fs.mkdirSync(travail, { recursive: true });
let rates = 0;
const noter = (bon, texte) => {
  if (!bon) rates++;
  console.log(`${bon ? '  bon  ' : '  ÉCHEC'} ${texte}`);
};

const copie = await dehors('copier', [
  ...DONNEES.map(
    ([n, d]) =>
      `if (Test-Path -LiteralPath '${d}') { robocopy '${d}' '${path.join(travail, n)}' /MIR ${SANS} /R:2 /W:1 /NFL /NDL /NJH /NJS | Out-Null }`,
  ),
  ...inventaires(),
]);
const nombre = DONNEES.map(([n]) => partie(copie, `copie-${n}`).split('\n').filter(Boolean).length);
if (!pareils(copie) || !nombre.some(Boolean)) throw new Error(`Copie des réglages pas identique (${nombre}) : rien n'a été touché.`);
console.log(`  bon   réglages copiés et relus : ${nombre.join(' + ')} fichiers`);

try {
  if (!options['a-blanc']) {
    if (!(await installer(ancienne))) throw new Error(`version ${ancienne} pas en place : passage pas essayé`);
    noter(true, `version ${ancienne} installée`);
    noter(
      node('outils/essai-mise-a-jour.mjs', '--attendue', attendue, options.maintenant ? '--maintenant' : '--fermeture'),
      `la ${ancienne} trouve la ${attendue} et l'installe à la fermeture`,
    );
    noter(node('outils/essai-programme-installe.mjs', '--attendue', attendue), `la ${attendue} s'ouvre après le passage`);
  }
} catch (e) {
  noter(false, e.message);
} finally {
  // La nouvelle version est remise de toute façon, puis les réglages d'avant.
  if (!(await attendreFerme())) noter(false, `programme resté ouvert : réglages PAS remis (copie dans ${travail})`);
  else {
    if (rates) noter(await installer(attendue), `version ${attendue} remise`);
    // /IS /IT : tout est recopié, même un fichier de même taille et de même date (caches de WebView2).
    const remettre = () =>
      dehors('remettre', [
        ...DONNEES.map(([n, d], i) =>
          nombre[i] ? `robocopy '${path.join(travail, n)}' '${d}' /MIR /IS /IT ${SANS} /R:5 /W:2 /NFL /NDL /NJH /NJS | Out-Null` : '',
        ),
        ...inventaires(),
      ]);
    let fin = await remettre();
    if (!pareils(fin)) {
      await attendre(10_000);
      fin = await remettre();
    }
    noter(pareils(fin), `réglages remis exactement comme avant (copie gardée dans ${travail})`);
  }
}
console.log(rates ? `${rates} échec(s)` : 'Tout est bon');
process.exit(rates ? 1 : 0);
