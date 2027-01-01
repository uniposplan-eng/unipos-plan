// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// « Relier » et « Recoller » du plan au vrai doigt, sur l'appareil Android branché (25/12/2026) : un petit
// dossier d'essai (une pièce, trois interrupteurs, quatre lampes) est ouvert par « Ouvrir avec » ; toucher un
// interrupteur puis ses lampes leur donne la même couleur et le même numéro, toucher encore retire ; le panneau
// qui s'ouvre ne reçoit pas le toucher ; « Recoller aux murs » ; l'onglet Matériel compte les câbles.
// À la fin, fichier et sauvegardes d'essai effacés, programme relancé comme avant.
//   node outils/essai-appareil-relier.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer } from 'vite';
import { racine } from './commun.mjs';
import { PAQUET, effacerSauvegardesEssai, lireStockage, listerSauvegardes, relierAppareil, remettreStockage } from './appareil.mjs';

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
let echecs = 0;
const controle = (ok, texte) => {
  if (!ok) echecs++;
  console.log(`  ${ok ? 'OK    ' : 'ÉCHEC '} ${texte}`);
};

// Le dossier d'essai (le même que outils/essai-relier.mjs), l'interrupteur v2 un peu décalé du mur.
const serveur = await createServer({ root: racine, logLevel: 'error', server: { middlewareMode: true, hmr: false }, appType: 'custom' });
const { creerNoeud, nouveauDocument } = await serveur.ssrLoadModule('/src/modele/document.ts');
const { versTexte } = await serveur.ssrLoadModule('/src/modele/fichier.ts');
const d = nouveauDocument({ differentiels30: 1 });
const murs = [
  [0, 0, 8000, 0],
  [8000, 0, 8000, 5000],
  [8000, 5000, 0, 5000],
  [0, 5000, 0, 0],
].map(([x1, y1, x2, y2], i) => ({
  id: `m${i}`,
  type: 'mur',
  p1: { x: x1, y: y1 },
  p2: { x: x2, y: y2 },
  epaisseur: 100,
  fleche: 0,
}));
const poses = {
  i1: ['interrupteur', {}, 1000, 130, 90],
  v1: ['interrupteur', { type: 'va-et-vient' }, 3500, 130, 90],
  v2: ['interrupteur', { type: 'va-et-vient' }, 6500, 100, 90],
  l1: ['point-lumineux', {}, 1500, 2500, 0],
  l2: ['point-lumineux', {}, 3500, 2500, 0],
  l3: ['point-lumineux', {}, 5500, 2500, 0],
  l4: ['point-lumineux', {}, 6800, 3600, 0],
};
const ids = Object.keys(poses);
const libres = Object.entries(poses).map(([id, [type, p]]) => ({ ...creerNoeud(type, { ...p, aRaccorder: true }), id }));
const symboles = Object.entries(poses).map(([id, [, , x, y, rotation]]) => ({
  id: `s-${id}`,
  noeudId: id,
  position: { x, y },
  rotation,
  texte: 'auto',
  miroirH: false,
  miroirV: false,
  couleur: '',
  verrouille: false,
}));
const NOM = 'essai-relier.unipos';
const local = path.join(os.tmpdir(), NOM);
fs.writeFileSync(local, versTexte({ ...d, plan: { pages: [{ ...d.plan.pages[0], elements: murs, symboles }], libres } }));
await serveur.close();

let { nav, page, adb } = await relierAppareil({ langue: null, relancer: true });
const sh = (c) => adb('shell', c);
const stockage = await lireStockage(page);
const sauvegardes = await listerSauvegardes(page);
if (await page.locator('.fenetre-reprise').count())
  throw new Error('Une reprise de travail attend une réponse sur l’appareil : pas touché.');
adb('push', local, `/sdcard/Download/${NOM}`);
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
const cdp = await page.context().newCDPSession(page);
const toucherEn = async (x, y) => {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
  await dormir(60);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await dormir(350);
};
const toucher = async (cible) => {
  await cible.scrollIntoViewIfNeeded({ timeout: 2000 }).catch(() => {});
  const b = await cible.boundingBox({ timeout: 5000 });
  await toucherEn(b.x + b.width / 2, b.y + b.height / 2);
};
const bouton = (nom, dans = page) => dans.getByRole('button', { name: nom, exact: true }).first();
const symbole = (id) =>
  page.evaluate((n) => {
    const g = [...document.querySelectorAll('[data-testid="canevas-plan"] svg g[color]')][n];
    const r = g.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, couleur: g.getAttribute('color') };
  }, ids.indexOf(id));
const toucherSymbole = async (id) => {
  const p = await symbole(id);
  await toucherEn(p.x, p.y);
};
const textes = () => page.locator('[data-testid="canevas-plan"] svg text').allTextContents();

