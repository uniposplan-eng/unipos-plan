// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Essai dans la vraie page de « Créer une domotique » (demande de l'utilisateur du 21/11/2026 : trois
// petites vidéos, une domotique avec la carte, le bus des boutons et les lampes, une sans fil, une
// avec une seule alimentation). Les questions, la pose sur le plan avec les repères prévus,
// plusieurs commandes pour une lampe (« Relier par l'adresse »), puis « Terminer la domotique » et
// l'ajout au schéma. Avec --video, une vidéo commentée (.webm) et le dossier (.unipos).
//
//   node outils/essai-domotique-creer.mjs --forme carte-bus|sans-fil|une|alimentation
//   node outils/essai-domotique-creer.mjs --forme sans-fil --telerupteur   (télérupteur devant les lampes)
//   node outils/essai-domotique-creer.mjs --forme une --video "C:\...\dossier"
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium, webkit } from 'playwright';

// Mis de côté le 30/11/2026 : « Créer une domotique » est caché (domotiqueDuPlan.visible dans
// src/plan/domotique-plan.ts). Remettre visible: true pour relancer cet essai.
if (!fs.readFileSync(new URL('../src/plan/domotique-plan.ts', import.meta.url), 'utf8').includes('domotiqueDuPlan = { visible: true }')) {
  console.log('Essai mis de côté : « Créer une domotique » est caché depuis le 30/11/2026.');
  process.exit(0);
}

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const iVideo = process.argv.indexOf('--video');
const sortie = iVideo > 0 ? process.argv[iVideo + 1] : null;
const lent = !!sortie;
const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1443, strictPort: false } });
await serveur.listen();
const navigateur = await (await import('./navigateur-essai.mjs')).lancerNavigateur(); // MOTEUR=webkit : moteur de Safari
const taille = lent ? { width: 1920, height: 1080 } : { width: 1440, height: 860 };
const brouillon = sortie ? fs.mkdtempSync(path.join(racine, 'outils', 'tmp-video-')) : null;
const contexte = await navigateur.newContext({ viewport: taille, ...(brouillon ? { recordVideo: { dir: brouillon, size: taille } } : {}) });
const page = await contexte.newPage();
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
const pause = (ms) => page.waitForTimeout(lent ? ms : Math.min(ms, 150));

/** Bandeau d'explication et pointeur visibles dans la vidéo. */
const preparerVideo = () =>
  page.evaluate(() => {
    const b = document.createElement('div');
    b.id = 'explication';
    b.style.cssText =
      'position:fixed;left:50%;bottom:36px;transform:translateX(-50%);z-index:99999;max-width:900px;padding:12px 20px;border-radius:12px;background:rgba(20,40,80,.92);color:#fff;font:600 21px/1.35 system-ui,sans-serif;text-align:center;pointer-events:none;box-shadow:0 4px 18px rgba(0,0,0,.35)';
    document.body.appendChild(b);
    const c = document.createElement('div');
    c.style.cssText =
      'position:fixed;z-index:100000;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;background:rgba(255,200,0,.55);border:2px solid #c80;pointer-events:none;left:-50px;top:-50px';
    document.body.appendChild(c);
    addEventListener(
      'mousemove',
      (e) => {
        c.style.left = e.clientX + 'px';
        c.style.top = e.clientY + 'px';
      },
      true,
    );
  });
const expliquer = async (texte, ms = 2600) => {
  console.log('  » ' + texte);
  if (!lent) return;
  await page.evaluate((x) => {
    const b = document.getElementById('explication');
    if (b) {
      b.textContent = x;
      b.style.display = x ? 'block' : 'none';
    }
  }, texte);
  await pause(ms);
};
/** Va jusqu'au point (doucement dans la vidéo), puis clique. */
const cliquerEn = async (x, y, modifs = []) => {
  await page.mouse.move(x, y, { steps: lent ? 14 : 1 });
  for (const m of modifs) await page.keyboard.down(m);
  await page.mouse.click(x, y);
  for (const m of modifs) await page.keyboard.up(m);
  await pause(450);
};
const cliquer = async (locator) => {
  await locator.scrollIntoViewIfNeeded({ timeout: 5000 });
  const b = await locator.boundingBox({ timeout: 5000 });
  if (!b) throw new Error('bouton introuvable');
  await cliquerEn(b.x + b.width / 2, b.y + b.height / 2);
};
/** Point du plan (en mm) vers l'écran. */
const ecran = (p) =>
  page.evaluate(([x, y]) => {
    const svg = document.querySelector('[data-testid="canevas-plan"] > svg');
    const g = svg.querySelector(':scope > g[transform]');
    const m = /translate\(([-\d.e]+) ([-\d.e]+)\) scale\(([-\d.e]+)\)/.exec(g.getAttribute('transform'));
    const r = svg.getBoundingClientRect();
    return [r.left + Number(m[1]) + x * Number(m[3]), r.top + Number(m[2]) + y * Number(m[3])];
  }, p);
/** Milieu de chaque symbole dessiné sur le plan (mm), dans l'ordre de pose. */
const milieux = () =>
  page.evaluate(async () => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const { numeroter } = await import('/src/modele/numerotation.ts');
    const { placables, etatPlacements, dessinerPoses } = await import('/src/plan/symboles-plan.ts');
    const d = lireEtat().document;
    const index = new Map(placables(d.schema, d.plan.libres, numeroter(d.schema)).map((p) => [p.noeud.id, p]));
    const page0 = d.plan.pages[0];
    const dessins = dessinerPoses(page0, index, etatPlacements(d.plan, index).valides);
    return page0.symboles.map((s) => {
      const c = dessins.find((x) => x.place.id === s.id).coins;
      return [c.reduce((a, q) => a + q.x, 0) / c.length, c.reduce((a, q) => a + q.y, 0) / c.length];
    });
  });

// Les symboles posés : [pièce, quoi, x, y] en mm sur le plan de la maison (10 m × 8 m).
const BP = [
  ['Hall', 2200, 4300],
  ['Hall', 3700, 7600],
  ['Cuisine', 3600, 3700],
  ['Séjour', 4300, 4800],
  ['Séjour', 9600, 7600],
  ['WC', 1300, 6400],
];
const LAMPES = [
  ['Hall', 2800, 6000],
  ['Cuisine', 1300, 1600],
  ['Cuisine', 2900, 1600],
  ['Séjour', 7000, 2600],
  ['WC', 700, 7000],
];
// Ce que commande chaque bouton (indices dans LAMPES), dans l'ordre de BP.
// Ordre des liaisons, différent de l'ordre de pose (sa remarque du 23/11/2026 : le 3e bouton relié
// en premier doit devenir la ligne 1).
const ORDRE = [5, 2, 0, 1, 3, 4];
const COMMANDE = [
  ['Hall : le 1er bouton commande la lampe du hall', [0]],
  ['Hall : le 2e bouton commande la même lampe (comme un va-et-vient)', [0]],
  ['Cuisine : un bouton pour les deux lampes', [1, 2]],
  ['Séjour : le 1er bouton commande la lampe du séjour', [3]],
  ['Séjour : le 2e bouton commande la même lampe', [3]],
  ['WC : un bouton, une lampe', [4]],
];

