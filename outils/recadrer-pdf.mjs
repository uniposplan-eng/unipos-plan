// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Un morceau d'une page de PDF, agrandi (pour voir un symbole de près).
//
//   node outils/recadrer-pdf.mjs fichier.pdf page x y largeur hauteur sortie.png [largeur de l'image]
//   x, y, largeur, hauteur : en pour cent de la page (0 à 100).

import fs from 'node:fs';
import { createCanvas } from '@napi-rs/canvas';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

const [entree, page, x, y, l, h, sortie, pixels = '1100'] = process.argv.slice(2);
if (!sortie) {
  console.error('Usage : node outils/recadrer-pdf.mjs fichier.pdf page x y largeur hauteur sortie.png [pixels]');
  process.exit(1);
}
const doc = await getDocument({ data: new Uint8Array(fs.readFileSync(entree)), verbosity: 0 }).promise;
const p = await doc.getPage(Number(page));
const base = p.getViewport({ scale: 1 });
const scale = Number(pixels) / ((base.width * Number(l)) / 100);
const vue = p.getViewport({ scale, offsetX: (-Number(x) / 100) * base.width * scale, offsetY: (-Number(y) / 100) * base.height * scale });
const t = createCanvas(Number(pixels), Math.ceil(((base.height * Number(h)) / 100) * scale));
const c = t.getContext('2d');
c.fillStyle = '#fff';
c.fillRect(0, 0, t.width, t.height);
await p.render({ canvasContext: c, viewport: vue }).promise;
fs.writeFileSync(sortie, t.toBuffer('image/png'));
console.log(`${sortie} (${t.width} × ${t.height})`);
