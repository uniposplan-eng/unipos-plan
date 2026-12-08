// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Mesure la largeur de chaque lettre dans les polices du programme (Inter à l'écran, Liberation Sans
// dans le PDF) et affiche les deux tables (normal, gras) à recopier dans src/symboles/largeurs.ts.
//
//   node outils/mesure-lettres.mjs

import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
const b64 = (f) => readFileSync(f).toString('base64');
const fonts = {
  Inter: 'node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
  InterExt: 'node_modules/@fontsource-variable/inter/files/inter-latin-ext-wght-normal.woff2',
  InterGrec: 'node_modules/@fontsource-variable/inter/files/inter-greek-wght-normal.woff2',
  Lib: 'src/assets/polices/LiberationSans-Regular.ttf',
  LibB: 'src/assets/polices/LiberationSans-Bold.ttf',
};
const br = await chromium.launch();
const p = await br.newPage();
const chars = [];
for (let c = 32; c < 127; c++) chars.push(String.fromCharCode(c));
chars.push(...'éèêëàâäçùûüôöîïÉÈÀÇ°²³µΔΩ→←↑↓~½×±≤≥·–—’'.split(''));
const res = await p.evaluate(
  async ({ fonts, chars }) => {
    const mime = (f) => (f.endsWith('ttf') ? 'font/ttf' : 'font/woff2');
    for (const [n, d] of Object.entries(fonts)) {
      const fam = n.startsWith('Inter') ? 'I' : n;
      const ff = new FontFace(fam, `url(data:${mime(d.f)};base64,${d.b})`, n.startsWith('Inter') ? { weight: '100 900' } : {});
      await ff.load();
      document.fonts.add(ff);
    }
    const c = document.createElement('canvas').getContext('2d');
    const m = (font, ch) => {
      c.font = font;
      return c.measureText(ch).width / 100;
    };
    return chars.map((ch) => [ch, m('400 100px I', ch), m('700 100px I', ch), m('100px Lib', ch), m('100px LibB', ch)]);
  },
  { fonts: Object.fromEntries(Object.entries(fonts).map(([k, f]) => [k, { f, b: b64(f) }])), chars },
);
await br.close();
let n = '',
  g = '';
for (const [ch, i, ib, l, lb] of res) {
  n +=
    ch +
    Math.round(Math.max(i, l) * 100)
      .toString()
      .padStart(3, '0');
  g +=
    ch +
    Math.round(Math.max(ib, lb) * 100)
      .toString()
      .padStart(3, '0');
}

console.log(n);
console.log(g);
