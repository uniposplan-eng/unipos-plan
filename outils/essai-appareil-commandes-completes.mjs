// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Essai au doigt sur l'appareil branché (demande du 20/11/2026) : dans l'exemple « Plan de
// position », en côte à côte, un 3D complet puis un 2x2D complet posés clic par clic depuis
// « À raccorder », mis dans le schéma (« Attribuer à un circuit », puis « Ajouter à » du schéma),
// et le schéma remis seul sur « Tout voir » après chaque ajout, même zoomé avant. Le dossier de
// l'utilisateur est rendu à la fin (« Fermer l'exemple »), sa mémoire et ses sauvegardes aussi.
//
//   node outils/essai-appareil-commandes-completes.mjs     (APPAREIL=série si plusieurs)

import { execFileSync } from 'node:child_process';
import {
  ADB,
  effacerSauvegardesEssai,
  lireStockage,
  listerSauvegardes,
  relierAppareil,
  remettreStockage,
  serieAppareil,
} from './appareil.mjs';

const serie = serieAppareil();
if (!serie) {
  console.log('Aucun appareil branché et autorisé (adb devices).');
  process.exit(1);
}
const sh = (c) => (process.env.NAVIGATEUR ? '' : execFileSync(ADB, ['-s', serie, 'shell', c], { encoding: 'utf8', timeout: 300000 }));
if (/isKeyguardShowing=true/.test(sh('dumpsys window | grep isKeyguardShowing || true'))) {
  console.log('L’appareil est verrouillé : le déverrouiller et laisser l’écran allumé.');
  process.exit(1);
}
sh('input keyevent KEYCODE_WAKEUP');

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
let echecs = 0;
let etape = 0;
const controle = (ok, texte, detail = '') => {
  etape++;
  if (!ok) echecs++;
  console.log(`  ${ok ? 'OK    ' : 'ÉCHEC '} ${etape}. ${texte}${!ok && detail ? ` (${detail})` : ''}`);
  return ok;
};

const { nav, page } = await relierAppareil({ serie, langue: null, relancer: false });
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
page.on('console', (m) => m.type() === 'error' && erreurs.push(`(console) ${m.text().slice(0, 160)}`));
page.on('dialog', (d) => d.dismiss().catch(() => {}));
const cdp = await page.context().newCDPSession(page);
const stockage = await lireStockage(page);
const sauvegardes = await listerSauvegardes(page);
const titreDepart = await page.title();
const ecran = await page.evaluate(() => ({ l: innerWidth, h: innerHeight }));
console.log(`Appareil ${serie}, écran ${ecran.l} × ${ecran.h}`);

async function toucherEn(x, y, appui = 60) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
  await dormir(appui);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await dormir(350);
}
async function toucher(cible) {
  const el = typeof cible === 'string' ? page.locator(cible).first() : cible;
  await el.scrollIntoViewIfNeeded({ timeout: 2000 }).catch(() => {});
  const b = await el.boundingBox().catch(() => null);
  if (!b) return false;
  await toucherEn(b.x + b.width / 2, b.y + b.height / 2);
  return true;
}
const bouton = (nom) => page.getByRole('button', { name: nom, exact: true }).first();
const onglet = (nom) => page.locator('nav.onglets-principaux button').filter({ hasText: nom }).first();
const barreBas = async () =>
  (
    (await page
      .locator('.barre-bas .mode-dessin')
      .textContent({ timeout: 800 })
      .catch(() => '')) ?? ''
  ).trim();

/** Lettres des circuits dans la colonne de gauche du plan. */
const lettres = async () => (await page.locator('.palette-rail-circuit').allTextContents()).map((x) => x.trim());
/** Symboles d'un circuit tels que la colonne de gauche les montre : repère → noms. */
async function circuit(lettre) {
  const btn = page
    .locator('.palette-rail-circuit')
    .filter({ hasText: new RegExp(`^${lettre}$`) })
    .first();
  await toucher(btn);
  const lignes = await page.locator('.palette-symbole-plan').evaluateAll((els) =>
    els.map((e) => ({
      repere: e.querySelector('b')?.textContent?.trim() ?? '',
      nom: [...e.childNodes]
        .filter((n) => !['B', 'SMALL'].includes(n.nodeName))
        .map((n) => n.textContent)
        .join('')
        .trim(),
    })),
  );
  await toucher(btn);
  const parRepere = new Map();
  for (const l of lignes) parRepere.set(l.repere, [...(parRepere.get(l.repere) ?? []), l.nom.toLowerCase()]);
  return parRepere;
}
/** « 2 va-et-vient, 1 permutateur, 1 lampe » pour une liste de noms. */
const compte = (noms) => {
  const n = (re) => noms.filter((x) => re.test(x)).length;
  return `${n(/va-et-vient/)} va-et-vient, ${n(/permutateur/)} permutateur, ${n(/lumineux|lampe/)} lampe`;
};
/** Nombre de symboles choisis sur le plan, lu dans la bande d'aide du côte à côte. */
const choisis = async () =>
  Number(
    /(\d+) symboles? choisis? sur le plan/.exec(
      (await page
        .locator('.aide-a-cote')
        .textContent()
        .catch(() => '')) ?? '',
    )?.[1] ?? 0,
  );
