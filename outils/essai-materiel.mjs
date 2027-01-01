// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Onglet « Matériel » (12/12/2026) : gestes au hasard dans la vraie page (cocher, décocher, renommer,
// quantité, unité, retirer, remettre, ajouter, réestimer, annuler, rétablir, changer d'onglet,
// chercher, tiroirs, volet des réglages). Après chaque geste : cases cochées = lignes « choisi » = articles gardés dans le dossier,
// rien d'inventé hors du métré (schéma et plan identiques), aucun nombre faux, dossier relu à
// l'identique. Puis : vitesse de frappe sur un gros dossier, annuler une frappe d'un coup, tout coché
// avec des textes extrêmes (PDF et tableur), dossiers abîmés, changement de langue.
//
//   node outils/essai-materiel.mjs [--gestes 400] [--graine N : sinon celle du jour] [--largeur 1366] [--langue fr]

import fs from 'node:fs';
import { createServer } from 'vite';
import { lireArguments, racine, graineDuJour } from './commun.mjs';

const { options } = lireArguments();
const GESTES = Number(options.gestes ?? 400);
let g = graineDuJour(options.graine);
const hasard = () => (g = (g * 16807) % 2147483647) / 2147483647;
const un = (l) => l[Math.floor(hasard() * l.length)];
const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1462, strictPort: false } });
await serveur.listen();
const nav = await (await import('./navigateur-essai.mjs')).lancerNavigateur();
const page = await nav.newPage({ viewport: { width: Number(options.largeur ?? 1366), height: 800 }, acceptDownloads: true });
// Enregistrer par un téléchargement (pas la fenêtre de choix du navigateur, qu'un essai ne peut pas remplir).
await page.addInitScript(() => delete window.showSaveFilePicker);
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
page.on(
  'console',
  (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && erreurs.push(`console : ${m.text().slice(0, 160)}`),
);
await page.addInitScript((l) => localStorage.setItem('unipos-plan.langue', l), options.langue ?? 'fr');
// Rappel du Matériel (fenêtre « Pour un métré plus précis ») coupé d'office : ces gestes cliquent partout.
await page.addInitScript(() => localStorage.setItem('unipos-plan.rappel-materiel-jamais', 'oui'));
await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });

let bons = 0;
const ratés = [];
const verifier = (nom, ok, detail = '') => {
  if (ok) bons++;
  else ratés.push(`${nom}${detail ? ` : ${detail}` : ''}`);
  console.log(`${ok ? 'bon   ' : 'RATÉ  '} ${nom}${detail ? ` (${detail})` : ''}`);
};

const ouvrir = (copies = 1) =>
  page.evaluate(async (copies) => {
    const { lireTexte } = await import('/src/modele/fichier.ts');
    const etat = await import('/src/editeur/etat.ts');
    const doc = lireTexte(await (await fetch('/src/guides/exemples/maison-dupont-2.unipos')).text()).document;
    if (copies > 1) {
      // Gros dossier : les circuits et le plan recopiés, avec des identifiants neufs.
      const p = doc.plan;
      const source = JSON.stringify({ e: doc.schema.enfants, pages: p.pages });
      for (let i = 1; i < copies; i++) {
        const ids = new Map();
        JSON.stringify(JSON.parse(source), (k, v) => (k === 'id' && typeof v === 'string' && ids.set(v, `${v}~${i}`), v));
        const c = JSON.parse(source, (k, v) => (typeof v === 'string' && ids.has(v) ? ids.get(v) : v));
        doc.schema.enfants.push(...c.e);
        p.pages.push(...c.pages);
      }
    }
    etat.ouvrirDocument(doc, null);
    etat.changerOnglet('materiel');
    window.__depart = JSON.stringify({ ...etat.lireEtat().document, metre: undefined });
    let n = 0;
    const compter = (x) => (n++, (x.enfants ?? []).forEach(compter));
    compter(etat.lireEtat().document.schema);
    return n;
  }, copies);

