// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Image PNG d'une page du plan de position, telle qu'elle sera imprimée (cadre et cartouche
// compris). Lit un dossier UniPos Plan ou un fichier Trikker (pour vérifier l'import).
//
//   npm run image:plan -- dossier.unipos [numéro de page du plan] [image.png] [largeur en pixels]
//   npm run image:plan -- ../exemples/client.trik 2
// Attention : les fichiers du dossier exemples\ contiennent des données de clients (ne rien publier).

import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { Window } from 'happy-dom';

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [entree, numero = '1', sortieDemandee, largeur = '1400'] = process.argv.slice(2);
if (!entree) {
  console.error('Usage : npm run image:plan -- dossier.unipos|fichier.trik [numéro de page] [image.png] [largeur en pixels]');
  process.exit(1);
}
const sortie = path.resolve(sortieDemandee ?? `${entree.replace(/\.(unipos|trik)$/i, '')} - plan ${numero}.png`);
// L'import Trikker lit le XML avec DOMParser, absent de Node.
globalThis.DOMParser = new Window().DOMParser;

const serveur = await createServer({ root: racine, logLevel: 'error', server: { middlewareMode: true } });
try {
  const texte = await readFile(path.resolve(entree), 'utf8');
  const document = /\.trik$/i.test(entree)
    ? (await serveur.ssrLoadModule('/src/import/trik.ts')).importerTrik(texte).document
    : (await serveur.ssrLoadModule('/src/modele/fichier.ts')).lireTexte(texte).document;
  const { construirePages, OPTIONS_PAR_DEFAUT } = await serveur.ssrLoadModule('/src/impression/pages.ts');
  const pages = construirePages(document, { ...OPTIONS_PAR_DEFAUT, schema: false, listeCircuits: false, legende: false, plan: true });
  const p = pages[Number(numero) - 1];
  if (!p) throw new Error(`Pas de page ${numero} : le plan en a ${pages.length} (les étages vides ne sont pas imprimés).`);
  const navigateur = await chromium.launch();
  const page = await navigateur.newPage({ viewport: { width: Number(largeur), height: 1000 } });
  await page.setContent(
    `<body style="margin:0;background:#fff">${p.svg.replace('<svg ', `<svg style="width:${largeur}px;height:auto;display:block" `)}</body>`,
  );
  await page.locator('svg').first().screenshot({ path: sortie });
  await navigateur.close();
  console.log(`Image enregistrée : ${sortie} (page ${numero} sur ${pages.length})`);
} finally {
  await serveur.close();
}
