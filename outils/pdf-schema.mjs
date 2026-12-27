// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// PDF d'un dossier .unipos, créé par le code du logiciel (comme « Imprimer » → PDF), avec les
// réglages par défaut (A4 paysage, schéma, liste des circuits, légende) : pour contrôler l'export.
//
//   npm run pdf -- dossier.unipos [fichier.pdf] [A3]

import path from 'node:path';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const [entree, sortieDemandee, format = 'A4'] = process.argv.slice(2);
if (!entree) {
  console.error('Usage : npm run pdf -- dossier.unipos [fichier.pdf] [A3]');
  process.exit(1);
}
const sortie = path.resolve(sortieDemandee ?? entree.replace(/\.unipos$/i, '') + '.pdf');
const texte = await readFile(path.resolve(entree), 'utf8');

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1436, strictPort: false } });
await serveur.listen();
const navigateur = await chromium.launch();
try {
  const page = await navigateur.newPage();
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message));
  await page.goto(serveur.resolvedUrls.local[0]);
  const r = await page.evaluate(
    async ({ texte, format }) => {
      const { lireTexte } = await import('/src/modele/fichier.ts');
      const { construirePages, OPTIONS_PAR_DEFAUT } = await import('/src/impression/pages.ts');
      const { creerPdf } = await import('/src/impression/pdf.ts');
      const pages = construirePages(lireTexte(texte).document, { ...OPTIONS_PAR_DEFAUT, format });
      const octets = await creerPdf(pages);
      return { pages: pages.map((p) => p.genre), octets: Array.from(octets) };
    },
    { texte, format },
  );
  await writeFile(sortie, Uint8Array.from(r.octets));
  const compte = r.pages.reduce((a, g) => ({ ...a, [g]: (a[g] ?? 0) + 1 }), {});
  console.log(
    `${r.pages.length} pages (${Object.entries(compte)
      .map(([g, k]) => `${g} ${k}`)
      .join(', ')}), ${Math.round(r.octets.length / 1024)} Ko`,
  );
  if (erreurs.length) console.log('Erreurs : ' + erreurs.join(' | '));
  console.log(`PDF enregistré : ${sortie}`);
} finally {
  await navigateur.close();
  await serveur.close();
}