const iForme = process.argv.indexOf('--forme');
const forme = iForme > 0 ? process.argv[iForme + 1] : 'carte-bus';
const FORMES = {
  'carte-bus': {
    nom: 'Essai nouvelle domotique 1 - carte, bus et lampes',
    reponses: ['qui a sa propre alimentation', '2 : un pour le module de sorties, un pour les lampes', 'Oui : un télérupteur'],
    commande: /^Bouton-poussoir$/,
    modules: 3,
    intro:
      'Domotique 1 : une carte alimentée à part, les lampes sur leur disjoncteur, les boutons sur un bus qui a son propre disjoncteur.',
  },
  'sans-fil': {
    nom: 'Essai nouvelle domotique 2 - sans fil',
    reponses: ['Sans fil', '3 : un pour le module, deux pour les lampes', 'Non : un relais'],
    commande: /^Commande sans fil$/,
    modules: 3,
    intro:
      'Domotique 2 : des commandes sans fil, une carte alimentée à part et deux disjoncteurs pour les lampes ; sur chaque ligne de sortie, la commande, un relais et sa lampe.',
  },
  une: {
    nom: 'Essai nouvelle domotique 3 - une seule alimentation',
    reponses: ['qui part directement du module', '1 : le module et les lampes sur le même', 'Non : un relais'],
    commande: /^Bouton-poussoir$/,
    modules: 1,
    intro:
      'Domotique 3 : une seule alimentation pour toute la domotique ; sur chaque ligne du module, le bouton-poussoir, un relais et sa lampe.',
  },
  // Son essai du 26/11/2026 : bus à part, un seul disjoncteur pour le module et les lampes, télérupteur.
  'bus-un': {
    nom: 'Essai nouvelle domotique 5 - bus et un disjoncteur',
    reponses: ['qui a sa propre alimentation', '1 : le module de sorties et les lampes', 'Oui : un télérupteur'],
    commande: /^Bouton-poussoir$/,
    modules: 2,
    bus: true,
    intro: 'Domotique 5 : bus TGGF à part, le module et les lampes sur un disjoncteur, un télérupteur par lampe.',
  },
  // Module « Alimentation » seul, bouton → télérupteur → lampe (sa demande du 24/11/2026) : une
  // seule question, les autres n'ont pas lieu d'être.
  alimentation: {
    nom: 'Essai nouvelle domotique 4 - alimentation seule',
    reponses: ['Sans carte de sorties'],
    telerupteur: true,
    commande: /^Bouton-poussoir$/,
    modules: 1,
    intro: 'Domotique 4 : le module Alimentation seul ; sur chaque ligne, le bouton-poussoir, un télérupteur et sa lampe.',
  },
};
const F = FORMES[forme];
if (!F) throw new Error('forme inconnue : ' + forme);
// --telerupteur : la même forme, avec un télérupteur devant les lampes.
if (process.argv.includes('--telerupteur')) F.reponses = [...F.reponses.slice(0, 2), 'Oui : un télérupteur'];
const avecTelerupteur = F.telerupteur ?? F.reponses[2].startsWith('Oui');
// Dernière question (3/12/2026) : sur quel différentiel. 30 mA, comme avant, pour garder les mêmes lettres.
F.reponses = [...F.reponses, 'Sur un différentiel 30 mA'];

/** Où sont les commandes et les lampes dans le schéma, et ce qui reste à raccorder. */
const lettresDomo = () =>
  page.evaluate(async () => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const { numeroter } = await import('/src/modele/numerotation.ts');
    const { circuitsDomotiqueSchema } = await import('/src/plan/domotique-plan.ts');
    const schema = lireEtat().document.schema;
    const r = numeroter(schema);
    return circuitsDomotiqueSchema(schema).map((id) => r.get(id)?.circuit ?? '');
  });
const etatDomo = () =>
  page.evaluate(async () => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const { lireEtatPlan } = await import('/src/plan/etat-plan.ts');
    const { parcourir, trouver } = await import('/src/modele/arbre.ts');
    const d = lireEtat().document;
    const parents = {};
    let modules = 0;
    parcourir(d.schema, (x) => {
      if (x.type === 'module') modules++;
      if (['bouton-poussoir', 'unite-commande', 'point-lumineux'].includes(x.type)) {
        const a = trouver(d.schema, x.id).ancetres;
        const p = a[a.length - 1];
        const gp = a[a.length - 2];
        const cle = x.type === 'point-lumineux' ? 'lampes' : 'commandes';
        parents[cle] = [
          ...(parents[cle] ?? []),
          `${p.type}${p.type === 'cable' ? ':' + p.proprietes.typeCable + '<' + gp.type : ''}@${x.proprietes.adresse ?? ''}`,
        ];
      }
    });
    return { libres: d.plan.libres.length, selection: lireEtatPlan().selection.length, modules, preparation: !!d.plan.domotique, parents };
  });
/** Repères écrits sur le plan (avec les repères prévus de la domotique en préparation). */
const reperesDomo = () =>
  page.evaluate(async () => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const { numeroter } = await import('/src/modele/numerotation.ts');
    const { placables, repereTexte } = await import('/src/plan/symboles-plan.ts');
    const { reperesPrevus } = await import('/src/plan/domotique-plan.ts');
    const d = lireEtat().document;
    const page0 = d.plan.pages[0];
    const liste = placables(d.schema, d.plan.libres, numeroter(d.schema), reperesPrevus(d));
    return page0.symboles.map((s) => {
      const p = liste.find((x) => x.noeud.id === s.noeudId);
      return `${p.noeud.type === 'point-lumineux' ? 'L' : 'C'}:${repereTexte(p, page0)}`;
    });
  });

