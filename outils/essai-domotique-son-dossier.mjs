// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Ses gestes du 5/12/2026 au soir, sur un dossier tel qu'il l'a laissé (boutons et lampes côte à côte
// sur un seul câble derrière l'alimentation et le module domotique) : un TGGF posé devant chaque
// bouton, deux suites (rez-de-chaussée, étage) par le clic droit, un câble séparé vers chaque lampe.
// Le dossier n'est jamais modifié (lu seulement).
//
//   node outils/essai-domotique-son-dossier.mjs chemin\dossier.unipos

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, webkit } from 'playwright';
import { createServer } from 'vite';

const fichier = process.argv[2];
if (!fichier || !fs.existsSync(fichier)) {
  console.log('Donner le chemin d’un dossier .unipos');
  process.exit(1);
}
const texte = fs.readFileSync(fichier, 'utf8');
const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1445, strictPort: false } });
await serveur.listen();
const navigateur = await (await import('./navigateur-essai.mjs')).lancerNavigateur(); // MOTEUR=webkit : moteur de Safari
const page = await (await navigateur.newContext({ viewport: { width: 1440, height: 860 } })).newPage();
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(e.message));
page.on('console', (m) => m.type() === 'error' && erreurs.push(m.text()));
let n = 0;
let echecs = 0;
const verifier = (d, ok, detail = '') => {
  n++;
  console.log(`  ${ok ? 'OK    ' : 'ÉCHEC '} ${n}. ${d}${!ok && detail ? ` (${detail})` : ''}`);
  if (!ok) echecs++;
};
/** Lignes du module : « C B B | C B » (C câble, B bouton, L lampe, T relais ou télérupteur). */
const structure = (moduleId) =>
  page.evaluate(async (id) => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const { trouver } = await import('/src/modele/arbre.ts');
    const m = trouver(lireEtat().document.schema, id).noeud;
    const lettre = (x) => ({ cable: 'C', 'bouton-poussoir': 'B', 'point-lumineux': 'L', relais: 'T' })[x.type] ?? '?';
    const suite = (x) => [lettre(x), ...x.enfants.flatMap(suite)];
    return m.enfants.map((x) => suite(x).join(' ')).join(' | ');
  }, moduleId);
const numeros = (ids) =>
  page.evaluate(async (l) => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const { numeroter } = await import('/src/modele/numerotation.ts');
    const r = numeroter(lireEtat().document.schema);
    return l.map((id) => `${r.get(id)?.circuit}${r.get(id)?.numero}`).join(' ');
  }, ids);
const menuDe = async (id) => {
  await page.keyboard.press('Escape');
  const g = page.locator(`.onglet-schema [data-noeud="${id}"]`).first();
  await g.scrollIntoViewIfNeeded();
  await g.click({ button: 'right' });
  await page.waitForTimeout(300);
  return page.locator('.menu-rapide');
};

