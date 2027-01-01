// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Essai du 30/12/2026 : longueur et largeur d'une pièce tapées comme sur le chantier (285, 2,85, 2m85), sur le plan
// et dans le tableau « D'après les pièces » du Matériel ; elles restent écrites une fois la case quittée.
//   node outils/essai-mesure-piece.mjs [dossier.unipos]
import { readFile } from 'node:fs/promises';
import { createServer } from 'vite';
import { racine } from './commun.mjs';

const fichier = process.argv[2];
const texte = fichier ? await readFile(fichier, 'utf8') : null;
const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1464, strictPort: false } });
await serveur.listen();
const nav = await (await import('./navigateur-essai.mjs')).lancerNavigateur();
const page = await nav.newPage({ viewport: { width: 1366, height: 800 } });
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
await page.addInitScript(() => localStorage.setItem('unipos-plan.langue', 'fr'));
await page.addInitScript(() => localStorage.setItem('unipos-plan.rappel-materiel-jamais', 'oui'));
await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
let rates = 0;
const verifier = (nom, ok, detail = '') => {
  if (!ok) rates++;
  console.log(`${ok ? 'bon   ' : 'RATÉ  '} ${nom}${detail ? ` (${detail})` : ''}`);
};

const piece = await page.evaluate(async (texte) => {
  const { lireTexte } = await import('/src/modele/fichier.ts');
  const etat = await import('/src/editeur/etat.ts');
  const { tailleDessinee } = await import('/src/plan/pieces.ts');
  const doc = lireTexte(texte ?? (await (await fetch('/src/guides/exemples/maison-dupont-2.unipos')).text())).document;
  etat.ouvrirDocument(doc, null);
  etat.changerOnglet('plan');
  const p = doc.plan.pages[0];
  return p.elements.find((e) => e.type === 'texte' && e.texte.trim() && tailleDessinee(p, e.position))?.texte.trim();
}, texte);
verifier('une pièce fermée sur la première page', !!piece, piece);
await page.waitForTimeout(800);
const b = await page.locator('svg text', { hasText: piece }).first().boundingBox();
await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2, { button: 'right' });
const cadre = page.locator('.mesure-piece-cadre');
await cadre.waitFor({ timeout: 5000 });
const cote = (nom) => cadre.locator(`input[aria-label="${nom} (m)"]`);
for (const [tape, lu] of [
  ['285', '2,85'],
  ['2,85', '2,85'],
  ['2m85', '2,85'],
  ['300 cm', '3'],
]) {
  await cote('Longueur').click();
  await cote('Longueur').fill('');
  await page.keyboard.type(tape, { delay: 30 });
  await cote('Largeur').click();
  const vu = await cote('Longueur').inputValue();
  verifier(`plan : « ${tape} » reste écrit`, vu === lu, vu);
}
await page.keyboard.type('426', { delay: 30 });
await cote('Longueur').click();
verifier('plan : largeur « 426 »', (await cote('Largeur').inputValue()) === '4,26');

await page.evaluate(async () => (await import('/src/editeur/etat.ts')).changerOnglet('materiel'));
await page.waitForTimeout(500);
const choix = page.locator('select[aria-label="Longueur des câbles"]');
if (!(await choix.isVisible())) await page.getByText('Dimensions de la maison', { exact: true }).first().click();
await choix.selectOption('pieces');
if (!(await page.locator('.metre-piece').count())) await page.getByRole('button', { name: /Ajouter une pièce/ }).click();
const ligne = page.locator('.metre-piece').first();
for (const [nom, tape, lu] of [
  ['Longueur', '460', '4,6'],
  ['Largeur', '285', '2,85'],
]) {
  await ligne.locator(`input[aria-label="${nom} (m)"]`).click();
  await page.keyboard.press('Control+A');
  await page.keyboard.type(tape, { delay: 30 });
  await page.keyboard.press('Tab');
  const vu = await ligne.locator(`input[aria-label="${nom} (m)"]`).inputValue();
  verifier(`Matériel : ${nom} « ${tape} » reste écrit`, vu === lu, vu);
}
verifier('aucune erreur de page', !erreurs.length, erreurs.join(' | '));
await nav.close();
await serveur.close();
process.exit(rates ? 1 : 0);
