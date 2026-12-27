// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Ouvre un fichier Trikker dans le vrai programme (comme « Ouvrir »), montre le plan de
// position et enregistre une capture de la fenêtre : pour vérifier l'import d'un plan.
//
//   node outils/regarder-trik.mjs ../exemples/client.trik image.png [numéro de page] [largeur] [hauteur]
// Attention : les fichiers du dossier exemples\ contiennent des données de clients (ne rien publier).

import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [entree, sortie, numero = '1', largeur = '1500', hauteur = '900'] = process.argv.slice(2);
const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1438, strictPort: false } });
await serveur.listen();
const navigateur = await chromium.launch();
try {
  const page = await navigateur.newPage({ viewport: { width: Number(largeur), height: Number(hauteur) } });
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message));
  await page.goto(serveur.resolvedUrls.local[0]);
  await page.waitForLoadState('networkidle');
  const texte = await readFile(path.resolve(entree), 'utf8');
  await page.evaluate(
    async ({ t, nom }) => {
      const c = await import('/src/editeur/commandes-fichier.ts');
      c.ouvrirContenu({ nom, texte: t });
    },
    { t: texte, nom: path.basename(entree) },
  );
  await page.keyboard.press('Control+3');
  if (Number(numero) > 1)
    await page
      .locator('.pages-plan button:not(.pages-plan-ajouter)')
      .nth(Number(numero) - 1)
      .click();
  await page.locator('button', { hasText: 'Tout voir' }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.resolve(sortie) });
  console.log(`Capture : ${sortie}${erreurs.length ? ` ; erreurs : ${erreurs.join(' | ').slice(0, 500)}` : ''}`);
} finally {
  await navigateur.close();
  await serveur.close();
}