/** Ce qui ne va pas à cet instant (liste vide : tout va bien). */
const controler = () =>
  page.evaluate(async () => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const { lireTexte, versTexte } = await import('/src/modele/fichier.ts');
    const { metreDuDossier } = await import('/src/materiel/dossier.ts');
    const doc = lireEtat().document;
    const pb = [];
    const { metre, ...reste } = doc;
    if (JSON.stringify({ ...reste, metre: undefined }) !== window.__depart) pb.push('le schéma ou le plan a changé');
    const gardes = Object.keys(metre?.catalogue ?? {}).sort();
    const { lignes } = metreDuDossier(doc);
    const choisies = lignes
      // Une ligne par article coché, plus ses autres tailles (point 11 du 15/12/2026), comptées à part.
      .filter((l) => l.catalogue && !l.autre)
      .map((l) => l.catalogue)
      .sort();
    if (gardes.join() !== choisies.join()) pb.push(`gardés ${gardes.length}, lignes ${choisies.length}`);
    // Tiroirs (13/12/2026) : chacun ouvert ou fermé comme gardé ; volet ouvert ou sa bande, jamais les deux.
    const gardesT = new Set(JSON.parse(localStorage.getItem('unipos-plan.tiroirs-materiel') ?? '[]'));
    const faux = [...document.querySelectorAll('[data-tiroir]')].find((d) => d.open !== gardesT.has(d.dataset.tiroir));
    if (faux) pb.push(`tiroir « ${faux.dataset.tiroir} » pas comme gardé`);
    const volet = !!document.querySelector('.onglet-materiel aside');
    if (volet === !!document.querySelector('.metre-volet-ouvrir')) pb.push('volet et bande du volet ensemble (ou aucun)');
    const cases = document.querySelectorAll('.metre-famille .metre-article input:checked').length;
    if (document.querySelector('.metre-famille') && cases !== gardes.length) pb.push(`cases ${cases}, gardés ${gardes.length}`);
    const lues = [...document.querySelectorAll('.metre-table input.metre-designation')].map((i) => i.value);
    if (lues.length !== lignes.length) pb.push(`lignes à l’écran ${lues.length}, calculées ${lignes.length}`);
    if (lues.some((v, i) => v !== lignes[i]?.designation)) pb.push('une désignation à l’écran n’est pas celle du dossier');
    if (/NaN|undefined|Infinity|\[object/.test(document.querySelector('.editeur').innerText + lues.join())) pb.push('nombre ou texte faux');
    const cles = lignes.map((l) => l.cle);
    if (new Set(cles).size !== cles.length) pb.push('deux lignes ont la même clé');
    const ids = (x) => JSON.stringify(x, (k, v) => (v === undefined ? undefined : v));
    const relu = lireTexte(versTexte(doc)).document;
    if (ids(metreDuDossier(relu).lignes) !== ids(lignes)) pb.push('relu différent');
    return pb;
  });

const T = (fr) => page.evaluate(async (fr) => (await import('/src/langues/index.ts')).t(fr), fr);
const retirer = await T('Retirer');
const remettre = await T('Remettre');
const reestimer = await T('Annuler mes changements');
const toutOuvrir = await T('Tout ouvrir');
const toutFermer = await T('Tout fermer');
/** Ouvre des tiroirs comme d'un clic (tous d'office). */
const ouvrirTiroirs = (sel = '.tiroir-metre') =>
  page.evaluate(async (sel) => {
    document.querySelectorAll(sel).forEach((d) => (d.open = true));
    await new Promise((r) => setTimeout(r, 30));
  }, sel);