try {
  await dormir(1000);
  sh(`am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d file:///sdcard/Download/${NOM} > /dev/null 2>&1 || true`);
  let id;
  for (let i = 0; i < 10 && !id; i++) {
    await dormir(700);
    id = /_id=(\d+)/.exec(sh(`content query --uri content://media/external/file --projection _id --where "_display_name='${NOM}'"`))?.[1];
  }
  sh(
    `am start -a android.intent.action.VIEW -d content://media/external/file/${id} -t application/octet-stream --grant-read-uri-permission -n ${PAQUET}/.MainActivity`,
  );
  for (let i = 0; i < 20 && !(await page.title()).includes('essai-relier'); i++) await dormir(500);
  controle((await page.title()).includes('essai-relier'), `dossier ouvert : « ${await page.title()} »`);
  await toucher(page.locator('nav.onglets-principaux button:not([title$="+ 9"])').nth(2));
  await page.waitForSelector('[data-testid="canevas-plan"]', { timeout: 15000 });
  if (await page.locator('.schema-a-cote').count()) await toucher(bouton('Côte à côte'));
  await dormir(800);

  await toucher(bouton('Relier'));
  const bande = page.locator('.bande-liaison');
  controle(await bande.isVisible(), '« Relier » : la bande guide s’ouvre');
  for (const x of ['i1', 'l1', 'v1', 'v2', 'l2', 'l3']) await toucherSymbole(x);
  const c = Object.fromEntries(await Promise.all(ids.map(async (x) => [x, (await symbole(x)).couleur])));
  controle(
    c.i1 === c.l1 && c.v1 === c.v2 && c.v2 === c.l2 && c.l2 === c.l3 && c.i1 !== c.l3 && c.l4 === '#111111',
    `deux commandes, deux couleurs : ${JSON.stringify(c)}`,
  );
  const vus = await textes();
  controle(
    ['?1', '?2', '?'].every((x) => vus.includes(x)),
    `repères : ${vus.filter((x) => x.startsWith('?')).join(' ')}`,
  );
  await toucherSymbole('l3');
  controle((await symbole('l3')).couleur !== c.l2, 'touchée encore, la lampe quitte la commande');
  await toucher(bouton('Terminé', bande));
  controle((await bande.count()) === 0, '« Terminé » ferme la bande');
  const nombre = await page.locator('[data-testid="canevas-plan"] svg g[color]').count();
  await toucherSymbole('l4');
  await dormir(500);
  controle(
    (await bande.count()) === 0 && (await page.locator('[data-testid="canevas-plan"] svg g[color]').count()) === nombre,
    'le panneau ouvert ne reçoit pas le toucher : rien retiré',
  );
  await page.keyboard.press('Escape');
  const avant = await symbole('v2');
  await toucher(bouton('Recoller aux murs'));
  await dormir(500);
  const apres = await symbole('v2');
  controle(apres.y !== avant.y, `« Recoller aux murs » rapproche l’interrupteur (${Math.round((apres.y - avant.y) * 10) / 10} px)`);
  await toucher(bouton('Recoller aux murs'));
  controle(await page.getByText('Rien à recoller', { exact: false }).first().isVisible(), 'plus rien à recoller : il le dit');
  await toucher(page.locator('nav.onglets-principaux button').filter({ hasText: 'Matériel' }).first());
  await dormir(1200);
  const materiel = await page.evaluate(() => document.querySelector('main')?.innerText ?? document.body.innerText);
  controle(/interrupteur/i.test(materiel) && !/NaN|undefined/.test(materiel), 'Matériel : interrupteurs comptés, aucun chiffre faux');
  controle(!erreurs.length, `erreurs de la page : ${erreurs.length} ${erreurs[0] ?? ''}`);
} catch (e) {
  controle(false, `arrêté : ${e.message.split('\n')[0]}`);
} finally {
  sh(`rm -f /sdcard/Download/${NOM}`);
  fs.rmSync(local, { force: true });
  await remettreStockage(page, stockage, { recharger: false }).catch(() => {});
  await page
    .evaluate(() => Object.keys(localStorage).forEach((k) => k.startsWith('unipos-plan.reprise') && localStorage.removeItem(k)))
    .catch(() => {});
  sh(`am force-stop ${PAQUET}`);
  await nav.close().catch(() => {});
  ({ nav, page, adb } = await relierAppareil({ langue: null, relancer: true }));
  const n = await effacerSauvegardesEssai(page, sauvegardes);
  console.log(`Remis comme avant (${n} sauvegarde d’essai effacée), reprise proposée : ${await page.locator('.fenetre-reprise').count()}`);
  await nav.close();
}
console.log(echecs ? `${echecs} échec(s).` : 'Tout est bon.');
process.exit(echecs ? 1 : 0);
