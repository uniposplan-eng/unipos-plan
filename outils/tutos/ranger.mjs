// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Range les vidéos finies : la liste des catégories (listes de lecture YouTube) dans chaque langue, la page
// « Regarder les vidéos.html » (Firefox, choix de la langue), et la copie sur OneDrive.
//   node outils/tutos/ranger.mjs
import fs from 'node:fs';
import path from 'node:path';

const D = 'C:/ProjetRGIE/publication/videos';
const BUT = 'C:/Users/Randy/OneDrive/UniPos Plan/Faire connaître le programme/Vidéos YouTube';
const GROUPES = [
  [1, 2, 'Découvrir UniPos Plan', 'UniPos Plan ontdekken', 'UniPos Plan entdecken'],
  [3, 5, 'Le schéma unifilaire', 'Het eendraadschema', 'Das Einlinienschema'],
  [6, 8, 'Le plan de position', 'Het situatieschema', 'Der Lageplan'],
  [9, 12, 'Commandes, énergie et domotique', 'Sturingen, energie en domotica', 'Steuerungen, Energie und Hausautomation'],
  [13, 15, 'Finir le dossier', 'Het dossier afwerken', 'Das Dossier fertigstellen'],
  [16, 19, 'Pour aller plus loin', 'Verder gaan', 'Noch mehr'],
];
const LANGUES = [
  { code: 'fr', nom: 'Français', dossier: '' },
  { code: 'nl', nom: 'Nederlands', dossier: 'nl/' },
  { code: 'de', nom: 'Deutsch', dossier: 'de/' },
];
const titreDe = (f) =>
  fs
    .readFileSync(f, 'utf8')
    .split('\n')[0]
    .replace(/^UniPos Plan, (vidéo|video|Video) \d+ ?: /, '');
const html = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

const copies = [];
const menus = LANGUES.map((l, rang) => {
  const ici = path.join(D, l.dossier);
  const noms = fs.existsSync(ici)
    ? fs
        .readdirSync(ici)
        .filter((f) => /^\d\d-.*\.mp4$/.test(f))
        .map((f) => f.slice(0, -4))
    : [];
  if (!noms.length) return '';
  const lignes = [`UniPos Plan : ${l.nom}`, ''];
  let menu = '';
  for (const [de, a, ...titres] of GROUPES) {
    const groupe = noms.filter((n) => Number(n.slice(0, 2)) >= de && Number(n.slice(0, 2)) <= a);
    lignes.push(titres[rang].toUpperCase());
    menu += `<h2>${titres[rang]}</h2>`;
    for (const n of groupe) {
      const t = titreDe(path.join(ici, `${n}.txt`));
      lignes.push(`   ${n.slice(0, 2)}  ${t}`);
      menu += `<button data-v="${l.dossier}${n}.mp4">${n.slice(0, 2)}. ${html(t)}</button>`;
    }
    lignes.push('');
  }
  if (l.dossier) fs.writeFileSync(path.join(ici, 'Categories.txt'), lignes.join('\r\n'));
  for (const f of fs.readdirSync(ici)) if (/^(\d\d-.*\.(mp4|srt|txt)|Cat[ée]gories.*\.txt)$/.test(f)) copies.push(l.dossier + f);
  console.log(`${l.nom} : ${noms.length} vidéos`);
  return `<section data-l="${l.code}">${menu}</section>`;
});
fs.writeFileSync(
  path.join(D, 'Regarder les vidéos.html'),
  `<!doctype html><html lang="fr"><meta charset="utf-8"><title>Regarder les vidéos UniPos Plan</title>
<style>body{margin:0;display:flex;height:100vh;font:16px system-ui,sans-serif;background:#10243f;color:#fff}
nav{width:360px;overflow:auto;padding:12px;box-sizing:border-box;flex:none}h2{font-size:14px;margin:16px 0 6px;color:#a9c4e8}
button{display:block;width:100%;text-align:left;font:inherit;color:#fff;background:#1b3a63;border:0;border-radius:6px;padding:9px;margin:4px 0;cursor:pointer}
.langues{display:flex;gap:6px}.langues button{text-align:center}section{display:none}section.oui{display:block}
button:hover,button.oui{background:#2f6fc0}main{flex:1;display:flex;min-width:0;background:#000}video{width:100%;height:100%}</style>
<nav><div class="langues">${LANGUES.filter((l, i) => menus[i])
    .map((l) => `<button data-l="${l.code}">${l.nom}</button>`)
    .join('')}</div>${menus.join('')}</nav><main><video controls preload="auto"></video></main>
<script>const v=document.querySelector('video'),q=s=>[...document.querySelectorAll(s)];
function mettre(x,jouer){q('section button').forEach(y=>y.classList.toggle('oui',y===x));v.src=x.dataset.v;if(jouer)v.play()}
function langue(l){q('[data-l]').forEach(y=>y.classList.toggle('oui',y.dataset.l===l));mettre(document.querySelector('section[data-l='+l+'] button'),false)}
q('section button').forEach(x=>x.onclick=()=>mettre(x,true));q('.langues button').forEach(x=>x.onclick=()=>langue(x.dataset.l));langue('fr')</script></html>`,
);
copies.push('Regarder les vidéos.html');
let n = 0;
for (const f of copies) {
  const [a, b] = [path.join(D, f), path.join(BUT, f)];
  const [x, y] = [fs.statSync(a), fs.existsSync(b) ? fs.statSync(b) : null];
  if (y && y.size === x.size && y.mtimeMs >= x.mtimeMs) continue;
  fs.mkdirSync(path.dirname(b), { recursive: true });
  fs.copyFileSync(a, b);
  if (fs.statSync(b).size !== x.size) throw new Error(`copie ratée : ${f}`);
  n++;
}
console.log(`${n} fichiers copiés sur OneDrive, ${copies.length} en tout`);