const alea = (l) => l.nth(0);
// Seulement ce qu'on voit (un tiroir fermé cache ses lignes).
const choisir = async (sel) => {
  const l = page.locator(`${sel} >> visible=true`);
  const n = await l.count();
  return n ? l.nth(Math.floor(hasard() * n)) : null;
};
const TEXTES = ['Goulotte 105 x 50', '', '  ', 'a;b"c', 'É'.repeat(60), '<b>x</b>', 'Attache U 20 mm', '=1+1', '$& \\1'];
const NOMBRES = ['12', '2,5', '0', '', 'abc', '-3', '1e3', '0,05', '250.75', '2,'];
const GESTES_POSSIBLES = [
  [18, 'cocher ou décocher', async () => (await choisir('.metre-famille[open] .metre-article input'))?.click()],
  [8, 'ouvrir ou fermer une famille', async () => (await choisir('.metre-famille > summary'))?.click()],
  [12, 'ouvrir ou fermer un tiroir', async () => (await choisir('.tiroir-metre > summary'))?.click()],
  [
    3,
    'tout ouvrir ou tout fermer',
    async () =>
      (await choisir(`.barre-boutons button:has-text("${toutOuvrir}"), .barre-boutons button:has-text("${toutFermer}")`))?.click(),
  ],
  [3, 'fermer ou ouvrir le volet', async () => (await choisir('.metre-volet-haut button, .metre-volet-ouvrir'))?.click()],
  [14, 'renommer', async () => (await choisir('.metre-table input.metre-designation'))?.fill(un(TEXTES))],
  [14, 'quantité', async () => (await choisir('.metre-table .metre-quantite input'))?.fill(un(NOMBRES))],
  [8, 'unité', async () => (await choisir('.metre-table .metre-unite select'))?.selectOption(un(['piece', 'm', 'boite']))],
  [8, 'retirer', async () => (await choisir(`.metre-actions button:text-is("${retirer}")`))?.click()],
  [5, 'remettre', async () => (await choisir(`.metre-retirees button:text-is("${remettre}")`))?.click()],
  [10, 'annuler', async () => page.keyboard.press('Control+z')],
  [6, 'rétablir', async () => page.keyboard.press('Control+y')],
  [
    4,
    'chercher puis cocher',
    async () => {
      await ouvrirTiroirs('[data-tiroir="catalogue"]');
      await page.locator('.metre-recherche').fill(un(['goul', 'PLATRE', 'colson', 'zzz', 'câble']));
      await (await choisir('.metre-articles .metre-article input'))?.click();
      await page.locator('.metre-recherche').fill('');
    },
  ],
  [
    4,
    'changer d’onglet et revenir',
    async () => {
      for (const o of [un(['schema', 'plan', 'document']), 'materiel'])
        await page.evaluate(async (o) => (await import('/src/editeur/etat.ts')).changerOnglet(o), o);
    },
  ],
  [
    2,
    'tout réestimer',
    async () =>
      page
        .locator(`.barre-boutons button:has-text("${reestimer}")`)
        .click({ timeout: 800 })
        .catch(() => {}),
  ],
];
const total = GESTES_POSSIBLES.reduce((s, [p]) => s + p, 0);

await ouvrir();
await page.waitForSelector('.metre-famille', { state: 'attached' });
verifier('au départ : rien de coché', (await page.locator('.metre-article input:checked').count()) === 0);
verifier('au départ : tous les tiroirs fermés', (await page.locator('.tiroir-metre[open]').count()) === 0);
const depart = await controler();
verifier('au départ : tout concorde', !depart.length, depart.join(' ; '));

