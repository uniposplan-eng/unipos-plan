// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Images PNG des pages imprimées TELLES QUE L'APERÇU LES MONTRE (dessin SVG dans le navigateur),
// pour les comparer avec celles du PDF (npm run pdf, puis node outils/pdf-images.mjs) : un défaut
// présent seulement dans le PDF vient de la conversion svg2pdf.
//
//   node outils/apercu-pages.mjs dossier.unipos préfixe [première page] [dernière page]

import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const [entree, prefixe, premiere = '1', derniere] = process.argv.slice(2);
if (!entree || !prefixe) {
  console.error('Usage : node outils/apercu-pages.mjs dossier.unipos préfixe [première page] [dernière page]');
  process.exit(1);
}
const texte = await readFile(path.resolve(entree), 'utf8');
const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1437, strictPort: false } });
await serveur.listen();
const navigateur = await chromium.launch();
try {
  const page = await navigateur.newPage({ viewport: { width: 1684, height: 1191 } });
  await page.goto(serveur.resolvedUrls.local[0]);
  const svgs = await page.evaluate(async (texte) => {
    const { lireTexte } = await import('/src/modele/fichier.ts');
    const { construirePages, OPTIONS_PAR_DEFAUT } = await import('/src/impression/pages.ts');
    return construirePages(lireTexte(texte).document, OPTIONS_PAR_DEFAUT).map((p) => p.svg);
  }, texte);
  const fin = Math.min(Number(derniere ?? svgs.length), svgs.length);
  for (let i = Number(premiere); i <= fin; i++) {
    await page.evaluate(
      (svg) => {
        document.body.style.margin = '0';
        document.body.innerHTML = svg;
        const s = document.querySelector('body > svg');
        s.setAttribute('width', '1684');
        s.setAttribute('height', '1191');
      },
      svgs[i - 1],
    );
    await page.screenshot({ path: `${prefixe}-${i}.png` });
  }
  console.log(`${fin - Number(premiere) + 1} page(s) enregistrée(s) : ${prefixe}-N.png`);
} finally {
  await navigateur.close();
  await serveur.close();
}
