// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Essai du plan de position dans la vraie interface (Playwright), clic par clic : murs, mur
// rond, portes, fenêtre, garage, escaliers, rectangle, zone, ligne, cote, textes ; puis
// sélection, déplacement, poignée, effacer, annuler, copier/coller, propriétés ; enregistrement.
// Résultat en texte ; une image du plan dans essais\plan-essai.png.
//
//   npm run essai:plan

import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium, webkit } from 'playwright';
import { createCanvas } from '@napi-rs/canvas';
import { jsPDF } from 'jspdf';

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const essais = path.resolve(racine, '..', 'essais');

const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1437, strictPort: false } });
await serveur.listen();
const navigateur = await (await import('./navigateur-essai.mjs')).lancerNavigateur();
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
  // Deux images d'abord : la zone qui change de taille et de place (panneau qui s'ouvre au premier
  // clic) décale la vue juste après (CanevasPlan garde le dessin où il était, depuis le 15/11/2026) ;
  // lue trop tôt, la position visée tombait à côté (étape des lignes vertes, nuit du 16/11/2026).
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
  // Le panneau peut se refermer juste après un clic (WebKit, plus lent) : regarder une fois posé.
  await page.waitForTimeout(250);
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
  const fichier = path.join(essais, 'Plan - essai.unipos');
  await telechargement.saveAs(fichier);
  return JSON.parse(await readFile(fichier, 'utf8'));
}

const compter = (elements) => elements.reduce((n, e) => ((n[e.type] = (n[e.type] ?? 0) + 1), n), {});
const P = (x, y) => ({ x, y });