// Tiroirs et volet (sa demande du 13/12/2026).
const ouverts = () => page.evaluate(() => [...document.querySelectorAll('.tiroir-metre[open]')].map((d) => d.dataset.tiroir));
await page.locator('.metre-categorie > summary').first().click();
verifier(
  'un clic sur un titre ouvre son tiroir',
  (await ouverts()).length === 1 && (await page.locator('.metre-categorie[open] .metre-table input').first().isVisible()),
);
await page.locator('.metre-categorie > summary').first().click();
verifier('un 2e clic le referme', (await ouverts()).length === 0);
await page.locator(`.barre-boutons button:has-text("${toutOuvrir}")`).click();
const nCat = await page.locator('.metre-categorie').count();
verifier(
  '« Tout ouvrir » ouvre aussi dimensions, réglages et petit matériel',
  (await page.locator('.tiroir-metre:not([open])').count()) === 0,
);
verifier(
  '« Tout ouvrir » ouvre toute la liste',
  (await page.locator('.metre-categorie[open]').count()) === nCat && nCat > 3,
  `${nCat} familles`,
);
await page.locator(`.barre-boutons button:has-text("${toutFermer}")`).click();
verifier('« Tout fermer » referme tout', (await page.locator('.metre-categorie[open]').count()) === 0);
await page.locator(`.barre-boutons button:has-text("${await T('Petit matériel')}")`).click();
await page.waitForTimeout(300);
verifier(
  '« Petit matériel » ouvre son tiroir, la recherche prête',
  (await page.locator('[data-tiroir="catalogue"][open]').count()) === 1 &&
    (await page.evaluate(() => document.activeElement?.classList.contains('metre-recherche'))),
);
await page.locator(`.barre-boutons button:has-text("${await T('Ajouter une ligne')}")`).click();
await page.waitForTimeout(300);
verifier(
  '« Ajouter une ligne » montre la nouvelle ligne, son nom prêt à taper',
  (await page.locator('[data-tiroir="cat:ajouts"][open]').count()) === 1 &&
    (await page.evaluate(() => document.activeElement?.matches('[data-tiroir="cat:ajouts"] input.metre-designation'))),
);
await page.keyboard.press('Escape');
await page.evaluate(async () => (await import('/src/editeur/etat.ts')).annuler());
await page.locator('.metre-volet-haut button').click();
verifier(
  'le volet des réglages se referme',
  (await page.locator('.onglet-materiel aside').count()) === 0 && (await page.locator('.metre-volet-ouvrir').isVisible()),
);
for (const o of ['plan', 'materiel']) await page.evaluate(async (o) => (await import('/src/editeur/etat.ts')).changerOnglet(o), o);
verifier('il reste fermé après un autre onglet', (await page.locator('.onglet-materiel aside').count()) === 0);
const largeur = await page.locator('.metre').evaluate((e) => e.getBoundingClientRect().width);
await page.locator('.metre-volet-ouvrir').click();
verifier(
  'il se rouvre, la liste reprend sa place',
  (await page.locator('.onglet-materiel aside').isVisible()) &&
    // Écran étroit : le volet passe au-dessus de la liste, qui garde toute la largeur.
    (Number(options.largeur ?? 1366) <= 760 ||
      (await page.locator('.metre').evaluate((e) => e.getBoundingClientRect().width)) < largeur - 150),
);
await page.locator(`.barre-boutons button:has-text("${toutFermer}"), .barre-boutons button:has-text("${toutOuvrir}")`).first().click();
await page.evaluate(() => document.querySelectorAll('.tiroir-metre[open]').forEach((d) => (d.open = false)));
await page.waitForTimeout(30);
const apres = await controler();
verifier('après les tiroirs : tout concorde', !apres.length, apres.join(' ; '));
const vus = new Map();
let arret = '';
let fautes = 0;
for (let i = 0; i < GESTES && fautes < 5; i++) {
  let x = hasard() * total;
  const [, nom, faire] = GESTES_POSSIBLES.find(([p]) => (x -= p) < 0);
  try {
    await faire();
  } catch (e) {
    ratés.push(`geste ${i} ${nom} : ${e.message.split('\n')[0]}`);
    fautes++;
  }
  // Question posée par « Annuler mes changements » : une fois sur deux oui.
  const boite = page.locator('[role=dialog] button, dialog button, .fenetre button');
  if (await boite.count()) await (hasard() < 0.5 ? boite.last() : boite.first()).click().catch(() => {});
  vus.set(nom, (vus.get(nom) ?? 0) + 1);
  const pb = await controler();
  if (pb.length) {
    fautes++;
    arret = `geste ${i}, ${nom} : ${pb.join(' ; ')}`;
    console.log(arret);
  }
}
verifier(`${GESTES} gestes au hasard`, !fautes, fautes ? arret : [...vus].map(([n, k]) => `${k} ${n}`).join(', '));

// Aperçu modifiable du PDF (point 6 du 15/12/2026) : bouton « PDF » de la barre, quantité changée
// sur la page, la liste suit ; même nombre de pages que le PDF ; « Fermer » au doigt (pas d'Échap).
await ouvrir();
await page
  .locator(`.barre-boutons button:has-text("${await T('PDF')}")`)
  .first()
  .click();
