// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Les quatre façons de mettre une cabine à la terre, une par feuille A4, en PDF, avec une image de chaque feuille.
//   node outils/terres-cabine.mjs dossier\

import { createServer } from 'vite';
import { racine } from './commun.mjs';
import { lancerNavigateur } from './navigateur-essai.mjs';

const ou = process.argv[2] ?? '.';
const s = await createServer({
  root: racine,
  logLevel: 'error',
  server: { middlewareMode: true, hmr: false, ws: false },
  appType: 'custom',
});
const { nouveauDocument } = await s.ssrLoadModule('/src/modele/document.ts');
const { construirePages, OPTIONS_PAR_DEFAUT } = await s.ssrLoadModule('/src/impression/pages.ts');
const { feuillesDuMontage, MONTAGES } = await s.ssrLoadModule('/src/multi/montages.ts');
const { controler } = await s.ssrLoadModule('/src/multi/controles.ts');

const multiLibre = { feuilles: [], numerosFils: false };
for (const m of MONTAGES.filter((x) => x.cle.startsWith('cabine-terre-'))) {
  const regime = m.cle.endsWith('-tt') ? 'TT' : 'TN-S';
  // Chaque feuille est un exemple à part : ses repères repartent de T1.
  const feuilles = feuillesDuMontage({ feuilles: [] }, m);
  const soucis = controler({ feuilles });
  if (soucis.length) throw new Error(`${m.cle} : ${JSON.stringify(soucis)}`);
  for (const f of feuilles)
    f.elements = f.elements.map((e) =>
      e.repere === 'T1' ? { ...e, p: { ...e.p, texte: `3 x 400 V + N\n${regime}` } } : e.repere === 'TGBT1' ? { ...e, repere: 'TGBT' } : e,
    );
  multiLibre.feuilles.push(...feuilles);
}
const seul = { schema: false, plan: false, listeCircuits: false, legende: false, tension: false, schemaTerre: false };
const pages = construirePages({ ...nouveauDocument(), multiLibre }, { ...OPTIONS_PAR_DEFAUT, ...seul, format: 'A4' });
const nav = await lancerNavigateur();
const page = await nav.newPage({ viewport: { width: 1485, height: 1050 } });
for (const [i, p] of pages.entries()) {
  await page.setContent(`<style>body{margin:0}svg{width:1485px;height:1050px}</style>${p.svg}`);
  await page.screenshot({ path: `${ou}/terre-${i + 1}.png` });
}
await page.setContent(
  `<style>@page{size:297mm 210mm;margin:0}body{margin:0}svg{display:block;width:297mm;height:210mm;break-after:page}svg:last-child{break-after:auto}</style>${pages.map((p) => p.svg).join('')}`,
);
await page.pdf({ path: `${ou}/Terres d'une cabine.pdf`, preferCSSPageSize: true, printBackground: true });
await nav.close();
await s.close();
console.log(`${pages.length} feuilles`);