try {
  await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  await page.waitForSelector('nav.onglets-principaux');
  const ids = await page.evaluate(async (t) => {
    const { lireTexte } = await import('/src/modele/fichier.ts');
    const { ouvrirDocument, lireEtat } = await import('/src/editeur/etat.ts');
    const { parcourir, trouver } = await import('/src/modele/arbre.ts');
    ouvrirDocument(lireTexte(t).document, null);
    const s = lireEtat().document.schema;
    const res = { bp: [], lampes: [], alim: '', domo: '' };
    parcourir(s, (x) => {
      if (x.type === 'module' && x.proprietes.nom === 'Alimentation') res.alim = x.id;
      if (x.type === 'module' && x.proprietes.nom === 'Module domotique') res.domo = x.id;
      if (x.type === 'bouton-poussoir') res.bp.push(x.id);
    });
    // Lignes du module domotique : ce qui part du câble partagé (relais ou lampe).
    for (const c of trouver(s, res.domo).noeud.enfants) res.lampes.push(...(c.type === 'cable' ? c.enfants.map((e) => e.id) : [c.id]));
    return res;
  }, texte);
  verifier('dossier ouvert : 4 boutons, 4 lignes de lampes', ids.bp.length === 4 && ids.lampes.length === 4, JSON.stringify(ids));
  await page.keyboard.press('Control+2');
  await page.waitForTimeout(500);
  const avant = await numeros(ids.bp);
  console.log(`     au départ : ${await structure(ids.alim)} / ${await structure(ids.domo)} ; ${avant}`);

  // 1. Un TGGF posé devant chaque bouton, dans l'ordre.
  for (const [i, bp] of ids.bp.entries()) {
    await page.evaluate(async () => {
      const { choisirOutil } = await import('/src/editeur/etat.ts');
      choisirOutil({ id: 'essai-tggf', nom: 'TGGF', modele: { type: 'cable', proprietes: { typeCable: 'TGGF 4×2×0,8', terre: false } } });
    });
    await page.waitForTimeout(300);
    const point = page.locator(`circle.emplacement[data-action="entre"][data-enfant="${bp}"]`);
    const trouve = (await point.count()) >= 1;
    if (trouve) await point.first().dispatchEvent('click');
    await page.waitForTimeout(400);
    await page.keyboard.press('Escape');
    verifier(`un point orange devant le bouton ${i + 1}, TGGF posé`, trouve);
  }
  verifier(
    'un TGGF par bouton depuis l’alimentation, numéros gardés',
    (await structure(ids.alim)) === 'C B | C B | C B | C B' && (await numeros(ids.bp)) === avant,
    `${await structure(ids.alim)} ; ${await numeros(ids.bp)}`,
  );

  // 2. Rez-de-chaussée (boutons 1 et 2) et étage (3 et 4) : clic droit, ponté depuis le point d'avant.
  for (const bp of [ids.bp[1], ids.bp[3]]) {
    const m = await menuDe(bp);
    await m.getByRole('button', { name: 'Ce point : ponté depuis le point d’avant' }).click();
    await page.waitForTimeout(300);
  }
  verifier(
    'deux TGGF depuis l’alimentation, deux boutons pontés sur chacun (l’un au-dessus de l’autre), numéros gardés',
    (await structure(ids.alim)) === 'C B B | C B B' && (await numeros(ids.bp)) === avant,
    `${await structure(ids.alim)} ; ${await numeros(ids.bp)}`,
  );
  let m = await menuDe(ids.alim);
  verifier(
    'clic droit sur l’alimentation : « un câble séparé chacun » proposé, jamais « tous pontés »',
    (await m.getByRole('button', { name: /^Tous les points : un câble/ }).count()) === 1 &&
      (await m.getByRole('button', { name: /^Tous les points : pontés/ }).count()) === 0,
  );

  // 3. Suppr sur le 2e bouton (fin du rez) puis Ctrl+Z.
  await page.keyboard.press('Escape');
  await page.locator(`.onglet-schema [data-noeud="${ids.bp[1]}"]`).first().click();
  await page.keyboard.press('Delete');
  await page.waitForTimeout(300);
  const sans = await structure(ids.alim);
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(300);
  verifier(
    'Suppr sur le 2e bouton : l’étage ne bouge pas ; Ctrl+Z le remet',
    sans === 'C B | C B B' && (await structure(ids.alim)) === 'C B B | C B B',
    `${sans} / ${await structure(ids.alim)}`,
  );

  // 4. Les lampes : clic droit sur le module domotique, un câble séparé vers chaque lampe.
  m = await menuDe(ids.domo);
  await m.getByRole('button', { name: 'Tous les points : un câble séparé chacun depuis le module' }).click();
  await page.waitForTimeout(300);
  const lampes = await structure(ids.domo);
  verifier('un câble séparé vers chaque lampe, relais gardés', /^C T L \| C T L \| C L \| C L$/.test(lampes), lampes);
  // 5. Dossier rouvert tel qu'il était (boutons pontés sur un TGGF) : TGGF devant le 3e bouton, il part
  //    avec le 4e ; le 4e est déjà ponté depuis lui (6/12/2026).
  const rouvrir = () =>
    page.evaluate(async (t) => {
      const { lireTexte } = await import('/src/modele/fichier.ts');
      const { ouvrirDocument } = await import('/src/editeur/etat.ts');
      ouvrirDocument(lireTexte(t).document, null);
    }, texte);
  const poserDevant = async (id, typeCable) => {
    await page.evaluate(async (tc) => {
      const { choisirOutil } = await import('/src/editeur/etat.ts');
      choisirOutil({ id: 'essai-cable', nom: 'Câble', modele: { type: 'cable', proprietes: { typeCable: tc } } });
    }, typeCable);
    await page.waitForTimeout(300);
    const point = page.locator(`circle.emplacement[data-action="entre"][data-enfant="${id}"]`);
    const trouve = (await point.count()) >= 1;
    if (trouve) await point.first().dispatchEvent('click');
    await page.waitForTimeout(400);
    await page.keyboard.press('Escape');
    return trouve;
  };
  await rouvrir();
  await page.waitForTimeout(400);
  verifier('dossier rouvert : un point orange devant le 3e bouton', await poserDevant(ids.bp[2], 'TGGF 4×2×0,8'));
  m = await menuDe(ids.bp[3]);
  verifier(
    'TGGF devant le 3e : le 3e et le 4e ensemble sur ce câble, ordre et numéros gardés, le 4e déjà ponté',
    (await structure(ids.alim)) === 'C B B | C B B' &&
      (await numeros(ids.bp)) === avant &&
      (await m.getByRole('button', { name: 'Ce point : ponté depuis le point d’avant' }).count()) === 0,
    `${await structure(ids.alim)} ; ${await numeros(ids.bp)}`,
  );
  await page.keyboard.press('Escape');
  // Lampes : un câble posé entre le relais et la 1re lampe, clic droit sur la 2e (derrière son télérupteur).
  const lampe1 = await page.evaluate(async (relais) => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const { trouver } = await import('/src/modele/arbre.ts');
    return trouver(lireEtat().document.schema, relais).noeud.enfants[0].id;
  }, ids.lampes[0]);
  verifier('un point orange entre le relais et la 1re lampe', await poserDevant(lampe1, 'XVB 3G1,5'));
  const lampe2 = await page.evaluate(async (relais) => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const { trouver } = await import('/src/modele/arbre.ts');
    return trouver(lireEtat().document.schema, relais).noeud.enfants[0].id;
  }, ids.lampes[1]);
  m = await menuDe(lampe2);
  await m.getByRole('button', { name: 'Ce point : câble séparé depuis le module' }).click();
  await page.waitForTimeout(300);
  const l2 = await structure(ids.domo);
  verifier('les deux lampes à relais ont chacune leur câble depuis le module', l2 === 'C T L | C T L | C L L', l2);

  verifier('aucune erreur dans la page', erreurs.length === 0, erreurs.join(' | '));
} catch (err) {
  verifier(`arrêt de l’essai : ${err.message.split('\n')[0]}`, false);
} finally {
  await navigateur.close();
  await serveur.close();
}
console.log(echecs ? `${echecs} échec(s)` : 'Tout est bon');
process.exit(echecs ? 1 : 0);
