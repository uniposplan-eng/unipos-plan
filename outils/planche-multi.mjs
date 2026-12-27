// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : tous les symboles sur une planche, avec leurs bornes, pour les relire d'un coup d'œil.
//   node outils/planche-multi.mjs planche.png [premier] [nombre]
import { createServer } from 'vite';
import { lancerNavigateur } from './navigateur-essai.mjs';

const s = await createServer({ logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' });
const { BIBLIOTHEQUE, nomEntree, proprietesDEntree } = await s.ssrLoadModule('/src/multi/bibliotheque.ts');
const { symboleLibre } = await s.ssrLoadModule('/src/multi/catalogue.ts');
const { boiteDe, elementSvg } = await s.ssrLoadModule('/src/multi/rendu.ts');
const { bornesDe } = await s.ssrLoadModule('/src/multi/reseau.ts');
const [fichier, premier = '0', nombre = '99'] = process.argv.slice(2);
const cases = BIBLIOTHEQUE.slice(+premier, +premier + +nombre).map((x) => {
  const { lettre } = symboleLibre(x.type);
  const p = proprietesDEntree(x, (z) => z);
  const e = { id: 'e', type: x.type, x: 0, y: 0, ...(p ? { p } : {}), ...(lettre ? { repere: `${lettre}1` } : {}) };
  const b = boiteDe(e);
  const l = Math.max(b.l + 16, 30);
  const h = Math.max(b.h + 4, 15);
  const bornes = bornesDe(e).map((k) => `<circle cx="${k.point[0] * 2.5}" cy="${k.point[1] * 2.5}" r="0.35" fill="#d00"/>`);
  return `<div><svg viewBox="${b.x + b.l / 2 - l / 2 - 1} ${b.y + b.h / 2 - h / 2} ${l} ${h}">${elementSvg({ feuilles: [] }, e)}${bornes.join('')}</svg><p>${nomEntree(x, (z, v) => z.replace('{nom}', v?.nom))}</p></div>`;
});
const nav = await lancerNavigateur();
const page = await nav.newPage({ viewport: { width: 1500, height: 400 } });
await page.setContent(
  `<style>body{margin:4px;font-family:Arial;display:grid;grid-template-columns:repeat(8,1fr);gap:4px}div{border:1px solid #ccc}svg{width:100%;height:150px}p{margin:2px 4px;font-size:12px}</style>${cases.join('')}`,
);
await page.screenshot({ path: fichier, fullPage: true });
await nav.close();
await s.close();
