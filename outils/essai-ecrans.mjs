// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Essai des écrans (demande du 9/11/2026) : le logiciel est ouvert en français, néerlandais et
// allemand, à la taille des vrais appareils (Fold 8 Ultra déplié, Galaxy Tab S7 FE couchée et
// debout, petit et grand écran de PC). Dans chaque onglet, chaque catégorie et chaque dossier de la
// bibliothèque, les propriétés de chaque sorte d'élément, chaque page de la configuration, puis
// chaque bouton cliqué tour à tour (menus et fenêtres qu'il ouvre). À chaque fois, signale :
// - la page plus large que l'écran (barre de défilement de côté) ;
// - un bouton, champ ou titre sorti de l'écran sans moyen d'y aller (pas de défilement) ;
// - un texte coupé par sa case, ou qui dépasse de sa case ;
// - un bouton ou un champ caché sous un autre ;
// - (écrans tactiles) un bouton trop petit pour le doigt.
// Écran replié du Fold : le message « Dépliez votre téléphone » doit couvrir tout l'écran.
//   node outils/essai-ecrans.mjs                    (tout : 3 langues × 9 écrans, 2 heures : environ 4 min 25 par écran et par langue)
//   Bien plus vite, mêmes contrôles : un écran par série, sept séries en même temps (c'est surtout de l'attente), 14 min.
//   node outils/essai-ecrans.mjs --langues de --ecrans fold,tablette --vite (sans les clics)
//   node outils/essai-ecrans.mjs --langues fr --ecrans 4k-100,4k-125,4k-150,4k-175,4k-200,4k-150-moitie
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { chromium, webkit } from 'playwright';
import { lireArguments, racine } from './commun.mjs';
import { releverPage } from './releve-page.mjs';

const { options } = lireArguments(['vite']);
const ECRANS = {
  // Fold 8 Ultra : intérieur 2504 × 2256 pixels, environ 2,8 pixels par point.
  fold: { width: 890, height: 780, tactile: true },
  'fold-debout': { width: 780, height: 890, tactile: true },
  // Tab S7 FE : 2560 × 1600, 2 pixels par point, barres d'Android déduites.
  tablette: { width: 1280, height: 740, tactile: true },
  'tablette-debout': { width: 800, height: 1220, tactile: true },
  // Tablette en écran partagé (deux applis côte à côte), mesuré sur la vraie tablette le 9/11.
  'tablette-moitie': { width: 682, height: 853, tactile: true },
  'tablette-tiers': { width: 546, height: 853, tactile: true },
  'tablette-moitie-debout': { width: 853, height: 682, tactile: true },
  'pc-petit': { width: 1366, height: 728 },
  'pc-grand': { width: 1920, height: 1040 },
  // Écran 4K de 27 pouces (3840 × 2160), fenêtre agrandie : barre des tâches (48) et barre de titre
  // (30) déduites, à chaque mise à l'échelle de Windows (150 % est le réglage d'office), et fenêtre
  // calée sur une moitié d'écran. Seulement si demandé : --ecrans 4k-150,…
  '4k-100': { width: 3840, height: 2082, echelle: 1 },
  '4k-125': { width: 3072, height: 1650, echelle: 1.25 },
  '4k-150': { width: 2560, height: 1362, echelle: 1.5 },
  '4k-175': { width: 2194, height: 1156, echelle: 1.75 },
  '4k-200': { width: 1920, height: 1002, echelle: 2 },
  '4k-150-moitie': { width: 1280, height: 1362, echelle: 1.5 },
};
const langues = options.langues ? String(options.langues).split(',') : ['fr', 'nl', 'de'];
const ecrans = options.ecrans ? String(options.ecrans).split(',') : Object.keys(ECRANS).filter((e) => !e.startsWith('4k'));
const dicos = Object.fromEntries(
  ['nl', 'de'].map((l) => [l, JSON.parse(fs.readFileSync(path.join(racine, 'src/langues', `${l}.json`), 'utf8'))]),
);
const { empreinteTexte } = await import('./textes-commun.mjs');
const T = (l, fr) => (l === 'fr' ? fr : (dicos[l][empreinteTexte(fr)] ?? fr));
const EVITER = ['Quitter'];

