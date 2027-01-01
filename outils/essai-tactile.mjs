// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Essai des gestes au doigt (tablette) dans la vraie interface : deux doigts qui zooment et
// déplacent la vue, appui long = clic droit, point d'un outil posé au lever du doigt, message
// « Dépliez votre téléphone » sur un écran étroit. Résultat en texte.
//
//   npm run essai:tactile                     (navigateur du PC qui imite le toucher)
//   node outils/essai-tactile.mjs --appareil  (programme installé sur la tablette ou le Fold branché)

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import {
  effacerSauvegardesEssai,
  changerLangue,
  lireStockage,
  listerSauvegardes,
  programmeEnCours,
  relierAppareil,
  remettreStockage,
} from './appareil.mjs';

const SUR_APPAREIL = process.argv.includes('--appareil');
if (SUR_APPAREIL && programmeEnCours() && !process.argv.includes('--forcer')) {
  console.log('UniPos Plan est ouvert sur l’appareil : enregistrez votre travail et fermez-le (ou --forcer).');
  process.exit(1);
}
let stockage = null;

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const serveur = SUR_APPAREIL ? null : await createServer({ root: racine, logLevel: 'error', server: { port: 1438, strictPort: false } });
await serveur?.listen();
const navigateur = SUR_APPAREIL ? null : await chromium.launch();
let appareil = null;
let sauvegardesAvant = [];
const erreurs = [];
let etape = 0;
let echecs = 0;
function verifier(description, ok, detail = '') {
  etape++;
  console.log(`  ${ok ? 'OK    ' : 'ÉCHEC '} ${etape}. ${description}${detail ? ` (${detail})` : ''}`);
  if (!ok) echecs++;
}

