// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Compteur vert à l'écran, à la souris, dans les trois langues (23/12/2026) : trouvé par la recherche, posé
// avant puis après le disjoncteur des panneaux, caractéristiques et sens dans le panneau, Annuler, plan de position.
//   node outils/essai-compteur-vert.mjs [dossier des images]
import path from 'node:path';
import { createServer } from 'vite';
import { racine } from './commun.mjs';

const images = process.argv[2];
const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1488, strictPort: false } });
await serveur.listen();
const nav = await (await import('./navigateur-essai.mjs')).lancerNavigateur();
let rates = 0;
const voir = (quoi, bon, detail = '') => {
  if (!bon) rates++;
  console.log(`${bon ? 'bon ' : 'RATÉ'} ${quoi}${!bon ? ` : ${JSON.stringify(detail)}` : ''}`);
};

const essayer = async (langue) => {
  const contexte = await nav.newContext({ viewport: { width: 1600, height: 1000 } });
  const page = await contexte.newPage();
  page.setDefaultTimeout(8000);
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
  await page.addInitScript((l) => localStorage.setItem('unipos-plan.langue', l), langue);
  await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  const T = (fr) => page.evaluate(async (fr) => (await import('/src/langues/index.ts')).t(fr), fr);
  // Panneaux déjà posés (circuit tout fait sans compteur), le compteur se pose à la main.
  const ids = await page.evaluate(async () => {
    const etat = await import('/src/editeur/etat.ts');
    const { nouveauDocument } = await import('/src/modele/document.ts');
    const { ENTREES, instancier } = await import('/src/editeur/bibliotheque.ts');
    const doc = nouveauDocument();
    const diff = doc.schema.enfants[0].enfants[0].enfants[0].enfants[0].enfants[1];
    const pv = instancier(ENTREES.find((e) => e.id === 'pv-3kva').modele);
    diff.enfants.push(pv, instancier(ENTREES.find((e) => e.id === 'circuit-prises').modele));
    etat.ouvrirDocument(doc, null);
    etat.changerOnglet('schema');
    return { diff: diff.id, disj: pv.id, cable: pv.enfants[0].id };
  });
  const chemin = () =>
    page.evaluate(async (diff) => {
      const { trouver } = await import('/src/modele/arbre.ts');
      const res = [];
      let n = trouver((await import('/src/editeur/etat.ts')).lireEtat().document.schema, diff).noeud.enfants[0];
      for (; n; n = n.enfants[0]) res.push(n.type === 'compteur' ? `compteur:${n.proprietes.sens}` : n.type);
      return res.slice(0, 3).join(' ');
    }, ids.diff);
  const annuler = () => page.keyboard.press('Control+z');

  const poser = async (selecteur) => {
    await page
      .getByRole('button', { name: await T('Rechercher un élément'), exact: true })
      .first()
      .click();
    await page
      .getByPlaceholder(await T('Rechercher un élément'))
      .fill(langue === 'fr' ? 'compteur vert' : langue === 'nl' ? 'groenestroommeter' : 'Grünstromzähler');
    await page
      .getByRole('button', { name: await T('Compteur vert (production photovoltaïque)'), exact: true })
      .first()
      .click();
    await page.locator(selecteur).first().click({ force: true });
    await page.keyboard.press('Escape');
  };
  await poser(`circle.emplacement[data-enfant="${ids.cable}"]`);
  voir(`${langue} : posé après le disjoncteur`, (await chemin()) === 'disjoncteur compteur:vers cable', await chemin());
  await annuler();
  voir(`${langue} : annulé`, (await chemin()).startsWith('disjoncteur cable'), await chemin());
  await poser(`circle.emplacement[data-parent="${ids.diff}"][data-index="0"], circle.emplacement[data-enfant="${ids.disj}"]`);
  const avant = await chemin();
  voir(`${langue} : posé avant le disjoncteur`, avant === 'compteur:vers disjoncteur cable', avant);

  // Panneau des propriétés : sens et caractéristiques.
  const id = await page.evaluate(async (diff) => {
    const etat = await import('/src/editeur/etat.ts');
    const { trouver } = await import('/src/modele/arbre.ts');
    const n = trouver(etat.lireEtat().document.schema, diff).noeud.enfants.find((x) => x.type === 'compteur');
    if (n) etat.selectionner({ id: n.id, branche: false });
    return n?.id;
  }, ids.diff);
  if (id) {
    await page.locator('.proprietes-rail button').first().click();
    const sens = page
      .locator('.proprietes-cadre')
      .getByText(await T('Sens du comptage'), { exact: true })
      .first();
    voir(`${langue} : choix du sens dans le panneau`, (await sens.count()) === 1, await sens.count());
    const texte = page.getByLabel(await T('Caractéristiques (modèle, numéro, classe…)')).first();
    voir(`${langue} : caractéristiques dans le panneau`, (await texte.count()) === 1, await texte.count());
    await texte.fill('Compteur vert (production PV)\nMarque WX12B-32A\nN° 123456-0000\n230 V, 32 A, classe B, MID');
    await texte.blur();
    await page.waitForTimeout(300);
    const lignes = await page.evaluate(() =>
      [...document.querySelectorAll('.zone-schema text')]
        .map((t) => t.textContent)
        .filter((t) => /WX12B|123456-0000|classe B|production PV/.test(t)),
    );
    voir(`${langue} : quatre lignes à côté du symbole`, lignes.length === 4, lignes);
    if (images) await page.screenshot({ path: path.join(images, `${langue}-schema.png`) });
  }
  // Plan de position : proposé dans la colonne, posé, même dessin (flèche).
  const plan = await page.evaluate(async (id) => {
    const etat = await import('/src/editeur/etat.ts');
    const s = await import('/src/plan/symboles-plan.ts');
    const doc = etat.lireEtat().document;
    const { numeroter } = await import('/src/modele/numerotation.ts');
    const p = s.placables(doc.schema, doc.plan.libres, numeroter(doc.schema)).find((x) => x.noeud.id === id);
    const pose = {
      id: 'x',
      noeudId: id,
      position: { x: 0, y: 0 },
      rotation: 0,
      texte: 'auto',
      miroirH: false,
      miroirV: false,
      couleur: '',
      verrouille: false,
    };
    const svg = p ? JSON.stringify({ ...s.dessinerPose(pose, p, 1, ''), placable: null }) : '';
    etat.changerOnglet('plan');
    return { la: !!p, svg };
  }, id);
  voir(`${langue} : proposé sur le plan`, plan.la, plan);
  voir(
    `${langue} : même flèche sur le plan, sans son numéro`,
    /<poly(gon|line)/.test(plan.svg) && !/123456/.test(plan.svg),
    plan.svg.slice(0, 300),
  );
  voir(`${langue} : aucune erreur`, erreurs.length === 0, erreurs);
  await contexte.close();
};

try {
  await Promise.all(['fr', 'nl', 'de'].map((l) => essayer(l).catch((e) => voir(`${l} : essai arrêté`, false, e.message.slice(0, 500)))));
} finally {
  await nav.close();
  await serveur.close();
}
console.log(rates ? `${rates} RATÉ(S)` : 'Tout est bon');
process.exit(rates ? 1 : 0);