const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1452, strictPort: false } });
await serveur.listen();
const nav = await (await import('./navigateur-essai.mjs')).lancerNavigateur(); // MOTEUR=webkit : moteur de Safari
/** problème → { lieux, ecrans } */
const bilan = new Map();
let releves = 0;
let clics = 0;
const erreursPage = new Set();

async function essayer(l, ecran) {
  const def = ECRANS[ecran];
  const contexte = await nav.newContext({
    viewport: { width: def.width, height: def.height },
    ...(def.tactile && { hasTouch: true, isMobile: true, deviceScaleFactor: 2 }),
    ...(def.echelle && { deviceScaleFactor: def.echelle }),
  });
  const page = await contexte.newPage();
  page.on('pageerror', (e) => erreursPage.add(`${l} ${ecran} : ${e.message.split('\n')[0]}`));
  page.on('dialog', (d) => d.dismiss().catch(() => {}));
  page.on('filechooser', () => {});
  await page.addInitScript((l) => localStorage.setItem('unipos-plan.langue', l), l);
  // Rappel du Matériel (fenêtre « Pour un métré plus précis ») coupé d'office : ces gestes cliquent partout.
  await page.addInitScript(() => localStorage.setItem('unipos-plan.rappel-materiel-jamais', 'oui'));
  const charger = async () => {
    await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
    await page.evaluate(async (l) => {
      const { lireTexte } = await import('/src/modele/fichier.ts');
      const { ouvrirDocument } = await import('/src/editeur/etat.ts');
      const f = l === 'fr' ? 'maison-dupont-2' : `${l}/maison-dupont-2`;
      ouvrirDocument(lireTexte(await (await fetch(`/src/guides/exemples/${f}.unipos`)).text()).document, null);
    }, l);
    await page.waitForTimeout(400);
  };
  await charger();
  const etat = (f, ...a) => page.evaluate(async ([f, a]) => (await import('/src/editeur/etat.ts'))[f](...a), [f, a]);
  const relever = async (lieu) => {
    releves++;
    for (const [genre, quoi, zone] of await page.evaluate(releverPage, !!def.tactile)) {
      const cle = `${genre} | ${quoi}${zone ? ` (${zone})` : ''}`;
      const x = bilan.get(cle) ?? { lieux: new Set(), ecrans: new Set() };
      x.lieux.add(lieu);
      x.ecrans.add(`${l}:${ecran}`);
      bilan.set(cle, x);
    }
  };
  const fermer = async () => {
    for (let i = 0; i < 3; i++) await page.keyboard.press('Escape');
    if (await page.evaluate(() => location.hash === '#/legende')) {
      await page.evaluate(() => (location.hash = '#/'));
      await page.waitForTimeout(200);
    }
  };
  for (const o of (options.onglets ?? 'document,schema,plan,materiel,imprimer,extra,rgie,personnalisation').split(',')) {
    // Fenêtre d'entrée du Matériel (point 8 du 15/12/2026, longue) : mesurée une fois par écran, puis « Compris ».
    if (o === 'materiel') await page.evaluate(() => localStorage.removeItem('unipos-plan.rappel-materiel-jamais'));
    await etat('changerOnglet', o);
    await page.waitForTimeout(400);
    if (o === 'materiel') {
      const rappel = page.locator('.fenetre-rappel-materiel');
      if (await rappel.isVisible()) {
        await relever('matériel, fenêtre d’entrée');
        const compris = rappel.locator('footer .bouton-principal');
        await compris.scrollIntoViewIfNeeded();
        await compris.click();
      } else {
        const x = bilan.get('fenêtre absente | fenêtre d’entrée du Matériel') ?? { lieux: new Set(), ecrans: new Set() };
        x.lieux.add('onglet materiel');
        x.ecrans.add(`${l}:${ecran}`);
        bilan.set('fenêtre absente | fenêtre d’entrée du Matériel', x);
      }
      await page.evaluate(() => localStorage.setItem('unipos-plan.rappel-materiel-jamais', 'oui'));
    }
    await relever(`onglet ${o}`);
    if (o === 'materiel') {
      // Aperçu modifiable du PDF (point 6 du 15/12/2026) : mesuré, une case ouverte, puis « Fermer » au doigt.
      await page.locator('.barre-boutons button').filter({ hasText: 'PDF' }).first().click();
      const apercu = page.locator('.apercu-materiel');
      const vu = await apercu.isVisible();
      if (vu) {
        await relever('matériel, aperçu du PDF');
        await apercu.locator('button.apercu-case').first().click();
        await relever('matériel, aperçu du PDF, case ouverte');
        await page.keyboard.press('Escape');
        const fermerApercu = apercu.locator('footer .bouton').nth(1);
        await fermerApercu.scrollIntoViewIfNeeded();
        await fermerApercu.click();
      }
      if (!vu || (await apercu.count())) {
        const x = bilan.get('aperçu absent ou pas fermé | aperçu du PDF du Matériel') ?? { lieux: new Set(), ecrans: new Set() };
        x.lieux.add('onglet materiel');
        x.ecrans.add(`${l}:${ecran}`);
        bilan.set('aperçu absent ou pas fermé | aperçu du PDF du Matériel', x);
      }
    }
    if (o === 'personnalisation') {
      await page.evaluate(() => document.querySelectorAll('.onglet-personnalisation details').forEach((d) => (d.open = true)));
      await page.waitForTimeout(300);
      await relever('personnalisation, tiroirs ouverts');
    }
    if (o === 'materiel') {
      // Petit matériel : un article coché par famille (donc une ligne de plus chacune), puis toutes les familles ouvertes.
      await page.evaluate(() => document.querySelectorAll('.tiroir-metre').forEach((d) => (d.open = true)));
      for (const c of await page.locator('.metre-famille .metre-article-bloc:first-child .metre-article input').all()) await c.check();
      const n = await page.locator('.metre-famille').count();
      const coches = await page.locator('.metre-article input:checked').count();
      if (!n || coches !== n) throw new Error(`Matériel : ${coches} cochés pour ${n} familles`);
      for (let i = 0; i < n; i++) {
        await page.locator('.metre-famille').nth(i).scrollIntoViewIfNeeded();
        await relever(`matériel, famille ${i + 1}`);
      }
    }
    if (o === 'rgie') {
      // Onglet RGIE (13/12/2026) : pages dessinées, sommaire tout ouvert, puis une recherche.
      await page.waitForSelector('.rgie-page canvas[width]:not([width="0"])', { timeout: 30000 });
      await page.evaluate(() => document.querySelectorAll('.rgie-branche').forEach((d) => (d.open = true)));
      await relever('rgie, sommaire ouvert');
      const champ = page.locator('.rgie-recherche input');
      if (await champ.isVisible()) {
        await champ.fill('disjoncteur');
        await page.waitForTimeout(300);
        await relever('rgie, recherche');
        await champ.fill('');
      }
    }
    if (o === 'schema' || o === 'plan') {
      const rail = o === 'plan' ? '.palette-plan .palette-rail button' : '.palette:not(.palette-plan) .palette-rail button';
      const n = await page.locator(rail).count();
      for (let i = 0; i < n; i++) {
        const b = page.locator(rail).nth(i);
        if (!(await b.isVisible())) continue;
        if ((await b.getAttribute('aria-pressed')) !== 'true') await b.click().catch(() => {});
        await page.waitForTimeout(150);
        await relever(`${o}, catégorie ${i + 1}`);
        const dossiers = await page
          .locator('.palette-dossier')
          .evaluateAll((l) => l.filter((b) => b.offsetParent).map((b) => b.getAttribute('aria-label')));
        for (const d of dossiers) {
          await page
            .locator(`.palette-dossier[aria-label="${d}"]`)
            .first()
            .evaluate((b) => b.click())
            .catch(() => {});
          await page.waitForTimeout(150);
          await relever(`${o}, catégorie ${i + 1}, ${d}`);
        }
        // Premier panneau de variantes de la catégorie.
        const fleche = page.locator('.palette-fleche').first();
        if (await fleche.isVisible().catch(() => false)) {
          await fleche.evaluate((b) => b.click());
          await page.waitForTimeout(150);
          await relever(`${o}, catégorie ${i + 1}, variantes`);
        }
      }
      await fermer();
    }
    if (o === 'schema') {
      const ids = await page.evaluate(async () => {
        const { lireEtat } = await import('/src/editeur/etat.ts');
        const vus = new Map();
        const tour = (n) => {
          if (!vus.has(n.type)) vus.set(n.type, n.id);
          n.enfants.forEach(tour);
        };
        tour(lireEtat().document.schema);
        return [...vus.entries()];
      });
      for (const [type, id] of ids) {
        await etat('selectionner', { id, branche: false });
        await page.waitForTimeout(150);
        await relever(`propriétés ${type}`);
      }
      await etat('selectionner', null);
      // Menu du clic droit de chaque sorte de symbole, et bulle au survol du symbole.
      for (const [type, id] of ids) {
        const s = page.locator(`g.symbole-schema[data-noeud="${id}"]`).first();
        if (!(await s.count())) continue;
        await s.scrollIntoViewIfNeeded().catch(() => {});
        const b = await s.boundingBox();
        if (!b) continue;
        await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
        await page.waitForTimeout(700);
        await relever(`bulle du symbole ${type}`);
        await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2, { button: 'right' });
        await page.waitForTimeout(200);
        await relever(`menu du clic droit ${type}`);
        await page.keyboard.press('Escape');
        await page.keyboard.press('Escape');
      }
      // Le clic droit a choisi un symbole (ses propriétés prennent la place) : plus rien de choisi.
      await etat('selectionner', null);
      await page.waitForTimeout(150);
      // Bulles de la bibliothèque : chaque élément de chaque catégorie, survolé.
      const rail = '.palette:not(.palette-plan) .palette-rail button';
      for (let i = 0; i < (await page.locator(rail).count()); i++) {
        const c = page.locator(rail).nth(i);
        if (!(await c.isVisible())) continue;
        if ((await c.getAttribute('aria-pressed')) !== 'true') await c.evaluate((x) => x.click());
        await page.waitForTimeout(150);
        const elements = page.locator('.palette:not(.palette-plan) .palette-panneau button.palette-dessin:not(.palette-dossier)');
        for (let k = 0; k < Math.min(await elements.count(), 40); k++) {
          const e = elements.nth(k);
          if (!(await e.isVisible().catch(() => false))) continue;
          await e.hover({ timeout: 1000 }).catch(() => {});
          await page.waitForTimeout(450);
          await relever(`bulle de la bibliothèque, catégorie ${i + 1}`);
        }
      }
      await page.mouse.move(5, 5);
    }
    if (o === 'plan') {
      const ids = await page.evaluate(async () => {
        const { lireEtat } = await import('/src/editeur/etat.ts');
        const vus = new Map();
        for (const p of lireEtat().document.plan.pages) {
          for (const e of p.elements) if (!vus.has(e.type)) vus.set(e.type, e.id);
          for (const s of p.symboles) if (!vus.has('symbole')) vus.set('symbole', s.id);
        }
        return [...vus.entries()];
      });
      for (const [type, id] of ids) {
        await page.evaluate(async (id) => (await import('/src/plan/etat-plan.ts')).selectionnerPlan([id]), id);
        await page.waitForTimeout(150);
        await relever(`plan, propriétés ${type}`);
      }
      await page.evaluate(async () => (await import('/src/plan/etat-plan.ts')).selectionnerPlan([]));
    }
    if (options.vite) continue;
    // Chaque bouton de l'onglet, tour à tour : ce qu'il ouvre est relevé, puis refermé.
    const eviter = new Set(EVITER.map((x) => T(l, x)));
    const noms = await page.evaluate(() =>
      [...document.querySelectorAll('.editeur button')]
        .filter((b) => b.offsetParent && !b.closest('.palette-rail, .palette-panneau, .canevas'))
        .map((b) => (b.getAttribute('aria-label') || b.textContent || '').trim())
        .filter((x, i, t) => x && t.indexOf(x) === i),
    );
    for (const n of noms) {
      if (eviter.has(n)) continue;
      const b = page
        .locator('.editeur button')
        .filter({ has: page.locator(`xpath=self::*[@aria-label=${JSON.stringify(n)} or normalize-space(.)=${JSON.stringify(n)}]`) })
        .first();
      if (!(await b.isVisible().catch(() => false))) continue;
      clics++;
      await b.click({ timeout: 1500 }).catch(() => b.evaluate((x) => x.click()).catch(() => {}));
      await page.waitForTimeout(250);
      await relever(`${o} › ${n}`);
      await fermer();
      if (!(await page.evaluate(() => !!document.querySelector('nav.onglets-principaux')))) await charger();
      await etat('changerOnglet', o);
      await page.waitForTimeout(120);
    }
  }
  // Bandeau des messages avec les phrases les plus longues de la langue (pire cas).
  const longues = await page.evaluate(async (l) => {
    const d =
      l === 'fr' ? (await import('/outils/textes-commun.mjs').catch(() => null), null) : (await import(`/src/langues/${l}.json`)).default;
    return d
      ? Object.values(d)
          .sort((a, b) => b.length - a.length)
          .slice(0, 3)
      : [];
  }, l);
  for (const texte of longues) {
    await etat('afficherMessage', texte, 'erreur');
    await page.waitForTimeout(150);
    await relever('message le plus long');
    await etat('effacerMessage');
  }
  await etat('afficherConfiguration', true);
  await page.waitForTimeout(300);
  for (const p of await page.locator('.config-onglets button').all()) {
    await p.click().catch(() => {});
    await page.waitForTimeout(150);
    await relever(`configuration › ${(await p.textContent())?.trim()}`);
  }
  await etat('afficherConfiguration', false);
  await page.evaluate(() => (location.hash = '#/legende'));
  await page.waitForTimeout(800);
  await relever('légende');
  await page.evaluate(() => (location.hash = '#/'));
  await contexte.close();
}

