// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Bande « Point choisi » du plan (sa remarque du 5/12/2026 au soir : ni clic gauche ni clic droit ne la
// faisaient partir) : clic dans le vide, bouton « Fermer », mode « Plusieurs », Échap.
//
//   node outils/essai-bande-plan.mjs

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, webkit } from 'playwright';
import { createServer } from 'vite';
const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1447, strictPort: false } });
await serveur.listen();
const navigateur = await (await import('./navigateur-essai.mjs')).lancerNavigateur(); // MOTEUR=webkit : moteur de Safari
const page = await (await navigateur.newContext({ viewport: { width: 1440, height: 860 } })).newPage();
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(e.message));
let n = 0;
let echecs = 0;
const verifier = (d, ok, detail = '') => {
  n++;
  console.log(`  ${ok ? 'OK    ' : 'ÉCHEC '} ${n}. ${d}${!ok && detail ? ` (${detail})` : ''}`);
  if (!ok) echecs++;
};
async function ecran(p) {
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const { x, y, e, gauche, haut } = await page.evaluate(() => {
    const svg = document.querySelector('[data-testid="canevas-plan"] svg');
    const g = svg.querySelector(':scope > g');
    const m = /translate\(([-\d.e]+)[ ,]([-\d.e]+)\) scale\(([-\d.e]+)\)/.exec(g.getAttribute('transform'));
    const r = svg.getBoundingClientRect();
    return { x: Number(m[1]), y: Number(m[2]), e: Number(m[3]), gauche: r.left, haut: r.top };
  });
  return { x: gauche + x + p.x * e, y: haut + y + p.y * e };
}
try {
  await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  await page.waitForSelector('nav.onglets-principaux');
  await page.evaluate(async () => {
    const { nouveauDocument, creerNoeud } = await import('/src/modele/document.ts');
    const { ouvrirDocument } = await import('/src/editeur/etat.ts');
    const { attribuer } = await import('/src/plan/raccorder.ts');
    const { remplacer, trouver } = await import('/src/modele/arbre.ts');
    let d = nouveauDocument({ differentiels30: 1 });
    const bp = creerNoeud('bouton-poussoir', { aRaccorder: true, contacts: 4 });
    const l = creerNoeud('point-lumineux', { aRaccorder: true });
    d = { ...d, plan: { ...d.plan, libres: [bp, l] } };
    d = attribuer(d, [bp.id, l.id], null, { calibrePrises: 16, calibreEclairage: 10, typeCable: 'XVB 3G1,5' });
    const cable = trouver(d.schema, bp.id).parent;
    d = {
      ...d,
      schema: remplacer(d.schema, cable.id, (c) => ({
        ...c,
        enfants: [{ ...creerNoeud('module', { nom: 'Module domotique' }), enfants: c.enfants }],
      })),
    };
    const pose = (id, noeudId, x) => ({
      id,
      noeudId,
      position: { x, y: 1000 },
      rotation: 0,
      texte: 'auto',
      miroirH: false,
      miroirV: false,
      couleur: '',
      verrouille: false,
    });
    d = {
      ...d,
      plan: {
        ...d.plan,
        pages: d.plan.pages.map((g, i) =>
          i === 0 ? { ...g, symboles: [...g.symboles, pose('p-b', bp.id, 1000), pose('p-l', l.id, 3000)] } : g,
        ),
      },
    };
    ouvrirDocument(d, null);
  });
  await page.keyboard.press('Control+3');
  await page.waitForTimeout(500);
  let q = await ecran({ x: 3000, y: 1000 });
  await page.waitForTimeout(400);
  q = await ecran({ x: 3000, y: 1000 });
  await page.mouse.click(q.x, q.y);
  await page.waitForTimeout(300);
  const bande = page.locator('.bande-liaison');
  verifier('clic sur la lampe : bande « Point choisi »', (await bande.count()) === 1);
  const v = await ecran({ x: 2000, y: 2500 });
  await page.mouse.click(v.x, v.y);
  await page.waitForTimeout(300);
  verifier('clic gauche dans le vide : la bande part', (await bande.count()) === 0);
  await page.waitForTimeout(400);
  q = await ecran({ x: 3000, y: 1000 });
  await page.mouse.click(q.x, q.y);
  await page.waitForTimeout(300);
  await bande.getByRole('button', { name: 'Fermer' }).click();
  await page.waitForTimeout(300);
  verifier('bouton « Fermer » de la bande : elle part', (await bande.count()) === 0);
  await page.evaluate(async () => {
    const { basculerMultiple } = await import('/src/plan/etat-plan.ts');
    basculerMultiple();
  });
  const plusieurs = await page.evaluate(async () => (await import('/src/plan/etat-plan.ts')).lireEtatPlan().multiple);
  await page.waitForTimeout(400);
  q = await ecran({ x: 3000, y: 1000 });
  await page.mouse.click(q.x, q.y);
  await page.waitForTimeout(300);
  await page.mouse.click(v.x, v.y);
  await page.waitForTimeout(300);
  verifier('mode « Plusieurs » : clic dans le vide, la bande part aussi', plusieurs && (await bande.count()) === 0);
  await page.waitForTimeout(400);
  q = await ecran({ x: 3000, y: 1000 });
  await page.mouse.click(q.x, q.y);
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  verifier('Échap : la bande part', (await bande.count()) === 0);
  verifier('aucune erreur dans la page', erreurs.length === 0, erreurs.join(' | '));
} catch (e) {
  verifier('essai sans plantage', false, e.message);
} finally {
  await navigateur.close();
  await serveur.close();
}
console.log(echecs ? `  ${echecs} échec(s) sur ${n}` : '  Tout est bon');
process.exit(echecs ? 1 : 0);
