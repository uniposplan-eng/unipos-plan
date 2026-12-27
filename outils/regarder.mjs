// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Regarde une page du logiciel dans un navigateur invisible et la décrit en texte :
// erreurs de la page, texte affiché, et au besoin une petite capture d'écran.
// Plus économe que le navigateur intégré : rien n'est gardé ouvert entre deux essais.
//
//   npm run regarder                          → page d'accueil (#/) : erreurs et texte
//   npm run regarder -- "#/atelier"           → une autre page
//   npm run regarder -- --boutons             → en plus, les boutons et champs (pour l'essai de l'interface)
//   npm run regarder -- --image               → en plus, capture réduite dans captures/regard.png
//   npm run regarder -- --element ".schema"   → texte et capture limités à cet élément
//
// Options : --tablette (1280 × 800 au lieu de 1500 × 900), --echelle 0.5 (taille de la
// capture), --max 60 (lignes de texte affichées).

import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { afficherLignes, lireArguments, racine } from './commun.mjs';

const { options, libres } = lireArguments(['boutons', 'image', 'tablette']);
const adresse = libres[0] ?? '#/';
const echelle = Number(options.echelle ?? 0.5);
const viewport = options.tablette ? { width: 1280, height: 800 } : { width: 1500, height: 900 };

const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1436, strictPort: false } });
await serveur.listen();
const navigateur = await chromium.launch();
try {
  const page = await navigateur.newPage({ viewport, deviceScaleFactor: echelle });
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message));
  page.on('console', (m) => m.type() === 'error' && erreurs.push(m.text()));
  await page.goto(new URL(adresse, serveur.resolvedUrls.local[0]).href, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  const cible = page.locator(String(options.element ?? 'body')).first();

  console.log(`Page ${adresse} — titre : ${await page.title()}`);
  console.log(erreurs.length ? `Erreurs (${erreurs.length}) :\n  ${erreurs.join('\n  ')}` : 'Aucune erreur dans la page.');

  const texte = (await cible.innerText()).split('\n').map((l) => l.trim());
  console.log('\nTexte affiché :');
  afficherLignes(
    texte.filter((l, i) => l && l !== texte[i - 1]),
    Number(options.max ?? 60),
    '--max ou --element',
  );

  if (options.boutons) {
    const elements = await cible.locator('button, a[href], input, select, textarea, [role="button"], [role="tab"]').evaluateAll((liste) =>
      liste
        .filter((e) => e.getClientRects().length > 0)
        .map((e) => {
          const nom = e.getAttribute('aria-label') || e.innerText?.trim() || e.getAttribute('placeholder') || e.getAttribute('title') || '';
          const type = e.getAttribute('role') ?? e.tagName.toLowerCase();
          return `${type} « ${nom.replace(/\s+/g, ' ').slice(0, 60)} »${e.disabled ? ' (grisé)' : ''}`;
        }),
    );
    console.log(`\nBoutons et champs visibles (${elements.length}) :`);
    afficherLignes(elements, 80, '--element pour cibler une zone');
  }

  if (options.image) {
    const fichier = path.join(racine, 'captures', 'regard.png');
    await mkdir(path.dirname(fichier), { recursive: true });
    await cible.screenshot({ path: fichier });
    const boite = await cible.boundingBox();
    console.log(`\nCapture : ${fichier} (${Math.round(boite.width * echelle)} × ${Math.round(boite.height * echelle)} pixels)`);
  }
} finally {
  await navigateur.close();
  await serveur.close();
}
