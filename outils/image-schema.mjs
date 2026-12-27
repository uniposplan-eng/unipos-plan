// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Image (PNG) du schéma unifilaire d'un dossier .unipos, dessinée par le code du logiciel
// (placement automatique et symboles) : pour regarder un grand schéma en entier.
//
//   npm run image -- dossier.unipos|fichier.trik [image.png] [pixels par mm]

import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { Window } from 'happy-dom';

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [entree, sortieDemandee, echelle = '6', numeroCoffret = '1'] = process.argv.slice(2);
if (!entree) {
  console.error('Usage : npm run image -- dossier.unipos|fichier.trik [image.png] [pixels par mm] [n° du coffret : 1 = principal]');
  process.exit(1);
}
const sortie = path.resolve(sortieDemandee ?? entree.replace(/\.(unipos|trik)$/i, '') + '.png');

const serveur = await createServer({ root: racine, logLevel: 'error', server: { middlewareMode: true } });
try {
  const { lireTexte } = await serveur.ssrLoadModule('/src/modele/fichier.ts');
  const { disposer } = await serveur.ssrLoadModule('/src/schema/disposition.ts');
  const { rangerCoffret } = await serveur.ssrLoadModule('/src/modele/arbre.ts');
  const { dispositionVersSvg } = await serveur.ssrLoadModule('/src/schema/rendu-svg.ts');
  const texte = await readFile(path.resolve(entree), 'utf8');
  // L'import Trikker lit le XML avec DOMParser, absent de Node.
  globalThis.DOMParser ??= new Window().DOMParser;
  const document = /\.trik$/i.test(entree)
    ? (await serveur.ssrLoadModule('/src/import/trik.ts')).importerTrik(texte).document
    : lireTexte(texte).document;
  // Comme le programme à l'ouverture : appareils de tête rangés dans le coffret.
  const { listeCoffrets } = await serveur.ssrLoadModule('/src/modele/coffrets.ts');
  const schema = rangerCoffret(document.schema);
  const coffret = listeCoffrets(schema)[Number(numeroCoffret) - 1]?.id ?? null;
  const svg = dispositionVersSvg(disposer(schema, { coffret }), Number(echelle));
  const navigateur = await chromium.launch();
  const page = await navigateur.newPage();
  await page.setContent(`<body style="margin:0;background:#fff;color:#000">${svg}</body>`);
  await page.locator('svg').first().screenshot({ path: sortie });
  await navigateur.close();
  console.log(`Image enregistrée : ${sortie}`);
} finally {
  await serveur.close();
}
