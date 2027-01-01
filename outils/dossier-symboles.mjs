// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : tous nos symboles en PDF, chacun avec sa preuve et son raccordement. Les preuves sont dans un
// dossier à part (preuves.txt : « type | niveau | où | raccordement », et sources.txt : « titre | adresse », niveaux.txt : « lettre | explication »).
//   node outils/dossier-symboles.mjs dossier-des-preuves sortie.pdf
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { lancerNavigateur } from './navigateur-essai.mjs';

const [dossier, sortie] = process.argv.slice(2).map((x) => path.resolve(x));
const lignes = (f) =>
  fs
    .readFileSync(path.join(dossier, f), 'utf8')
    .split(/\r?\n/)
    .filter((l) => l.trim() && !l.startsWith('#'))
    .map((l) => l.split('|').map((x) => x.trim()));
const preuves = new Map(lignes('preuves.txt').map(([cle, niveau, ou, fils]) => [cle, { niveau, ou, fils }]));
const explications = new Map(lignes('niveaux.txt'));
const s = await createServer({ logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' });
const { BIBLIOTHEQUE, nomEntree, proprietesDEntree, tiroirsDe } = await s.ssrLoadModule('/src/multi/bibliotheque.ts');
const { symboleLibre } = await s.ssrLoadModule('/src/multi/catalogue.ts');
const { boiteDe, elementSvg } = await s.ssrLoadModule('/src/multi/rendu.ts');
const { bornesDe } = await s.ssrLoadModule('/src/multi/reseau.ts');
const nom = (x) => nomEntree(x, (z, v) => z.replace('{nom}', v?.nom));
const dessin = (x) => {
  const { lettre } = symboleLibre(x.type);
  const p = proprietesDEntree(x, (z) => z);
  const repere = x.cle.endsWith('.thermique') ? 'F1' : lettre ? `${lettre}1` : '';
  const e = { id: 'e', type: x.type, x: 0, y: 0, ...(p ? { p } : {}), ...(repere ? { repere } : {}) };
  const b = boiteDe(e);
  const [l, h] = [Math.max(b.l + 16, 30), Math.max(b.h + 4, 15)];
  const bornes = bornesDe(e).map((k) => `<circle cx="${k.point[0] * 2.5}" cy="${k.point[1] * 2.5}" r="0.35" fill="#d00"/>`);
  return `<svg viewBox="${b.x + b.l / 2 - l / 2 - 1} ${b.y + b.h / 2 - h / 2} ${l} ${h}">${elementSvg({ feuilles: [] }, e)}${bornes.join('')}</svg>`;
};
const NIVEAUX = { P: 'Prouvé', C: 'Confirmé', B: 'Bloc ou convention', N: 'Pas trouvé' };
const compte = { P: 0, C: 0, B: 0, N: 0 };
const sans = [];
let corps = '';
for (const t of tiroirsDe(BIBLIOTHEQUE)) {
  const groupes = new Map();
  for (const x of t.entrees) {
    const cle = preuves.has(x.cle) ? x.cle : x.type;
    groupes.set(cle, [...(groupes.get(cle) ?? []), x]);
  }
  corps += `<tr class="t"><td colspan="4">${t.nom}</td></tr>`;
  for (const [cle, l] of groupes) {
    const v = preuves.get(cle);
    if (!v) {
      sans.push(cle);
      continue;
    }
    compte[v.niveau] += l.length;
    const autres = l.slice(1).map(nom);
    const suite = autres.length > 6 ? `et ${autres.length} autres du même dessin` : autres.join('<br>');
    corps += `<tr class="${v.niveau}"><td class="d">${dessin(l[0])}</td><td><b>${nom(l[0])}</b>${suite ? `<br><small>${suite}</small>` : ''}</td><td><b class="n">${NIVEAUX[v.niveau]}</b><br>${v.ou}</td><td>${v.fils}</td></tr>`;
  }
}
const total = Object.values(compte).reduce((a, b) => a + b, 0);
const html = `<!doctype html><meta charset="utf-8"><title>Symboles du multifilaire</title><style>
@page{size:A4;margin:12mm 10mm}body{font:9pt/1.35 Arial;margin:0;color:#111}h1{font-size:18pt;margin:0 0 3mm}h2{font-size:12pt;margin:5mm 0 2mm;break-after:avoid}p,li{margin:0 0 1.5mm;font-size:10pt}
table{border-collapse:collapse;width:100%}td,th{border:.2mm solid #aaa;padding:1.2mm 1.8mm;vertical-align:middle;text-align:left}th{background:#ddd}tr{break-inside:avoid}.t td{background:#223a5e;color:#fff;font-weight:bold;break-after:avoid}.t{break-after:avoid}
.d{width:38mm}.d svg{width:36mm;height:20mm;display:block}td:nth-child(2){width:42mm}td:nth-child(3){width:52mm}small{color:#555}.P .n{color:#0a6b2d}.C .n{color:#1d4fa0}.B .n{color:#555}.N .n{color:#b00020}.s{font-size:8pt;word-break:break-all}</style>
<h1>Les symboles du multifilaire et leurs preuves</h1>
<p>${total} symboles dans la bibliothèque. Points rouges : les bornes. Chaque dessin « prouvé » ou « confirmé » a été comparé, à l’œil, à celui du document cité.</p>
<table style="margin-bottom:3mm"><tr><th>Niveau</th><th>Nombre</th><th>Ce que ça veut dire</th></tr>
${Object.entries(NIVEAUX)
  .map(([k, n]) => `<tr class="${k}"><td><b class="n">${n}</b></td><td>${compte[k]}</td><td>${explications.get(k)}</td></tr>`)
  .join('')}</table>
<p>La norme elle-même (IEC 60617) est payante et n’a pas été lue : ce dossier ne remplace pas la norme. Pour un appareil précis, les numéros de bornes de sa notice passent toujours avant ceux-ci. [usage] : façon de faire courante, sans document cité.</p>
<table><thead><tr><th>Dessin</th><th>Symbole</th><th>Preuve</th><th>Comment ça se raccorde</th></tr></thead>${corps}</table>
<h2>Les documents principaux</h2><table class="s">${lignes('sources.txt')
  .map(([t, u]) => `<tr><td style="width:75mm">${t}</td><td>${u}</td></tr>`)
  .join('')}</table>`;
const nav = await lancerNavigateur();
const page = await nav.newPage();
await page.setContent(html);
await page.pdf({
  path: sortie,
  preferCSSPageSize: true,
  printBackground: true,
  displayHeaderFooter: true,
  headerTemplate: '<span></span>',
  footerTemplate:
    '<div style="font:7pt Arial;width:100%;text-align:center"><span class="pageNumber"></span> / <span class="totalPages"></span></div>',
});
await nav.close();
await s.close();
console.log(total, JSON.stringify(compte), sans.length ? `SANS PREUVE : ${[...new Set(sans)].join(' ')}` : 'tout a sa ligne');
