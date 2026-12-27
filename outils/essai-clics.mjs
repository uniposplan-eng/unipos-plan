// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Clique-tout (essai de la nuit du 2/11/2026) : dans chaque onglet, avec un vrai dossier ouvert
// (l'immeuble Lambert, exemple 3), chaque bouton visible est cliqué, puis chaque bouton des
// fenêtres qu'il ouvre ; chaque case est cochée puis décochée ; chaque liste prend chacune de ses
// valeurs. Après chaque geste : aucune erreur dans la page, le programme toujours affiché.
//
//   node outils/essai-clics.mjs [onglet…]   (document, schema, plan, imprimer, extra)

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium, webkit } from 'playwright';
import { preparerLangue, T } from './commun.mjs';

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ONGLETS = { document: '1', schema: '2', plan: '3', materiel: '4', imprimer: '5', extra: '6' };
const choisis = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(ONGLETS);
// Boutons qui quittent le programme ou ouvrent le système : pas cliqués.
const EVITER = new RegExp(`^(${T('Quitter')})$`);

const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1441, strictPort: false } });
await serveur.listen();
const navigateur = await (await import('./navigateur-essai.mjs')).lancerNavigateur(); // MOTEUR=webkit : moteur de Safari
const page = await navigateur.newPage({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
await preparerLangue(page);
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(`page : ${e.message.split('\n')[0]}`));
page.on('console', (m) => m.type() === 'error' && erreurs.push(`console : ${m.text().split('\n')[0].slice(0, 200)}`));
page.on('dialog', (d) => d.accept().catch(() => {}));
page.on('filechooser', (f) => f.setFiles([]).catch(() => {}));
page.on('download', () => {});

const problemes = [];
let gestes = 0;

async function ouvrirDossier() {
  await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  await page.evaluate(async () => {
    const { lireTexte } = await import('/src/modele/fichier.ts');
    const { ouvrirDocument } = await import('/src/editeur/etat.ts');
    const texte = await (await fetch('/src/guides/exemples/immeuble-lambert.unipos')).text();
    ouvrirDocument(lireTexte(texte).document, null);
  });
  await page.waitForTimeout(300);
}

async function allerA(onglet) {
  await page.keyboard.press('Escape');
  await page.keyboard.press(`Control+${ONGLETS[onglet]}`);
  await page.waitForTimeout(250);
}

/** Le programme est-il toujours là (pas d'écran blanc après une erreur) ? */
// La légende des symboles est une autre page (#/legende) : pleine de symboles, on y revient en arrière.
const vivant = async () => {
  if (await page.evaluate(() => location.hash === '#/legende')) {
    const ok = await page.evaluate(() => document.querySelectorAll('svg').length > 20);
    await page.goBack();
    await page.waitForTimeout(300);
    return ok;
  }
  return page.evaluate(() => !!document.querySelector('nav.onglets-principaux'));
};

/** Nom lisible d'un élément pour le rapport. */
const nomDe = (loc) =>
  loc.evaluate((e) =>
    (e.getAttribute('aria-label') || e.textContent || e.getAttribute('title') || e.tagName).trim().replace(/\s+/g, ' ').slice(0, 60),
  );

async function apres(contexte) {
  gestes++;
  await page.waitForTimeout(120);
  if (erreurs.length) problemes.push(`${contexte} : ${erreurs.splice(0).join(' | ')}`);
  if (!(await vivant())) {
    problemes.push(`${contexte} : le programme a disparu (écran blanc)`);
    return false;
  }
  return true;
}

/** Ferme ce qui a été ouvert : fenêtres, menus, outils. */
async function refermer() {
  for (let i = 0; i < 3; i++) await page.keyboard.press('Escape');
  const fermer = page.locator('[role="dialog"] button', { hasText: /^(Fermer|Annuler|OK|×)$/ });
  for (let i = 0; i < 3 && (await fermer.count()); i++)
    await fermer
      .first()
      .click({ timeout: 500 })
      .catch(() => {});
}

/** Éléments à essayer dans une zone : boutons visibles, cases, listes. */
const boutons = (zone) => zone.locator('button:visible:not([disabled])');

async function cliquerTout(onglet) {
  await allerA(onglet);
  const zone = page.locator('.editeur');
  const n = await boutons(zone).count();
  console.log(`${onglet} : ${n} boutons`);
  for (let i = 0; i < n; i++) {
    await allerA(onglet);
    const b = boutons(zone).nth(i);
    if (!(await b.count())) continue;
    const nom = await nomDe(b).catch(() => '?');
    if (EVITER.test(nom)) continue;
    // Onglets principaux : déjà parcourus un par un.
    if (await b.evaluate((e) => !!e.closest('nav.onglets-principaux')).catch(() => true)) continue;
    await b.click({ timeout: 1500 }).catch(() => {});
    if (!(await apres(`${onglet} › « ${nom} »`))) {
      await ouvrirDossier();
      continue;
    }
    // Une fenêtre s'est ouverte : chacun de ses boutons, une fois.
    const fenetre = page.locator('[role="dialog"]:visible').last();
    if (await fenetre.count()) {
      const m = await boutons(fenetre).count();
      for (let j = 0; j < m; j++) {
        const bj = boutons(fenetre).nth(j);
        if (!(await bj.count())) break;
        const nomj = await nomDe(bj).catch(() => '?');
        await bj.click({ timeout: 1500 }).catch(() => {});
        if (!(await apres(`${onglet} › « ${nom} » › « ${nomj} »`))) {
          await ouvrirDossier();
          break;
        }
        if (!(await fenetre.count())) {
          await allerA(onglet);
          await b.click({ timeout: 1500 }).catch(() => {});
          if (!(await fenetre.count())) break;
        }
      }
    }
    await refermer();
    await apres(`${onglet} › « ${nom} » puis Échap`);
  }
  // Cases à cocher : cochée puis décochée.
  await allerA(onglet);
  const cases = zone.locator('input[type="checkbox"]:visible:not([disabled])');
  const nc = await cases.count();
  for (let i = 0; i < nc; i++) {
    const c = cases.nth(i);
    const nom = await c
      .evaluate((e) => (e.closest('label')?.textContent || e.getAttribute('aria-label') || '?').trim().slice(0, 60))
      .catch(() => '?');
    await c.click({ timeout: 1000 }).catch(() => {});
    await apres(`${onglet} › case « ${nom} »`);
    await c.click({ timeout: 1000 }).catch(() => {});
    await apres(`${onglet} › case « ${nom} » (retour)`);
  }
  // Listes : chaque valeur, puis la première.
  const listes = zone.locator('select:visible:not([disabled])');
  const nl = await listes.count();
  for (let i = 0; i < nl; i++) {
    const s = listes.nth(i);
    const valeurs = await s.evaluate((e) => [...e.options].map((o) => o.value)).catch(() => []);
    const avant = await s.inputValue().catch(() => null);
    for (const v of valeurs.slice(0, 25)) {
      await s.selectOption(v, { timeout: 1000 }).catch(() => {});
      await apres(`${onglet} › liste n° ${i + 1} = « ${v} »`);
    }
    if (avant !== null) await s.selectOption(avant, { timeout: 1000 }).catch(() => {});
  }
  console.log(`  ${nc} cases, ${nl} listes`);
}

try {
  await ouvrirDossier();
  for (const o of choisis) {
    await cliquerTout(o);
    await ouvrirDossier();
  }
  // Annuler tout, puis tout rétablir : rien ne doit casser.
  for (let i = 0; i < 300; i++) await page.keyboard.press('Control+z');
  await apres('Annuler 300 fois');
  for (let i = 0; i < 300; i++) await page.keyboard.press('Control+y');
  await apres('Rétablir 300 fois');
} catch (e) {
  problemes.push(`l'essai s'est arrêté : ${String(e.message).split('\n')[0]}`);
} finally {
  await navigateur.close();
  await serveur.close();
}
console.log(`\n${gestes} gestes essayés.`);
console.log(problemes.length ? `${problemes.length} problème(s) :\n${problemes.join('\n')}` : 'Aucun problème.');
process.exit(problemes.length ? 1 : 0);
