// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// « On met à jour » (mises à jour automatiques, 24/11/2026) : sort une nouvelle version, qui arrive
// ensuite seule sur chaque ordinateur de l'auteur (src-tauri/src/mises_a_jour.rs).
//   1. numéro de version augmenté (1.0.3 → 1.0.4, ou --version x.y.z) dans package.json,
//      package-lock.json, src-tauri/tauri.conf.json et src-tauri/Cargo.toml ;
//   2. programme fabriqué (tauri build), installateur signé par la clé de l'auteur
//      (cles-signature\mise-a-jour.key, jamais publiée) ;
//   3. copié dans OneDrive\UniPos Plan\Installation\Mises à jour avec latest.json (écrit en dernier),
//      et à la place de l'installateur habituel de OneDrive ;
//   4. paquet prêt pour GitHub dans publication\mises-a-jour\vX.Y.Z (envoyé seulement à la
//      publication, avec son accord) ;
//   5. installé sur ce PC (installer-pc.ps1) ; numéro de version enregistré dans Git (vX.Y.Z).
// Android : ensuite « npm run android » pour les appareils branchés (après avoir regardé leur
// dernière sauvegarde) ; une fois publié, ils verront seuls la version sur GitHub.
//   node outils/mise-a-jour.mjs [--version x.y.z] [--notes "texte"] [--sans-installer] [--sans-git]
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { menage } from './menage.mjs';
import { lireArguments, racine } from './commun.mjs';
import { rangerGrandModele } from './ia-onedrive.mjs';
import { verifierModele } from './rgie-ia.mjs';

const { options: args } = lireArguments(['sans-installer', 'sans-git']);
const CLE = path.resolve(racine, '..', 'cles-signature', 'mise-a-jour.key');
const ONEDRIVE = process.env.OneDrive || path.join(process.env.USERPROFILE ?? '', 'OneDrive');
const DOSSIER_MAJ = path.join(ONEDRIVE, 'UniPos Plan', 'Installation', 'Mises à jour');
const INSTALLATEUR_HABITUEL = path.join(ONEDRIVE, 'UniPos Plan', 'Installation', 'UniPos Plan - installation (02-11-2026).exe');
const PUBLICATION = path.resolve(racine, '..', 'publication', 'mises-a-jour');
const DEPOT = 'uniposplan-eng/unipos-plan';
const sh = (cmd, o = {}) => execSync(cmd, { cwd: racine, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], ...o });

if (!fs.existsSync(CLE)) throw new Error(`Clé des mises à jour introuvable : ${CLE}`);
if (sh('tasklist /FI "IMAGENAME eq unipos-plan.exe" /NH').includes('unipos-plan.exe'))
  throw new Error('UniPos Plan est ouvert sur ce PC : le fermer avant.');
// Seulement du code enregistré dans Git (le fichier « 1 » et les dossiers de fabrication à part).
const sale = sh('git status --porcelain --untracked-files=no').trim();
if (sale && !args['sans-git']) throw new Error(`Changements pas enregistrés dans Git :\n${sale}`);

verifierModele('petit');
verifierModele('grand');

// 1. Numéro de version.
const paquet = JSON.parse(fs.readFileSync(path.join(racine, 'package.json'), 'utf8'));
const ancienne = paquet.version;
const [a, b, c] = ancienne.split('.').map(Number);
const version = typeof args.version === 'string' ? args.version : `${a}.${b}.${c + 1}`;
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`Version non valable : ${version}`);
const remplacer = (fichier, avant, apres) => {
  const f = path.join(racine, fichier);
  const texte = fs.readFileSync(f, 'utf8');
  const nouveau = texte.replace(avant, apres);
  if (nouveau === texte) throw new Error(`${fichier} : numéro de version pas trouvé`);
  fs.writeFileSync(f, nouveau);
};
const fichiersVersion = ['package.json', 'package-lock.json', 'src-tauri/tauri.conf.json', 'src-tauri/Cargo.toml'];
remplacer('package.json', `"version": "${ancienne}"`, `"version": "${version}"`);
remplacer('package-lock.json', new RegExp(`("name": "unipos-plan",\\s+"version": )"${ancienne}"`, 'g'), `$1"${version}"`);
remplacer('src-tauri/tauri.conf.json', `"version": "${ancienne}"`, `"version": "${version}"`);
remplacer('src-tauri/Cargo.toml', /^version = "[^"]+"/m, `version = "${version}"`);
console.log(`Version ${ancienne} → ${version}`);