/** Place à l'écran du premier symbole du schéma (pour comparer deux vues). */
const vueSchema = async () => {
  const b = await page
    .locator('.schema-a-cote g.symbole-schema')
    .first()
    .boundingBox()
    .catch(() => null);
  return b ? `${Math.round(b.x)},${Math.round(b.y)},${Math.round(b.width)}` : '';
};
/** Zoom fort du schéma (molette), pour vérifier que l'ajout le remet en entier. */
async function zoomerSchema() {
  const b = await page.locator('.schema-a-cote svg.canevas-svg').boundingBox();
  for (let i = 0; i < 8; i++)
    await cdp.send('Input.dispatchMouseEvent', {
      type: 'mouseWheel',
      x: b.x + b.width * 0.3,
      y: b.y + b.height * 0.3,
      deltaX: 0,
      deltaY: -300,
    });
  await dormir(400);
}
/** Le schéma est-il tel que « Tout voir » le mettrait ? (on touche « Tout voir » et on compare). */
async function estToutVoir() {
  const avant = await vueSchema();
  await toucher(page.locator('.zoom-a-cote button[aria-label="Tout voir"]'));
  await dormir(400);
  const apres = await vueSchema();
  return { ok: !!avant && avant === apres, detail: `${avant} puis ${apres}` };
}
/** Toucher sur le plan, en proportion de sa taille. */
async function toucherPlan(x, y) {
  const plan = await page.locator('[data-testid="canevas-plan"]').boundingBox();
  await toucherEn(plan.x + plan.width * x, plan.y + plan.height * y);
  await dormir(300);
}
/** Pose une commande complète : le choix dans « À raccorder », puis un toucher par étape. */
async function poser(nom, points) {
  const rail = page.locator('.palette-rail button[aria-label^="À raccorder"]').first();
  if ((await rail.getAttribute('aria-pressed')) !== 'true') await toucher(rail);
  while (await page.locator('.tiroir-raccorder-titre[aria-expanded="false"]').count())
    await page.locator('.tiroir-raccorder-titre[aria-expanded="false"]').first().click(); // tiroirs (2/12/2026)
  await toucher(page.locator('.palette-panneau button').filter({ hasText: nom }).first());
  const plan = await page.locator('[data-testid="canevas-plan"]').boundingBox();
  const textes = [];
  for (const [x, y] of points) {
    textes.push(await barreBas());
    await toucherEn(plan.x + plan.width * x, plan.y + plan.height * y);
  }
  return textes;
}