try {
  await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);

  console.log('Onglet et outils');
  await page.keyboard.press('Control+3');
  verifier('Ctrl + 3 ouvre l’onglet « Plan de position »', await page.getByTestId('canevas-plan').isVisible());
  verifier('colonne de gauche repliée au départ', (await page.locator('.palette-plan .palette-panneau').count()) === 0);
  await ouvrir('Construction');
  const outils = await page.locator('.palette-plan .palette-elements button').allTextContents();
  verifier('12 outils de construction dans la colonne de gauche', outils.length === 12, outils.join(', '));

  console.log('Murs');
  // Un peu de recul : la maison et ses abords tiennent dans la vue.
  await page.getByRole('button', { name: 'Zoom arrière' }).click();
  await page.getByRole('button', { name: 'Zoom arrière' }).click();
  await outil('Mur');
  await droite();
  await page.getByLabel('Épaisseur du mur (mm)').fill('200');
  for (const p of [P(0, 0), P(10000, 0), P(10000, 7000), P(0, 7000), P(0, 0)]) await clic(p);
  await page
    .locator('.mode-dessin', { hasText: 'début du mur' })
    .waitFor({ timeout: 2000 })
    .catch(() => {});
  const consigne = await page.locator('.barre-bas').textContent();
  verifier(
    'retour au point de départ : la pièce est fermée, la chaîne s’arrête, l’outil reste',
    consigne.includes('début du mur'),
    consigne,
  );
  await page.getByLabel('Épaisseur du mur (mm)').fill('100');
  await clic(P(4000, 0));
  await clic(P(4250, 7000)); // un peu de travers (2°) : le mur est redressé à la verticale
  await clic(P(4000, 7000)); // même point : fin de la chaîne
  await dessiner('Mur rond', [P(10000, 7000), P(13000, 7000), P(11500, 8500)]);

  console.log('Ouvertures (posées sur les murs)');
  await outil('Porte');
  await clic(P(1500, 7040)); // un peu à côté : la porte se pose sur l'axe du mur
  await clic(P(2400, 6960));
  await dessiner('Fenêtre', [P(6000, 0), P(8000, 0)]);
  await dessiner('Porte de garage', [P(10000, 2000), P(10000, 5000)]);

  console.log('Escaliers, surfaces, ligne, cote');
  await dessiner('Escalier', [P(600, 600), P(600, 3600)]);
  await dessiner('Escalier tournant', [P(8000, 5500), P(8800, 5500)]);
  await dessiner('Rectangle', [P(5000, 5000), P(6000, 6000)]);
  await dessiner('Zone colorée', [P(4200, 200), P(9800, 6800)]);
  await dessiner('Ligne', [P(11000, 0), P(11000, 3000)]);
  await dessiner('Cote', [P(0, 0), P(10000, 0), P(5000, -800)]);

  console.log('Textes');
  await ouvrir('Textes');
  await page.locator('.palette-pieces button', { hasText: /^Salon$/ }).click();
  await clic(P(7000, 3500));
  await ouvrir('Textes');
  await outil('Texte libre');
  await clic(P(2000, 4500));
  const champ = page.getByLabel('Texte', { exact: true });
  verifier(
    'le texte libre s’écrit sur place',
    await champ.waitFor({ timeout: 2000 }).then(
      () => true,
      () => false,
    ),
  );
  await champ.fill('Hall d’entrée');
  await champ.press('Enter');

  let doc = await enregistrer();
  let elements = doc.plan.pages[0].elements;
  verifier(
    'mur tracé un peu de travers : redressé',
    elements.some((e) => e.type === 'mur' && e.p1.x === 4000 && e.p2.x === 4000 && e.p2.y === 7000),
  );
  const n = compter(elements);
  verifier(
    '5 murs droits et 1 mur rond',
    elements.filter((e) => e.type === 'mur' && !e.fleche).length === 5 && elements.filter((e) => e.type === 'mur' && e.fleche).length === 1,
    JSON.stringify(n),
  );
  const murs = elements.filter((e) => e.type === 'mur' && !e.fleche);
  verifier(
    'épaisseurs : 4 murs de 200 mm, 1 cloison de 100 mm',
    murs.filter((m) => m.epaisseur === 200).length === 4 && murs.filter((m) => m.epaisseur === 100).length === 1,
    murs.map((m) => m.epaisseur).join(),
  );
  verifier(
    'murs posés sur la grille (coins exacts)',
    murs.every((m) => [m.p1, m.p2].every((p) => p.x % 100 === 0 && p.y % 100 === 0)),
  );
  const porte = elements.find((e) => e.type === 'porte');
  verifier(
    'la porte est sur l’axe du mur et prend son épaisseur',
    porte && porte.p1.y === 7000 && porte.p2.y === 7000 && porte.epaisseur === 200,
    JSON.stringify(porte),
  );
  const rond = elements.find((e) => e.type === 'mur' && e.fleche);
  verifier('mur rond : flèche de 1,5 m', rond && Math.abs(Math.abs(rond.fleche) - 1500) < 1, JSON.stringify(rond?.fleche));
  for (const t of ['fenetre', 'garage', 'escalier', 'escalier-tournant', 'rectangle', 'zone', 'ligne', 'cote']) {
    verifier(`un élément « ${t} »`, n[t] === 1, JSON.stringify(n));
  }
  const textes = elements.filter((e) => e.type === 'texte').map((e) => e.texte);
  verifier('textes « Salon » et « Hall d’entrée »', textes.includes('Salon') && textes.includes('Hall d’entrée'), textes.join(' | '));
  const cote = elements.find((e) => e.type === 'cote');
  verifier('cote décalée de 800 mm', cote && Math.abs(cote.decalage - 800) < 1, JSON.stringify(cote?.decalage));

  console.log('Sélection et modifications');
  await page.keyboard.press('Control+e');
  await clic(P(4000, 3000));
  verifier('clic sur la cloison : panneau « Mur »', (await page.locator('.proprietes h2').textContent()) === 'Mur');
  verifier(
    'barre du bas : longueur 7 000 mm',
    (await page.locator('.mesures-plan').textContent()).includes('7') &&
      (await page.locator('.mesures-plan').textContent()).includes('000 mm'),
  );
  await page.getByLabel('Longueur (mm)').fill('5000');
  await clic(P(5500, 5500)); // le rectangle
  verifier('clic sur le rectangle : panneau « Rectangle »', (await page.locator('.proprietes h2').textContent()) === 'Rectangle');
  await glisser(P(5500, 5500), P(6500, 5500));
  await clic(P(1950, 7000)); // la porte
  await glisser(P(2400, 7000), P(2140, 7090)); // sa poignée de fin, un peu à côté du mur : la porte rétrécit
  await page.keyboard.press('Escape');
  await ouvrir('Construction');
  await outil('Porte');
  await page.getByRole('button', { name: 'Ouvrir les propriétés' }).click(); // réglages de l’outil
  await page.getByLabel('Largeur standard').selectOption('830');
  await clic(P(2800, 7000));
  await clic(P(3300, 7000)); // tracée trop petite : elle prend 83 cm
  await page.getByLabel('Largeur standard').selectOption('0');
  await page.keyboard.press('Escape');
  await clic(P(1800, 7000)); // la première porte (65 cm) : le modèle
  await page.getByRole('button', { name: /Prendre cette porte comme modèle/ }).click(); // la nouvelle (83 cm) passe à 65 cm
  await glisser(P(1800, 7000), P(2300, 7150)); // la porte entière, tirée un peu à côté : elle suit le mur
  await clic(P(11000, 1500)); // la ligne
  await glisser(P(11000, 3000), P(12000, 3000)); // sa poignée de fin
  await page.keyboard.press('Control+c');
  await page.keyboard.press('Control+v');
  await clic(P(8000, 5500)); // l'escalier tournant
  await page.keyboard.press('Delete');
  await page.keyboard.press('Control+z');
  verifier('Annuler remet l’escalier tournant', (await page.locator('.mesures-plan').textContent()) === '—');
  await clic(P(8000, 5500));
  verifier(
    'l’escalier rétabli se sélectionne (diamètre 1 600 mm)',
    (await page.locator('.mesures-plan').textContent()).includes('1 600 mm') ||
      (await page.locator('.mesures-plan').textContent()).includes('1 600 mm'),
  );
  await page.keyboard.press('Delete');

  doc = await enregistrer();
  elements = doc.plan.pages[0].elements;
  const cloison = elements.find((e) => e.type === 'mur' && e.epaisseur === 100);
  const portes = elements.filter((e) => e.type === 'porte');
  verifier(
    'porte rétrécie par sa poignée (bout sur l’axe du mur), porte modèle : 2 portes de 65 cm, porte déplacée qui suit le mur',
    portes.length === 2 &&
      portes.some((e) => Math.abs((e.p1.x + e.p2.x) / 2 - 2325) <= 50) &&
      portes.every((e) => Math.round(Math.hypot(e.p2.x - e.p1.x, e.p2.y - e.p1.y)) === 650 && e.p2.y === 7000),
    JSON.stringify(portes.map((e) => [e.p1, e.p2])),
  );
  verifier('longueur tapée dans le panneau : 5 000 mm', cloison && Math.abs(cloison.p2.y - cloison.p1.y) === 5000, JSON.stringify(cloison));
  const rect = elements.find((e) => e.type === 'rectangle');
  verifier('rectangle déplacé d’un mètre', rect && rect.centre.x === 6500, JSON.stringify(rect?.centre));
  const lignes = elements.filter((e) => e.type === 'ligne');
  verifier(
    'poignée tirée, puis copie collée : 2 lignes',
    lignes.length === 2 && lignes[0].p2.x === 12000,
    JSON.stringify(lignes.map((l) => l.p2)),
  );
  verifier('escalier tournant effacé (après Annuler puis Suppr)', !elements.some((e) => e.type === 'escalier-tournant'));

  await page.locator('button', { hasText: 'Tout voir' }).click();
  await page.keyboard.press('Control+e');
  await page.getByTestId('canevas-plan').screenshot({ path: path.join(essais, 'plan-essai.png') });

  console.log('Symboles du schéma (installation d’essai à 13 circuits)');
  const texte = await readFile(path.join(essais, 'Installation traditionnelle.unipos'), 'utf8');
  await page.evaluate(async (t) => {
    const etat = await import('/src/editeur/etat.ts');
    const fichier = await import('/src/modele/fichier.ts');
    etat.ouvrirDocument(fichier.lireTexte(t).document, null);
  }, texte);
  await page.getByRole('button', { name: 'Zoom arrière' }).click();
  await ouvrir('Construction');
  await outil('Mur');
  for (const p of [P(0, 0), P(6000, 0), P(6000, 4000), P(0, 4000), P(0, 0)]) await clic(p);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  const rail = page.locator('.palette-plan .palette-rail-circuit');
  verifier('un onglet par circuit (plus le tableau)', (await rail.count()) >= 13, String(await rail.count()));
  await page
    .locator('.palette-plan')
    .getByRole('button', { name: /^Circuit A( – .*)?$/ })
    .click();
  const symbolesA = page.locator('.palette-plan .palette-symbole-plan');
  const premier = await symbolesA.first().textContent();
  await symbolesA.first().click();
  await clic(P(3000, 300)); // près du mur du haut : le symbole s'y accroche
  doc = await enregistrer();
  let poses = doc.plan.pages[0].symboles;
  verifier(`« ${premier.split(/[aà] placer|placé/)[0].trim()} » posé`, poses.length === 1, String(poses.length));
  verifier(
    'symbole mural accroché juste devant la face du mur (petit espace) et tourné vers la pièce',
    poses[0] && poses[0].position.y > 55 && poses[0].position.y < 100 && poses[0].rotation === 90,
    JSON.stringify(poses[0]),
  );
  const boutonA = page.locator('.palette-plan').getByRole('button', { name: /^Circuit A( – .*)?$/ });
  await boutonA.click(); // la colonne s’était repliée après le choix du symbole
  verifier('le symbole placé est grisé dans la liste', await symbolesA.first().locator('xpath=..').isDisabled());
  await boutonA.click();
  // On pose tout le circuit A : la pose passe ensuite d’elle-même au circuit suivant.
  for (let i = 0; i < 40 && (await page.locator('.mode-dessin', { hasText: 'Poser' }).count()); i++) {
    if (await page.locator('.palette-plan .palette-rail-circuit.complet', { hasText: /^A$/ }).count()) break;
    await clic(P(500 + ((i * 400) % 5000), 1500 + Math.floor(i / 12) * 600));
  }
  verifier(
    'circuit A tout placé : sa lettre devient grise',
    await page.locator('.palette-plan .palette-rail-circuit.complet', { hasText: /^A$/ }).isVisible(),
  );
  verifier(
    'la pose continue d’elle-même au circuit suivant, colonne repliée',
    (await page.locator('.mode-dessin', { hasText: 'Poser' }).count()) === 1 &&
      (await page.locator('.palette-plan .palette-panneau').count()) === 0,
  );
  await page.keyboard.press('Escape');

  console.log('Symbole libre, objet, sélection');
  await ouvrir('Symboles libres');
  const libres = await page.locator('.palette-plan .palette-elements button').allTextContents();
  verifier(
    'symboles libres : parlophone, moniteur, gâche, sonnette, bouton de sonnette, prises RJ45, TV, téléphone',
    [
      'Parlophone (extérieur)',
      'Moniteur (intérieur)',
      'Gâche électrique',
      'Sonnette',
      'Bouton de sonnette',
      'Prise de communication RJ45',
      'Prise de télévision',
      'Prise de téléphone',
    ].every((n) => libres.some((t) => t.trim().endsWith(n))),
    libres.join(', '),
  );
  await outil('Prise de communication RJ45');
  await clic(P(5900, 2000));
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await clic(P(5940, 2000));
  await droite();
  await page.getByLabel('Ce que c’est (texte écrit)').fill('RJ45 + TV');
  await ouvrir('Objets');
  await outil('Baignoire');
  await clic(P(4000, 3400));
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+e');
  await clic(P(3000, 90));
  verifier('clic sur le symbole posé : son panneau', (await page.locator('.proprietes .badge-circuit').textContent()) === 'A1');
  // Bouton « Plusieurs » (au doigt, sans Ctrl) : chaque clic ajoute ou retire un élément.
  await page.getByRole('button', { name: 'Plusieurs', exact: true }).click();
  await clic(P(5940, 2000));
  verifier(
    '« Plusieurs » : un 2e clic ajoute à la sélection',
    (await page.locator('.proprietes h2').textContent()) === '2 éléments sélectionnés',
  );
  await clic(P(5940, 2000));
  await page.getByRole('button', { name: 'Plusieurs', exact: true }).click();
  verifier('« Plusieurs » : un nouveau clic le retire', (await page.locator('.proprietes .badge-circuit').textContent()) === 'A1');
  await page.getByLabel('Place du repère').selectOption('droite');
  await page.getByRole('button', { name: 'Sur le schéma' }).click();
  verifier('« Sur le schéma » ouvre le schéma unifilaire', await page.locator('.zone-schema svg').first().isVisible());
  await page.keyboard.press('Control+3');
  doc = await enregistrer();
  poses = doc.plan.pages[0].symboles;
  const libre = doc.plan.libres[0];
  verifier(
    'symbole libre enregistré à part, avec ce que c’est (« RJ45 + TV »)',
    doc.plan.libres.length === 1 && libre.type === 'prise-data' && libre.proprietes.texte === 'RJ45 + TV',
    JSON.stringify(doc.plan.libres),
  );
  verifier(
    'objet « baignoire » posé',
    doc.plan.pages[0].elements.some((e) => e.type === 'clipart' && e.modele === 'baignoire'),
  );
  verifier('place du repère modifiée', poses[0].texte === 'droite', poses[0].texte);

  // Clic droit sur un symbole « en main » : il tourne d'un quart de tour avant d'être posé ;
  // clic droit sur un symbole libre déjà posé : il tourne aussi.
  await ouvrir('Symboles libres');
  await outil('Parlophone (extérieur)');
  await clic(P(1500, 2500), { button: 'right' });
  await clic(P(1500, 2500), { button: 'right' });
  await clic(P(1500, 2500));
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  doc = await enregistrer();
  const parlo = doc.plan.libres.find((n) => n.type === 'parlophone');
  const tourne = () => doc.plan.pages[0].symboles.find((x) => x.noeudId === parlo?.id)?.rotation;
  verifier('clic droit sur le symbole en main : posé tourné (2 clics = 180°)', tourne() === 180, String(tourne()));
  await clic(P(1500, 2500), { button: 'right' });
  doc = await enregistrer();
  verifier('clic droit sur un symbole libre posé : il tourne (270°)', tourne() === 270, String(tourne()));
  await page.locator('button', { hasText: 'Tout voir' }).click();
  await page.getByTestId('canevas-plan').screenshot({ path: path.join(essais, 'plan-essai-symboles.png') });

  console.log('Partir du plan : symboles « à raccorder », puis « Attribuer à un circuit »');
  const circuitsAvant = await page.locator('.palette-plan .palette-rail-circuit').count();
  await ouvrir('À raccorder');
  const aRaccorder = await page.locator('.palette-plan .palette-elements button').allTextContents();
  verifier(
    'catégorie « À raccorder » : prises, interrupteurs, éclairage, appareils',
    ['Prise double', 'Va-et-vient', 'Point lumineux', 'Lave-linge'].every((n) => aRaccorder.some((t) => t.trim().endsWith(n))),
    aRaccorder.join(', '),
  );
  for (const [nom, p] of [
    ['Prise double', P(1500, 1300)],
    ['Interrupteur unipolaire', P(2300, 1300)],
    ['Point lumineux', P(2300, 1900)],
  ]) {
    await outil(nom);
    await clic(p);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
  }
  doc = await enregistrer();
  const aLier = doc.plan.libres.filter((n) => n.proprietes.aRaccorder === true);
  verifier('3 symboles posés « à raccorder » (pas encore dans le schéma)', aLier.length === 3, aLier.map((n) => n.type).join(', '));
  const repereInconnu = await page.locator('[data-testid="canevas-plan"] text').filter({ hasText: /^\?$/ }).count();
  verifier('repère « ? » à côté de chacun', repereInconnu === 3, String(repereInconnu));
  const poseDe = (type) => doc.plan.pages[0].symboles.find((s) => s.noeudId === aLier.find((n) => n.type === type)?.id).position;
  const [posePrise, poseInter, poseLampe] = [poseDe('prise'), poseDe('interrupteur'), poseDe('point-lumineux')];
  await clic(poseLampe);
  await page.keyboard.down('Control');
  await clic(poseInter);
  await page.keyboard.up('Control');
  const fenetre = page.locator('.fenetre-circuit');
  verifier('Ctrl + clic sur 2 symboles, Ctrl relâché : la fenêtre « circuit » s’ouvre', await fenetre.isVisible());
  await fenetre.getByRole('button', { name: /Attribuer à un circuit \(2\)/ }).click();
  verifier('la fenêtre se ferme après le choix', !(await fenetre.isVisible()));
  doc = await enregistrer();
  const chercher = (n, f, parents = []) => (f(n) ? [n, ...parents] : n.enfants.flatMap((e) => chercher(e, f, [n, ...parents])));
  const [inter, cableInter, dj] = chercher(doc.schema, (n) => n.id === aLier.find((x) => x.type === 'interrupteur').id);
  verifier(
    'nouveau circuit : disjoncteur 16 A → câble 1,5 mm² → interrupteur → point lumineux',
    dj?.type === 'disjoncteur' &&
      dj.proprietes.calibre === 16 &&
      cableInter?.proprietes.section === 1.5 &&
      inter?.enfants[0]?.id === aLier.find((x) => x.type === 'point-lumineux').id,
    JSON.stringify([dj?.proprietes.calibre, cableInter?.proprietes.section, inter?.enfants.map((n) => n.type)]),
  );
  const circuitsApres = await page.locator('.palette-plan .palette-rail-circuit').count();
  verifier(
    'un onglet de circuit en plus dans la colonne de gauche',
    circuitsApres === circuitsAvant + 1,
    `${circuitsAvant} → ${circuitsApres}`,
  );
  await page.keyboard.press('Escape');
  await doubleClic(posePrise);
  verifier('double-clic sur un symbole : la fenêtre « circuit » s’ouvre', await fenetre.isVisible());
  await fenetre.getByLabel('Attribuer à').selectOption({ label: 'Circuit A' });
  await fenetre.getByRole('button', { name: /Attribuer à un circuit/ }).click();
  // Circuit attribué : tout est désélectionné ; on reprend la prise pour lire son repère.
  verifier('après l’attribution, plus rien n’est sélectionné', (await page.locator('.proprietes .badge-circuit').count()) === 0);
  await clic(posePrise);
  const badge = await page.locator('.proprietes .badge-circuit').textContent();
  doc = await enregistrer();
  const idPrise = aLier.find((n) => n.type === 'prise').id;
  const [prise, cablePrise, djA] = chercher(doc.schema, (n) => n.id === idPrise);
  const restants = doc.plan.libres.filter((n) => n.proprietes.aRaccorder).map((n) => n.type);
  verifier(
    'prise double ajoutée derrière le câble du circuit A existant (repère A…), plus rien « à raccorder »',
    !!prise && cablePrise?.type === 'cable' && djA?.type === 'disjoncteur' && /^A\d+$/.test(badge ?? '') && restants.length === 0,
    JSON.stringify({ badge, cable: cablePrise?.type, dj: djA?.type, restants }),
  );
  // Réattribuer : la prise passe du circuit A au circuit de l'interrupteur.
  await clic(poseInter);
  const lettreInter = (await page.locator('.proprietes .badge-circuit').textContent()).replace(/[0-9]+$/, '');
  await doubleClic(posePrise);
  await fenetre.getByLabel('Attribuer à').selectOption({ label: `Circuit ${lettreInter}` });
  await fenetre.getByRole('button', { name: /Changer de circuit/ }).click();
  await clic(posePrise);
  const badge2 = await page.locator('.proprietes .badge-circuit').textContent();
  doc = await enregistrer();
  const [, cable2, dj2] = chercher(doc.schema, (n) => n.id === idPrise);
  const fois = chercher(doc.schema, (n) => n.id === idPrise).length ? JSON.stringify(doc.schema).split(idPrise).length - 1 : 0;
  verifier(
    `réattribuer : la prise quitte le circuit A pour le circuit ${lettreInter} (une seule fois dans le schéma)`,
    badge2?.startsWith(lettreInter) && dj2?.id === dj?.id && cable2?.type === 'cable' && fois === 1,
    JSON.stringify({ badge2, fois }),
  );
  // Choisir la ligne : la lampe quitte l'interrupteur pour une ligne à part du 1er circuit qui a
  // de l'éclairage.
  const idLampe = aLier.find((x) => x.type === 'point-lumineux').id;
  await doubleClic(poseLampe);
  let lettreEclairage = '';
  for (const option of await fenetre.getByLabel('Attribuer à').locator('option').allTextContents()) {
    if (!option.startsWith('Circuit ')) continue;
    await fenetre.getByLabel('Attribuer à').selectOption({ label: option });
    if (await fenetre.getByLabel('Ligne').isVisible()) {
      lettreEclairage = option.slice(8);
      break;
    }
  }
  const lignesA = await fenetre.getByLabel('Ligne').locator('option').allTextContents();
  verifier(
    'liste « Ligne » : Automatique, lignes du circuit (ex. C1), Nouvelle ligne',
    lignesA[0] === 'Automatique' &&
      lignesA.at(-1) === 'Nouvelle ligne' &&
      lignesA.slice(1, -1).every((t) => new RegExp(`^${lettreEclairage}[0-9]+ : `).test(t)),
    lignesA.join(' | '),
  );
  await fenetre.getByLabel('Ligne').selectOption({ label: 'Nouvelle ligne' });
  await fenetre.getByRole('button', { name: /Changer de circuit/ }).click();
  doc = await enregistrer();
  const [, parentLampe] = chercher(doc.schema, (n) => n.id === idLampe);
  verifier('« Nouvelle ligne » : la lampe est seule sur sa ligne du circuit choisi', parentLampe?.type === 'cable', parentLampe?.type);
  const inconnusRestants = await page.locator('[data-testid="canevas-plan"] text').filter({ hasText: /^\?$/ }).count();
  verifier('plus aucun repère « ? » : les repères du schéma sont affichés', inconnusRestants === 0, String(inconnusRestants));

  console.log('Lignes vertes d’alignement, flamme de la chaudière toujours droite');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+3');
  await ouvrir('À raccorder');
  // Vue dézoomée : la zone à gauche et au-dessus du plan (vide) devient visible.
  await page.locator('button', { hasText: 'Tout voir' }).click();
  const zone = await page.getByTestId('canevas-plan').boundingBox();
  await page.mouse.move(zone.x + zone.width / 2, zone.y + zone.height / 2);
  for (let i = 0; i < 4; i++) await page.mouse.wheel(0, 300);
  const coin = await ecran(P(-3000, -2000));
  await outil('Point lumineux');
  await clic(P(-3000, -2000));
  await clic(P(-2000, -2000));
  const vise = await ecran(P(-1030, -1980));
  await page.mouse.move(vise.x, vise.y, { steps: 3 });
  const vertes = await page
    .locator('[data-testid="canevas-plan"] line[stroke="#16a34a"], [data-testid="canevas-plan"] g[stroke="#16a34a"]')
    .count();
  verifier('3e spot près de la rangée : lignes vertes (alignement + 2 écarts égaux)', vertes === 3, String(vertes));
  await page.mouse.click(vise.x, vise.y);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  doc = await enregistrer();
  const spots = doc.plan.libres
    .filter((n) => n.type === 'point-lumineux')
    .map((n) => doc.plan.pages[0].symboles.find((x) => x.noeudId === n.id)?.position);
  verifier(
    '3e spot calé sur la rangée, à égale distance (1 m)',
    spots.some((q) => q && q.x === -1000 && q.y === -2000),
    JSON.stringify(spots),
  );
  verifier(
    'plus de lignes vertes une fois posé',
    (await page.locator('[data-testid="canevas-plan"] line[stroke="#16a34a"]').count()) === 0,
  );
  await outil('Chaudière');
  await clic(P(-3000, -500), { button: 'right' });
  await clic(P(-3000, -500), { button: 'right' });
  await clic(P(-3000, -500));
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  const html = await page.getByTestId('canevas-plan').innerHTML();
  verifier('chaudière tournée de 180° : la flamme est redressée (demi-tour en plus)', html.includes('scale(1 1) rotate(180) translate'));

  console.log('Pages et échelle');
  await page.keyboard.press('Escape');
  await clic(P(-3000, -3000)); // dans le vide : rien de sélectionné, le panneau montre la page
  await droite();
  verifier('rien de sélectionné : réglages de la page à droite', await page.getByLabel('Nom de la page').isVisible());
  await page.getByLabel('Échelle automatique', { exact: false }).uncheck();
  await page.getByLabel('Échelle 1:').fill('20');
  const alerte = await page
    .getByRole('alert')
    .textContent()
    .catch(() => '');
  verifier('échelle manuelle 1:20 : alerte « plan trop large »', /trop large/.test(alerte), alerte);
  verifier('l’échelle choisie s’affiche en bas', (await page.locator('.barre-bas').textContent()).includes('1:20'));
  await page.getByLabel('Échelle automatique', { exact: false }).check();
  await page.getByRole('button', { name: 'Dupliquer' }).click();
  await page.getByLabel('Nom de la page').fill('1er étage');
  await page.getByRole('button', { name: 'Ajouter une page' }).click();
  let onglets = await page.locator('.pages-plan button[aria-current], .pages-plan button:not(.pages-plan-ajouter)').allTextContents();
  verifier('trois onglets de pages', onglets.length === 3, onglets.join(' | '));
  await page.locator('.proprietes').getByRole('button', { name: 'Avant', exact: true }).click();
  await page.locator('.proprietes').getByRole('button', { name: 'Supprimer' }).click();
  doc = await enregistrer();
  const pages = doc.plan.pages;
  verifier(
    'pages : dupliquée et renommée (murs copiés, symboles non), ajoutée puis supprimée',
    pages.length === 2 &&
      pages[1].titre === '1er étage' &&
      pages[1].symboles.length === 0 &&
      pages[1].elements.length === pages[0].elements.length,
    pages.map((p) => `${p.titre} (${p.elements.length} él., ${p.symboles.length} sym.)`).join(' | '),
  );
  await page.keyboard.press('Control+z');
  onglets = await page.locator('.pages-plan button:not(.pages-plan-ajouter)').allTextContents();
  verifier('Ctrl + Z rend la page supprimée', onglets.length === 3, onglets.join(' | '));
  // ----- Image de fond : photo, mise à l'échelle, PDF de deux pages, suppression -----
  // Sur la page vide : sur une page pleine, le glissement attrape un mur ou un symbole posé dessus.
  await page
    .locator('.pages-plan button', { hasText: /^Page 3/ })
    .first()
    .click();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  const toile = createCanvas(400, 200);
  const ctx = toile.getContext('2d');
  ctx.fillStyle = '#ddd';
  ctx.fillRect(0, 0, 400, 200);
  ctx.strokeRect(20, 20, 360, 160);
  await droite();
  const choixFichier = page.locator('.proprietes input[type="file"]');
  await choixFichier.setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: toile.toBuffer('image/png') });
  // Une photo passe aussi par la fenêtre de recadrage ; ici gardée entière, telle quelle.
  await page.getByRole('dialog', { name: 'Image de fond' }).getByRole('button', { name: 'Placer sans ajuster' }).click();
  await page.getByRole('button', { name: 'Verrouiller l’image' }).waitFor();
  const images = (d) => d.plan.pages.flatMap((p) => p.elements).filter((e) => e.type === 'image');
  doc = await enregistrer();
  let fond = images(doc)[0];
  verifier(
    'photo en fond : 10 m de large, libre et prise tout de suite (comme Trikker), pâlie à 50 %',
    images(doc).length === 1 &&
      fond.fond &&
      !fond.bloquee &&
      fond.largeur === 10000 &&
      fond.hauteur === 5000 &&
      fond.opacite === 0.5 &&
      fond.source.startsWith('data:image/jpeg'),
    JSON.stringify({ ...fond, source: fond?.source.slice(0, 20) }),
  );
  // Comme dans Trikker : glisser l'image, tirer un coin, tourner par le rond du haut.
  const c0 = fond.centre;
  await glisser(P(c0.x + 1000, c0.y + 500), P(c0.x + 3000, c0.y + 1500));
  doc = await enregistrer();
  fond = images(doc)[0];
  verifier(
    'image glissée de 2 m vers la droite et 1 m vers le bas',
    Math.abs(fond.centre.x - c0.x - 2000) < 60 && Math.abs(fond.centre.y - c0.y - 1000) < 60,
    JSON.stringify({ avant: c0, apres: fond.centre }),
  );
  // Coin en haut à gauche tiré vers l'intérieur : 10 m → 8 m de large, sans déformer, coin opposé fixe.
  const basDroite = { x: fond.centre.x + 5000, y: fond.centre.y + 2500 };
  await glisser(P(fond.centre.x - 5000, fond.centre.y - 2500), P(fond.centre.x - 3000, fond.centre.y - 1500));
  doc = await enregistrer();
  fond = images(doc)[0];
  verifier(
    'coin tiré : 8 m × 4 m (proportions gardées), coin opposé immobile',
    Math.abs(fond.largeur - 8000) < 80 &&
      Math.abs(fond.hauteur / fond.largeur - 0.5) < 0.001 &&
      Math.abs(fond.centre.x + fond.largeur / 2 - basDroite.x) < 5 &&
      Math.abs(fond.centre.y + fond.hauteur / 2 - basDroite.y) < 5,
    `${Math.round(fond.largeur)} × ${Math.round(fond.hauteur)}`,
  );
  // Rond au-dessus de l'image tiré vers la droite du centre : un quart de tour.
  const poigneeRonde = await page.locator('[data-testid="canevas-plan"] circle.poignee-plan').boundingBox();
  const centreEcran = await ecran(fond.centre);
  await page.mouse.move(poigneeRonde.x + poigneeRonde.width / 2, poigneeRonde.y + poigneeRonde.height / 2);
  await page.mouse.down();
  await page.mouse.move(centreEcran.x + 150, centreEcran.y - 60, { steps: 4 });
  await page.mouse.move(centreEcran.x + 200, centreEcran.y + 4, { steps: 4 });
  await page.waitForTimeout(150); // voir glisser()
  await page.mouse.up();
  doc = await enregistrer();
  fond = images(doc)[0];
  verifier('rond du haut tiré : image tournée, calée sur le quart de tour (90°)', fond.angle === 90, String(fond.angle));
  // « Ajuster à la feuille » : l'image tournée remplit la feuille (cadre bleu A4, violet A3), centrée.
  for (const format of ['A4', 'A3']) {
    await page.getByRole('button', { name: `Ajuster à la feuille ${format}` }).click();
    doc = await enregistrer();
    fond = images(doc)[0];
    const r = await page.locator(`[data-testid="canevas-plan"] g[data-feuille="${format}"] rect`).first();
    const [fx, fy, fl, fh] = await Promise.all(['x', 'y', 'width', 'height'].map(async (a) => Number(await r.getAttribute(a))));
    const l = fond.hauteur; // tournée d'un quart de tour : largeur et hauteur échangées
    const h = fond.largeur;
    verifier(
      `« Ajuster à la feuille ${format} » : image tournée dans la feuille, la remplit, centrée`,
      l <= fl + 1 &&
        h <= fh + 1 &&
        (Math.abs(l - fl) < 2 || Math.abs(h - fh) < 2) &&
        Math.abs(fond.centre.x - (fx + fl / 2)) < 2 &&
        Math.abs(fond.centre.y - (fy + fh / 2)) < 2,
      `image ${Math.round(l)} × ${Math.round(h)}, feuille ${Math.round(fl)} × ${Math.round(fh)}`,
    );
  }
  await page.getByRole('button', { name: 'Quart de tour' }).click();
  await page.getByRole('button', { name: 'Quart de tour' }).click();
  await page.getByRole('button', { name: 'Quart de tour' }).click();
  doc = await enregistrer();
  fond = images(doc)[0];
  verifier('bouton « Quart de tour » (×3) : revenue droite', fond.angle === 0, String(fond.angle));
  await page.getByRole('button', { name: 'Verrouiller l’image' }).click();
  doc = await enregistrer();
  fond = images(doc)[0];
  verifier(
    '« Verrouiller l’image » : verrouillée, plus sélectionnée',
    fond.bloquee && (await page.getByRole('button', { name: 'Verrouiller l’image' }).count()) === 0,
  );
  await clic(fond.centre);
  await droite();
  verifier('image verrouillée : un clic dessus ne la prend pas', (await page.locator('.proprietes h2').textContent()).startsWith('Page'));
  const pdf = new jsPDF();
  pdf.text('Plan', 20, 20);
  pdf.addPage('a4', 'landscape');
  pdf.text('Etage', 20, 20);
  await choixFichier.setInputFiles({ name: 'plan.pdf', mimeType: 'application/pdf', buffer: Buffer.from(pdf.output('arraybuffer')) });
  // Comme dans Trikker : les pages se voient en petit, on clique sur celle qu'on veut.
  const fenetreImport = page.getByRole('dialog', { name: 'Image de fond' });
  await fenetreImport.locator('.import-page img').nth(1).waitFor();
  verifier('PDF : les 2 pages se voient en petit', (await fenetreImport.locator('.import-page img').count()) === 2);
  await fenetreImport.getByRole('button', { name: 'Page 2' }).click();
  // Recoupée : le bord droit du cadre tiré jusqu'au milieu (on garde la moitié gauche).
  await page.getByTestId('recadrage').locator('rect[data-bord="e"]').waitFor();
  await page.waitForTimeout(400); // l'image se recentre à l'ouverture : lire le cadre une fois posé (WebKit, plus lent)
  const bordO = await page.getByTestId('recadrage').locator('rect[data-bord="o"]').boundingBox();
  const bordE = await page.getByTestId('recadrage').locator('rect[data-bord="e"]').boundingBox();
  await page.mouse.move(bordE.x + bordE.width / 2, bordE.y + bordE.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(150);
  await page.mouse.move((bordO.x + bordE.x + bordE.width) / 2, bordE.y + bordE.height / 2, { steps: 6 });
  await page.waitForTimeout(150); // voir glisser()
  await page.mouse.up();
  await fenetreImport.getByRole('button', { name: 'Placer sur la feuille A4' }).click();
  await fenetreImport.waitFor({ state: 'detached' });
  doc = await enregistrer();
  fond = images(doc)[0];
  const cadreA4 = page.locator('[data-testid="canevas-plan"] g[data-feuille="A4"] rect').first();
  const [a4x, a4y, a4l, a4h] = await Promise.all(['x', 'y', 'width', 'height'].map(async (a) => Number(await cadreA4.getAttribute(a))));
  verifier(
    'PDF : page 2 (A4 couchée) recoupée de moitié, placée sur la feuille A4 qu’elle remplit, et remplace la photo',
    images(doc).length === 1 &&
      Math.abs(fond.largeur / fond.hauteur - 14850 / 2 / 10500) < 0.02 &&
      Math.abs(fond.hauteur - a4h) < 2 &&
      fond.largeur <= a4l + 1 &&
      Math.abs(fond.centre.x - (a4x + a4l / 2)) < 2 &&
      Math.abs(fond.centre.y - (a4y + a4h / 2)) < 2,
    `${Math.round(fond?.largeur)} × ${Math.round(fond?.hauteur)}, feuille ${Math.round(a4l)} × ${Math.round(a4h)}`,
  );
  verifier(
    'page du PDF posée libre et prise tout de suite',
    !fond.bloquee && (await page.getByRole('button', { name: 'Verrouiller l’image' }).count()) === 1,
  );
  await page.getByRole('button', { name: 'Verrouiller l’image' }).click();
  await droite();
  await page.getByRole('button', { name: 'Supprimer l’image' }).click();
  doc = await enregistrer();
  verifier('« Supprimer l’image » : le dessin reste, l’image part', images(doc).length === 0 && doc.plan.pages[0].elements.length > 0);
  await page.keyboard.press('Control+5');
  const apercuPlan = page.locator('.imprimer-page[data-genre="plan"]');
  await apercuPlan.first().waitFor();
  // L'aperçu ne dessine une page que lorsqu'elle approche de l'écran (depuis le 13/11/2026).
  await apercuPlan.first().scrollIntoViewIfNeeded();
  await apercuPlan.first().locator('svg').waitFor();
  const dessinees = doc.plan.pages.filter((p) => p.elements.length || p.symboles.length).length;
  verifier(
    'Imprimer : une page de plan par étage dessiné',
    (await apercuPlan.count()) === dessinees,
    `${await apercuPlan.count()} / ${dessinees}`,
  );
  verifier('page du plan : titre et échelle', /Plan de position : .*Échelle 1:\d+/.test(await apercuPlan.first().textContent()));
  const etiquettes = page.locator('.etiquettes-apercu');
  const lettresEtiquettes = (await page.locator('.etiquette-bande').first().locator('.etiquette-case').allTextContents()).join(' ');
  verifier(
    'étiquettes du coffret : lettres du schéma, aperçu',
    /^D1 A B C/.test(lettresEtiquettes) && (await etiquettes.count()) === 1, // D1 : le différentiel (depuis le 14/10)
    lettresEtiquettes,
  );
  const [pdfEtiquettes] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /PDF des étiquettes/ }).click(),
  ]);
  verifier('PDF des étiquettes créé', /étiquettes\.pdf$/.test(pdfEtiquettes.suggestedFilename()), pdfEtiquettes.suggestedFilename());
  await etiquettes.screenshot({ path: path.join(essais, 'etiquettes-coffret.png') });
  await apercuPlan.first().screenshot({ path: path.join(essais, 'plan-impression.png') });
  await page.keyboard.press('Control+3');
  console.log('Tous les symboles de l’installation posés');
  const lettresRestantes = page.locator('.palette-plan .palette-rail-circuit:not(.complet)');
  let posesTotal = 0;
  for (let tour = 0; tour < 60 && (await lettresRestantes.count()); tour++) {
    await lettresRestantes.first().click();
    await page.locator('.palette-plan button:not([disabled]) .palette-symbole-plan').first().click();
    for (let i = 0; i < 60 && (await page.locator('.mode-dessin', { hasText: 'Poser' }).count()); i++, posesTotal++) {
      await clic(P(-9000 + (posesTotal % 20) * 450, -7000 + Math.floor(posesTotal / 20) * 450));
    }
  }
  const nonPlaces = await lettresRestantes.allTextContents();
  verifier('toutes les lettres grises : chaque symbole du schéma est sur le plan', nonPlaces.length === 0, nonPlaces.join(' '));
  verifier('symboles posés en une fois', posesTotal > 50, String(posesTotal));
  verifier('aucune erreur dans la console', erreurs.length === 0, erreurs.join(' | '));
} catch (e) {
  echecs++;
  console.log(
    `  Arrêt : ${String(e?.message ?? e)
      .split('\n')
      .slice(0, 6)
      .join(' | ')}`,
  );
  if (erreurs.length) console.log(`  Erreurs de la page : ${erreurs.join(' | ').slice(0, 1500)}`);
} finally {
  await navigateur.close();
  await serveur.close();
}
console.log(echecs ? `\n${echecs} échec(s).` : `\nTout est vérifié (${etape} contrôles). Image : essais\\plan-essai.png`);
process.exit(echecs ? 1 : 0);
