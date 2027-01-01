// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Publie la version sur GitHub, SEULEMENT sur son « publie », après preparer-publication.mjs : le code
// (dépôt d'une seule sauvegarde), puis un brouillon avec ses cinq fichiers. Le brouillon ne devient
// public qu'une fois chaque fichier contrôlé en ligne (empreintes) : jamais une version à moitié envoyée.
// --sans-linux : sans le .deb ni l'AppImage (ils se fabriquent sous Linux ; décidé pour la 1.0.119) ; le site garde alors
// les liens de la version précédente pour Linux (LINUX_DE dans fabriquer.mjs).
//   node outils/publier-github.mjs                              vérifie les fichiers seulement, n'envoie rien
//   node outils/publier-github.mjs --publier --il-a-dit-publie  envoie (relançable : reprend ce qui manque)
import { execSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { racine } from './commun.mjs';
import { arbrePublic } from './prives.mjs';

const args = process.argv.slice(2);
if (args.includes('--publier') && !args.includes('--il-a-dit-publie')) {
  console.log('ARRÊT : --publier seul ne suffit pas. Ajouter --il-a-dit-publie, seulement après son « publie ».');
  process.exit(1);
}
const [compte, projet] = ['uniposplan-eng', 'unipos-plan'];
const version = JSON.parse(fs.readFileSync(path.join(racine, 'package.json'), 'utf8')).version;
const etiquette = `v${version}`;
const dossier = path.join(racine, '..', 'publication', 'mises-a-jour', etiquette);
const depot = path.join(racine, '..', 'publication', 'depot-github');
const sh = (cmd, cwd) => execSync(cmd, { cwd, encoding: 'utf8', maxBuffer: 1 << 28 }).trim();

// 1. Tout est là, et va ensemble.
const base = `UniPos-Plan-${version}`;
const linux = args.includes('--sans-linux') ? [] : [`${base}_amd64.deb`, `${base}_amd64.AppImage`];
const fichiers = [`${base}-setup.exe`, `${base}.apk`, ...linux, 'latest.json'].map((nom) => {
  const contenu = fs.readFileSync(path.join(dossier, nom));
  return { nom, taille: contenu.length, sha256: crypto.createHash('sha256').update(contenu).digest('hex') };
});
const notes = fs.readFileSync(path.join(dossier, 'notes-github.md'), 'utf8');
const manifeste = JSON.parse(fs.readFileSync(path.join(dossier, 'latest.json'), 'utf8'));
const problemes = [];
if (manifeste.version !== version) problemes.push(`latest.json parle de la ${manifeste.version}`);
if (manifeste.platforms['windows-x86_64'].url !== `https://github.com/${compte}/${projet}/releases/download/${etiquette}/${base}-setup.exe`)
  problemes.push('latest.json : mauvaise adresse');
if (/multifilaire/i.test(notes)) problemes.push('les notes parlent du multifilaire');
for (const m of notes.matchAll(/UniPos-Plan-\d[\w.-]*\.(?:exe|apk|deb|AppImage)/g))
  if (!fichiers.some((f) => f.nom === m[0])) problemes.push(`les notes citent ${m[0]}, absent`);
if (JSON.parse(fs.readFileSync(path.join(depot, 'package.json'), 'utf8')).version !== version)
  problemes.push('le dépôt de publication est d’une autre version : lancer preparer-publication.mjs');
if (sh('git rev-parse "HEAD^{tree}"', depot) !== arbrePublic(racine).arbre)
  problemes.push('le dépôt de publication n’est plus pareil à logiciel : lancer preparer-publication.mjs');
if (sh('git status --porcelain', depot)) problemes.push('le dépôt de publication a des changements pas enregistrés');
for (const f of fichiers) console.log(`${f.nom}  ${Math.round(f.taille / 1e6)} Mo  ${f.sha256}`);
if (problemes.length) throw new Error(problemes.join('\n'));
console.log('Fichiers, notes et dépôt de publication vérifiés.');
if (!args.includes('--publier')) {
  console.log('Rien envoyé.');
  process.exit(0);
}

const jeton = execSync('git credential fill', {
  input: `protocol=https\nhost=github.com\nusername=${compte}\n\n`,
  env: { ...process.env, GCM_INTERACTIVE: 'never' },
  encoding: 'utf8',
})
  .match(/^password=(.*)$/m)?.[1]
  ?.trim();
if (!jeton) throw new Error(`pas de jeton GitHub pour ${compte}`);
const chemin = `/repos/${compte}/${projet}/releases`;
const api = async (methode, suite, corps) => {
  const r = await fetch(`https://api.github.com${suite}`, {
    method: methode,
    headers: { Authorization: `Bearer ${jeton}`, Accept: 'application/vnd.github+json' },
    body: corps ? JSON.stringify(corps) : undefined,
  });
  if (!r.ok) throw new Error(`GitHub ${methode} ${suite} : ${r.status} ${(await r.text()).slice(0, 300)}`);
  return r.status === 204 ? null : r.json();
};
const lire = async () => (await api('GET', `${chemin}?per_page=100`)).find((p) => p.tag_name === etiquette);
/** Bon seulement si GitHub a la même taille et la même empreinte. */
const bon = (p, f) =>
  p.assets.some((a) => a.name === f.nom && a.state === 'uploaded' && a.size === f.taille && a.digest === `sha256:${f.sha256}`);

// 2. Le code, puis le brouillon et ses fichiers.
let p = await lire();
if (p && !p.draft) throw new Error(`${etiquette} est déjà publique : ${p.html_url}`);
sh(`git push --force https://${compte}@github.com/${compte}/${projet}.git HEAD:main`, depot);
console.log('Code envoyé.');
const fiche = { tag_name: etiquette, target_commitish: 'main', name: `UniPos Plan ${version}`, body: notes };
p = p ? await api('PATCH', `${chemin}/${p.id}`, fiche) : await api('POST', chemin, { ...fiche, draft: true });
for (const f of fichiers) {
  if (bon(p, f)) continue;
  const abime = p.assets.find((a) => a.name === f.nom);
  if (abime) await api('DELETE', `${chemin}/assets/${abime.id}`);
  const r = await fetch(`https://uploads.github.com${chemin}/${p.id}/assets?name=${encodeURIComponent(f.nom)}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${jeton}`, 'Content-Type': 'application/octet-stream' },
    body: fs.readFileSync(path.join(dossier, f.nom)),
  });
  if (!r.ok) throw new Error(`${f.nom} refusé : ${r.status}`);
  console.log(`envoyé : ${f.nom}`);
}

// 3. Tout contrôlé en ligne : le brouillon devient la dernière version.
p = await lire();
const reste = fichiers.filter((f) => !bon(p, f)).map((f) => f.nom);
if (reste.length) throw new Error(`toujours un brouillon, fichiers pas bons en ligne : ${reste.join(', ')}`);
p = await api('PATCH', `${chemin}/${p.id}`, { draft: false, prerelease: false, make_latest: 'true' });
console.log(`En ligne : ${p.html_url}`);