await page.locator('.apercu-materiel').waitFor({ timeout: 10000 });
const attendu = await page.evaluate(async () => {
  const { construirePages } = await import('/src/impression/pages.ts');
  const { optionsPdfMateriel } = await import('/src/editeur/ApercuMateriel.tsx');
  const { lireEtat } = await import('/src/editeur/etat.ts');
  return construirePages(lireEtat().document, optionsPdfMateriel(lireEtat().nomsCircuits)).length;
});
const montrees = await page.locator('.apercu-materiel-page').count();
verifier('aperçu du PDF : autant de pages que le PDF', montrees === attendu, `${montrees} pour ${attendu}`);
const caseQ = page.locator('.apercu-materiel button.apercu-case').nth(1);
const cleQ = await page.evaluate(async () => {
  const { metreDuDossier } = await import('/src/materiel/dossier.ts');
  const { lireEtat } = await import('/src/editeur/etat.ts');
  return metreDuDossier(lireEtat().document).lignes[0].cle;
});
await caseQ.click();
await page.locator('.apercu-materiel .apercu-champ').fill('9');
await page.keyboard.press('Enter');
const q = await page.evaluate(async (cle) => {
  const { metreDuDossier } = await import('/src/materiel/dossier.ts');
  const { lireEtat } = await import('/src/editeur/etat.ts');
  return metreDuDossier(lireEtat().document).lignes.find((l) => l.cle === cle)?.quantite;
}, cleQ);
verifier('aperçu du PDF : quantité changée sur la page, la liste suit', q === 9, String(q));
// « Créer le PDF » depuis l'aperçu : un vrai PDF, autant de pages que l'aperçu, la case en cours comprise.
await page.locator('.apercu-materiel button.apercu-case').nth(3).click();
await page.locator('.apercu-materiel .apercu-champ').fill('Remarque de l’essai');
const [pdf] = await Promise.all([
  page.waitForEvent('download', { timeout: 60000 }),
  page.locator(`.apercu-materiel footer button:has-text("${await T('Créer le PDF')}")`).click(),
]);
const octets = await fs.promises.readFile(await pdf.path());
const texte = octets.toString('latin1');
const nPages = (texte.match(/\/Type\s*\/Page[^s]/g) ?? []).length;
verifier(
  'aperçu du PDF : « Créer le PDF » donne un PDF de toutes les pages',
  texte.startsWith('%PDF') && nPages === attendu,
  `${pdf.suggestedFilename()}, ${nPages} pages pour ${attendu}`,
);
const rem = await page.evaluate(async () => {
  const { lireEtat } = await import('/src/editeur/etat.ts');
  return Object.values(lireEtat().document.metre?.remarques ?? {});
});
verifier('aperçu du PDF : la case en cours est gardée avant la création', rem.includes('Remarque de l’essai'), rem.join(' | '));
await page.locator(`.apercu-materiel footer button:has-text("${await T('Fermer')}")`).click();
verifier('aperçu du PDF : « Fermer » le ferme', !(await page.locator('.apercu-materiel').count()));

// Une frappe s'annule d'un coup, sur une ligne cochée comme sur une ligne comptée.
await ouvrir();
await ouvrirTiroirs();
const lire = () => page.evaluate(async () => (await import('/src/editeur/etat.ts')).lireEtat().passe.length);
for (const [quoi, sel] of [
  ['ligne comptée', '.metre-table tr:not(:has(.metre-main)) input.metre-designation'],
  ['ligne cochée', '.metre-table tr:has(.metre-main) input.metre-designation'],
]) {
  if (quoi === 'ligne cochée') {
    await ouvrirTiroirs();
    await page.locator('.metre-article input').first().check();
    // Sa partie de la liste vient d'apparaître, tiroir fermé.
    await ouvrirTiroirs();
  }
  const champ = alea(page.locator(sel));
  const avant = await champ.inputValue();
  const n = await lire();
  await champ.click();
  await page.keyboard.press('End');
  await page.keyboard.type(' 105 x 50', { delay: 40 });
  const pas = (await lire()) - n;
  verifier(`${quoi} : la frappe d’un nom compte pour un seul « Annuler »`, pas === 1, `${pas} pas`);
  await page.evaluate(async () => (await import('/src/editeur/etat.ts')).annuler());
  verifier(`${quoi} : « Annuler » remet le nom`, (await page.locator(sel).first().inputValue()) === avant);
}

// Ce qu'on peut taper est ce qu'on retrouve en rouvrant le dossier.
await ouvrir();
await ouvrirTiroirs();
for (const [quoi, sel, v] of [
  ['quantité énorme', '.metre-table .metre-quantite input', '123456789'],
  ['nom de 700 lettres', '.metre-table input.metre-designation', 'L'.repeat(700)],
]) {
  await page.locator(sel).first().fill(v);
  await page.locator(sel).first().blur();
  const pb = await controler();
  verifier(`${quoi} : rien de perdu à la réouverture`, !pb.length, pb.join(' ; '));
}

// Recherche comme on tape : sans accents, sans ligature, mots dans le désordre.
for (const [mot, attendu] of [
  ['platre', 'Chevilles pour plaque de plâtre (type Gyproc)'],
  ['oeillet', 'Cosse à œillet'],
  ['attache pvc', 'Attache pour tube PVC'],
  ['goulotte angle', 'Angle plat de goulotte'],
]) {
  await page.locator('.metre-recherche').fill(mot);
  const r = await page.locator('.metre-articles .metre-article').allInnerTexts();
  if ((options.langue ?? 'fr') === 'fr')
    verifier(
      `recherche « ${mot} »`,
      r.some((x) => x.trim() === attendu),
      r.slice(0, 4).join(', ') || 'rien',
    );
}
await page.locator('.metre-recherche').fill('');

