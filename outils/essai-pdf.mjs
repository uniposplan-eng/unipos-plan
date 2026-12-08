// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Vrais PDF (essai de la nuit du 2/11/2026) : pour chaque exemple des guides, le dossier complet
// (garde, schéma, circuits, légende, plan, journal) en A4 et en A3, puis les étiquettes du coffret,
// fabriqués dans le navigateur comme dans le programme. Aucune erreur, aucun PDF vide.
//
//   node outils/essai-pdf.mjs

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium, webkit } from 'playwright';

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const exemples = readdirSync(path.join(racine, 'src/guides/exemples')).filter((f) => f.endsWith('.unipos'));
const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1445, strictPort: false } });
await serveur.listen();
const navigateur = await (await import('./navigateur-essai.mjs')).lancerNavigateur(); // MOTEUR=webkit : moteur de Safari
const page = await navigateur.newPage();
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
let echecs = 0;
try {
  await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  for (const nom of exemples) {
    const r = await page.evaluate(async (nom) => {
      const { lireTexte } = await import('/src/modele/fichier.ts');
      const { construirePages, OPTIONS_PAR_DEFAUT, casesEtiquettes } = await import('/src/impression/pages.ts');
      const { pagesEtiquettes, bandesDepuisSchema, ETIQUETTES_PAR_DEFAUT } = await import('/src/impression/etiquettes.ts');
      const { numeroter } = await import('/src/modele/numerotation.ts');
      const { creerPdf } = await import('/src/impression/pdf.ts');
      const doc = lireTexte(await (await fetch(`/src/guides/exemples/${nom}`)).text()).document;
      const sortie = [];
      try {
        for (const format of ['A4', 'A3']) {
          const pages = construirePages(doc, { ...OPTIONS_PAR_DEFAUT, format, garde: true, plan: true, journal: true });
          const o = await creerPdf(pages);
          sortie.push(`${format} ${pages.length} pages ${Math.round(o.length / 1024)} Ko`);
          if (o.length < 5000) throw new Error(`PDF ${format} presque vide`);
        }
        const bandes = bandesDepuisSchema(casesEtiquettes(doc.schema, numeroter(doc.schema)), ETIQUETTES_PAR_DEFAUT.cases);
        const e = await creerPdf(pagesEtiquettes(bandes, ETIQUETTES_PAR_DEFAUT), 'Étiquettes');
        sortie.push(`étiquettes ${bandes.length} bandes ${Math.round(e.length / 1024)} Ko`);
        return { ok: true, texte: sortie.join(', ') };
      } catch (x) {
        return { ok: false, texte: `${sortie.join(', ')} ; ERREUR ${x.message}` };
      }
    }, nom);
    if (!r.ok) echecs++;
    console.log(`${r.ok ? 'OK    ' : 'ÉCHEC '} ${nom} : ${r.texte}`);
  }
  // Fichiers Trikker des clients (lus seulement, jamais écrits) : import puis PDF A4 complet.
  const dossierClients = path.join(racine, '..', 'exemples');
  const triks = existsSync(dossierClients) ? readdirSync(dossierClients).filter((f) => /\.trik$/i.test(f)) : [];
  for (const nom of triks) {
    const texte = readFileSync(path.join(dossierClients, nom), 'utf8');
    const r = await page.evaluate(async (texte) => {
      const { importerTrik } = await import('/src/import/trik.ts');
      const { construirePages, OPTIONS_PAR_DEFAUT } = await import('/src/impression/pages.ts');
      const { creerPdf } = await import('/src/impression/pdf.ts');
      try {
        const doc = importerTrik(texte).document;
        const pages = construirePages(doc, { ...OPTIONS_PAR_DEFAUT, garde: true, plan: true });
        const o = await creerPdf(pages);
        return { ok: o.length > 5000, texte: `${pages.length} pages ${Math.round(o.length / 1024)} Ko` };
      } catch (x) {
        return { ok: false, texte: `ERREUR ${x.message}` };
      }
    }, texte);
    if (!r.ok) echecs++;
    console.log(`${r.ok ? 'OK    ' : 'ÉCHEC '} (Trikker n° ${triks.indexOf(nom) + 1}) : ${r.texte}`);
  }
  if (erreurs.length) {
    echecs++;
    console.log(`Erreurs dans la page : ${erreurs.slice(0, 3).join(' | ')}`);
  }
} finally {
  await navigateur.close();
  await serveur.close();
}
console.log(echecs ? `${echecs} échec(s).` : 'Tout est bon.');
process.exit(echecs ? 1 : 0);
