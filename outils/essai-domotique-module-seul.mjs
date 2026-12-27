// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Sa demande du 5/12/2026 au soir (photos de son schéma) : un module domotique seul, un bouton de
// 4 points et 4 lampes côte à côte derrière lui ; au clic droit sur le bouton, « Domotique : ce
// bouton commande… », chaque lampe cochée avec « Avec un relais » (6/12/2026 : relais derrière un module) doit se ranger derrière
// le bouton : bouton, puis 4 branches télérupteur → lampe en parallèle.
//
//   node outils/essai-domotique-module-seul.mjs

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, webkit } from 'playwright';
import { createServer } from 'vite';

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1446, strictPort: false } });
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
const structure = (moduleId) =>
  page.evaluate(async (id) => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const { trouver } = await import('/src/modele/arbre.ts');
    const lettre = (x) => ({ module: 'M', cable: 'C', 'bouton-poussoir': 'B', 'point-lumineux': 'L', relais: 'T' })[x.type] ?? '?';
    const f = (x) => (x.enfants.length ? `${lettre(x)}(${x.enfants.map(f).join(' ')})` : lettre(x));
    return f(trouver(lireEtat().document.schema, id).noeud);
  }, moduleId);
const repere = (id) =>
  page.evaluate(async (i) => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const { numeroter } = await import('/src/modele/numerotation.ts');
    const r = numeroter(lireEtat().document.schema).get(i);
    return `${r?.circuit}${r?.numero}`;
  }, id);

