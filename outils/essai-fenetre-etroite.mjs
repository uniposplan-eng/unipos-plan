// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Fenêtre étroite ou très basse (moitié d'écran, écran à 200 % ; essai sous Linux du 25/12/2026), dans les trois
// langues : « Annuler » et « Rétablir » toujours visibles, le volet de la domotique jamais sur la barre de boutons.
//   node outils/essai-fenetre-etroite.mjs
import fs from 'node:fs';
import { createServer } from 'vite';
import { racine } from './commun.mjs';
import { lancerNavigateur } from './navigateur-essai.mjs';

const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1499, strictPort: false } });
await serveur.listen();
const nav = await lancerNavigateur();
let rates = 0;
const voir = (quoi, bon, detail) => {
  if (!bon) rates++;
  console.log(`${bon ? 'bon ' : 'RATÉ'} ${quoi}${bon ? '' : ` : ${JSON.stringify(detail)}`}`);
};
await Promise.all(
  ['fr', 'nl', 'de'].map(async (langue) => {
    const page = await nav.newPage({ viewport: { width: 960, height: 506 } });
    await page.addInitScript((l) => localStorage.setItem('unipos-plan.langue', l), langue);
    await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
    const texte = fs.readFileSync(`src/guides/exemples/${langue === 'fr' ? '' : `${langue}/`}domotique-plan.unipos`, 'utf8');
    await page.evaluate(async (t) => {
      const etat = await import('/src/editeur/etat.ts');
      const { lireTexte } = await import('/src/modele/fichier.ts');
      etat.ouvrirDocument(lireTexte(t).document, null);
      etat.changerOnglet('plan');
    }, texte);
    await page.waitForSelector('.schema-flottant-domotique');
    for (const largeur of [900, 960, 1100, 1159, 1161, 1280, 1359, 1361, 1920]) {
      await page.setViewportSize({ width: largeur, height: 506 });
      await page.waitForTimeout(100);
      const m = await page.evaluate(() => {
        const cadre = (s) => document.querySelector(s).getBoundingClientRect();
        const boutons = [...document.querySelectorAll('.onglets-annuler button')].map((b) => b.getBoundingClientRect());
        return {
          visibles: boutons.length === 2 && boutons.every((b) => b.left >= 0 && b.right <= innerWidth && b.width > 20),
          barre: Math.round(cadre('.barre-boutons').bottom),
          volet: Math.round(cadre('.schema-flottant-domotique').top),
        };
      });
      voir(`${langue} ${largeur} : « Annuler » et « Rétablir » visibles, volet sous la barre`, m.visibles && m.volet >= m.barre, m);
    }
  }),
);
console.log(rates ? `${rates} raté(s)` : 'Tout est bon');
await nav.close();
await serveur.close();
process.exit(rates ? 1 : 0);
