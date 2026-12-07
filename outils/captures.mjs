// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Captures d'écran automatiques des pages, en taille PC et en taille tablette.
//
//   npm run captures                  → toutes les pages, dans le dossier captures/
//   npm run captures -- --familles    → en plus, une image par famille de symboles
//
// L'outil démarre lui-même un serveur de développement temporaire et un navigateur
// invisible (Chromium de Playwright). Installation du navigateur, une seule fois :
//   npx playwright install chromium --only-shell

import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dossier = path.join(racine, 'captures');
const parFamille = process.argv.includes('--familles');

const TAILLES = [
  { nom: 'pc', largeur: 1920, hauteur: 1080 },
  { nom: 'tablette', largeur: 1280, hauteur: 800 },
];

const PAGES = [
  { nom: 'accueil', adresse: '#/', pageEntiere: false },
  { nom: 'atelier', adresse: '#/atelier', pageEntiere: true },
  { nom: 'tableau-2-23', adresse: '#/atelier/tableau', pageEntiere: true },
];

await mkdir(dossier, { recursive: true });
const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1431, strictPort: false } });
await serveur.listen();
const base = serveur.resolvedUrls.local[0];
const navigateur = await chromium.launch();
let nb = 0;

try {
  for (const taille of TAILLES) {
    const page = await navigateur.newPage({ viewport: { width: taille.largeur, height: taille.hauteur }, deviceScaleFactor: 1 });
    // Réglages de l'atelier remis à zéro pour des captures toujours comparables.
    await page.addInitScript(() => window.localStorage.clear());
    for (const p of PAGES) {
      await page.goto(base + p.adresse, { waitUntil: 'networkidle' });
      await page.evaluate(() => document.fonts.ready);
      const fichier = path.join(dossier, `${p.nom}-${taille.nom}.png`);
      await page.screenshot({ path: fichier, fullPage: p.pageEntiere });
      nb++;
      console.log('  ' + path.relative(racine, fichier));
    }
    if (parFamille && taille.nom === 'pc') {
      // Symboles agrandis, et en-tête non fixe pour qu'il ne recouvre pas les images.
      const grande = await navigateur.newPage({ viewport: { width: 1600, height: 1000 } });
      await grande.addInitScript(() => window.localStorage.setItem('unipos-plan.atelier.reglages', JSON.stringify({ taille: 14 })));
      await grande.goto(base + '#/atelier', { waitUntil: 'networkidle' });
      await grande.addStyleTag({ content: '.entete, .barre { position: static !important; }' });
      await grande.evaluate(() => document.fonts.ready);
      const sections = await grande.locator('section.famille').all();
      for (const [i, section] of sections.entries()) {
        const fichier = path.join(dossier, `famille-${String(i + 1).padStart(2, '0')}.png`);
        await section.screenshot({ path: fichier });
        nb++;
        console.log('  ' + path.relative(racine, fichier));
      }
      await grande.close();
    }
    await page.close();
  }
  console.log(`${nb} captures enregistrées dans ${path.relative(process.cwd(), dossier) || '.'}`);
} finally {
  await navigateur.close();
  await serveur.close();
}