// Vrai dès que latest.json est posé : ses PC peuvent déjà installer cette version, son numéro ne resservira plus.
let sortie = false;
try {
  // 2. Fabrication et signature.
  console.log('Fabrication du programme (plusieurs minutes)…');
  execSync('npx tauri build', { cwd: racine, stdio: ['ignore', 'ignore', 'inherit'] });
  const dossierNsis = path.join(racine, 'src-tauri', 'target', 'release', 'bundle', 'nsis');
  const fabrique = path.join(dossierNsis, `UniPos Plan_${version}_x64-setup.exe`);
  if (!fs.existsSync(fabrique)) throw new Error(`Installateur introuvable : ${fabrique}`);
  sh(`npx tauri signer sign -f "${CLE}" -p "" "${fabrique}"`, { stdio: ['ignore', 'ignore', 'inherit'] });
  const signature = fs.readFileSync(`${fabrique}.sig`, 'utf8').trim();
  const nom = `UniPos-Plan-${version}-setup.exe`;
  const notes = typeof args.notes === 'string' ? args.notes : '';
  const manifeste = (url) =>
    JSON.stringify({ version, notes, pub_date: new Date().toISOString(), platforms: { 'windows-x86_64': { signature, url } } }, null, 2) +
    '\n';

  // 3. OneDrive : l'installateur d'abord, latest.json ensuite (un ordinateur qui lit latest.json
  // trouve l'installateur ; s'il n'est pas encore arrivé, la signature le refuse et il réessaie).
  fs.mkdirSync(DOSSIER_MAJ, { recursive: true });
  fs.copyFileSync(fabrique, path.join(DOSSIER_MAJ, nom));
  const provisoire = path.join(DOSSIER_MAJ, 'latest.json.tmp');
  fs.writeFileSync(provisoire, manifeste(nom));
  fs.renameSync(provisoire, path.join(DOSSIER_MAJ, 'latest.json'));
  sortie = true;
  // Garder seulement cette version et la précédente (anciennes à la corbeille de OneDrive).
  const anciens = fs
    .readdirSync(DOSSIER_MAJ)
    .filter((f) => /^UniPos-Plan-\d+\.\d+\.\d+-setup\.exe$/.test(f) && f !== nom)
    .sort((x, y) => fs.statSync(path.join(DOSSIER_MAJ, y)).mtimeMs - fs.statSync(path.join(DOSSIER_MAJ, x)).mtimeMs);
  for (const f of anciens.slice(1)) fs.rmSync(path.join(DOSSIER_MAJ, f));
  fs.copyFileSync(fabrique, INSTALLATEUR_HABITUEL);
  console.log(`OneDrive : ${path.join(DOSSIER_MAJ, nom)} et latest.json`);

  // 3 bis. Grand modèle de l'IA : seulement s'il manque ou a changé (569 Mo).
  console.log(`Grand modèle de l'IA sur OneDrive : ${await rangerGrandModele()}`);

  // 4. Paquet prêt pour GitHub (pas envoyé).
  const pub = path.join(PUBLICATION, `v${version}`);
  fs.mkdirSync(pub, { recursive: true });
  fs.copyFileSync(fabrique, path.join(pub, nom));
  fs.writeFileSync(path.join(pub, 'latest.json'), manifeste(`https://github.com/${DEPOT}/releases/download/v${version}/${nom}`));
  console.log(`Prêt pour GitHub (pas envoyé) : ${pub}`);

  // 5. Ce PC et Git.
  if (!args['sans-installer']) console.log(sh(`powershell -NoProfile -File outils\\installer-pc.ps1 "${fabrique}"`).trim());
  if (!args['sans-git']) {
    sh(`git add ${fichiersVersion.join(' ')} src-tauri/Cargo.lock`);
    sh(`git commit -q -m "Version ${version}" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"`, {
      stdio: ['ignore', 'ignore', 'inherit'],
    });
    sh(`git tag v${version}`);
    console.log(`Git : version ${version} enregistrée (v${version}).`);
  }
  // 6. La place prise par les fabrications (28/12/2026 : disque plein). Un ménage raté ne gâche pas la version sortie.
  console.log(await menage().catch((e) => `Ménage pas fini : ${e.message}`));
  console.log(`Fait : version ${version} sortie. Android : npm run android pour les appareils branchés.`);
} catch (e) {
  if (sortie) {
    console.error(
      `La version ${version} est déjà sortie sur OneDrive : garder ce numéro, finir les étapes qui manquent (GitHub, ce PC, Git).`,
    );
    throw e;
  }
  // Échec : le numéro de version revient en arrière, rien n'est à moitié sorti dans Git.
  if (!args['sans-git']) sh(`git checkout HEAD -- ${fichiersVersion.join(' ')} src-tauri/Cargo.lock`);
  throw e;
}