try {
  await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  await page.waitForSelector('nav.onglets-principaux');
  const ids = await page.evaluate(async () => {
    const { nouveauDocument, creerNoeud } = await import('/src/modele/document.ts');
    const { ouvrirDocument } = await import('/src/editeur/etat.ts');
    const { attribuer } = await import('/src/plan/raccorder.ts');
    const { remplacer, trouver } = await import('/src/modele/arbre.ts');
    let d = nouveauDocument({ differentiels30: 1 });
    const bp = creerNoeud('bouton-poussoir', { aRaccorder: true, contacts: 4 });
    const bp2 = creerNoeud('bouton-poussoir', { aRaccorder: true });
    const lampes = [1, 2, 3, 4].map(() => creerNoeud('point-lumineux', { aRaccorder: true }));
    d = { ...d, plan: { ...d.plan, libres: [bp, ...lampes, bp2] } };
    d = attribuer(d, [bp.id, ...lampes.map((x) => x.id), bp2.id], null, {
      calibrePrises: 16,
      calibreEclairage: 10,
      typeCable: 'XVB 3G1,5',
    });
    const cable = trouver(d.schema, bp.id).parent;
    const m = creerNoeud('module', { nom: 'Module domotique' });
    d = { ...d, schema: remplacer(d.schema, cable.id, (c) => ({ ...c, enfants: [{ ...m, enfants: c.enfants }] })) };
    ouvrirDocument(d, null);
    return { bp: bp.id, bp2: bp2.id, lampes: lampes.map((x) => x.id), module: m.id };
  });
  await page.keyboard.press('Control+2');
  await page.waitForTimeout(500);
  verifier(
    'départ : bouton et 4 lampes côte à côte derrière le module',
    (await structure(ids.module)) === 'M(B B L L L L)',
    await structure(ids.module),
  );
  for (const [i, l] of ids.lampes.entries()) {
    const rep = await repere(l);
    await page.keyboard.press('Escape');
    const g = page.locator(`.onglet-schema [data-noeud="${ids.bp}"]`).first();
    await g.scrollIntoViewIfNeeded();
    await g.click({ button: 'right' });
    await page.waitForTimeout(300);
    const menu = page.locator('.menu-rapide');
    await menu.getByRole('button', { name: /^Domotique : ce bouton commande/ }).click();
    await page.waitForTimeout(200);
    await menu
      .locator('.menu-commande')
      .filter({ hasText: new RegExp(`${rep}$`) })
      .locator('input')
      .click();
    await menu.getByRole('button', { name: 'Avec un relais (sortie du module)' }).click();
    await page.waitForTimeout(300);
    const attendu = `M(B(${Array(i + 1)
      .fill('T(L)')
      .join(' ')}) B${' L'.repeat(3 - i)})`;
    verifier(
      `lampe ${i + 1} cochée, avec un relais : rangée derrière le bouton`,
      (await structure(ids.module)) === attendu,
      await structure(ids.module),
    );
  }
  const adresses = (id) =>
    page.evaluate(async (i) => {
      const { lireEtat } = await import('/src/editeur/etat.ts');
      const { trouver } = await import('/src/modele/arbre.ts');
      const b = trouver(lireEtat().document.schema, i).noeud;
      return [b.proprietes.adresse ?? '', ...b.enfants.map((x) => x.proprietes.adresse ?? '')].join(' / ');
    }, id);
  verifier(
    'bouton de 4 touches : X1 à X4, un relais par touche',
    (await adresses(ids.bp)) === 'X1, X2, X3, X4 / X1 / X2 / X3 / X4',
    await adresses(ids.bp),
  );
  // Un 2e bouton pour la 1re lampe : clic droit, cocher son télérupteur.
  await page.keyboard.press('Escape');
  const g2 = page.locator(`.onglet-schema [data-noeud="${ids.bp2}"]`).first();
  await g2.scrollIntoViewIfNeeded();
  await g2.click({ button: 'right' });
  await page.waitForTimeout(300);
  const menu2 = page.locator('.menu-rapide');
  await menu2.getByRole('button', { name: /^Domotique : ce bouton commande/ }).click();
  await page.waitForTimeout(200);
  await menu2.locator('.menu-commande').filter({ hasText: /A1$/ }).locator('input').click({ timeout: 5000 });
  await page.waitForTimeout(300);
  verifier(
    '2e bouton qui commande aussi la 1re lampe : X1, collé au 1er bouton (sa réponse du 5/12 au soir)',
    (await adresses(ids.bp2)) === 'X1 / X1 / X2 / X3 / X4' && (await structure(ids.module)) === 'M(B(B(T(L) T(L) T(L) T(L))))',
    `${await adresses(ids.bp2)} ; ${await structure(ids.module)}`,
  );
  // Dossier fait avant la 1.0.25 (sa photo) : bouton de 4, quatre télérupteurs tous X1. À l'ouverture,
  // chaque touche reçoit la sienne et chaque lampe son numéro.
  const ouvert = await page.evaluate(async () => {
    const { nouveauDocument, creerNoeud } = await import('/src/modele/document.ts');
    const { ouvrirDocument, lireEtat } = await import('/src/editeur/etat.ts');
    const { numeroter } = await import('/src/modele/numerotation.ts');
    const { parcourir, remplacer } = await import('/src/modele/arbre.ts');
    const d = nouveauDocument({ differentiels30: 1 });
    let diff = '';
    parcourir(d.schema, (x) => {
      if (x.type === 'differentiel' && Number(x.proprietes.sensibilite) === 30) diff = x.id;
    });
    const lampes = [1, 2, 3, 4].map(() => creerNoeud('point-lumineux'));
    const b = creerNoeud(
      'bouton-poussoir',
      { contacts: 4, adresse: 'X1' },
      lampes.map((l) => creerNoeud('relais', { type: 'telerupteur', adresse: 'X1' }, [l])),
    );
    const dj = creerNoeud('disjoncteur', {}, [creerNoeud('cable', {}, [creerNoeud('module', { nom: 'Module domotique' }, [b])])]);
    ouvrirDocument({ ...d, schema: remplacer(d.schema, diff, (x) => ({ ...x, enfants: [...x.enfants, dj] })) }, null);
    const s = lireEtat().document.schema;
    const r = numeroter(s);
    let bb;
    parcourir(s, (x) => {
      if (x.id === b.id) bb = x;
    });
    return `${bb.proprietes.adresse} / ${bb.enfants.map((t) => t.proprietes.adresse).join(' ')} / ${lampes.map((l) => r.get(l.id)?.numero).join(' ')} / ${[...new Set(bb.enfants.map((t) => t.proprietes.type))].join(' ')}`;
  });
  verifier(
    'ancien dossier ouvert : touches X1 à X4, lampes 1 à 4, télérupteurs gardés (sa réponse du 27/12/2026)',
    ouvert === 'X1, X2, X3, X4 / X1 X2 X3 X4 / 1 2 3 4 / telerupteur',
    ouvert,
  );
  verifier('aucune erreur dans la page', erreurs.length === 0, erreurs.join(' | '));
} catch (e) {
  verifier('essai sans plantage', false, e.message);
} finally {
  await navigateur.close();
  await serveur.close();
}
console.log(echecs ? `  ${echecs} échec(s) sur ${n}` : '  Tout est bon');
process.exit(echecs ? 1 : 0);
