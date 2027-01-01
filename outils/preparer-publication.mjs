// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Prépare la publication sur GitHub (rien n'est envoyé : seulement avec son accord, « publie ») :
//   1. dépôt neuf à une seule sauvegarde (publication\depot-github), refait avec le contenu exact
//      de la dernière version sortie (étiquette vX.Y.Z de logiciel, faite par npm run mise-a-jour),
//      au nom de l'auteur avec l'adresse masquée de GitHub ; contenu vérifié identique ;
//   2. vérifications : son adresse e-mail personnelle nulle part, aucun fichier de données de
//      clients (exemples), aucune clé de signature ;
//   3. fichiers de la version pour GitHub dans publication\mises-a-jour\vX.Y.Z : installateur et
//      latest.json (déjà faits par mise-a-jour.mjs), application Android signée (fabriquée ici).
//   node outils/preparer-publication.mjs [--sans-android]
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { minifySync, transformSync } from 'rolldown/utils';
import { lireArguments, racine } from './commun.mjs';
import { arbrePublic, estPrive } from './prives.mjs';

const { options } = lireArguments(['sans-android']);
const publication = path.resolve(racine, '..', 'publication');
const depot = path.join(publication, 'depot-github');
const sh = (cmd, cwd = racine) => execSync(cmd, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 1 << 28 }).trim();

const version = JSON.parse(fs.readFileSync(path.join(racine, 'package.json'), 'utf8')).version;
const etiquette = `v${version}`;
if (sh('git status --porcelain --untracked-files=no')) throw new Error('logiciel : changements pas enregistrés dans Git');
// Après l'étiquette, seuls des textes d'explication (.md : README, CONDITIONS…), les réglages de la page GitHub (.github/) et les outils de
// travail (outils/) peuvent avoir changé : ils ne font pas partie du programme, les fichiers
// fabriqués restent ceux de la version.
const changes = sh(`git diff --name-only "${etiquette}" HEAD`).split(/\r?\n/).filter(Boolean);
// Un fichier dont seuls les commentaires ont changé non plus : le code sans commentaires est comparé.
const sansCommentaires = (reference, c) => {
  const r = transformSync(c, sh(`git show "${reference}:${c}"`));
  if (r.errors.length) throw new Error(`${c} (${reference}) : ${r.errors[0].message}`);
  return minifySync(c.replace(/tsx?$/, 'js'), r.code).code;
};
const memeCode = (c) => /^src\/.*\.tsx?$/.test(c) && sansCommentaires(etiquette, c) === sansCommentaires('HEAD', c);
// Installateur de la 1.0.118 refait seul le 27/12/2026 (il attend que l'ancien programme soit fermé), signé et
// remis à la place du premier : le programme, Android et Linux n'en dépendent pas.
const refait = (c) => version === '1.0.118' && c === 'src-tauri/installateur-icones.nsh';
const horsTextes = changes.filter(
  (c) => !c.endsWith('.md') && !c.startsWith('outils/') && !c.startsWith('.github/') && !memeCode(c) && !refait(c),
);
if (horsTextes.length)
  throw new Error(`La version ${version} n'est pas la dernière sortie (${horsTextes.join(', ')}) : lancer d'abord npm run mise-a-jour`);
if (changes.length) console.log(`Textes changés depuis ${etiquette} (publiés aussi) : ${changes.join(', ')}`);
const dossierVersion = path.join(publication, 'mises-a-jour', etiquette);
for (const f of [`UniPos-Plan-${version}-setup.exe`, 'latest.json'])
  if (!fs.existsSync(path.join(dossierVersion, f))) throw new Error(`Manque ${path.join(dossierVersion, f)}`);

// 1. Dépôt neuf.
if (!fs.existsSync(path.join(depot, '.git'))) throw new Error(`Dépôt de publication introuvable : ${depot}`);
const adresseMasquee = sh('git config user.email', depot);
if (!adresseMasquee.endsWith('@users.noreply.github.com')) throw new Error('Dépôt de publication : adresse de l’auteur pas masquée');
for (const f of fs.readdirSync(depot)) if (f !== '.git') fs.rmSync(path.join(depot, f), { recursive: true, force: true });
// Le contenu public seulement : rien de privé n'est même écrit dans le dépôt (outils/prives.mjs).
const { arbre, prives } = arbrePublic(racine);
sh(`git archive --format=tar ${arbre} | tar -x -C "${depot}"`);
sh('git add -A', depot);
sh(`git commit -q --amend --reset-author -m "UniPos Plan ${version} : schéma unifilaire et plan de position RGIE"`, depot);
if (sh('git rev-parse "HEAD^{tree}"', depot) !== arbre) throw new Error('Dépôt de publication : contenu différent de logiciel');
if (sh('git rev-list --count HEAD', depot) !== '1') throw new Error('Dépôt de publication : plus d’une sauvegarde');
console.log(
  `Dépôt prêt : ${depot} (une sauvegarde, contenu identique à logiciel sauf ${prives.length} fichiers privés écartés, version ${etiquette})`,
);

// 2. Vérifications.
const fichiers = sh('git ls-files', depot).split('\n');
const perso = sh('git config user.email');
const problemes = [];
if (perso && !perso.endsWith('@users.noreply.github.com')) {
  const trouve = sh(`git grep -l -i -F -e "${perso}" HEAD -- . || exit 0`, depot);
  if (trouve) problemes.push(`adresse e-mail personnelle dans : ${trouve}`);
  if (sh('git log --format=%ae%n%ce', depot).includes(perso)) problemes.push('adresse e-mail personnelle dans la sauvegarde');
}
for (const f of fichiers) {
  if (estPrive(f)) problemes.push(`fichier privé : ${f}`);
  if (/^exemples\//i.test(f) || /\.(jks|keystore|key|properties)$/i.test(f)) problemes.push(`fichier à ne pas publier : ${f}`);
  if (/\.trik$/i.test(f) && !f.startsWith('src/guides/')) problemes.push(`fichier Trikker (données d’un client ?) : ${f}`);
}
if (problemes.length) throw new Error(`À ne pas publier :\n${problemes.join('\n')}`);
console.log(`Vérifié : ${fichiers.length} fichiers, ni adresse e-mail personnelle, ni données de clients, ni clé.`);

// 3. Application Android signée.
if (!options['sans-android']) {
  console.log('Fabrication de l’application Android à publier (plusieurs minutes)…');
  execSync('node outils/android-publication.mjs', { cwd: racine, stdio: ['ignore', 'ignore', 'inherit'] });
  fs.copyFileSync(path.join(publication, `UniPos-Plan-${version}.apk`), path.join(dossierVersion, `UniPos-Plan-${version}.apk`));
}
console.log(`Fichiers de la version pour GitHub : ${dossierVersion}`);
for (const f of fs.readdirSync(dossierVersion)) console.log(`  ${f}`);
console.log('Rien n’est envoyé : publication seulement avec son accord.');
