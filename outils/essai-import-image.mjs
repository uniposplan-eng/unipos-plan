// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Image de fond du plan (essai de la nuit du 2/11/2026) : une photo, un PDF de plusieurs pages, puis
// des fichiers abîmés (faux PDF, fausse image, fichier vide) sont importés par « Choisir une photo ou
// un PDF… ». Pour les bons fichiers : page du PDF, quart de tour, « Tout garder », puis chaque façon de
// placer (sans ajuster, A4, A3). Les fichiers abîmés doivent donner un message, jamais un plantage.
// Les fichiers d'essai sont fabriqués dans un dossier temporaire, aucun fichier de client n'est lu.
//
//   node outils/essai-import-image.mjs

import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium, webkit } from 'playwright';

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dossier = mkdtempSync(path.join(tmpdir(), 'unipos-import-'));
const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1451, strictPort: false } });
await serveur.listen();
const navigateur = await (await import('./navigateur-essai.mjs')).lancerNavigateur(); // MOTEUR=webkit : moteur de Safari
const page = await navigateur.newPage({ viewport: { width: 1600, height: 1000 } });
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(`page : ${e.message.split('\n')[0]}`));
page.on('console', (m) => m.type() === 'error' && erreurs.push(`console : ${m.text().split('\n')[0].slice(0, 200)}`));

// Fichiers d'essai : une photo et un PDF de 3 pages fabriqués ici, puis trois fichiers abîmés.
await page.setContent(
  '<body style="margin:0;background:#fff"><svg width="1200" height="800"><rect x="50" y="50" width="1100" height="700" fill="none" stroke="#000" stroke-width="8"/><text x="100" y="120" font-size="40">Plan d’essai</text></svg></body>',
);
const photo = path.join(dossier, 'photo.png');
await page.screenshot({ path: photo });
await page.setContent(
  ['Rez', 'Étage', 'Grenier'].map((t) => `<div style="page-break-after:always;height:900px;border:4px solid #000">${t}</div>`).join(''),
);
const pdf = path.join(dossier, 'plan.pdf');
await page.pdf({ path: pdf, format: 'A4' });
const fauxPdf = path.join(dossier, 'faux.pdf');
writeFileSync(fauxPdf, '%PDF-1.4 ceci n’est pas un vrai PDF');
const fausseImage = path.join(dossier, 'fausse.png');
writeFileSync(fausseImage, 'pas une image');
const vide = path.join(dossier, 'vide.jpg');
writeFileSync(vide, '');

const problemes = [];
let etape = 0;
function verifier(nom, ok, detail = '') {
  etape++;
  console.log(`  ${ok ? 'OK    ' : 'ÉCHEC '} ${etape}. ${nom}${ok || !detail ? '' : ` (${detail})`}`);
  if (!ok) problemes.push(nom);
}

async function ouvrirPlan() {
  await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  // Fenêtre « Reprendre le travail » (depuis le 13/11/2026) : le dossier d'avant n'était pas enregistré.
  const reprise = page.locator('.fenetre-reprise');
  if (await reprise.count()) await reprise.getByRole('button', { name: 'Non', exact: true }).click();
  await page.evaluate(async () => {
    const { lireTexte } = await import('/src/modele/fichier.ts');
    const { ouvrirDocument, changerOnglet } = await import('/src/editeur/etat.ts');
    ouvrirDocument(lireTexte(await (await fetch('/src/guides/exemples/maison-dupont.unipos')).text()).document, null);
    changerOnglet('plan');
  });
  await page.waitForTimeout(300);
  const rail = page.locator('nav.proprietes-rail button').first();
  if (await rail.count()) await rail.click();
  await page.evaluate(async () => (await import('/src/plan/etat-plan.ts')).selectionnerPlan([]));
  await page.waitForTimeout(100);
}
const images = () =>
  page.evaluate(async () => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const { lireEtatPlan } = await import('/src/plan/etat-plan.ts');
    return lireEtat().document.plan.pages[lireEtatPlan().page].elements.filter((e) => e.type === 'image').length;
  });
const fenetre = () => page.locator('[role="dialog"][aria-label="Image de fond"]');
async function importer(fichier) {
  await page.locator('input[type=file][accept*="pdf"]').setInputFiles(fichier);
  await page.waitForTimeout(1500);
}

try {
  for (const placer of ['Placer sans ajuster', 'Placer sur la feuille A4', 'Placer sur la feuille A3']) {
    for (const [nom, fichier] of [
      ['photo', photo],
      ['PDF de 3 pages', pdf],
    ]) {
      await ouvrirPlan();
      const avant = await images();
      await importer(fichier);
      verifier(`${nom} : la fenêtre d’import s’ouvre`, (await fenetre().count()) === 1);
      if (fichier === pdf) {
        const pages = await fenetre().locator('button.import-page').count();
        verifier(`${nom} : les 3 pages sont proposées`, pages === 3, `${pages}`);
        await fenetre().locator('button.import-page').nth(2).click();
        await page.waitForTimeout(1500);
      }
      await fenetre().getByRole('button', { name: 'Quart de tour' }).click();
      await page.waitForTimeout(800);
      await fenetre().getByRole('button', { name: 'Tout garder' }).click();
      await fenetre().getByRole('button', { name: placer }).click();
      await page.waitForTimeout(1200);
      verifier(`${nom}, « ${placer} » : l’image est sur le plan`, (await images()) === avant + 1);
      verifier(`${nom}, « ${placer} » : aucune erreur`, erreurs.length === 0, erreurs.splice(0).join(' | '));
    }
  }
  for (const [nom, fichier] of [
    ['faux PDF', fauxPdf],
    ['fausse image', fausseImage],
    ['fichier vide', vide],
  ]) {
    await ouvrirPlan();
    const avant = await images();
    await importer(fichier);
    const message = await page
      .locator('.alerte-plan')
      .textContent()
      .catch(() => '');
    verifier(`${nom} : refusé avec un message`, !!message && (await images()) === avant && (await fenetre().count()) === 0, message ?? '');
    const vivant = await page.evaluate(() => !!document.querySelector('nav.onglets-principaux'));
    verifier(`${nom} : le programme est toujours là`, vivant);
    erreurs.splice(0);
  }
} catch (e) {
  problemes.push(`l'essai s'est arrêté : ${String(e.message).split('\n')[0]}`);
  console.log(problemes.at(-1));
} finally {
  await navigateur.close();
  await serveur.close();
}
console.log(problemes.length ? `${problemes.length} échec(s).` : `Tout est bon (${etape} vérifications).`);
process.exit(problemes.length ? 1 : 0);