// Dossiers abîmés : ouverts sans erreur, seulement ce qui est juste est gardé.
const abimes = await page.evaluate(async () => {
  const { lireTexte, versTexte } = await import('/src/modele/fichier.ts');
  const { lireEtat } = await import('/src/editeur/etat.ts');
  const { metreDuDossier } = await import('/src/materiel/dossier.ts');
  const base = JSON.parse(versTexte(lireEtat().document));
  const pb = [];
  const cas = {
    tableau: [1, 2],
    texte: 'abc',
    nul: null,
    'article nul': { colson: null },
    'article nombre': { colson: 4 },
    négatif: { colson: { quantite: -4 } },
    'quantité texte': { colson: { quantite: '12' } },
    '1e308': { colson: { quantite: 1e308 } },
    'unité inconnue': { colson: { unite: 'palette' } },
    'nom nombre': { colson: { designation: 12 } },
    'clés du langage': JSON.parse('{"__proto__":{"quantite":3},"constructor":{},"toString":{}}'),
  };
  for (const [nom, catalogue] of Object.entries(cas))
    try {
      const doc = lireTexte(JSON.stringify({ ...base, metre: { ...base.metre, catalogue } })).document;
      const l = metreDuDossier(doc).lignes.filter((x) => x.catalogue);
      for (const x of l)
        if (
          x.catalogue !== 'colson' ||
          !x.designation ||
          !(x.quantite === null || x.quantite < 1e7) ||
          !['piece', 'm', 'boite'].includes(x.unite)
        )
          pb.push(`${nom} : ${JSON.stringify(x)}`);
    } catch (e) {
      pb.push(`${nom} : ${e.message}`);
    }
  return pb;
});
verifier('dossiers abîmés : ouverts, rien de faux gardé', !abimes.length, abimes.join(' ; '));