let coteAuDepart = false;
try {
  console.log('\nOuverture de l’exemple');
  await toucher(onglet('Extra'));
  await page.waitForSelector('.onglet-extra', { timeout: 5000 });
  if (await page.locator('.onglet-extra.guide').count()) await toucher(bouton('Retour à l’aide'));
  await toucher(
    page
      .locator('button[title^="Guide : "]')
      .filter({ hasText: /^Plan de position$/ })
      .first(),
  );
  await toucher(bouton('Ouvrir cet exemple'));
  await dormir(1500);
  if (
    !(await page
      .locator('[data-testid="canevas-plan"]')
      .isVisible()
      .catch(() => false))
  )
    await toucher(onglet('Plan'));
  await page.waitForSelector('[data-testid="canevas-plan"]', { timeout: 8000 });
  controle((await bouton('Fermer l’exemple').count()) === 1, 'exemple « Plan de position » ouvert sur le plan');
  coteAuDepart = (await page.locator('.schema-a-cote').count()) > 0;
  if (!coteAuDepart) await toucher(bouton('Côte à côte'));
  await page.waitForSelector('.schema-a-cote g.symbole-schema', { timeout: 8000 });
  controle(true, 'côte à côte affiché');

  // 1. 3D complet au doigt.
  console.log('\n3D complet');
  const t3 = await poser(/^3D complet/, [
    [0.25, 0.25],
    [0.5, 0.25],
    [0.75, 0.25],
    [0.5, 0.5],
  ]);
  controle(
    /1 sur 4/.test(t3[0]) && /permutateur \(2 sur 4\)/.test(t3[1]) && /lampe \(4 sur 4\)/.test(t3[3]),
    'la barre du bas dit quoi poser à chaque toucher',
    t3.join(' | '),
  );
  // Depuis le 21/11/2026 (sa demande) : fin de pose, rien de choisi d'office ; un toucher sur un de
  // ses symboles choisit toute la commande.
  controle((await choisis()) === 0 && !(await barreBas()), '4 symboles posés, rien de choisi d’office, plus rien en main');
  await toucherPlan(0.25, 0.25);
  controle((await choisis()) === 4, 'un toucher sur un de ses symboles choisit les 4', `${await choisis()} choisis`);
  const avant3 = await lettres();
  await zoomerSchema();
  if (await bouton('Ouvrir les propriétés').count()) await toucher(bouton('Ouvrir les propriétés'));
  await toucher(page.getByRole('button', { name: /Attribuer à un circuit/ }).first());
  await dormir(800);
  const nouvelle = (await lettres()).find((x) => !avant3.includes(x));
  const c3 = nouvelle ? await circuit(nouvelle) : new Map();
  controle(
    c3.size === 1 && compte([...c3.values()][0]) === '2 va-et-vient, 1 permutateur, 1 lampe',
    `nouveau circuit ${nouvelle} : un seul point avec 2 va-et-vient, le permutateur et la lampe`,
    JSON.stringify([...c3]),
  );
  let v = await estToutVoir();
  controle(v.ok, 'le schéma s’est remis seul sur « Tout voir »', v.detail);

  // 2. 2x2D complet, mis dans un circuit par « Ajouter à » du schéma.
  console.log('\n2x2D complet');
  const t22 = await poser(/^2x2D complet/, [
    [0.3, 0.7],
    [0.7, 0.7],
    [0.4, 0.85],
    [0.6, 0.85],
  ]);
  controle(/1er endroit/.test(t22[0]) && /lampe 2/.test(t22[3]), 'la barre du bas guide les 4 touchers', t22.join(' | '));
  controle((await choisis()) === 0, '6 symboles posés en 4 touchers, rien de choisi d’office');
  await toucherPlan(0.3, 0.7);
  controle((await choisis()) === 6, 'un toucher sur un de ses symboles choisit les 6', `${await choisis()} choisis`);
  await zoomerSchema();
  const ajouter = page.locator('.ajouter-a button').first();
  const lettre = ((await ajouter.textContent().catch(() => '')) ?? '').trim();
  const avant22 = await circuit(lettre);
  await toucher(ajouter);
  await dormir(800);
  const apres22 = await circuit(lettre);
  const neufs = [...apres22].filter(([r]) => !avant22.has(r));
  controle(
    neufs.length === 2 && neufs.every(([, noms]) => compte(noms) === '2 va-et-vient, 0 permutateur, 1 lampe'),
    `dans le circuit ${lettre} : deux points nouveaux, chacun 2 va-et-vient et sa lampe`,
    JSON.stringify(neufs),
  );
  v = await estToutVoir();
  controle(v.ok, 'le schéma s’est remis seul sur « Tout voir »', v.detail);

  // 3. Les nouveaux symboles hermétiques sont dans « À raccorder ».
  const rail = page.locator('.palette-rail button[aria-label^="À raccorder"]').first();
  if ((await rail.getAttribute('aria-pressed')) !== 'true') await toucher(rail);
  while (await page.locator('.tiroir-raccorder-titre[aria-expanded="false"]').count())
    await page.locator('.tiroir-raccorder-titre[aria-expanded="false"]').first().click(); // tiroirs (2/12/2026)
  await dormir(400);
  const noms = await page.locator('.palette-panneau button').allTextContents();
  const voulus = ['Prise double hermétique', 'Prise triple hermétique', 'Interrupteur bipolaire hermétique', 'Va-et-vient hermétique'];
  if (!voulus.every((n) => noms.some((x) => x.trim().endsWith(n))))
    console.log(`    vus (${noms.length}) : ${noms.slice(0, 30).join(' | ')}`);
  controle(
    voulus.every((n) => noms.some((x) => x.trim().endsWith(n))),
    'hermétiques présents dans « À raccorder »',
    voulus.filter((n) => !noms.some((x) => x.trim().endsWith(n))).join(', '),
  );
  await toucher(rail);
  if (!coteAuDepart) await toucher(bouton('Côte à côte'));
} catch (e) {
  controle(false, `arrêt de l’essai : ${e.message.split('\n')[0]}`);
}
await page
  .evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Fermer l’exemple')?.click())
  .catch(() => {});
await dormir(800);
controle((await page.title()) === titreDepart, `« Fermer l’exemple » rend le dossier de départ (« ${await page.title()} »)`);
controle(erreurs.length === 0, `aucune erreur dans la page${erreurs.length ? ` : ${[...new Set(erreurs)].join(' | ')}` : ''}`);
await remettreStockage(page, stockage, { recharger: false }).catch(() => {});
const effacees = await effacerSauvegardesEssai(page, sauvegardes).catch(() => 0);
console.log(`\nRemis comme avant : stockage, ${effacees} sauvegarde(s) d’essai effacée(s).`);
console.log(echecs ? `${echecs} échec(s) sur ${etape} vérifications.` : `Tout est bon (${etape} vérifications).`);
await nav.close();
process.exit(echecs ? 1 : 0);
