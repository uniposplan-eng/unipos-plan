// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Extrait le texte d'un PDF (utilisé pour les livres du RGIE, dossier sources\rgie).
//
//   node outils/pdftext.mjs <fichier.pdf> <fichier.txt>

import fs from 'node:fs';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

const [, , input, output] = process.argv;
const data = new Uint8Array(fs.readFileSync(input));
const doc = await getDocument({ data, verbosity: 0 }).promise;
let out = '';
for (let p = 1; p <= doc.numPages; p++) {
  const page = await doc.getPage(p);
  const tc = await page.getTextContent();
  let line = '';
  let lastY = null;
  for (const it of tc.items) {
    const y = it.transform ? Math.round(it.transform[5]) : lastY;
    if (lastY !== null && y !== lastY) {
      out += line + '\n';
      line = '';
    }
    line += it.str;
    lastY = y;
  }
  out += line + `\n\n=== [page ${p}] ===\n\n`;
}
fs.writeFileSync(output, out, 'utf8');
console.log(`${doc.numPages} pages -> ${output}`);
