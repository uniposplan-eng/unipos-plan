// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Essai clic par clic du dossier complet (PLAN_fin_etape4.md) dans la vraie interface, résultat
// en texte : « Nouvelle version », journal des modifications, bouton « Dossier complet », vrai PDF.
//
//   npm run essai:dossier

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium, webkit } from 'playwright';

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1441, strictPort: false } });
await serveur.listen();
const navigateur = await (await import('./navigateur-essai.mjs')).lancerNavigateur(); // MOTEUR=webkit : moteur de Safari
const page = await navigateur.newPage({ viewport: { width: 1500, height: 900 } });
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(e.message));
page.on('console', (m) => m.type() === 'error' && erreurs.push(m.text()));

let etape = 0;
let echecs = 0;
function verifier(description, ok, detail = '') {
  etape++;
  console.log(`  ${ok ? 'OK    ' : 'ÉCHEC '} ${etape}. ${description}${!ok && detail ? ` (${detail})` : ''}`);
  if (!ok) echecs++;
  return ok;
}

const pagesImprimees = () =>
  page.evaluate(async () => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const { construirePages, OPTIONS_PAR_DEFAUT } = await import('/src/impression/pages.ts');
    const opt = { ...OPTIONS_PAR_DEFAUT, ...JSON.parse(localStorage.getItem('unipos-plan.impression') ?? '{}') };
    return construirePages(lireEtat().document, opt).map((p) => ({ genre: p.genre, svg: p.svg }));
  });

try {
  await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  // Dossier d'essai : un 30 mA, un circuit A (prise), installation nouvelle.
  await page.evaluate(async () => {
    const { creerNoeud, nouveauDocument } = await import('/src/modele/document.ts');
    const { parcourir } = await import('/src/modele/arbre.ts');
    const { ouvrirDocument } = await import('/src/editeur/etat.ts');
    const doc = nouveauDocument({ differentiels30: 1 });
    doc.infos.installation.nature = 'nouvelle';
    doc.infos.client.nom = 'Client d’essai';
    parcourir(doc.schema, (n) => {
      if (n.type === 'differentiel' && n.proprietes.sensibilite === 30)
        n.enfants.push(
          creerNoeud('disjoncteur', { calibre: 16, nomCircuit: 'Prises cuisine' }, [
            creerNoeud('cable', { section: 2.5 }, [creerNoeud('prise')]),
          ]),
        );
    });
    ouvrirDocument(doc, null);
  });

  // 1. Document : « Nouvelle version » → version 2 et deux lignes au journal.
  await page.locator('nav.onglets-principaux button', { hasText: 'Document' }).click();
  await page.getByRole('button', { name: 'Nouvelle version' }).click();
  verifier('« Nouvelle version » passe à la version 2', (await page.getByLabel('Numéro de version').inputValue()) === '2');
  await page.getByLabel('Description (ligne 2 du journal)').fill('Ajout des prises de la cuisine');
  verifier('le journal a deux lignes (première version, version 2)', (await page.locator('.journal tbody tr').count()) === 2);

  // 2. Imprimer : « Dossier complet » coche tout : garde… journal ; le vrai PDF se fabrique.
  await page.locator('nav.onglets-principaux button', { hasText: 'Imprimer' }).click();
  await page.getByRole('button', { name: 'Dossier complet' }).click();
  const complet = await pagesImprimees();
  const genres = [...new Set(complet.map((p) => p.genre))].join(',');
  verifier('dossier complet : garde, schéma, circuits, légende, journal', genres === 'garde,schema,circuits,legende,journal', genres);
  verifier('la page de garde a le sommaire', complet[0].svg.includes('Sommaire') && complet[0].svg.includes('Journal des modifications'));
  const octets = await page.evaluate(async () => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const { construirePages, OPTIONS_PAR_DEFAUT } = await import('/src/impression/pages.ts');
    const { creerPdf } = await import('/src/impression/pdf.ts');
    const opt = { ...OPTIONS_PAR_DEFAUT, ...JSON.parse(localStorage.getItem('unipos-plan.impression') ?? '{}') };
    return (await creerPdf(construirePages(lireEtat().document, opt))).length;
  });
  verifier(`le PDF du dossier complet se fabrique (${Math.round(octets / 1024)} Ko)`, octets > 10000);
  verifier('aucune erreur dans la page', erreurs.length === 0, erreurs.slice(0, 3).join(' | '));
} finally {
  await navigateur.close();
  await serveur.close();
}
console.log(echecs ? `${echecs} échec(s) sur ${etape} vérifications.` : `Tout est bon (${etape} vérifications).`);
process.exit(echecs ? 1 : 0);
