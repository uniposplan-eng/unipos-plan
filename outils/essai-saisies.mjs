// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Saisies idiotes (essai de la nuit du 2/11/2026) : dans les onglets Document et Imprimer, puis dans
// la fenêtre Configuration, chaque champ reçoit tour à tour un texte vide, un texte très long, des
// caractères spéciaux, un nombre négatif et un nombre énorme. Après chaque saisie : aucune erreur,
// programme toujours là ; à la fin, les pages imprimées se fabriquent sans NaN ni « undefined ».
//
//   node outils/essai-saisies.mjs [exemple des guides, maison-dupont par défaut, ou bibliotheque-0 à bibliotheque-10]

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium, webkit } from 'playwright';
import { preparerLangue, T } from './commun.mjs';

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1447, strictPort: false } });
await serveur.listen();
const navigateur = await (await import('./navigateur-essai.mjs')).lancerNavigateur(); // MOTEUR=webkit : moteur de Safari
const page = await navigateur.newPage({ viewport: { width: 1600, height: 1000 } });
await preparerLangue(page);
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(`page : ${e.message.split('\n')[0]}`));
page.on('console', (m) => m.type() === 'error' && erreurs.push(`console : ${m.text().split('\n')[0].slice(0, 200)}`));
page.on('dialog', (d) => d.dismiss().catch(() => {}));

const EXEMPLE = process.argv[2] ?? 'maison-dupont';
const VALEURS = ['', 'x'.repeat(400), '<b>&"\'é€</b>', '-5', '99999999999', '   ', '0'];
const problemes = [];
let saisies = 0;

async function ouvrirDossier() {
  await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  await page.evaluate(async (nom) => {
    const { lireTexte } = await import('/src/modele/fichier.ts');
    const { ouvrirDocument } = await import('/src/editeur/etat.ts');
    const lot = /^bibliotheque-(\d+)$/.exec(nom);
    if (!lot) ouvrirDocument(lireTexte(await (await fetch(`/src/guides/exemples/${nom}.unipos`)).text()).document, null);
    else {
      const { dossierBibliotheque } = await import('/outils/lot-bibliotheque.mjs');
      const { doc, poses } = dossierBibliotheque(Number(lot[1]));
      console.log(`lot ${lot[1]} : ${poses} éléments posés`);
      ouvrirDocument(doc, null);
    }
  }, EXEMPLE);
  await page.waitForTimeout(300);
}
const vivant = () => page.evaluate(() => !!document.querySelector('nav.onglets-principaux'));

async function remplirTout(zone, contexte, rouvrir) {
  const champs = () =>
    zone().locator(
      'input:visible:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=color]):not([disabled]), textarea:visible',
    );
  const n = await champs().count();
  console.log(`${contexte} : ${n} champs`);
  for (let i = 0; i < n; i++) {
    for (const v of VALEURS) {
      await rouvrir();
      const c = champs().nth(i);
      if (!(await c.count())) break;
      const nom = await c
        .evaluate((e) => e.getAttribute('aria-label') || e.closest('label')?.textContent?.trim().slice(0, 40) || e.name || e.type)
        .catch(() => '?');
      await c.fill(v, { timeout: 1000 }).catch(() => {});
      await c.press('Tab').catch(() => {});
      saisies++;
      await page.waitForTimeout(40);
      if (erreurs.length)
        problemes.push(`${contexte} › « ${nom} » = « ${v.slice(0, 12)} » : ${[...new Set(erreurs.splice(0))].join(' | ')}`);
      if (!(await vivant())) {
        problemes.push(`${contexte} › « ${nom} » = « ${v.slice(0, 12)} » : écran blanc`);
        await ouvrirDossier();
      }
    }
  }
}

