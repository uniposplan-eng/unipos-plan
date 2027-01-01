// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Transforme des pages d'un PDF en images PNG (par ex. pour comparer nos symboles avec
// les dessins du tableau 2.23 du RGIE).
//
//   node outils/pdf-images.mjs <fichier.pdf> <préfixe> <première page> <dernière page> [échelle]
//   ex. : node outils/pdf-images.mjs ../sources/rgie/RGIE_Livre1_BT_2026_v07_2026-10-30.pdf captures/rgie 62 69 2

import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createCanvas } from '@napi-rs/canvas';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

const [, , entree, prefixe, premiere, derniere, echelle] = process.argv;
if (!entree || !prefixe || !premiere) {
  console.error('Usage : node outils/pdf-images.mjs <fichier.pdf> <préfixe> <première page> [dernière page] [échelle]');
  process.exit(1);
}
// Sans ces dossiers, les images au format fax (CCITT), JBIG2 ou JPEG 2000 restent blanches, sans aucun message.
const dossier = (nom) => fileURLToPath(new URL(`../node_modules/pdfjs-dist/${nom}/`, import.meta.url)).replaceAll('\\', '/');
const doc = await getDocument({
  data: new Uint8Array(fs.readFileSync(entree)),
  verbosity: 0,
  wasmUrl: dossier('wasm'),
  cMapUrl: dossier('cmaps'),
  standardFontDataUrl: dossier('standard_fonts'),
}).promise;
for (let p = Number(premiere); p <= Number(derniere ?? premiere); p++) {
  const page = await doc.getPage(p);
  const vue = page.getViewport({ scale: Number(echelle || 2) });
  const toile = createCanvas(Math.ceil(vue.width), Math.ceil(vue.height));
  const ctx = toile.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, toile.width, toile.height);
  await page.render({ canvasContext: ctx, canvas: toile, viewport: vue }).promise;
  fs.writeFileSync(`${prefixe}-${p}.png`, toile.toBuffer('image/png'));
  console.log(`${prefixe}-${p}.png (${toile.width} × ${toile.height})`);
}