// Tout coché, textes extrêmes : pages imprimées et tableur, dans les trois langues.
for (const langue of ['fr', 'nl', 'de']) {
  const r = await page.evaluate(async (langue) => {
    const { reglerLangueEssai } = await import('/src/langues/index.ts');
    if (langue !== 'fr') reglerLangueEssai(langue, (await import(`/src/langues/${langue}.json`)).default);
    else reglerLangueEssai('fr');
    const { lireTexte } = await import('/src/modele/fichier.ts');
    const { ARTICLES_CATALOGUE } = await import('/src/materiel/catalogue.ts');
    const { metreDuDossier, csvMetre } = await import('/src/materiel/dossier.ts');
    const { construirePages, OPTIONS_PAR_DEFAUT } = await import('/src/impression/pages.ts');
    const doc = lireTexte(await (await fetch('/src/guides/exemples/maison-dupont-2.unipos')).text()).document;
    const extremes = [
      {},
      { designation: 'a;b"c\nd', quantite: 9999999 },
      { designation: 'W'.repeat(500), quantite: 0.05 },
      { designation: 'mot '.repeat(120), quantite: 1234.56 },
    ];
    doc.metre = { catalogue: Object.fromEntries([...ARTICLES_CATALOGUE.keys()].map((k, i) => [k, extremes[i % 4]])) };
    const { lignes } = metreDuDossier(doc);
    // Tableur : relu comme le fait un tableur, 5 colonnes par ligne.
    const csv = csvMetre(lignes).slice(1);
    const rangs = [];
    let champ = '',
      rang = [],
      dans = false;
    for (let i = 0; i < csv.length; i++) {
      const c = csv[i];
      if (dans) c === '"' ? (csv[i + 1] === '"' ? ((champ += '"'), i++) : (dans = false)) : (champ += c);
      else if (c === '"') dans = true;
      else if (c === ';') (rang.push(champ), (champ = ''));
      else if (c === '\n') (rang.push(champ.replace(/\r$/, '')), rangs.push(rang), (rang = []), (champ = ''));
      else champ += c;
    }
    const pages = construirePages(
      doc,
      {
        ...OPTIONS_PAR_DEFAUT,
        schema: false,
        listeCircuits: false,
        legende: false,
        plan: false,
        journal: false,
        garde: false,
        materiel: true,
      },
      {},
    );
    // Chaque page dans un cadre de sa taille : aucun texte hors de la feuille ni sur un autre.
    const zone = document.createElement('div');
    zone.style.cssText = 'position:absolute;left:0;top:0;width:1200px;visibility:hidden';
    document.body.append(zone);
    let hors = 0,
      textes = 0,
      sur = 0;
    const exemples = [];
    for (const p of pages) {
      zone.innerHTML = p.svg ?? p.contenu ?? '';
      const svg = zone.querySelector('svg');
      if (!svg) continue;
      svg.style.width = '1200px';
      svg.style.height = 'auto';
      const cadre = svg.getBoundingClientRect();
      const boites = [...svg.querySelectorAll('text')]
        .filter((x) => x.textContent.trim())
        .map((x) => [x.getBoundingClientRect(), x.textContent]);
      textes += boites.length;
      for (const [b, x] of boites)
        if (b.left < cadre.left - 1 || b.right > cadre.right + 1 || b.bottom > cadre.bottom + 1 || b.top < cadre.top - 1)
          (hors++, exemples.push(`hors : ${x.slice(0, 40)}`));
      for (let i = 0; i < boites.length; i++)
        for (let j = i + 1; j < boites.length; j++) {
          const [a, xa] = boites[i],
            [b, xb] = boites[j];
          const l = Math.min(a.right, b.right) - Math.max(a.left, b.left);
          const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          if (l > 2 && h > Math.min(a.height, b.height) * 0.4)
            (sur++, exemples.push(`l’un sur l’autre : ${xa.slice(0, 25)} / ${xb.slice(0, 25)}`));
        }
    }
    zone.remove();
    const tout = pages.map((p) => p.svg ?? p.contenu ?? '').join('');
    return {
      pages: pages.length,
      textes,
      hors,
      sur,
      exemples: exemples.slice(0, 4),
      cles: Object.keys(pages[0] ?? {}),
      rangs: rangs.length,
      // En-tête, lignes, puis une ligne vide et l'avertissement d'estimation (15/12/2026).
      attendus: lignes.length + 3,
      mauvais: rangs.filter((r) => r.length !== 5).length,
      faux: /NaN|undefined|Infinity/.test(tout + csv),
    };
  }, langue);
  verifier(
    `${langue} : tableur avec les 91 articles et textes extrêmes`,
    r.rangs === r.attendus && !r.mauvais && !r.faux,
    `${r.rangs} lignes sur ${r.attendus}, ${r.mauvais} mal coupées`,
  );
  verifier(
    `${langue} : pages à imprimer`,
    r.textes > 91 && !r.hors && !r.sur,
    `${r.pages} pages, ${r.textes} textes, ${r.hors} hors de la feuille, ${r.sur} l’un sur l’autre ${r.textes ? '' : r.cles.join()} ${r.exemples.join(' | ')}`,
  );
}

// Vitesse de frappe, du dossier ordinaire au très gros.
for (const copies of [1, 4, 10]) {
  const n = await ouvrir(copies);
  await page.waitForTimeout(400);
  await ouvrirTiroirs();
  const mesurer = (sel, quoi) =>
    page.evaluate(
      async ([sel, quoi]) => {
        const temps = [];
        for (let i = 0; i < 8; i++) {
          const e = document.querySelectorAll(sel)[quoi === 'case' ? i * 5 : 0];
          const t = performance.now();
          if (quoi === 'case') e.click();
          else {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, e.value + 'x');
            e.dispatchEvent(new Event('input', { bubbles: true }));
          }
          await new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
          temps.push(performance.now() - t);
        }
        return Math.round(temps.sort((a, b) => a - b)[6]);
      },
      [sel, quoi],
    );
  const lettre = await mesurer('.metre-table input.metre-designation', 'lettre');
  const coche = await mesurer('.metre-article input', 'case');
  verifier(`${n} éléments : vitesse`, lettre < 150 && coche < 150, `${lettre} ms par lettre, ${coche} ms par case`);
}

verifier('aucune erreur de page', !erreurs.length, [...new Set(erreurs)].slice(0, 4).join(' | '));
await nav.close();
await serveur.close();
console.log(`\n${bons} bons, ${ratés.length} ratés${ratés.length ? `\n  ${ratés.join('\n  ')}` : ''}`);
process.exit(ratés.length ? 1 : 0);
