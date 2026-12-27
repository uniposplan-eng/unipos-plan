// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Essai du plan (Playwright) : ligne verte quand un mur est bien droit ; interrupteurs posés près
// l'un de l'autre restent séparés (blocs supprimés le 28/10/2026) ; murs rallongés jusqu'à un autre.
//
//   npm run essai:blocs

import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium, webkit } from 'playwright';

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const essais = path.resolve(racine, '..', 'essais');

const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1438, strictPort: false } });
await serveur.listen();
const navigateur = await (await import('./navigateur-essai.mjs')).lancerNavigateur(); // MOTEUR=webkit : moteur de Safari
const page = await navigateur.newPage({ viewport: { width: 1500, height: 900 } });
await page.addInitScript(() => {
  delete window.showOpenFilePicker;
  delete window.showSaveFilePicker;
});
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(e.message));
page.on('pageerror', (e) => erreurs.push(e.message));

let etape = 0;
let echecs = 0;
function verifier(description, ok, detail = '') {
  etape++;
  console.log(`  ${ok ? 'OK    ' : 'ÉCHEC '} ${etape}. ${description}${!ok && detail ? ` (${detail})` : ''}`);
  if (!ok) echecs++;
  return ok;
}

/** Position à l'écran d'un point du plan (mm). */
async function ecran(p) {
  // Deux images d'abord : la vue se décale juste après l'ouverture d'un panneau (le dessin reste où il
  // était, depuis le 15/11/2026) ; lue trop tôt, la position visée tombait à côté (nuit du 16/11/2026).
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

async function clic(p, options = {}) {
  const q = await ecran(p);
  await page.mouse.click(q.x, q.y, options);
}

async function doubleClic(p) {
  const q = await ecran(p);
  await page.mouse.dblclick(q.x, q.y);
}

// La colonne de gauche est repliée au départ et après chaque choix : on ouvre la catégorie au besoin.
let derniere = 'Construction';
async function ouvrir(prefixe) {
  derniere = prefixe;
  const bouton = page.locator(`.palette-plan .palette-rail button[aria-label^="${prefixe}"]`);
  if ((await bouton.getAttribute('aria-pressed')) !== 'true') await bouton.click();
  while (await page.locator('.tiroir-raccorder-titre[aria-expanded="false"]').count())
    await page.locator('.tiroir-raccorder-titre[aria-expanded="false"]').first().click(); // tiroirs (2/12/2026)
}

// Le panneau de droite est replié quand rien n’est sélectionné : on l’ouvre au besoin.
async function droite() {
  const bouton = page.getByRole('button', { name: 'Ouvrir les propriétés', exact: true });
  if (await bouton.isVisible()) await bouton.click();
}

async function outil(nom) {
  const bouton = page.locator('.palette-plan').getByRole('button', { name: nom, exact: true });
  if (!(await bouton.isVisible())) await ouvrir(derniere);
  await bouton.click();
}

async function dessiner(nom, points) {
  await outil(nom);
  for (const p of points) await clic(p);
}

async function glisser(de, vers) {
  const a = await ecran(de);
  const b = await ecran(vers);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  // Petites pauses : WebKit (Safari) dessine l'aperçu une image plus tard, et le lâcher garde l'aperçu dessiné.
  await page.waitForTimeout(150);
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 });
  await page.mouse.move(b.x, b.y, { steps: 4 });
  await page.waitForTimeout(150);
  await page.mouse.up();
  await page.waitForTimeout(150);
}

/** Éléments de la page affichée, lus dans le dossier enregistré. */
async function enregistrer() {
  const [telechargement] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+Shift+S')]);
  const fichier = path.join(essais, 'Plan - essai blocs.unipos');
  await telechargement.saveAs(fichier);
  return JSON.parse(await readFile(fichier, 'utf8'));
}

const P = (x, y) => ({ x, y });
const inters = (doc) => {
  const ids = new Set(doc.plan.libres.filter((n) => n.type === 'interrupteur').map((n) => n.id));
  return doc.plan.pages[0].symboles.filter((s) => ids.has(s.noeudId));
};
const vertsVisibles = () => page.locator('[data-testid="canevas-plan"] line[stroke="#16a34a"]').count();

