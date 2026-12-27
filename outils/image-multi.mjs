// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : tous les montages tout faits, imprimés, une image par feuille.
//
//   node outils/image-multi.mjs dossier-images\ [A3]

import { createServer } from 'vite';
import { lancerNavigateur } from './navigateur-essai.mjs';

const s = await createServer({ logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' });
const { nouveauDocument } = await s.ssrLoadModule('/src/modele/document.ts');
const { construirePages, OPTIONS_PAR_DEFAUT } = await s.ssrLoadModule('/src/impression/pages.ts');

const { feuillesDuMontage, MONTAGES } = await s.ssrLoadModule('/src/multi/montages.ts');
const multiLibre = { feuilles: [], numerosFils: true };
for (const m of MONTAGES) multiLibre.feuilles.push(...feuillesDuMontage(multiLibre, m));
const doc = { ...nouveauDocument(), multiLibre };
const nav = await lancerNavigateur();
const page = await nav.newPage({ viewport: { width: 1485, height: 1050 } });
const seul = { schema: false, plan: false, listeCircuits: false, legende: false };
for (const [i, p] of construirePages(doc, { ...OPTIONS_PAR_DEFAUT, ...seul, format: process.argv[3] ?? 'A4' }).entries()) {
  await page.setContent(`<style>body{margin:0}svg{width:1485px;height:1050px}</style>${p.svg}`);
  await page.screenshot({ path: `${process.argv[2]}/multi${i + 1}.png` });
}
await nav.close();
await s.close();