try {
  if (SUR_APPAREIL) {
    appareil = await relierAppareil({ langue: null });
    // Copiés avant tout changement (langue comprise) ; l'essai se fait en français.
    sauvegardesAvant = await listerSauvegardes(appareil.page);
    stockage = await lireStockage(appareil.page);
    await changerLangue(appareil.page, 'fr');
  }
  const contexte = SUR_APPAREIL
    ? appareil.page.context()
    : await navigateur.newContext({ viewport: { width: 1400, height: 900 }, hasTouch: true });
  const page = SUR_APPAREIL ? appareil.page : await contexte.newPage();
  page.on('pageerror', (e) => erreurs.push(e.message));
  const cdp = await contexte.newCDPSession(page);
  const doigts = async (type, points) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  const vue = () =>
    page.evaluate(() => {
      const g = document.querySelector('[data-testid="canevas-plan"] svg > g');
      const m = /translate\(([-\d.e]+)[ ,]([-\d.e]+)\) scale\(([-\d.e]+)\)/.exec(g.getAttribute('transform'));
      return { x: Number(m[1]), y: Number(m[2]), e: Number(m[3]) };
    });
  const consigne = async () => (
    await page.waitForTimeout(150),
    page.evaluate(() => document.body.innerText.includes('cliquez sur la fin du mur'))
  );
  // Toucher bref : vrais événements de doigt (marche aussi sur l’appareil, où page.touchscreen ne marche pas).
  const taper = async (x, y) => {
    await doigts('touchStart', [[x, y]]);
    await doigts('touchEnd', []);
  };
  const appuiLong = async (x, y) => {
    await doigts('touchStart', [[x, y]]);
    await page.waitForTimeout(700);
    await doigts('touchEnd', []);
  };

  if (!SUR_APPAREIL) await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  await page.keyboard.press('Control+3');
  await page.waitForTimeout(600);
  // Côte à côte laissé ouvert par l'utilisateur : là, toucher un mur n'ouvre pas le panneau, exprès (25/12/2026).
  if (await page.locator('.schema-a-cote').count()) {
    await page.getByRole('button', { name: 'Côte à côte', exact: true }).click();
    await page.waitForTimeout(800);
  }
  const boite = await page.getByTestId('canevas-plan').boundingBox();
  const cx = boite.x + boite.width / 2;
  const cy = boite.y + boite.height / 2;

  console.log('Deux doigts');
  let a = await vue();
  await doigts('touchStart', [
    [cx - 50, cy],
    [cx + 50, cy],
  ]);
  for (let i = 1; i <= 5; i++)
    await doigts('touchMove', [
      [cx - 50 - 20 * i, cy],
      [cx + 50 + 20 * i, cy],
    ]);
  await doigts('touchEnd', []);
  let b = await vue();
  verifier('écarter deux doigts agrandit le plan (environ ×3)', b.e / a.e > 2.5 && b.e / a.e < 3.5, `×${(b.e / a.e).toFixed(2)}`);
  a = b;
  await doigts('touchStart', [
    [cx - 50, cy],
    [cx + 50, cy],
  ]);
  for (let i = 1; i <= 5; i++)
    await doigts('touchMove', [
      [cx - 50 + 20 * i, cy + 10 * i],
      [cx + 50 + 20 * i, cy + 10 * i],
    ]);
  await doigts('touchEnd', []);
  b = await vue();
  verifier(
    'glisser deux doigts déplace la vue sans zoomer',
    // Zoom inchangé à un millionième près : sur la vraie tablette, les doigts sont arrondis aux pixels
    // de l'écran et l'écart entre eux bouge d'un rien (nuit du 16/11/2026 : 6 dix-millionièmes).
    Math.abs(b.x - a.x - 100) < 3 && Math.abs(b.y - a.y - 50) < 3 && Math.abs(b.e / a.e - 1) < 1e-4,
    `${Math.round(b.x - a.x)}, ${Math.round(b.y - a.y)}, zoom ${a.e} → ${b.e}`,
  );

  console.log('Outil Mur au doigt');
  const traits = () => page.locator('[data-testid="canevas-plan"] svg path, [data-testid="canevas-plan"] svg polygon').count();
  const mur = async () => {
    await page.locator('.palette-plan .palette-rail button[aria-label^="Construction"]').click(); // colonne repliée au départ
    await page.locator('.palette-plan').getByRole('button', { name: 'Mur', exact: true }).click();
  };
  const c0 = await traits();
  await mur();
  await taper(cx - 200, cy);
  verifier('un toucher pose le début du mur', await consigne());
  await taper(cx + 100, cy);
  await page.keyboard.press('Escape');
  const c1 = await traits();
  const k = c1 - c0;
  verifier('un deuxième toucher dessine le mur', k > 0);
  await mur();
  await taper(cx - 200, cy + 150);
  await doigts('touchStart', [
    [cx - 50, cy + 100],
    [cx + 50, cy + 100],
  ]);
  await doigts('touchMove', [
    [cx - 80, cy + 100],
    [cx + 80, cy + 100],
  ]);
  await doigts('touchEnd', []);
  const encore = await consigne();
  await page.keyboard.press('Escape');
  verifier('un zoom à deux doigts pendant le dessin ne pose pas de point', encore && (await traits()) === c1);
  await mur();
  await taper(cx - 200, cy + 250);
  await taper(cx + 100, cy + 250);
  // Dans le plan, sous les deux murs (le bas de l'écran porte une barre : rester au-dessus).
  await appuiLong(cx, Math.min(cy + 350, boite.y + boite.height - 40));
  const arrete = !(await consigne());
  await page.keyboard.press('Escape');
  const t6 = await traits();
  verifier(
    'un appui long arrête la chaîne de murs (comme le clic droit), sans mur en plus',
    arrete && t6 === c1 + k,
    `arrêté ${arrete}, traits ${t6 - c1} au lieu de ${k}`,
  );
  const glisserDoigt = async (x1, y, x2) => {
    await doigts('touchStart', [[x1, y]]);
    for (let i = 1; i <= 6; i++) await doigts('touchMove', [[x1 + ((x2 - x1) * i) / 6, y]]);
    await doigts('touchEnd', []);
  };
  await mur();
  await glisserDoigt(cx - 200, cy - 150, cx + 100);
  const c2 = await traits();
  verifier(
    'poser, glisser, lever le doigt : un mur, sans chaîne derrière',
    c2 === c1 + 2 * k && !(await consigne()),
    `${c2 - c1} / ${2 * k}`,
  );
  await glisserDoigt(cx - 200, cy - 250, cx + 100);
  verifier('un 2e glisser ailleurs : un seul mur de plus, pas relié au premier', (await traits()) === c2 + k);
  await page.keyboard.press('Escape');

  // Sans outil : doigt maintenu sur le mur puis glissé = le déplacer (pas de quart de tour, pas de panneau).
  const contenu = () => page.locator('[data-testid="canevas-plan"] svg > g').first().innerHTML();
  const avantMaintien = await contenu();
  await doigts('touchStart', [[cx - 50, cy - 250]]);
  await page.waitForTimeout(700);
  for (let i = 1; i <= 5; i++) await doigts('touchMove', [[cx - 50, cy - 250 + 12 * i]]);
  await doigts('touchEnd', []);
  await page.waitForTimeout(150);
  verifier(
    'doigt maintenu puis glissé sur un mur : il se déplace, sans ouvrir le panneau de droite',
    (await contenu()) !== avantMaintien && (await page.locator('.proprietes-cadre').count()) === 0,
  );
  // Le mur déplacé a pu se caler un peu plus loin (aimant des murs) : on le touche là où il est.
  const yMur = await page.evaluate(
    (vise) =>
      [...document.querySelectorAll('[data-testid="canevas-plan"] svg path')]
        .map((p) => p.getBoundingClientRect())
        .filter((b) => b.width > 100 && b.height < 30)
        .map((b) => b.y + b.height / 2)
        .sort((u, v) => Math.abs(u - vise) - Math.abs(v - vise))[0] ?? vise,
    cy - 190,
  );
  await taper(cx - 50, yMur);
  await page.waitForTimeout(SUR_APPAREIL ? 800 : 150);
  verifier('un simple toucher sur le mur ouvre le panneau de droite', (await page.locator('.proprietes-cadre').count()) === 1);

  console.log('Schéma');
  await page.keyboard.press('Control+2');
  const schema = await page.locator('.canevas-svg').boundingBox();
  const s1 = await page.locator('.canevas-svg > g').first().getAttribute('transform');
  const sx = schema.x + schema.width / 2;
  const sy = schema.y + schema.height / 2;
  await doigts('touchStart', [
    [sx - 50, sy],
    [sx + 50, sy],
  ]);
  for (let i = 1; i <= 4; i++)
    await doigts('touchMove', [
      [sx - 50 - 15 * i, sy],
      [sx + 50 + 15 * i, sy],
    ]);
  await doigts('touchEnd', []);
  const s2 = await page.locator('.canevas-svg > g').first().getAttribute('transform');
  verifier('deux doigts zooment aussi le schéma', s1 !== s2);
  // Sur l'appareil, le « téléphone replié » (fenêtre de 400 points) ne s'essaie pas.
  if (SUR_APPAREIL) throw 'fin';
  await contexte.close();

  console.log('Téléphone replié');
  const plie = await navigateur.newContext({ viewport: { width: 400, height: 850 }, hasTouch: true, isMobile: true });
  const p2 = await plie.newPage();
  await p2.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  verifier('écran extérieur (400 px) : « Dépliez votre téléphone » affiché', await p2.getByText('Dépliez votre téléphone').isVisible());
  await p2.setViewportSize({ width: 1100, height: 1000 });
  verifier('déplié : le message disparaît', !(await p2.getByText('Dépliez votre téléphone').isVisible()));
  const bouton = await p2.locator('.onglets-principaux button').first().boundingBox();
  verifier('boutons d’au moins 40 px de haut au doigt', bouton.height >= 40, `${Math.round(bouton.height)} px`);
  await plie.close();
} catch (e) {
  if (e !== 'fin') verifier('essai sans plantage', false, String(e?.message ?? e).split('\n')[0]);
} finally {
  verifier('aucune erreur dans la page', erreurs.length === 0, erreurs.join(' | '));
  if (appareil) {
    // Le programme est relancé : le dossier d'essai disparaît, ses sauvegardes aussi.
    await appareil.nav.close().catch(() => {});
    try {
      const { nav, page: p } = await relierAppareil();
      const n = await effacerSauvegardesEssai(p, sauvegardesAvant);
      if (stockage) await remettreStockage(p, stockage);
      console.log(`  ${n} sauvegarde(s) d’essai effacée(s) sur l’appareil, réglages du programme remis.`);
      await nav.close();
    } catch (e) {
      verifier('ménage sur l’appareil', false, String(e?.message ?? e).split('\n')[0]);
    }
  }
  await navigateur?.close();
  await serveur?.close();
  console.log(echecs ? `${echecs} échec(s) sur ${etape}.` : `Tout est bon (${etape} vérifications).`);
  process.exit(echecs ? 1 : 0);
}
