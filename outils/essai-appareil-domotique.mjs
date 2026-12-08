// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Essai au doigt de la domotique sur l'appareil branché (essais d'avant publication, 6/12/2026) :
// dans l'exemple « Exemple une carte domotique » (onglet Extra › Domotique), appui long sur chaque
// symbole du schéma : le menu s'ouvre et tient dans l'écran ; sur un bouton-poussoir, « Domotique :
// ce bouton commande… » se déplie ; sur un point derrière un module, « Ce point : ponté depuis le
// point d'avant » change le schéma et « Revenir en arrière » le remet ; puis « Vérifier » du plan
// s'ouvre et se ferme. Le dossier de l'utilisateur est rendu à la fin (« Fermer l'exemple »), sa
// mémoire et ses sauvegardes aussi.
//
//   node outils/essai-appareil-domotique.mjs     (APPAREIL=série si plusieurs)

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
const menu = page.locator('.menu-rapide');
const fermerMenu = async () => {
  if (await menu.count()) await toucherEn(4, ecran.h - 4);
  await dormir(250);
};
/** Places des symboles du schéma visibles (pour voir si le schéma a changé). */
const symboles = async () =>
  page.locator('g.symbole-schema').evaluateAll((els) =>
    els.map((e) => {
      const b = e.getBoundingClientRect();
      return { id: e.getAttribute('data-noeud'), x: b.x + b.width / 2, y: b.y + b.height / 2, l: b.width, h: b.height };
    }),
  );
const empreinte = (l) =>
  l
    .map((s) => `${s.id}@${Math.round(s.x)},${Math.round(s.y)}`)
    .sort()
    .join(' ');

try {
  console.log('\nOuverture de l’exemple');
  await toucher(onglet('Extra'));
  await page.waitForSelector('.onglet-extra', { timeout: 5000 });
  if (await page.locator('.onglet-extra.guide').count()) await toucher(bouton('Retour à l’aide'));
  await toucher(
    page
      .locator('button[title^="Guide : "]')
      .filter({ hasText: /^Domotique$/ })
      .first(),
  );
  await toucher(page.locator('.guide-exemples li').filter({ hasText: 'Exemple une carte domotique' }).getByRole('button'));
  await dormir(1500);
  if (!(await page.locator('g.symbole-schema').count())) await toucher(onglet('Schéma'));
  await page.waitForSelector('g.symbole-schema', { timeout: 8000 });
  controle((await bouton('Fermer l’exemple').count()) === 1, 'exemple « une carte domotique » ouvert sur le schéma');
  await toucher(page.locator('button[aria-label="Tout voir"]').first());
  await dormir(500);

  console.log('\nAppui long sur chaque symbole');
  const liste = (await symboles()).filter((s) => s.x > 0 && s.y > 0 && s.x < ecran.l && s.y < ecran.h && s.l > 4);
  let menus = 0;
  let dehors = [];
  let surBouton = null;
  let surPoint = null;
  for (const s of liste.slice(0, 60)) {
    await toucherEn(s.x, s.y, 800);
    await dormir(250);
    if (!(await menu.count())) continue;
    menus++;
    const b = await menu.boundingBox();
    if (b && (b.x < 0 || b.y < 0 || b.x + b.width > ecran.l + 1 || b.y + b.height > ecran.h + 1)) dehors.push(s.id);
    const texte = (await menu.textContent()) ?? '';
    if (!surBouton && texte.includes('Domotique : ce bouton commande')) surBouton = s;
    if (!surPoint && texte.includes('Ce point : ponté depuis le point d’avant')) surPoint = s;
    await fermerMenu();
    if (surBouton && surPoint && menus >= 12) break;
  }
  controle(menus > 0, `l’appui long ouvre le menu (${menus} menus sur ${liste.length} symboles essayés)`);
  controle(dehors.length === 0, 'chaque menu tient dans l’écran', `${dehors.length} dehors`);
  controle(!!surBouton, 'un bouton-poussoir propose « Domotique : ce bouton commande… »');
  controle(!!surPoint, 'un point derrière un module propose « Ce point : ponté depuis le point d’avant »');

  if (surBouton) {
    console.log('\nBouton-poussoir');
    await toucherEn(surBouton.x, surBouton.y, 800);
    await dormir(250);
    const avant = ((await menu.textContent()) ?? '').length;
    await toucher(menu.locator('button').filter({ hasText: 'Domotique : ce bouton commande' }));
    await dormir(400);
    const apres = (await menu.count()) ? ((await menu.textContent()) ?? '') : '';
    const b = (await menu.count()) ? await menu.boundingBox() : null;
    controle(apres.length > avant, 'la liste de ce qu’il peut commander se déplie au doigt', `${avant} puis ${apres.length} lettres`);
    controle(
      !!b && b.y >= 0 && b.y + b.height <= ecran.h + 1,
      'le menu déplié tient toujours dans l’écran',
      b ? `${Math.round(b.y)} à ${Math.round(b.y + b.height)}` : 'fermé',
    );
    await fermerMenu();
  }

  if (surPoint) {
    console.log('\nPoint derrière le module');
    const avant = empreinte(await symboles());
    await toucherEn(surPoint.x, surPoint.y, 800);
    await dormir(250);
    await toucher(menu.locator('button').filter({ hasText: 'Ce point : ponté depuis le point d’avant' }));
    await dormir(800);
    const apres = empreinte(await symboles());
    controle(apres !== avant, '« ponté depuis le point d’avant » change le schéma');
    await toucher(page.locator('button[title^="Revenir en arrière"]').first());
    await dormir(800);
    controle(empreinte(await symboles()) === avant, '« Revenir en arrière » remet le schéma comme avant');
  }

  console.log('\nVérifier du plan');
  await toucher(onglet('Plan'));
  await page.waitForSelector('[data-testid="canevas-plan"]', { timeout: 8000 });
  await toucher(page.getByRole('button', { name: /^Vérifier/ }).first());
  await dormir(800);
  const fenetre = page.locator('.fenetre-verifier-plan');
  controle((await fenetre.count()) === 1, 'la fenêtre « Vérifier le plan et le schéma » s’ouvre au doigt');
  const lignes = await fenetre.locator('li').count();
  console.log(`    ${lignes} remarque(s)`);
  await toucher(fenetre.locator('button[aria-label="Fermer"]'));
  await dormir(400);
  controle((await fenetre.count()) === 0, 'elle se ferme au doigt');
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