for (const l of langues)
  for (const e of ecrans) {
    const debut = Date.now();
    await essayer(l, e);
    console.log(`${l} ${e} : fini en ${Math.round((Date.now() - debut) / 1000)} s`);
  }

// Écran replié du Fold : message plein écran, dans la langue.
for (const l of langues) {
  const c = await nav.newContext({ viewport: { width: 380, height: 860 }, hasTouch: true, isMobile: true });
  const p = await c.newPage();
  await p.addInitScript((l) => localStorage.setItem('unipos-plan.langue', l), l);
  await p.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  const r = await p.evaluate(() => {
    const d = document.querySelector('.depliez');
    const b = d?.getBoundingClientRect();
    return (
      d && {
        texte: d.textContent.trim(),
        plein: b.width >= innerWidth && b.height >= innerHeight,
        dessus: document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest('.depliez') === d,
      }
    );
  });
  console.log(`replié ${l} : ${r ? `${r.texte} ${r.plein && r.dessus ? '(plein écran)' : 'PAS plein écran'}` : 'AUCUN message'}`);
  await c.close();
}

await nav.close();
await serveur.close();
const genres = new Map();
for (const [cle, x] of bilan) {
  const g = cle.split(' | ')[0];
  genres.set(g, [...(genres.get(g) ?? []), [cle.slice(g.length + 3), x]]);
}
console.log(`\n${releves} relevés, ${clics} boutons cliqués, ${erreursPage.size} erreurs de page.`);
for (const e of erreursPage) console.log(`  erreur : ${e}`);
for (const [g, liste] of genres) {
  console.log(`\n== ${g} : ${liste.length}`);
  for (const [quoi, x] of liste.slice(0, options.tout ? 1e9 : 60))
    console.log(`  ${quoi}  [${[...x.ecrans].join(' ')}] ex. ${[...x.lieux].slice(0, 2).join(' ; ')}`);
}
