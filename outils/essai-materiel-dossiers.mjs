// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Onglet Matériel ouvert sur une série de dossiers (essai du 17/12/2026, plans convertis de Trikker
// complétés) : pour chaque dossier, la liste s'affiche sans erreur, les lignes à l'écran sont celles
// du calcul, aucun nombre faux, pas d'alerte « coffret pas posé » quand rien ne manque, « Tout
// ouvrir » et l'aperçu du PDF fonctionnent, et l'onglet s'ouvre vite.
//   node outils/essai-materiel-dossiers.mjs --dossier "chemin du dossier" [--langue nl]
// Sans --dossier : les exemples du programme (src/guides/exemples).
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { lireArguments, racine } from './commun.mjs';

const { options } = lireArguments();
const dossier = options.dossier ? path.resolve(String(options.dossier)) : path.join(racine, 'src/guides/exemples');
const fichiers = fs.readdirSync(dossier).filter((f) => f.endsWith('.unipos'));
const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1463, strictPort: false } });
await serveur.listen();
const nav = await (await import('./navigateur-essai.mjs')).lancerNavigateur();
const page = await nav.newPage({ viewport: { width: 1366, height: 800 } });
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
page.on(
  'console',
  (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && erreurs.push(`console : ${m.text().slice(0, 160)}`),
);
await page.addInitScript((l) => localStorage.setItem('unipos-plan.langue', l), String(options.langue ?? 'fr'));
await page.addInitScript(() => localStorage.setItem('unipos-plan.rappel-materiel-jamais', 'oui'));
await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
const T = (fr) => page.evaluate(async (fr) => (await import('/src/langues/index.ts')).t(fr), fr);
const toutOuvrir = await T('Tout ouvrir');
const toutFermer = await T('Tout fermer');
const pdf = await T('PDF');

let bons = 0;
const rates = [];
console.log(`${fichiers.length} dossiers dans ${dossier}`);
for (const [i, f] of fichiers.entries()) {
  const texte = fs.readFileSync(path.join(dossier, f), 'utf8');
  erreurs.length = 0;
  const debut = Date.now();
  const pb = await page.evaluate(async (texte) => {
    const { lireTexte } = await import('/src/modele/fichier.ts');
    const etat = await import('/src/editeur/etat.ts');
    const { metreDuDossier } = await import('/src/materiel/dossier.ts');
    const { manquantsSurLePlan } = await import('/src/materiel/longueurs.ts');
    const doc = lireTexte(texte).document;
    etat.ouvrirDocument(doc, null);
    etat.changerOnglet('materiel');
    await new Promise((r) => setTimeout(r, 300));
    const pb = [];
    const d = etat.lireEtat().document;
    const { lignes } = metreDuDossier(d);
    const lues = [...document.querySelectorAll('.metre-table input.metre-designation')].map((x) => x.value);
    if (!lignes.length) pb.push('aucune ligne');
    if (lues.length !== lignes.length) pb.push(`lignes à l’écran ${lues.length}, calculées ${lignes.length}`);
    if (lues.some((v, k) => v !== lignes[k]?.designation)) pb.push('désignation à l’écran différente');
    if (/NaN|undefined|Infinity|\[object/.test(document.querySelector('.editeur').innerText + lues.join())) pb.push('nombre ou texte faux');
    if (lues.some((v) => /^Câble Câble$/.test(v))) pb.push('« Câble Câble »');
    const manque = manquantsSurLePlan(d);
    if (!manque.length && document.querySelector('.metre-alerte')) pb.push('alerte « coffret pas posé » alors que rien ne manque');
    return pb;
  }, texte);
  const duree = Date.now() - debut;
  // « Tout ouvrir » devient « Tout fermer » une fois tout ouvert (gardé d'un dossier à l'autre).
  if (await page.getByRole('button', { name: toutFermer }).count()) await page.getByRole('button', { name: toutFermer }).first().click();
  await page
    .getByRole('button', { name: toutOuvrir })
    .first()
    .click()
    .catch(() => pb.push('« Tout ouvrir » introuvable'));
  await page.waitForTimeout(150);
  await page
    .getByRole('button', { name: pdf, exact: true })
    .first()
    .click()
    .catch(() => pb.push('bouton PDF introuvable'));
  const apercu = await page
    .locator('.apercu-materiel')
    .waitFor({ timeout: 15000 })
    .then(() => true)
    .catch(() => false);
  if (!apercu) pb.push('aperçu du PDF pas ouvert');
  else await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  if (await page.locator('.apercu-materiel').count()) {
    await page
      .locator('.apercu-materiel button')
      .last()
      .click()
      .catch(() => {});
  }
  if (duree > 5000) pb.push(`onglet lent (${duree} ms)`);
  pb.push(...erreurs.map((e) => `erreur : ${e}`));
  const ok = pb.length === 0;
  if (ok) bons++;
  else rates.push(`${i + 1} : ${pb.join(' ; ')}`);
  console.log(`${ok ? 'bon   ' : 'RATÉ  '} dossier ${i + 1} sur ${fichiers.length} (${duree} ms)${ok ? '' : ' : ' + pb.join(' ; ')}`);
}
console.log(`\n${bons} sur ${fichiers.length} bons`);
await nav.close();
await serveur.close();
process.exit(rates.length ? 1 : 0);
