// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Câbles rangés par étapes (demande du 11/11/2026), dans le vrai programme, avec les boutons :
// mode de pose → famille → (nombre de conducteurs) → modèle ; plus de listes à plat sous la
// cascade ; la dernière colonne reste entière à l'écran, aussi sur le Fold ; le câble choisi se
// pose sur le schéma avec son mode de pose ; en néerlandais et en allemand, les étapes sont traduites.
//   npm run essai:cables
import { createServer } from 'vite';
import { chromium, webkit } from 'playwright';
import { racine } from './commun.mjs';

const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1458, strictPort: false } });
await serveur.listen();
const nav = await (await import('./navigateur-essai.mjs')).lancerNavigateur(); // MOTEUR=webkit : moteur de Safari
let fautes = 0;
const controle = (ok, quoi) => {
  console.log(`${ok ? 'OK    ' : 'ÉCHEC '} ${quoi}`);
  if (!ok) fautes++;
};

const essai = async ({ largeur, hauteur, langue = 'fr', tactile = false }) => {
  const page = await nav.newPage({ viewport: { width: largeur, height: hauteur }, hasTouch: tactile });
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
  page.on('console', (m) => m.type() === 'error' && erreurs.push(m.text().slice(0, 200)));
  page.on('dialog', (d) => d.accept().catch(() => {}));
  await page.addInitScript((l) => {
    if (sessionStorage.getItem('deja')) return;
    sessionStorage.setItem('deja', '1');
    localStorage.clear();
    localStorage.setItem('unipos-plan.langue', l);
  }, langue);
  await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  const t = (fr) => page.evaluate(async (fr) => (await import('/src/langues/index.ts')).t(fr), fr);
  await page.evaluate(async () => (await import('/src/editeur/etat.ts')).changerOnglet('schema'));
  await page.waitForTimeout(300);
  const ou = `${largeur} × ${hauteur}, ${langue}`;
  await page.locator(`.palette-rail button[aria-label="${await t('Câbles et boîtes')}"]`).click();
  await page.waitForTimeout(300);
  const groupes = await page.locator('.palette-symboles .palette-groupe').evaluateAll((l) => l.map((u) => u.getAttribute('aria-label')));
  controle(
    JSON.stringify(groupes) === JSON.stringify([await t('Câbles'), await t('Boîtes et raccordements')]),
    `${ou} : un seul menu « Câbles », plus de listes à plat (${groupes.join(', ')})`,
  );
  const suite = async (nom) => {
    await page
      .getByRole('button', { name: await t('Suite : {nom}').then((x) => x.replace('{nom}', nom)), exact: true })
      .evaluate((b) => b.click());
    await page.waitForTimeout(200);
  };
  // Bibliothèque du 11/11 soir : le câble se règle dans son bloc ; « Tous les câbles » ouvre les poses.
  const tousLesCables = async () => {
    await page.getByRole('button', { name: await t('Tous les câbles'), exact: true }).evaluate((b) => b.click());
    await page.waitForTimeout(200);
  };
  controle(
    (await page.locator('.palette-regle .palette-reglages select').count()) === 4,
    `${ou} : bloc « ${await t('Choisir son câble')} » avec ses 4 réglages`,
  );
  await tousLesCables();
  await suite(await t('Sur paroi'));
  await suite('XVB');
  await suite(await t('5 conducteurs (triphasé)'));
  controle((await page.locator('.palette-variantes').count()) === 4, `${ou} : quatre étapes (pose, famille, conducteurs, section)`);
  const boite = await page.locator('.palette-variantes').last().boundingBox();
  controle(!!boite && boite.x >= 0 && boite.x + boite.width <= largeur + 1, `${ou} : la dernière colonne est entière à l’écran`);
  const nom = (await page.locator('.palette-variantes').last().locator('.palette-dessin').nth(3).getAttribute('aria-label')) ?? '';
  await page
    .locator('.palette-variantes')
    .last()
    .locator('.palette-dessin')
    .nth(3)
    .evaluate((b) => b.click());
  await page.waitForTimeout(200);
  controle(
    (await page.locator('.palette-variantes').count()) === 0 && nom.includes('5G6'),
    `${ou} : « ${nom} » choisi, les colonnes se ferment`,
  );
  // Posé sur le schéma, sous le différentiel du nouveau dossier.
  const avant = await page.locator('g.symbole-schema').count();
  await page
    .locator('circle.emplacement')
    .first()
    .evaluate((c) => c.dispatchEvent(new MouseEvent('click', { bubbles: true })));
  await page.waitForTimeout(400);
  const pose = await page.evaluate(async () => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const tous = [];
    const tour = (n) => (tous.push(n), n.enfants.forEach(tour));
    tour(lireEtat().document.schema);
    return tous.filter((n) => n.type === 'cable' && n.proprietes.nbConducteurs === 5).map((n) => n.proprietes);
  });
  controle(
    (await page.locator('g.symbole-schema').count()) > avant &&
      pose.some((p) => p.typeCable === 'XVB' && p.section === 6 && p.pose === 'apparente'),
    `${ou} : posé sur le schéma, XVB 5G6 sur paroi (${JSON.stringify(pose)})`,
  );
  await page.keyboard.press('Escape');
  // Petits câbles : sous « Encastré », famille Réseau.
  const rail = page.locator(`.palette-rail button[aria-label="${await t('Câbles et boîtes')}"]`);
  if ((await rail.getAttribute('aria-pressed')) !== 'true') await rail.click();
  await page.waitForTimeout(200);
  await tousLesCables();
  await suite(await t('Encastré'));
  await suite(await t('Réseau (UTP, FTP)'));
  const reseau = await page
    .locator('.palette-variantes')
    .last()
    .locator('.palette-dessin')
    .evaluateAll((l) => l.map((b) => b.getAttribute('aria-label')));
  controle(reseau.length === 3 && reseau.every((x) => /UTP|FTP/.test(x)), `${ou} : réseau sous « Encastré » : ${reseau.join(' ; ')}`);
  controle(erreurs.length === 0, `${ou} : aucune erreur dans la page${erreurs.length ? ` (${erreurs.join(' | ')})` : ''}`);
  await page.close();
};

await essai({ largeur: 1500, hauteur: 950 });
await essai({ largeur: 1500, hauteur: 950, langue: 'nl' });
await essai({ largeur: 1500, hauteur: 950, langue: 'de' });
// Fold ouvert (tactile), puis un écran étroit d'ordinateur.
await essai({ largeur: 884, hauteur: 1104, tactile: true });
await essai({ largeur: 1024, hauteur: 700 });

await nav.close();
await serveur.close();
console.log(fautes ? `\n${fautes} contrôle(s) en échec.` : '\nTout est bon.');
process.exit(fautes ? 1 : 0);
