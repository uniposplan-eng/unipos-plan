// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Les dessins d'une vidéo du multifilaire, en PDF, chacun avec la preuve officielle de ce qu'il montre : à regarder
// avant de filmer. Le texte des pages est dans un module à part.
//   node outils/dossier-verification.mjs contenu.mjs sortie.pdf

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';
import { racine } from './commun.mjs';
import { lancerNavigateur } from './navigateur-essai.mjs';

const [contenu, sortie] = process.argv.slice(2).map((x) => path.resolve(x));
const s = await createServer({
  root: racine,
  logLevel: 'error',
  server: { middlewareMode: true, hmr: false, ws: false },
  appType: 'custom',
});
const { nouveauDocument, creerNoeud } = await s.ssrLoadModule('/src/modele/document.ts');
const { lireTexte } = await s.ssrLoadModule('/src/modele/fichier.ts');
const { construirePages, OPTIONS_PAR_DEFAUT } = await s.ssrLoadModule('/src/impression/pages.ts');
const { feuillesDuMontage, MONTAGES } = await s.ssrLoadModule('/src/multi/montages.ts');

const seul = { schema: false, plan: false, listeCircuits: false, legende: false, tension: false, schemaTerre: false };
const pagesDe = (d, o = seul) => construirePages(d, { ...OPTIONS_PAR_DEFAUT, ...o, format: 'A4' }).map((p) => p.svg);
/** Un montage tout fait ; `texte` : ce qu'on écrit à côté du transformateur. */
const montage = (cle, texte) => {
  const feuilles = feuillesDuMontage(
    { feuilles: [] },
    MONTAGES.find((m) => m.cle === cle),
  );
  for (const f of feuilles)
    f.elements = f.elements.map((e) =>
      e.repere === 'T1' && texte ? { ...e, p: { ...e.p, texte } } : e.repere === 'TGBT1' ? { ...e, repere: 'TGBT' } : e,
    );
  return pagesDe({ ...nouveauDocument(), multiLibre: { feuilles, numerosFils: false } })[0];
};
const dossier = (f) => pagesDe(lireTexte(fs.readFileSync(f, 'utf8')).document ?? lireTexte(fs.readFileSync(f, 'utf8')))[0];
const outils = { montage, dossier, pagesDe, nouveauDocument, creerNoeud };
const { titre, pages } = await (await import(pathToFileURL(contenu).href)).default(outils);

const css = `@page{size:297mm 210mm;margin:0}*{box-sizing:border-box}body{margin:0;font:10.5pt/1.4 Arial,sans-serif;color:#111}
section{width:297mm;height:210mm;padding:10mm 12mm;break-after:page;overflow:hidden;position:relative}section:last-child{break-after:auto}
section.large{padding:0}section.large svg{width:297mm;height:210mm;display:block}
h1{font-size:18pt;margin:0 0 3mm}h2{font-size:14pt;margin:0 0 2mm}h3{font-size:11pt;margin:3mm 0 1mm}p{margin:0 0 2mm}
ul{margin:0 0 2mm;padding-left:5mm}li{margin-bottom:1mm}.cote{display:flex;gap:6mm}.cote>.d{width:158mm;flex:none}.cote svg{width:158mm;height:112mm;border:.2mm solid #bbb}
table{border-collapse:collapse;width:100%;font-size:9pt}td,th{border:.2mm solid #999;padding:1mm 1.6mm;vertical-align:top;text-align:left}th{background:#eee}
.pied{position:absolute;bottom:5mm;right:12mm;font-size:8pt;color:#666}.alerte{border-left:1mm solid #c60;padding-left:3mm}a{color:#0645ad}`;
const html = `<!doctype html><meta charset="utf-8"><title>${titre}</title><style>${css}</style>${pages
  .map(
    (p, i) =>
      `<section class="${p.large ? 'large' : ''}">${p.html}${p.large ? '' : `<div class="pied">${titre}, page ${i + 1} sur ${pages.length}</div>`}</section>`,
  )
  .join('')}`;
const nav = await lancerNavigateur();
const page = await nav.newPage({ viewport: { width: 1123, height: 794 } });
await page.setContent(html);
const trop = await page.$$eval('section', (l) => l.map((x, i) => (x.scrollHeight > x.clientHeight + 2 ? i + 1 : 0)).filter(Boolean));
await page.pdf({ path: sortie, preferCSSPageSize: true, printBackground: true });
await nav.close();
await s.close();
console.log(`${pages.length} pages${trop.length ? `, TROP PLEINES : ${trop.join(' ')}` : ''}`);
