// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Grande IA du RGIE (569 Mo) sur GitHub, dans une publication à part que le programme va chercher sur un clic
// (src-tauri/src/ia_grande.rs), SEULEMENT sur son « publie », avant ou avec la version qui a le bouton.
// Marquée « préversion » : elle ne devient jamais « la dernière version », que les mises à jour lisent.
//   node outils/ia-publication.mjs                              vérifie les fichiers seulement, n'envoie rien
//   node outils/ia-publication.mjs --en-ligne                   vérifie ce qui est en ligne (lecture)
//   node outils/ia-publication.mjs --publier --il-a-dit-publie  crée la publication et envoie ce qui manque
import { execSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { racine } from './commun.mjs';
import { MODELES } from './rgie-ia.mjs';

const args = process.argv.slice(2);
if (args.includes('--publier') && !args.includes('--il-a-dit-publie')) {
  console.log('ARRÊT : --publier seul ne suffit pas. Ajouter --il-a-dit-publie, seulement après son « publie ».');
  process.exit(1);
}
const rust = fs.readFileSync(path.join(racine, 'src-tauri/src/ia_grande.rs'), 'utf8');
const [, compte, depot, etiquette] = rust.match(/github\.com\/([\w-]+)\/([\w-]+)\/releases\/download\/([\w.-]+)"/);
const { fichiers, taille } = JSON.parse(fs.readFileSync(path.join(racine, 'src/rgie/modele-grand.json'), 'utf8'));
const source = MODELES.grand.sortie;

// 1. Les fichiers sont ceux que le programme attend, à l'octet près.
for (const f of fichiers) {
  const h = crypto
    .createHash('sha256')
    .update(fs.readFileSync(path.join(source, f.nom)))
    .digest('hex');
  if (h !== f.sha256) throw new Error(`${f.nom} : empreinte différente de src/rgie/modele-grand.json`);
}
if (!fichiers.some((f) => f.nom === 'LICENCE.txt')) throw new Error('la licence du modèle ne partirait pas avec lui');
console.log(`${fichiers.length} fichiers bons (modèle de ${Math.round(taille / 1e6)} Mo, licence comprise), étiquette ${etiquette}`);

const chemin = `/repos/${compte}/${depot}/releases`;
const lireEnLigne = async (entetes = {}) => {
  const r = await fetch(`https://api.github.com${chemin}/tags/${etiquette}`, {
    headers: { Accept: 'application/vnd.github+json', ...entetes },
  });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`GitHub : ${r.status}`);
  return r.json();
};
const manquants = (p) => fichiers.filter((f) => !p?.assets.some((a) => a.name === f.nom && a.size === f.taille && a.state === 'uploaded'));

if (args.includes('--en-ligne')) {
  const p = await lireEnLigne();
  console.log(p ? `En ligne : ${fichiers.length - manquants(p).length} sur ${fichiers.length} fichiers` : 'Pas encore en ligne');
}
if (args.includes('--publier')) {
  const jeton = execSync('git credential fill', {
    input: `protocol=https\nhost=github.com\nusername=${compte}\n\n`,
    env: { ...process.env, GCM_INTERACTIVE: 'never' },
    encoding: 'utf8',
  })
    .match(/^password=(.*)$/m)?.[1]
    ?.trim();
  if (!jeton) throw new Error(`pas de jeton GitHub pour ${compte}`);
  const entetes = { Authorization: `Bearer ${jeton}` };
  let p = await lireEnLigne(entetes);
  if (!p) {
    const r = await fetch(`https://api.github.com${chemin}`, {
      method: 'POST',
      headers: { ...entetes, Accept: 'application/vnd.github+json' },
      body: JSON.stringify({
        tag_name: etiquette,
        name: 'IA plus complète pour les questions au RGIE',
        body: 'Fichiers pris par le programme quand on clique sur « Télécharger » dans l’onglet RGIE. Rien à télécharger à la main. Modèle BAAI/bge-m3, licence MIT (LICENCE.txt).',
        prerelease: true,
        make_latest: 'false',
      }),
    });
    if (!r.ok) throw new Error(`publication refusée : ${r.status} ${await r.text()}`);
    p = await r.json();
  }
  for (const f of manquants(p)) {
    const abime = p.assets.find((a) => a.name === f.nom);
    if (abime) await fetch(`https://api.github.com${chemin}/assets/${abime.id}`, { method: 'DELETE', headers: entetes });
    const r = await fetch(`https://uploads.github.com${chemin}/${p.id}/assets?name=${encodeURIComponent(f.nom)}`, {
      method: 'POST',
      headers: { ...entetes, 'Content-Type': 'application/octet-stream' },
      body: fs.readFileSync(path.join(source, f.nom)),
    });
    if (!r.ok) throw new Error(`${f.nom} refusé : ${r.status}`);
    console.log(`envoyé : ${f.nom}`);
  }
  const reste = manquants(await lireEnLigne(entetes));
  console.log(reste.length ? `MANQUE : ${reste.map((f) => f.nom).join(', ')}` : 'Tout est en ligne');
  process.exit(reste.length ? 1 : 0);
}
