// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Vitesse sur un appareil lent (essai du 9/11/2026) : le processeur est freiné (×1, ×4, ×6 : à peu
// près un PC, une tablette, un téléphone d'entrée de gamme) et les gestes courants sont chronométrés
// sur l'exemple le plus gros : ouvrir le dossier, afficher le schéma, ouvrir une catégorie de la
// bibliothèque, poser un élément sur un point orange, afficher le plan, fabriquer le PDF.
// Au-delà d'une seconde (freinage ×4), le geste est signalé « lent ».
//   node outils/essai-vitesse.mjs [exemple]
import { createServer } from 'vite';
import { chromium, webkit } from 'playwright';
import { racine } from './commun.mjs';

const EXEMPLE = process.argv[2] ?? 'immeuble-lambert';
const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1459, strictPort: false } });
await serveur.listen();
const nav = await (await import('./navigateur-essai.mjs')).lancerNavigateur();
const lignes = [];
let lents = 0;
for (const frein of [1, 4, 6]) {
  const page = await nav.newPage({ viewport: { width: 1400, height: 900 } });
  page.on('dialog', (d) => d.dismiss().catch(() => {}));
  await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  // Code déjà chargé (comme dans le programme installé) : on ne mesure que le travail.
  await page.evaluate(async () => {
    for (const m of ['/src/modele/fichier.ts', '/src/editeur/etat.ts', '/src/impression/pages.ts', '/src/impression/pdf.ts'])
      await import(m);
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: frein });
  /** Durée d'un geste jusqu'à l'image suivante affichée (deux images, pour laisser React dessiner). */
  const mesurer = async (nom, geste) => {
    const ms = await page.evaluate(async (code) => {
      const debut = performance.now();
      await (0, eval)(code)();
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      return performance.now() - debut;
    }, geste);
    lignes.push([frein, nom, Math.round(ms)]);
    if (frein === 4 && ms > 1000) lents++;
  };
  await mesurer(
    'ouvrir le dossier',
    `async () => { const { lireTexte } = await import('/src/modele/fichier.ts'); const e = await import('/src/editeur/etat.ts');
      e.ouvrirDocument(lireTexte(await (await fetch('/src/guides/exemples/${EXEMPLE}.unipos')).text()).document, null); }`,
  );
  await mesurer('afficher le schéma', `async () => (await import('/src/editeur/etat.ts')).changerOnglet('schema')`);
  await mesurer('ouvrir une catégorie de la bibliothèque', `async () => document.querySelectorAll('.palette-rail button')[3].click()`);
  await mesurer(
    'choisir un élément',
    `async () => document.querySelector('.palette-elements button.palette-dessin:not(.palette-dossier)')?.click()`,
  );
  await mesurer(
    'poser sur un point orange',
    `async () => { const c = document.querySelector('circle.emplacement'); c?.dispatchEvent(new MouseEvent('click', { bubbles: true })); }`,
  );
  await mesurer('annuler (Ctrl+Z)', `async () => (await import('/src/editeur/etat.ts')).annuler()`);
  await mesurer('afficher le plan', `async () => (await import('/src/editeur/etat.ts')).changerOnglet('plan')`);
  await mesurer('afficher l’onglet Imprimer', `async () => (await import('/src/editeur/etat.ts')).changerOnglet('imprimer')`);
  // On regarde l'aperçu avant de cliquer : le PDF se prépare pendant ce temps (polices et
  // bibliothèques chargées à l'avance depuis le 24/11/2026).
  await page.waitForTimeout(3000);
  await mesurer(
    'fabriquer le PDF complet',
    `async () => { const { construirePages, OPTIONS_PAR_DEFAUT } = await import('/src/impression/pages.ts'); const { creerPdf } = await import('/src/impression/pdf.ts');
      const { lireEtat } = await import('/src/editeur/etat.ts'); await creerPdf(construirePages(lireEtat().document, { ...OPTIONS_PAR_DEFAUT, garde: true })); }`,
  );
  await page.close();
}
await nav.close();
await serveur.close();
const gestes = [...new Set(lignes.map((l) => l[1]))];
console.log(`${EXEMPLE} : durée de chaque geste (ms), processeur ×1 / ×4 / ×6`);
for (const g of gestes) {
  const v = [1, 4, 6].map((f) => lignes.find((l) => l[0] === f && l[1] === g)?.[2] ?? '?');
  console.log(`  ${g.padEnd(42)} ${v.map((x) => String(x).padStart(6)).join(' ')}${Number(v[1]) > 1000 ? '   LENT' : ''}`);
}
console.log(lents ? `${lents} geste(s) de plus d'une seconde au freinage ×4.` : 'Tous les gestes en moins d’une seconde au freinage ×4.');