try {
  await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  await page.keyboard.press('Control+3');
  await ouvrir('Construction');

  // Feuilles A4 et A3 fixes, comme Trikker : visibles dès la page vide, on dessine dedans.
  const cadreA4 = () =>
    page.evaluate(() => {
      const r = document.querySelector('[data-feuille="A4"] rect');
      return r ? `${r.getAttribute('x')},${r.getAttribute('y')}` : null;
    });
  verifier('page vide : la feuille A4 est déjà dessinée, à sa place fixe', (await cadreA4()) === '0,0', String(await cadreA4()));

  console.log('Lignes vertes en dessinant un mur');
  await outil('Mur');
  await clic(P(300, 300));
  const fin = await ecran(P(4300, 360));
  await page.mouse.move(fin.x, fin.y, { steps: 5 });
  verifier('mur presque horizontal : redressé et ligne verte le long du mur', (await vertsVisibles()) >= 1, String(await vertsVisibles()));
  await clic(P(4300, 360));
  const coin = await ecran(P(4340, 3300));
  await page.mouse.move(coin.x, coin.y, { steps: 5 });
  verifier('2e mur presque vertical : ligne verte aussi', (await vertsVisibles()) >= 1);
  await clic(P(4340, 3300));
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  verifier(
    'après les murs : la feuille A4 n’a pas bougé et reste bleue',
    (await cadreA4()) === '0,0' && (await page.locator('[data-feuille][data-depasse]').count()) === 0,
    String(await cadreA4()),
  );
  let doc = await enregistrer();
  const murs = doc.plan.pages[0].elements.filter((e) => e.type === 'mur');
  verifier(
    'les deux murs sont bien droits',
    murs.length === 2 && murs[0].p1.y === murs[0].p2.y && murs[1].p1.x === murs[1].p2.x,
    JSON.stringify(murs.map((m) => [m.p1, m.p2])),
  );

  console.log('Interrupteurs côte à côte (sans bloc)');
  await ouvrir('À raccorder');
  for (const p of [P(1300, 550), P(3100, 550)]) {
    await outil('Interrupteur unipolaire');
    await clic(p);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
  }
  doc = await enregistrer();
  let [a, b] = inters(doc);
  verifier('2 interrupteurs posés contre le mur', !!a && !!b);
  await glisser(b.position, P(a.position.x + 120, a.position.y + 40));
  doc = await enregistrer();
  [a, b] = inters(doc);
  verifier('amené contre l’autre : il reste seul (pas de bloc)', !a.bloc && !b.bloc, `${a.bloc} / ${b.bloc}`);
  const v = P(1500, 0);
  await glisser(a.position, P(a.position.x + v.x, a.position.y + v.y));
  doc = await enregistrer();
  const [a2, b2] = inters(doc);
  verifier(
    'déplacer l’un ne déplace pas l’autre',
    Math.hypot(b2.position.x - b.position.x, b2.position.y - b.position.y) < 1 &&
      Math.hypot(a2.position.x - a.position.x, a2.position.y - a.position.y) > 100,
    JSON.stringify([a2.position, b2.position]),
  );
  const nouveau = b2;

  // Symbole tout au bord droit : le panneau des propriétés qui s'ouvre ne doit pas le cacher.
  await page.keyboard.press('Escape');
  const fermer = page.getByRole('button', { name: 'Fermer les propriétés', exact: true });
  if (await fermer.isVisible()) await fermer.click();
  const plan = await page.getByTestId('canevas-plan').boundingBox();
  const s0 = await ecran(nouveau.position);
  await page.mouse.move(s0.x, s0.y);
  await page.mouse.down({ button: 'middle' });
  await page.mouse.move(plan.x + plan.width - 15, s0.y, { steps: 6 });
  await page.mouse.up({ button: 'middle' });
  await clic(nouveau.position);
  await page.waitForTimeout(300);
  const plan2 = await page.getByTestId('canevas-plan').boundingBox();
  const s1 = await ecran(nouveau.position);
  verifier(
    'le panneau de droite s’ouvre : le plan glisse et le symbole choisi reste visible',
    s1.x < plan2.x + plan2.width - 10,
    `symbole à ${Math.round(s1.x)}, bord du plan à ${Math.round(plan2.x + plan2.width)}`,
  );
  console.log('Fermer une pièce : rallonger un mur jusqu’à un autre');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Ajouter une page' }).click();
  await ouvrir('Construction');
  const mursPage = async () => (await enregistrer()).plan.pages.at(-1).elements.filter((e) => e.type === 'mur');
  // Comme sur la tablette : le mur du bas dépasse un peu, celui de gauche s'arrête 70 cm avant.
  await dessiner('Mur', [P(0, 0), P(6000, 0), P(6000, 4000), P(-100, 4000)]);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Tout voir' }).first().click();
  await dessiner('Mur', [P(0, 0), P(0, 3300)]);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  const tirer = async (milieu, de, vers) => {
    await clic(milieu);
    const a = await ecran(de);
    const b = await ecran(vers);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 6 });
    await page.waitForTimeout(200); // voir glisser()
    const v = await vertsVisibles();
    await page.mouse.up();
    await page.keyboard.press('Escape');
    return v;
  };
  const verts = await tirer(P(0, 1500), P(0, 3300), P(60, 3990));
  let m = await mursPage();
  const gauche = m.find((e) => e.p1.x === 0 && e.p1.y === 0 && e.p2.x === 0);
  verifier(
    'bout du mur tiré près du mur du bas : droit et arrêté pile contre lui',
    gauche?.p2.y === 4000,
    JSON.stringify(m.map((e) => [e.p1, e.p2])),
  );
  verifier('ligne verte pendant qu’on tire le bout du mur', verts >= 1, String(verts));
  // Mur intérieur trop court, tiré vers le mur de gauche : il s'arrête contre lui, bien droit.
  await dessiner('Mur', [P(6000, 2000), P(600, 2000)]);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await tirer(P(3000, 2000), P(600, 2000), P(-40, 2030));
  m = await mursPage();
  const interieur = m.find((e) => e.p1.x === 6000 && e.p1.y === 2000);
  verifier(
    'mur intérieur rallongé : il rejoint le mur de gauche, bien droit',
    interieur?.p2.x === 0 && interieur?.p2.y === 2000,
    JSON.stringify(interieur?.p2),
  );
  // Mur dessiné jusqu'au mur d'en face (un peu de travers) : il s'arrête pile contre lui, bien droit.
  await dessiner('Mur', [P(0, 1000), P(5970, 1030)]);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  m = await mursPage();
  const dessine = m.find((e) => e.p1.x === 0 && e.p1.y === 1000);
  verifier(
    'mur dessiné jusqu’au mur d’en face : arrêté pile contre lui',
    dessine?.p2.x === 6000 && dessine?.p2.y === 1000,
    JSON.stringify(m.map((e) => [e.p1, e.p2]).slice(-3)),
  );
  // Feuille A4 à 1:50 : un mur qui va trop loin la fait passer au rouge pendant qu'on le dessine.
  await outil('Mur');
  await clic(P(0, 0));
  const centre = await ecran(P(3000, 2000));
  await page.mouse.move(centre.x, centre.y);
  await page.mouse.wheel(0, 800);
  await page.waitForTimeout(200);
  const loin = await ecran(P(0, 9000));
  await page.mouse.move(loin.x, loin.y, { steps: 4 });
  verifier(
    'mur qui sort de la feuille A4 : le cadre A4 devient rouge',
    (await page.locator('[data-feuille="A4"][data-depasse]').count()) === 1,
    await page.evaluate(() => [...document.querySelectorAll('[data-feuille]')].map((g) => g.outerHTML.slice(0, 200)).join(' / ')),
  );
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  verifier('aucune erreur dans la page', erreurs.length === 0, erreurs.join(' | '));
} finally {
  await navigateur.close();
  await serveur.close();
}
console.log(echecs ? `\n${echecs} échec(s).` : '\nTout est bon.');
process.exit(echecs ? 1 : 0);
