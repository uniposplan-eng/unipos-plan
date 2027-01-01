// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Changement de langue et bibliothèque (erreur trouvée par l'utilisateur le 10/11/2026) : les 408
// entrées de la bibliothèque (circuits tout faits, câbles…) posées dans une langue, puis la langue
// changée par la Configuration : textes du schéma et réglages identiques à une pose directe dans
// la nouvelle langue, dans les 6 sens.
//   npm run essai:langue-bibliotheque
import { createServer } from 'vite';
import { chromium, webkit } from 'playwright';
import { racine } from './commun.mjs';
const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1456, strictPort: false } });
await serveur.listen();
const nav = await (await import('./navigateur-essai.mjs')).lancerNavigateur(); // MOTEUR=webkit : moteur de Safari
const NOMS = { fr: 'Français', nl: 'Nederlands', de: 'Deutsch' };
let fautes = 0;
const essai = async (de, vers) => {
  const page = await nav.newPage({ viewport: { width: 1600, height: 1000 } });
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message));
  page.on('dialog', (d) => d.accept().catch(() => {}));
  await page.addInitScript((l) => localStorage.setItem('unipos-plan.langue', l), de);
  await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  const langue = async (l) => {
    await page.evaluate(async () => (await import('/src/editeur/etat.ts')).afficherConfiguration(true));
    await page.waitForTimeout(250);
    await page
      .locator('.config-onglets button')
      .filter({ hasText: /Langue|Taal|Sprache/ })
      .first()
      .click();
    await page.getByRole('button', { name: NOMS[l], exact: true }).click();
    await page.waitForTimeout(600);
    await page.evaluate(async () => (await import('/src/editeur/etat.ts')).afficherConfiguration(false));
  };
  // Pose : toutes les entrées (cascades des câbles comprises), chacune sur sa propre alimentation.
  const poser = () =>
    page.evaluate(async () => {
      const { PALETTE, instancier } = await import('/src/editeur/bibliotheque.ts');
      const { modifierSchema, changerOnglet } = await import('/src/editeur/etat.ts');
      const vus = new Map();
      const cascade = (n) => (vus.set(n.entree.id, n.entree), n.suite?.forEach(cascade));
      for (const c of PALETTE) for (const g of c.groupes) (g.elements.forEach((x) => vus.set(x.id, x)), g.cascade?.forEach(cascade));
      const noeuds = [...vus.values()].flatMap((e) => [e.modele, ...(e.freres ?? [])]).map(instancier);
      modifierSchema((r) => ({ ...r, enfants: [...r.enfants, ...noeuds] }));
      changerOnglet('schema');
      return vus.size;
    });
  const lire = () =>
    page.evaluate(async () => {
      await new Promise((r) => setTimeout(r, 800));
      const e = (await import('/src/editeur/etat.ts')).lireEtat();
      const proprietes = JSON.stringify(e.document.schema, (k, v) => (k === 'id' ? undefined : v));
      const svg = [...document.querySelectorAll('svg text')]
        .map((n) => n.textContent.trim())
        .filter(Boolean)
        .sort();
      return { proprietes, svg };
    });
  const nombre = await poser();
  await langue(vers);
  const change = await lire();
  // Référence : nouvelle page, pose directe dans la langue d'arrivée.
  await page.evaluate((l) => localStorage.setItem('unipos-plan.langue', l), vers);
  await page.addInitScript((l) => localStorage.setItem('unipos-plan.langue', l), vers);
  await page.goto(serveur.resolvedUrls.local[0] + '?ref', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2500);
  await poser();
  const direct = await lire();
  const manque = direct.svg.filter((x, i, a) => a.indexOf(x) === i && !change.svg.includes(x));
  const enTrop = change.svg.filter((x, i, a) => a.indexOf(x) === i && !direct.svg.includes(x));
  const ok = change.proprietes === direct.proprietes && !manque.length && !enTrop.length && !erreurs.length;
  if (!ok) fautes++;
  console.log(
    `${ok ? 'OK    ' : 'ÉCHEC '} ${de} -> ${vers} : ${nombre} entrées, ${change.svg.length} textes sur le schéma, réglages ${change.proprietes === direct.proprietes ? 'identiques' : 'DIFFÉRENTS'}`,
  );
  if (enTrop.length) console.log('   restés de l’ancienne langue : ' + enTrop.slice(0, 15).join(' | '));
  if (manque.length) console.log('   attendus : ' + manque.slice(0, 15).join(' | '));
  if (erreurs.length) console.log('   erreurs : ' + erreurs.join(' | '));
  await page.close();
};
for (const [de, vers] of [
  ['de', 'fr'],
  ['nl', 'fr'],
  ['fr', 'de'],
  ['fr', 'nl'],
  ['de', 'nl'],
  ['nl', 'de'],
])
  await essai(de, vers);
await nav.close();
await serveur.close();
console.log(fautes ? `${fautes} problèmes.` : 'Tout est bon.');
process.exit(fautes ? 1 : 0);