try {
  await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  await page.waitForSelector('nav.onglets-principaux');
  await page.evaluate(async (nom) => {
    const { nouveauDocument } = await import('/src/modele/document.ts');
    const { ouvrirDocument } = await import('/src/editeur/etat.ts');
    const { lireTexte } = await import('/src/modele/fichier.ts');
    const maison = lireTexte(await (await fetch('/src/guides/exemples/domotique-plan.unipos')).text()).document;
    const d = nouveauDocument({ differentiels30: 1 });
    const p0 = maison.plan.pages[0];
    const pages = [{ ...d.plan.pages[0], elements: p0.elements, echelle: p0.echelle, symboles: [] }];
    ouvrirDocument(
      {
        ...d,
        infos: { ...d.infos, client: { ...d.infos.client, nom: `${nom} (client inventé)` } },
        plan: { ...d.plan, pages, libres: [] },
      },
      null,
    );
  }, F.nom);
  if (lent) {
    await preparerVideo();
    await page
      .getByRole('tab', { name: /Schéma unifilaire/ })
      .click({ timeout: 5000 })
      .catch(() => page.keyboard.press('Control+2'));
    await expliquer(F.intro, 5000);
    await expliquer('Le schéma de départ : le coffret et ses différentiels, aucune domotique.', 3500);
  }
  await page.keyboard.press('Control+3');
  await page.waitForSelector('[data-testid="canevas-plan"]');
  await cliquer(page.getByRole('button', { name: 'Côte à côte' }));
  await page.waitForSelector('.schema-a-cote svg.canevas-svg');
  await cliquer(page.getByRole('button', { name: 'Tout voir' }).first());
  await expliquer('Le plan de la maison, sans aucun symbole. On commence par « Créer une domotique ».', 3800);

  // 1. Les questions, puis la domotique en préparation sur le plan : rien dans le schéma, pas de lettre
  // (sa demande du 26/11/2026 ; « J'ai fini ma domotique » à la fin).
  await cliquer(page.getByRole('button', { name: /Créer une domotique/ }).first());
  const fenetre = page.getByRole('dialog', { name: 'Créer une domotique' });
  await fenetre.waitFor({ timeout: 5000 });
  for (const [i, reponse] of F.reponses.entries()) {
    const question = (await fenetre.locator('legend').textContent()) ?? '';
    await expliquer(`${i + 1}. ${question.split(' : ').slice(1).join(' : ')}`, 2400);
    const avantSvg = await fenetre.locator('.apercu-domotique-dessin').innerHTML();
    verifier(`question ${i + 1} : le vrai petit schéma unifilaire est à côté des réponses`, avantSvg.includes('<svg'));
    // Survoler chaque réponse : la fenêtre ne doit ni grandir ni bouger (elle tremblait le 22/11/2026).
    const tailles = new Set();
    for (const b of await fenetre.locator('button.choix-domotique').all()) {
      await b.hover();
      await pause(250);
      const r = await fenetre.boundingBox();
      tailles.add(`${Math.round(r.x)},${Math.round(r.y)},${Math.round(r.width)},${Math.round(r.height)}`);
    }
    verifier(`question ${i + 1} : la fenêtre ne bouge pas au survol des réponses`, tailles.size === 1, [...tailles].join(' | '));
    await cliquer(fenetre.locator('button.choix-domotique', { hasText: reponse }));
    await expliquer('Le schéma à droite change selon la réponse : c’est le vrai dessin du programme.', 3200);
    await cliquer(fenetre.getByRole('button', { name: i === F.reponses.length - 1 ? 'Commencer sur le plan' : 'Suivant' }));
  }
  await pause(500);
  let e = await etatDomo();
  verifier('commencée : en préparation sur le plan, rien dans le schéma', e.preparation && e.modules === 0, JSON.stringify(e));
  const message0 =
    (await page
      .locator('.message')
      .textContent()
      .catch(() => '')) ?? '';
  verifier('le message dit de poser, relier, puis « J’ai fini ma domotique »', /J’ai fini ma domotique/.test(message0), message0);
  await cliquer(page.getByRole('button', { name: 'Fermer le message' }));
  await expliquer(
    'Rien n’est encore dans le schéma unifilaire. On pose les lampes, puis les boutons : ils attendent sur le plan avec « ? ».',
    4000,
  );

  /** « J'ai fini ma domotique » : sous quel différentiel, quelles lettres, puis « Mettre dans le schéma ». */
  async function finir() {
    // Sa façon du 2/12/2026 : « J'ai fini » ne pose plus de question ; « Inclure ma domotique » de
    // l'onglet Schéma ouvre la petite fenêtre flottante (« ? » aux lettres et aux ampérages).
    if (forme === 'une') {
      // Sa remarque du 2/12/2026 : venu au schéma sans « J'ai fini », il ne trouvait pas le bouton ;
      // et « Abandonner » lui faisait perdre ses points. Le bouton est là, « Modifier sur le plan » ne perd rien.
      const etat = () =>
        page.evaluate(async () => {
          const { lireEtat } = await import('/src/editeur/etat.ts');
          const d = lireEtat().document;
          return { finie: d.plan.domotique?.finie === true, prevue: !!d.plan.domotique, libres: d.plan.libres.length };
        });
      const avant = await etat();
      await page.keyboard.press('Control+2');
      await pause(500);
      verifier('onglet Schéma ouvert', (await page.locator('.onglet-schema:not(.onglet-plan)').count()) === 1);
      await cliquer(page.getByRole('button', { name: 'Inclure ma domotique' }).first());
      const f0 = page.locator('aside.inclure-domotique');
      await f0.waitFor({ timeout: 5000 });
      verifier('onglet Schéma sans « J’ai fini » : « Inclure ma domotique » est là et ouvre la petite fenêtre', (await etat()).finie);
      // « Abandonner… » demande d'abord ; « Garder la domotique » (Annuler) ne change rien.
      page.once('dialog', (d) => d.dismiss());
      await cliquer(f0.getByRole('button', { name: 'Abandonner…' }));
      await pause(400);
      verifier('« Abandonner… » demande d’abord ; refusé, la domotique reste', (await etat()).prevue && (await f0.count()) === 1);
      await cliquer(f0.getByRole('button', { name: 'Modifier sur le plan' }));
      await pause(500);
      const apres = await etat();
      verifier(
        '« Modifier sur le plan » : retour au plan, domotique en préparation, aucun point perdu',
        (await page.locator('.onglet-plan').count()) === 1 && apres.prevue && !apres.finie && apres.libres === avant.libres,
        JSON.stringify({ avant, apres }),
      );
      if (await page.getByRole('button', { name: 'Fermer le message' }).count())
        await cliquer(page.getByRole('button', { name: 'Fermer le message' }).first());
    }
    await cliquer(page.getByRole('button', { name: /J’ai fini ma domotique/ }).first());
    await pause(400);
    const finie = await page.evaluate(async () => {
      const { lireEtat } = await import('/src/editeur/etat.ts');
      return lireEtat().document.plan.domotique?.finie === true;
    });
    verifier(
      '« J’ai fini ma domotique » : aucune question, la domotique attend (finie)',
      finie && (await page.getByRole('dialog', { name: 'Créer une domotique' }).count()) === 0,
    );
    await expliquer('« J’ai fini ma domotique », puis « Inclure ma domotique » : on va au schéma unifilaire.', 3600);
    await cliquer(page.getByRole('button', { name: 'Inclure ma domotique' }).first());
    const fenetre = page.locator('aside.inclure-domotique');
    await fenetre.waitFor({ timeout: 5000 });
    verifier(
      'onglet Schéma : la petite fenêtre « Inclure ma domotique », « ? » aux lettres et aux ampérages',
      (await page.locator('.onglet-schema').count()) === 1 &&
        (await fenetre.locator('.apercu-domotique-dessin').innerHTML()).includes('?A'),
    );
    const choixDiff = (await fenetre.locator('select option').first().textContent()) ?? '';
    verifier(
      'étape 3 : le vrai schéma qui sera créé, et « Je ne sais pas : sous … le dernier 30 mA »',
      (await fenetre.locator('.apercu-domotique-dessin').innerHTML()).includes('<svg') && /Je ne sais pas/.test(choixDiff),
      choixDiff,
    );
    await expliquer('Dernière étape : sous quel différentiel. Puis « Créer dans le schéma ».', 3600);
    // Les lettres des circuits se changent (installation existante, 23/11/2026).
    const champsLettres = fenetre.locator('.lettres-domotique input');
    verifier('étape 3 : une case de lettre par circuit créé', (await champsLettres.count()) > 0, String(await champsLettres.count()));
    if (forme === 'une') {
      await champsLettres.first().fill('G');
      await champsLettres.first().press('Enter');
      await pause(400);
      const apercu = await fenetre.locator('.apercu-domotique-dessin').innerHTML();
      verifier(
        'étape 3 : la lettre tapée (G) gardée, le dessin garde « ? »',
        (await champsLettres.first().inputValue()) === 'G' && />?</.test(apercu),
      );
    }
    if (forme === 'carte-bus') {
      // Deux fois la même lettre : l'avertissement ; une case vidée reprend la lettre du programme.
      const proposee = await champsLettres.nth(1).inputValue();
      for (const i of [0, 1]) {
        await champsLettres.nth(i).fill('Q');
        await champsLettres.nth(i).press('Enter');
      }
      await pause(400);
      const averti = await fenetre
        .locator('.lettres-domotique .avertissement')
        .textContent()
        .catch(() => '');
      verifier('étape 3 : deux fois Q, l’avertissement « même lettre »', /même lettre : Q/.test(averti ?? ''), averti ?? '');
      for (const i of [0, 1]) {
        await champsLettres.nth(i).fill('');
        await champsLettres.nth(i).press('Enter');
      }
      await pause(400);
      verifier(
        'étape 3 : cases vidées, lettres du programme et plus d’avertissement',
        (await champsLettres.nth(1).inputValue()) === proposee &&
          (await fenetre.locator('.lettres-domotique .avertissement').count()) === 0,
        `${await champsLettres.nth(1).inputValue()} / ${proposee}`,
      );
    }
    if (forme === 'sans-fil' || forme === 'alimentation') {
      // Glissée sur le dernier différentiel 30 mA du schéma.
      const diff = await page.evaluate(async () => {
        const { lireEtat } = await import('/src/editeur/etat.ts');
        const { parentNouveauCircuit } = await import('/src/plan/raccorder.ts');
        return parentNouveauCircuit(lireEtat().document.schema);
      });
      const de = await fenetre.locator('.inclure-domotique-dessin').boundingBox();
      const vers = await page.locator(`.onglet-schema [data-noeud="${diff}"]`).first().boundingBox();
      await page.mouse.move(de.x + de.width / 2, de.y + de.height / 2);
      await page.mouse.down();
      await page.mouse.move(vers.x + vers.width / 2, vers.y + vers.height / 2, { steps: 12 });
      await page.mouse.up();
      await pause(800);
      const sous = await page.evaluate(async (d) => {
        const { lireEtat } = await import('/src/editeur/etat.ts');
        const { trouver } = await import('/src/modele/arbre.ts');
        const doc = lireEtat().document;
        const r = [];
        const voir = (n) => (n.type === 'module' ? r.push(n.id) : n.enfants.forEach(voir));
        voir(doc.schema);
        return !doc.plan.domotique && r.length > 0 && r.every((id) => trouver(doc.schema, id)?.ancetres.some((a) => a.id === d));
      }, diff);
      verifier('domotique glissée sur le différentiel : elle est dessous', sous);
    } else await cliquer(fenetre.getByRole('button', { name: 'Incorporer', exact: true }));
    await pause(800);
    await page.keyboard.press('Control+3');
    await page.waitForSelector('[data-testid="canevas-plan"]');
    if (forme === 'une') {
      const l = await lettresDomo();
      verifier('mise dans le schéma avec la lettre choisie (G)', l.includes('G'), l.join(' '));
    }
    const e = await etatDomo();
    verifier(
      `mise dans le schéma : ${F.modules} module(s), plus en préparation`,
      e.modules === F.modules && !e.preparation,
      JSON.stringify(e),
    );
    if (forme === 'sans-fil') {
      const sorties = await page.evaluate(async () => {
        const { lireEtat } = await import('/src/editeur/etat.ts');
        const { parcourir } = await import('/src/modele/arbre.ts');
        const r = [];
        parcourir(lireEtat().document.schema, (x) => x.type === 'module' && r.push(String(x.proprietes.commande ?? '')));
        return r;
      });
      verifier(
        'deux disjoncteurs de lampes : « Sorties 1 à 6 » et « Sorties 7 à 12 »',
        sorties.includes('Sorties 1 à 6') && sorties.includes('Sorties 7 à 12'),
        sorties.join(' | '),
      );
    }
    const message =
      (await page
        .locator('.message')
        .textContent()
        .catch(() => '')) ?? '';
    verifier('le message dit que la domotique est mise dans le schéma', /Domotique mise dans le schéma unifilaire/.test(message), message);
    await cliquer(page.getByRole('button', { name: 'Fermer le message' }));
  }

  // 2. Les lampes : elles entrent tout de suite dans le schéma, sur le disjoncteur choisi dans la bande.
  const rail = page.getByRole('button', { name: /^À raccorder/ });
  const bande = page.locator('.bande-liaison');
  // En préparation, la domotique n'est pas dans le schéma d'à côté : la petite fenêtre la montre.
  verifier(
    'en préparation : la petite fenêtre « Schéma de la domotique » est là',
    (await page.locator('.schema-flottant-domotique').count()) === 1,
  );
  if ((await rail.getAttribute('aria-pressed')) !== 'true') await cliquer(rail);
  while (await page.locator('.tiroir-raccorder-titre[aria-expanded="false"]').count())
    await page.locator('.tiroir-raccorder-titre[aria-expanded="false"]').first().click(); // tiroirs (2/12/2026)
  await cliquer(page.getByRole('button', { name: /^Point lumineux$/ }).first());
  verifier(
    'en tenant une lampe, la bande dit où elle va, sans lettre',
    /les lampes posées vont/.test((await bande.textContent().catch(() => '')) ?? '') &&
      !/vont sur le disjoncteur/.test((await bande.textContent().catch(() => '')) ?? ''),
  );
  for (const [i, [, x, y]] of LAMPES.entries()) {
    // Sans fil, deux disjoncteurs de lampes : le séjour et le WC sur le second (C).
    if (forme === 'sans-fil' && i === 3) {
      await expliquer('Les lampes du séjour et du WC vont sur le second disjoncteur : on touche « Lampes 2 » dans la bande.', 3800);
      await cliquer(bande.getByRole('button', { name: 'Lampes 2', exact: true }));
    }
    const [ex, ey] = await ecran([x, y]);
    await cliquerEn(ex, ey);
  }
  verifier(
    'le tiroir « Éclairage » s’est refermé dès la première lampe posée (3/12/2026)',
    !(await page.evaluate(() => JSON.parse(localStorage.getItem('unipos-plan.tiroirs-raccorder') ?? '[]'))).includes('Éclairage'),
  );
  await page.keyboard.press('Escape');
  e = await etatDomo();
  // Sa règle du 26/11/2026 : posées, elles attendent sur le plan (« ? ») ; elles entrent dans le schéma à la liaison.
  verifier('les 5 lampes posées attendent sur le plan, pas encore dans le schéma', e.libres === 5 && !e.parents.lampes, JSON.stringify(e));

  // 3. Les boutons : un seul choix dans la palette, posés autant de fois qu'il faut.
  await expliquer(
    forme === 'sans-fil'
      ? 'Puis les commandes sans fil : on la choisit une fois et on la pose autant de fois qu’il faut.'
      : 'Puis les boutons-poussoirs : on le choisit une fois et on le pose autant de fois qu’il faut.',
    4200,
  );
  if ((await rail.getAttribute('aria-pressed')) !== 'true') await cliquer(rail);
  while (await page.locator('.tiroir-raccorder-titre[aria-expanded="false"]').count())
    await page.locator('.tiroir-raccorder-titre[aria-expanded="false"]').first().click(); // tiroirs (2/12/2026)
  await cliquer(page.getByRole('button', { name: F.commande }).first());
  for (const [k, [, x, y]] of BP.entries()) {
    const [ex, ey] = await ecran([x, y]);
    await cliquerEn(ex, ey);
    await pause(300);
    if (k === 0) verifier('bouton posé : rien n’interrompt la pose', !(await bande.isVisible()));
  }
  e = await etatDomo();
  verifier(
    'les 6 commandes posées d’un seul choix, sur le plan avec « ? », pas encore dans le schéma',
    e.libres === 11 && !e.parents.commandes && (await reperesDomo()).every((x) => x.endsWith(':?')),
    JSON.stringify(e),
  );
  await page.keyboard.press('Escape');

  // 4. Ce que commande chaque bouton.
  await expliquer('Ensuite, on choisit chaque bouton posé et on touche ce qu’il commande.', 3600);
  // En préparation : le dessin de la petite fenêtre ; à la fin, le schéma d'à côté.
  const flottant = page.locator('.schema-flottant-domotique .apercu-domotique-dessin');
  const aCote = page.locator('.schema-a-cote svg.canevas-svg');
  let dessinAvant = '';
  // Une lampe choisie d'abord : la bande propose de choisir ses boutons (3/12/2026).
  {
    const [lx, ly] = await ecran((await milieux())[0]);
    await cliquerEn(lx, ly);
    const dit = (await bande.textContent().catch(() => '')) ?? '';
    verifier('lampe choisie : « Choisir les boutons qui le commandent »', dit.includes('Choisir les boutons qui le commandent'), dit);
    await page.keyboard.press('Escape');
    // Son geste du 3/12/2026 : un clic sur le bouton, puis un clic sur la lampe, sans « Plusieurs ».
    const m = await milieux();
    const [bx, by] = await ecran(m[LAMPES.length + 5]);
    await cliquerEn(bx, by);
    const [wx, wy] = await ecran(m[4]);
    await cliquerEn(wx, wy);
    const relierAvant = bande.getByRole('button', { name: 'Relier au bouton choisi juste avant' });
    verifier(
      'bouton puis lampe d’un simple clic : « Relier au bouton choisi juste avant »',
      await relierAvant.isVisible().catch(() => false),
    );
    await cliquer(relierAvant);
    const relie = await page.evaluate(async () => {
      const { lireEtat } = await import('/src/editeur/etat.ts');
      const { indexPage, commencerLiaison, toucherPendantLiaison, finirLiaison } = await import('/src/plan/etat-plan.ts');
      const { commandesDe } = await import('/src/editeur/commande-domotique.ts');
      const d = lireEtat().document;
      const s = d.plan.pages[indexPage(d.plan)].symboles;
      const [b, l] = [s[s.length - 1].noeudId, s[4].noeudId];
      const ok = commandesDe(d, b).includes(l);
      // Remis comme avant : la suite de l'essai relie elle-même ce bouton.
      commencerLiaison(b);
      toucherPendantLiaison(s[4].id);
      finirLiaison();
      return ok && !commandesDe(lireEtat().document, b).length;
    });
    verifier('un clic sur « Relier au bouton choisi juste avant » : le bouton commande la lampe', relie);
    await page.keyboard.press('Escape');
  }
  for (const [j, k] of ORDRE.entries()) {
    const [texte, lampes] = COMMANDE[k];
    const m = await milieux();
    const [bx, by] = await ecran(m[LAMPES.length + k]); // les lampes sont posées en premier
    await cliquerEn(bx, by);
    await bande.waitFor({ timeout: 5000 }).catch(() => {});
    const choisir = bande.getByRole('button', { name: 'Choisir ce qu’il commande' });
    verifier(`bouton ${k + 1} choisi : « Choisir ce qu’il commande » apparaît`, await choisir.isVisible().catch(() => false));
    await cliquer(choisir);
    await expliquer(texte, 2400);
    for (const i of lampes) {
      const [lx, ly] = await ecran(m[i]);
      await cliquerEn(lx, ly);
    }
    const dit = (await bande.textContent()) ?? '';
    verifier(`bouton ${k + 1} : il commande ${lampes.length} point(s)`, dit.includes(`commande ${lampes.length} point`), dit);
    const ici = await etatDomo();
    const reps = await reperesDomo();
    verifier(
      `bouton ${k + 1} relié : toujours rien dans le schéma, numéro sans lettre sur le plan`,
      !ici.parents.commandes && reps.some((x) => /^C:\d+$/.test(x)) && !reps.some((x) => /:[A-Z]/.test(x)),
      reps.join(' '),
    );
    if (j === 0) dessinAvant = (await flottant.innerHTML().catch(() => '')) ?? '';
    await cliquer(bande.getByRole('button', { name: 'Terminé' }));
    await page.keyboard.press('Escape');
  }
  const dessinApres = (await flottant.innerHTML().catch(() => '')) ?? '';
  verifier(
    'la petite fenêtre dessine les liaisons, avec « ? » à la place des lettres',
    dessinApres !== dessinAvant && />\?<\/t/.test(dessinApres) && !/>[A-Z]<\/t/.test(dessinApres),
  );
  // Côte à côte en préparation : la petite fenêtre est sur le schéma d'à côté, pas sur le plan, et ne
  // cache pas les boutons du haut du schéma d'à côté.
  const boites = await page.evaluate(() => {
    const b = (s) => document.querySelector(s)?.getBoundingClientRect();
    const f = b('.schema-flottant-domotique');
    const c = b('.schema-a-cote');
    const e = b('.schema-a-cote .entete-a-cote');
    return f && c && e
      ? {
          dedans: f.left >= c.left - 1 && f.right <= c.right + 1 && f.top >= c.top - 1 && f.bottom <= c.bottom + 1,
          sousEntete: f.top >= e.bottom,
        }
      : null;
  });
  verifier(
    'la petite fenêtre est sur le schéma d’à côté, sous ses boutons',
    !!boites?.dedans && !!boites?.sousEntete,
    JSON.stringify(boites),
  );
  // Pendant la préparation : une paire déliée au toucher, puis choisie ensemble (« Plusieurs »).
  const paire = await page.evaluate(async () => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const { indexPage, selectionnerPlan, commencerLiaison, toucherPendantLiaison, finirLiaison } = await import('/src/plan/etat-plan.ts');
    const d = lireEtat().document;
    const commande = (y) => ['bouton-poussoir', 'unite-commande'].includes(y.type);
    const libres = d.plan.libres;
    const b = libres.find(
      (x) => commande(x) && x.proprietes.adresse && libres.filter((y) => y.proprietes.adresse === x.proprietes.adresse).length === 2,
    );
    if (!b) return null;
    const l = libres.find((y) => y.type === 'point-lumineux' && y.proprietes.adresse === b.proprietes.adresse);
    const symboles = d.plan.pages[indexPage(d.plan)].symboles;
    const place = (id) => symboles.find((s) => s.noeudId === id).id;
    commencerLiaison(b.id);
    toucherPendantLiaison(place(l.id));
    finirLiaison();
    const apres = lireEtat().document.plan.libres;
    const adr = (id) => String(apres.find((x) => x.id === id).proprietes.adresse ?? '');
    const delie = !adr(b.id) || adr(b.id) !== adr(l.id);
    selectionnerPlan([place(b.id), place(l.id)]);
    return { bouton: b.id, lampe: l.id, delie };
  });
  verifier('préparation : bouton et lampe déliés au toucher', !!paire?.delie, JSON.stringify(paire));
  // Sa remarque du 30/11/2026 : ni « Relier par l'adresse » ni « Attribuer à » / « Ajouter à » (ils
  // portaient à confusion). Sa demande du 3/12/2026 : bouton et lampe choisis ensemble, un seul
  // « Relier ensemble » dans la bande du plan.
  await pause(400);
  const autres = await page.evaluate(() => ({
    relier: [...document.querySelectorAll('button')]
      .filter((b) => /^Relier/.test(b.textContent?.trim() ?? ''))
      .map((b) => b.textContent.trim()),
    ajouter: document.querySelectorAll('.schema-a-cote .ajouter-a button[aria-label^="Ajouter à"]').length,
    attribuer: [...document.querySelectorAll('button, h3, summary')].filter((b) => /Attribuer à/.test(b.textContent ?? '')).length,
  }));
  verifier(
    'préparation, bouton et lampe choisis ensemble : seulement « Relier ensemble », ni « Ajouter à », ni « Attribuer à »',
    autres.relier.join() === 'Relier ensemble' && autres.ajouter === 0 && autres.attribuer === 0,
    JSON.stringify(autres),
  );
  const svgAvantRelier = (await flottant.innerHTML().catch(() => '')) ?? '';
  await cliquer(bande.getByRole('button', { name: 'Relier ensemble' }));
  const ditRelie = (await bande.textContent().catch(() => '')) ?? '';
  verifier('« Relier ensemble » : la bande dit qu’ils sont reliés', ditRelie.includes('déjà reliés'), ditRelie);
  await page.keyboard.press('Escape');
  const apresRelier = await page.evaluate(async (ids) => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const d = lireEtat().document;
    return {
      libre: !!d.plan.libres.find((x) => x.id === ids.lampe)?.proprietes.adresse,
      dansSchema: JSON.stringify(d.schema).includes(ids.lampe),
    };
  }, paire);
  await pause(400);
  const repsRelier = await reperesDomo();
  const svgApresRelier = (await flottant.innerHTML().catch(() => '')) ?? '';
  verifier(
    'préparation, relié de nouveau par « Relier ensemble » : toujours hors du schéma, numéros sans lettre, la petite fenêtre redessinée',
    apresRelier.libre && !apresRelier.dansSchema && !repsRelier.some((x) => /:[A-Z]/.test(x)) && svgApresRelier !== svgAvantRelier,
    JSON.stringify(apresRelier) + ' ' + repsRelier.join(' '),
  );
  if (avecTelerupteur) {
    const tr = await page.evaluate(async () => {
      const { lireEtat } = await import('/src/editeur/etat.ts');
      const { construireDomotique } = await import('/src/plan/domotique-plan.ts');
      const { parcourir } = await import('/src/modele/arbre.ts');
      let n = 0;
      parcourir(
        construireDomotique(lireEtat().document).doc.schema,
        (x) => x.type === 'relais' && x.proprietes.type === 'telerupteur' && n++,
      );
      return n;
    });
    verifier('la petite fenêtre dessine les télérupteurs', tr > 0 && (svgApresRelier.match(/<g/g)?.length ?? 0) > 0, String(tr));
  }
  await page.keyboard.press('Escape');
  await expliquer('Fini sur le plan : « J’ai fini ma domotique », puis « Inclure ma domotique » dans l’onglet Schéma.', 4200);
  await finir();
  e = await etatDomo();
  const ok =
    e.libres === 0 &&
    !e.preparation &&
    e.modules === F.modules &&
    e.parents.lampes?.length === 5 &&
    e.parents.lampes.every((x) => /^relais@X\d$/.test(x)) &&
    e.parents.commandes?.length === 6 &&
    (forme === 'carte-bus' || F.bus
      ? e.parents.commandes.every((x) => /^cable:TGGF[^<]*<module@X\d$/.test(x))
      : forme === 'sans-fil'
        ? e.parents.commandes.every((x) => /^(module|unite-commande)@X\d$/.test(x))
        : e.parents.commandes.every((x) => /^(module|bouton-poussoir)@X\d$/.test(x)));
  verifier(`dans le schéma : ${F.modules} module(s), commandes et lampes à leur place, adresses données`, ok, JSON.stringify(e));
  // Les numéros suivent l'ordre des liaisons : dans chaque circuit, adresse X1 avant X2…
  const ordre = await page.evaluate(async () => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const { numeroter } = await import('/src/modele/numerotation.ts');
    const { parcourir } = await import('/src/modele/arbre.ts');
    const schema = lireEtat().document.schema;
    const r = numeroter(schema);
    const vus = [];
    parcourir(schema, (x) => {
      if (!['bouton-poussoir', 'unite-commande', 'point-lumineux'].includes(x.type)) return;
      const m = /^X(\d+)/.exec(String(x.proprietes.adresse ?? ''));
      const p = r.get(x.id);
      if (m && p?.circuit)
        vus.push({
          c: p.circuit + (x.type === 'point-lumineux' ? 'L' : 'C'),
          n: p.numero,
          a: Number(m[1]),
          t: `${p.circuit}${p.numero}=X${m[1]}`,
        });
    });
    const bon = vus.every((v) => vus.every((w) => v.c !== w.c || v.a >= w.a || v.n <= w.n));
    return { bon, texte: vus.map((v) => v.t).join(' ') };
  });
  verifier('les numéros suivent l’ordre des liaisons (le 1er relié est le 1)', ordre.bon, ordre.texte);
  // Ce qui est entre la sortie et la lampe : télérupteur si on l'a choisi, sinon relais ou rien.
  const entre = await page.evaluate(async () => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const { parcourir, trouver } = await import('/src/modele/arbre.ts');
    const s = lireEtat().document.schema;
    const r = [];
    parcourir(s, (x) => {
      if (x.type !== 'point-lumineux') return;
      const a = trouver(s, x.id).ancetres;
      const p = a[a.length - 1];
      r.push(p.type === 'relais' ? String(p.proprietes.type) : p.type);
    });
    return r;
  });
  verifier(
    avecTelerupteur ? 'chaque lampe derrière un télérupteur' : 'aucun télérupteur (pas choisi)',
    avecTelerupteur ? entre.every((x) => x === 'telerupteur') : !entre.includes('telerupteur'),
    entre.join(' '),
  );
  const reperes = await reperesDomo();
  verifier(
    'le plan montre les vrais repères (plus de « ? »), chaque commande celui de sa lampe',
    reperes.every((r) => /^[CL]:[A-Z]\d+$/.test(r)) && (forme !== 'sans-fil' || reperes.some((r) => /^L:C\d+$/.test(r))),
    reperes.join(' '),
  );
  // Sa remarque du 26/11/2026, pour toutes les façons : délier un bouton et sa lampe les sort du
  // schéma (« ? ») ; les relier de nouveau au toucher les y remet, avec le relais ou le
  // télérupteur vraiment dessiné. Alimentation seule : pas d'adresse X1 écrite.
  if (forme === 'alimentation') {
    const dessin = (await aCote.textContent().catch(() => '')) ?? '';
    verifier(
      'alimentation seule : aucune adresse X… écrite dans le schéma',
      !/\bX\d+\b/.test(dessin),
      dessin.match(/\bX\d+\b/g)?.join(' '),
    );
  }
  const ids = await page.evaluate(async () => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const { parcourir } = await import('/src/modele/arbre.ts');
    const { indexPage, selectionnerPlan } = await import('/src/plan/etat-plan.ts');
    const commande = (y) => ['bouton-poussoir', 'unite-commande'].includes(y.type);
    // Une lampe commandée par une seule commande : on les délie, puis on les choisit toutes les deux.
    const s = lireEtat().document.schema;
    let paire = null;
    parcourir(s, (x) => {
      if (paire || !commande(x)) return;
      const a = String(x.proprietes.adresse ?? '');
      const lampes = [];
      const boutons = [];
      parcourir(s, (y) => {
        if (String(y.proprietes.adresse ?? '') !== a) return;
        if (y.type === 'point-lumineux') lampes.push(y.id);
        if (commande(y)) boutons.push(y.id);
      });
      if (a && lampes.length === 1 && boutons.length === 1) paire = { bouton: x.id, lampe: lampes[0] };
    });
    if (!paire) return null;
    // Délier par le geste du plan : choisir le bouton, toucher encore sa lampe, « Terminé ».
    const { commencerLiaison, toucherPendantLiaison, finirLiaison } = await import('/src/plan/etat-plan.ts');
    const d0 = lireEtat().document;
    const placeLampe = d0.plan.pages[indexPage(d0.plan)].symboles.find((p) => p.noeudId === paire.lampe).id;
    commencerLiaison(paire.bouton);
    toucherPendantLiaison(placeLampe);
    finirLiaison();
    const d = lireEtat().document;
    const sortis = [paire.bouton, paire.lampe].every((id) => d.plan.libres.some((n) => n.id === id && n.proprietes.aRaccorder === true));
    const places = d.plan.pages[indexPage(d.plan)].symboles.filter((p) => [paire.bouton, paire.lampe].includes(p.noeudId)).map((p) => p.id);
    selectionnerPlan(places);
    return { ...paire, sortis };
  });
  verifier('délié : le bouton et sa lampe ressortent du schéma, « ? » sur le plan', !!ids?.sortis, JSON.stringify(ids));
  // Choisis ensemble après la fin : pas de « Relier par l'adresse » ni « Ajouter à » (30/11/2026),
  // seulement « Relier ensemble » de la bande (3/12/2026) ; reliés par lui, ils rentrent dans le schéma.
  await pause(400);
  const autres2 = await page.evaluate(() => ({
    relier: [...document.querySelectorAll('button')]
      .filter((b) => /^Relier/.test(b.textContent?.trim() ?? ''))
      .map((b) => b.textContent.trim()),
    ajouter: document.querySelectorAll('.schema-a-cote .ajouter-a button[aria-label^="Ajouter à"]').length,
  }));
  verifier(
    'délié puis choisis ensemble : seulement « Relier ensemble », ni « Ajouter à »',
    autres2.relier.join() === 'Relier ensemble' && autres2.ajouter === 0,
    JSON.stringify(autres2),
  );
  await cliquer(bande.getByRole('button', { name: 'Relier ensemble' }));
  await page.keyboard.press('Escape');
  await pause(400);
  const apres = await page.evaluate(async (ids) => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const { trouver } = await import('/src/modele/arbre.ts');
    const s = lireEtat().document.schema;
    const b = trouver(s, ids.bouton)?.noeud;
    const l = trouver(s, ids.lampe);
    const p = l?.ancetres.at(-1);
    return {
      entres: !!b && !!l,
      avant: p ? (p.type === 'relais' ? String(p.proprietes.type) : p.type) : '',
      ligne: b
        ? b.enfants.map((r) => `${r.type}:${r.proprietes.type}>${r.enfants.map((x) => (x.id === ids.lampe ? 'lampe' : x.type)).join(',')}`)
        : [],
    };
  }, ids);
  verifier('relié de nouveau au toucher : le bouton et sa lampe rentrent dans le schéma', apres.entres, JSON.stringify(apres));
  if (avecTelerupteur) verifier('relié : la lampe derrière son télérupteur', apres.avant === 'telerupteur', apres.avant);
  if (forme === 'alimentation')
    verifier(
      'relié de nouveau au toucher : bouton → télérupteur → lampe',
      apres.ligne.join() === 'relais:telerupteur>lampe',
      apres.ligne.join(' '),
    );
  // Chaque relais et télérupteur du schéma est vraiment dessiné dans le schéma à côté.
  await pause(400);
  const relais = await page.evaluate(async () => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const { parcourir } = await import('/src/modele/arbre.ts');
    const ids = [];
    parcourir(lireEtat().document.schema, (x) => x.type === 'relais' && ids.push(x.id));
    const svg = document.querySelector('.schema-a-cote svg.canevas-svg');
    return { total: ids.length, dessines: ids.filter((id) => svg?.querySelector(`[data-noeud="${id}"]`)).length };
  });
  verifier(
    'chaque relais ou télérupteur est dessiné dans le schéma à côté',
    relais.dessines === relais.total && (avecTelerupteur || forme !== 'carte-bus' ? relais.total > 0 : true),
    JSON.stringify(relais),
  );
  await page.keyboard.press('Escape');
  await cliquer(page.getByRole('button', { name: /^Vérifier$/ }));
  const fv = page.getByRole('dialog', { name: 'Vérifier le plan et le schéma' });
  await pause(800);
  const reste = await fv.locator('.remarque').allTextContents();
  verifier('Vérifier : rien à redire sur la domotique', !reste.some((r) => /adresse|module/.test(r)), reste.join(' | '));
  await page.keyboard.press('Escape');
  await cliquer(page.locator('.schema-a-cote').getByRole('button', { name: 'Tout voir' }));
  await expliquer('Fini : la domotique est dans le schéma unifilaire, et le plan garde ses repères.', 5500);
  await expliquer('', 300);
  // Côte à côte : un clic sur la lettre d'un circuit dans le schéma de droite la change (23/11/2026).
  const avantK = await lettresDomo();
  await cliquer(
    page.locator('.schema-a-cote text.etiquette-lettre tspan.valeur-modifiable', { hasText: new RegExp(`^${avantK[0]}$`) }).first(),
  );
  const champK = page.getByRole('textbox', { name: 'Lettre imposée' });
  await champK.waitFor({ timeout: 5000 });
  await champK.fill('K');
  await champK.press('Enter');
  await pause(400);
  const apresK = await lettresDomo();
  verifier(
    'côte à côte : clic sur la lettre du circuit, K tapé, le schéma suit',
    apresK[0] === 'K',
    `${avantK.join(' ')} → ${apresK.join(' ')}`,
  );
  // Hors côte à côte : la petite fenêtre flottante revient, avec les lettres à changer.
  await cliquer(page.getByRole('button', { name: 'Côte à côte' }));
  await pause(500);
  const flottante = page.locator('.schema-flottant-domotique');
  const caseLettre = flottante.locator('.lettres-domotique input').first();
  verifier('sans côte à côte : la fenêtre flottante et ses lettres', (await caseLettre.count()) === 1);
  await caseLettre.fill('H');
  await caseLettre.press('Enter');
  await pause(400);
  const lh = await lettresDomo();
  verifier('lettre changée dans la fenêtre flottante (H) : le schéma suit', lh.includes('H'), lh.join(' '));
  // Point 2 : dans l'onglet Schéma, un bouton dit ce qu'il commande (cases cochées).
  const coches = await page.evaluate(async () => {
    const { lireEtat, selectionner, changerOnglet } = await import('/src/editeur/etat.ts');
    const { parcourir } = await import('/src/modele/arbre.ts');
    let id = null;
    let adresse = '';
    parcourir(lireEtat().document.schema, (x) => {
      if (!id && ['bouton-poussoir', 'unite-commande'].includes(x.type) && x.proprietes.adresse) {
        id = x.id;
        adresse = String(x.proprietes.adresse);
      }
    });
    // Autant de cases cochées que de lampes de son adresse (la cuisine : deux).
    let lampes = 0;
    parcourir(lireEtat().document.schema, (x) => x.type === 'point-lumineux' && x.proprietes.adresse === adresse && lampes++);
    changerOnglet('schema');
    selectionner({ id, branche: false });
    return id ? { id, lampes } : null;
  });
  await pause(600);
  if (await page.locator('nav.proprietes-rail button').count()) await cliquer(page.locator('nav.proprietes-rail button').first());
  await pause(400);
  const cases = page.locator('.liste-commande input[type="checkbox"]');
  const nbCoches = await page.locator('.liste-commande input[type="checkbox"]:checked').count();
  verifier(
    'onglet Schéma : « Ce bouton commande : » avec ses lampes cochées',
    !!coches && (await cases.count()) > 0 && nbCoches === coches.lampes,
    `${await cases.count()} cases, ${nbCoches} cochée(s) pour ${coches?.lampes} lampe(s)`,
  );
  verifier('aucune erreur dans la page', erreurs.length === 0, erreurs.join(' | '));

  if (sortie) {
    const texte = await page.evaluate(async () => {
      const { lireEtat } = await import('/src/editeur/etat.ts');
      const { versTexte } = await import('/src/modele/fichier.ts');
      return versTexte(lireEtat().document);
    });
    fs.writeFileSync(path.join(sortie, `${F.nom} (22-11-2026).unipos`), texte);
  }
} catch (err) {
  console.log('  ÉCHEC : ' + err.message.split('\n')[0]);
  echecs++;
} finally {
  const video = page.video();
  await contexte.close();
  if (video && sortie) {
    fs.copyFileSync(await video.path(), path.join(sortie, `${F.nom} - comment faire (22-11-2026).webm`));
    fs.rmSync(brouillon, { recursive: true, force: true });
  }
  await navigateur.close();
  await serveur.close();
}
console.log(echecs ? `${echecs} échec(s)` : 'Tout est bon');
process.exit(echecs ? 1 : 0);
