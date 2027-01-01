// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Plusieurs pages d'un PDF sur une seule image (pour parcourir vite un long document).
//
//   node outils/planches-pdf.mjs fichier.pdf préfixe [première] [dernière] [colonnes] [largeur d'une vignette] [pages par planche]

import fs from 'node:fs';
import { createCanvas } from '@napi-rs/canvas';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

const [entree, prefixe, premiere = '1', derniere, colonnes = '4', largeur = '420', parPlanche = '12'] = process.argv.slice(2);
if (!entree || !prefixe) {
  console.error('Usage : node outils/planches-pdf.mjs fichier.pdf préfixe [première] [dernière] [colonnes] [largeur] [pages par planche]');
  process.exit(1);
}
const doc = await getDocument({ data: new Uint8Array(fs.readFileSync(entree)), verbosity: 0 }).promise;
const [de, a] = [Number(premiere), Math.min(Number(derniere || doc.numPages), doc.numPages)];
const [C, L, N] = [Number(colonnes), Number(largeur), Number(parPlanche)];
console.log(`${doc.numPages} pages`);
for (let debut = de; debut <= a; debut += N) {
  const vues = [];
  for (let p = debut; p <= Math.min(a, debut + N - 1); p++) {
    const page = await doc.getPage(p);
    const vue = page.getViewport({ scale: L / page.getViewport({ scale: 1 }).width });
    const t = createCanvas(Math.ceil(vue.width), Math.ceil(vue.height));
    const c = t.getContext('2d');
    c.fillStyle = '#fff';
    c.fillRect(0, 0, t.width, t.height);
    await page.render({ canvasContext: c, viewport: vue }).promise;
    c.fillStyle = '#d00';
    c.font = 'bold 18px sans-serif';
    c.fillText(String(p), 6, 20);
    vues.push(t);
  }
  const H = Math.max(...vues.map((t) => t.height)) + 6;
  const planche = createCanvas(Math.min(C, vues.length) * (L + 6), Math.ceil(vues.length / C) * H);
  const c = planche.getContext('2d');
  c.fillStyle = '#888';
  c.fillRect(0, 0, planche.width, planche.height);
  vues.forEach((t, i) => c.drawImage(t, (i % C) * (L + 6), Math.floor(i / C) * H));
  const nom = `${prefixe}-${debut}.png`;
  fs.writeFileSync(nom, planche.toBuffer('image/png'));
  console.log(`${nom} (${planche.width} × ${planche.height})`);
}