try {
  await ouvrirDossier();
  const onglet = (nom) => async () => {
    await page.keyboard.press('Escape');
    // Repéré par son raccourci (Ctrl+1…) : « Schema » se lit dans deux onglets en néerlandais.
    const rang = { Document: 1, Schéma: 2, Plan: 3, Imprimer: 5 }[nom];
    const b = page
      .locator('nav.onglets-principaux button')
      .filter({ has: page.locator(`xpath=self::*[contains(@title, '+ ${rang}')]`) })
      .first();
    if (!(await b.evaluate((e) => e.classList.contains('actif') || e.getAttribute('aria-selected') === 'true').catch(() => false)))
      await b.click();
  };
  await onglet('Document')();
  await remplirTout(() => page.locator('.editeur'), 'Document', onglet('Document'));
  await onglet('Imprimer')();
  await remplirTout(() => page.locator('.editeur'), 'Imprimer', onglet('Imprimer'));
  const configuration = async () => {
    if (await page.locator(`[role="dialog"][aria-label="${T('Configuration')}"]`).count()) return;
    await page.evaluate(async () => (await import('/src/editeur/etat.ts')).afficherConfiguration(true));
    await page.waitForTimeout(100);
  };
  await configuration();
  await remplirTout(() => page.locator(`[role="dialog"][aria-label="${T('Configuration')}"]`), 'Configuration', configuration);
  await page.evaluate(async () => (await import('/src/editeur/etat.ts')).afficherConfiguration(false));
  // Panneau des propriétés du schéma : un élément de chaque sorte (type et style), choisi comme au clic.
  await onglet('Schéma')();
  const sortes = await page.evaluate(async () => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const vus = new Map();
    const aller = (n) => {
      const sorte = `${n.type}${n.proprietes?.type ? `:${n.proprietes.type}` : ''}`;
      if (n.type !== 'origine' && !vus.has(sorte)) vus.set(sorte, n.id);
      n.enfants.forEach(aller);
    };
    aller(lireEtat().document.schema);
    return [...vus.entries()];
  });
  for (const [sorte, id] of sortes) {
    const choisir = async () => {
      if (await page.locator('aside.proprietes input').count()) {
        const deja = await page.evaluate(async (id) => (await import('/src/editeur/etat.ts')).lireEtat().selection?.id === id, id);
        if (deja) return;
      }
      // Clic sur le symbole (le panneau s'ouvre), sinon sélection directe.
      await page.evaluate(async (id) => {
        const { lireEtat, selectionner, changerOnglet } = await import('/src/editeur/etat.ts');
        if (lireEtat().onglet !== 'schema') changerOnglet('schema');
        selectionner(null);
      }, id);
      await page.waitForTimeout(30);
      const g = page.locator(`g.symbole-schema[data-noeud="${id}"]`).first();
      if (await g.count()) await g.dispatchEvent('click');
      else await page.evaluate(async (id) => (await import('/src/editeur/etat.ts')).selectionner({ id, branche: false }), id);
      await page.waitForTimeout(40);
    };
    await choisir();
    await remplirTout(() => page.locator('aside.proprietes'), `Schéma › ${sorte}`, choisir);
  }
  // Panneau du plan : la page (rien de choisi), puis un élément de construction de chaque genre et un
  // symbole posé de chaque type, sur toutes les pages.
  await onglet('Plan')();
  const objets = await page.evaluate(async () => {
    const { lireEtat, modifierDocument } = await import('/src/editeur/etat.ts');
    const { nouvellePage } = await import('/src/modele/plan.ts');
    // Une page avec un élément de chaque genre absent de l'exemple.
    const p = nouvellePage('Tous les éléments');
    const a = { x: 0, y: 0 };
    const b = { x: 3000, y: 0 };
    p.elements.push(
      { id: 'g1', type: 'garage', p1: a, p2: b, epaisseur: 200, retournee: false },
      { id: 'g2', type: 'escalier', p1: a, p2: { x: 0, y: 3000 }, largeur: 900 },
      { id: 'g3', type: 'escalier-tournant', centre: b, rayon: 900, sensHoraire: true },
      { id: 'g4', type: 'rectangle', centre: a, largeur: 1000, hauteur: 500, angle: 0 },
      { id: 'g5', type: 'zone', centre: a, largeur: 2000, hauteur: 2000, angle: 0, couleur: '#ff0000', transparence: 50 },
      { id: 'g6', type: 'ligne', p1: a, p2: b, epaisseur: 1, couleur: '#000000' },
      { id: 'g7', type: 'cote', p1: a, p2: b, decalage: 300, unite: 'cm', avecUnite: true, valeurFixe: '' },
      { id: 'g8', type: 'clipart', modele: 'baignoire', centre: a, largeur: 1700, hauteur: 750, angle: 0 },
      { id: 'g9', type: 'mur', p1: { x: 0, y: 4000 }, p2: { x: 4000, y: 4000 }, epaisseur: 200, fleche: 800 },
    );
    modifierDocument((d) => ({ ...d, plan: { ...d.plan, pages: [...d.plan.pages, p] } }));
    const doc = lireEtat().document;
    const types = new Map();
    const aller = (n) => (types.set(n.id, n.type), n.enfants.forEach(aller));
    aller(doc.schema);
    doc.plan.libres.forEach(aller);
    const vus = new Map();
    doc.plan.pages.forEach((p, i) => {
      vus.set(`page ${i + 1}`, { page: i, id: null });
      for (const e of p.elements) if (!vus.has(e.type)) vus.set(e.type, { page: i, id: e.id });
      for (const s of p.symboles) {
        const t = `symbole ${types.get(s.noeudId)}`;
        if (!vus.has(t)) vus.set(t, { page: i, id: s.id });
      }
    });
    return [...vus.entries()];
  });
  for (const [sorte, { page: numero, id }] of objets) {
    const choisir = async () => {
      await page.evaluate(
        async ({ numero, id }) => {
          const { lireEtat, changerOnglet } = await import('/src/editeur/etat.ts');
          const plan = await import('/src/plan/etat-plan.ts');
          if (lireEtat().onglet !== 'plan') changerOnglet('plan');
          if (plan.lireEtatPlan().page !== numero) plan.changerPage(numero);
          const voulu = id ? [id] : [];
          if (JSON.stringify(plan.lireEtatPlan().selection) !== JSON.stringify(voulu)) plan.selectionnerPlan(voulu);
        },
        { numero, id },
      );
      const rail = page.locator('nav.proprietes-rail button').first();
      if (await rail.count()) await rail.click().catch(() => {});
      await page.waitForTimeout(30);
    };
    await choisir();
    await remplirTout(() => page.locator('aside.proprietes'), `Plan › ${sorte}`, choisir);
  }
  // Le dossier rempli de valeurs idiotes s'imprime encore.
  const r = await page.evaluate(async () => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const { construirePages, OPTIONS_PAR_DEFAUT } = await import('/src/impression/pages.ts');
    const { versTexte, lireTexte } = await import('/src/modele/fichier.ts');
    const doc = lireEtat().document;
    const pages = construirePages(doc, { ...OPTIONS_PAR_DEFAUT, garde: true, plan: true, journal: true });
    const t = versTexte(doc);
    return {
      faux: pages.filter((p) => /NaN|undefined|Infinity|\[object/.test(p.svg)).map((p) => p.genre),
      relu: versTexte(lireTexte(t).document) === t,
    };
  });
  if (r.faux.length) problemes.push(`pages imprimées avec NaN ou undefined : ${r.faux.join(', ')}`);
  if (!r.relu) problemes.push('dossier changé après enregistrer / rouvrir');
  if (erreurs.length) problemes.push(`fin : ${erreurs.join(' | ')}`);
} catch (e) {
  problemes.push(`l'essai s'est arrêté : ${String(e.message).split('\n')[0]}`);
} finally {
  await navigateur.close();
  await serveur.close();
}
console.log(`\n${saisies} saisies.`);
console.log(problemes.length ? `${problemes.length} problème(s) :\n${problemes.slice(0, 40).join('\n')}` : 'Aucun problème.');
process.exit(problemes.length ? 1 : 0);
