// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Clic droit sur le schéma (essai de la nuit du 2/11/2026) : dans chaque exemple des guides, un
// symbole de chaque sorte reçoit un clic droit, puis chaque bouton de son menu rapide est essayé
// (le menu est rouvert à chaque fois). Après chaque geste : aucune erreur, programme toujours là,
// et le dessin ne contient ni NaN ni « undefined ».
//
//   node outils/essai-menus.mjs [--bibliotheque]

import { readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium, webkit } from 'playwright';
import { preparerLangue, T } from './commun.mjs';

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// « --bibliotheque » : au lieu des exemples, des dossiers faits de tous les éléments de la bibliothèque (lots de 40).
const exemples =
  process.argv[2] === '--bibliotheque'
    ? Array.from({ length: 11 }, (_, i) => `bibliotheque-${i}`) // 404 éléments : lots 0 à 10
    : readdirSync(path.join(racine, 'src/guides/exemples')).filter((f) => f.endsWith('.unipos'));
const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1443, strictPort: false } });
await serveur.listen();
const navigateur = await (await import('./navigateur-essai.mjs')).lancerNavigateur(); // MOTEUR=webkit : moteur de Safari
const page = await navigateur.newPage({ viewport: { width: 1600, height: 1000 } });
await preparerLangue(page);
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(`page : ${e.message.split('\n')[0]}`));
page.on('console', (m) => m.type() === 'error' && erreurs.push(`console : ${m.text().split('\n')[0].slice(0, 200)}`));
page.on('dialog', (d) => d.accept().catch(() => {}));

const problemes = [];
let gestes = 0;
async function ouvrir(nom) {
  await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  await page.evaluate(async (nom) => {
    const { lireTexte } = await import('/src/modele/fichier.ts');
    const { ouvrirDocument, changerOnglet } = await import('/src/editeur/etat.ts');
    const lot = /^bibliotheque-(\d+)$/.exec(nom);
    if (!lot) ouvrirDocument(lireTexte(await (await fetch(`/src/guides/exemples/${nom}`)).text()).document, null);
    else {
      const { dossierBibliotheque } = await import('/outils/lot-bibliotheque.mjs');
      const { doc, poses } = dossierBibliotheque(Number(lot[1]));
      console.log(`lot ${lot[1]} : ${poses} éléments posés`);
      ouvrirDocument(doc, null);
    }
    changerOnglet('schema');
  }, nom);
  await page.waitForTimeout(400);
}
async function apres(contexte) {
  gestes++;
  await page.waitForTimeout(80);
  const dessin = await page.evaluate(() => document.querySelector('.canevas-svg, .zone-schema svg')?.innerHTML ?? '');
  if (/NaN|undefined/.test(dessin)) erreurs.push(`dessin : ${dessin.match(/.{30}(NaN|undefined).{10}/)?.[0]}`);
  if (erreurs.length) problemes.push(`${contexte} : ${[...new Set(erreurs.splice(0))].join(' | ')}`);
  if (!(await page.evaluate(() => !!document.querySelector('nav.onglets-principaux')))) {
    problemes.push(`${contexte} : écran blanc`);
    return false;
  }
  return true;
}
const sortes = () =>
  page.evaluate(async () => {
    // Sorte = type de l'élément dans le document, avec son style s'il en a un (lampe, prise…).
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const types = new Map();
    const parcourir = (n) => {
      types.set(n.id, `${n.type}${n.proprietes?.type ? `:${n.proprietes.type}` : ''}`);
      for (const e of n.enfants) parcourir(e);
    };
    parcourir(lireEtat().document.schema);
    const vus = new Map();
    for (const g of document.querySelectorAll('g.symbole-schema')) {
      const sorte = types.get(g.dataset.noeud) ?? g.dataset.noeud;
      if (!vus.has(sorte)) vus.set(sorte, g.dataset.noeud);
    }
    return [...vus.entries()];
  });

try {
  for (const nom of exemples) {
    await ouvrir(nom);
    const liste = await sortes();
    console.log(`${nom} : ${liste.length} sortes de symboles`);
    for (const [sorte, id] of liste) {
      const symbole = page.locator(`g.symbole-schema[data-noeud="${id}"]`).first();
      const menu = page.locator('.menu-rapide');
      const ouvrirMenu = async () => {
        await page.keyboard.press('Escape');
        await symbole.scrollIntoViewIfNeeded().catch(() => {});
        await symbole.click({ button: 'right', force: true, timeout: 1500 }).catch(() => symbole.dispatchEvent('contextmenu'));
        await page.waitForTimeout(100);
        return (await menu.count()) > 0;
      };
      if (!(await ouvrirMenu())) continue;
      const n = await menu.locator('button').count();
      for (let i = 0; i < n; i++) {
        if (!(await ouvrirMenu())) break;
        const b = menu.locator('button').nth(i);
        if (!(await b.count())) break;
        const texte = ((await b.textContent()) ?? '').trim().slice(0, 40);
        // « Supprimer » vide le schéma petit à petit : essayé, puis annulé.
        await b.click({ timeout: 1500 }).catch(() => {});
        if (!(await apres(`${nom} › ${sorte.slice(0, 30)} › « ${texte} »`))) {
          await ouvrir(nom);
          break;
        }
        // Symbole disparu (supprimé, remplacé…) : annulé, quel que soit le mot de la langue.
        if (texte.toLowerCase().includes(T('Supprimer').toLowerCase()) || !(await symbole.count())) await page.keyboard.press('Control+z');
      }
    }
  }
} catch (e) {
  problemes.push(`l'essai s'est arrêté : ${String(e.message).split('\n')[0]}`);
} finally {
  await navigateur.close();
  await serveur.close();
}
console.log(`\n${gestes} gestes essayés.`);
console.log(problemes.length ? `${problemes.length} problème(s) :\n${problemes.slice(0, 40).join('\n')}` : 'Aucun problème.');
process.exit(problemes.length ? 1 : 0);
