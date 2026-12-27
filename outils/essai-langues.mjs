// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Essai des langues dans un navigateur invisible : le logiciel est ouvert en néerlandais puis en
// allemand, avec un dossier d'exemple ; chaque onglet, la configuration, chaque catégorie de la
// bibliothèque et les pages du PDF sont parcourus. Signale :
// - tout texte affiché resté en français (identique à un texte français qui a une traduction) ;
// - tout texte qui déborde de sa case (bouton, onglet, étiquette).
//   node outils/essai-langues.mjs            (les deux langues)
//   node outils/essai-langues.mjs de
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium, webkit } from 'playwright';
import fs from 'node:fs';
import { bilan } from './traductions.mjs';

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const langues = process.argv.slice(2).length ? process.argv.slice(2) : ['nl', 'de'];
const b = bilan();
// Textes français dont la traduction est différente : les retrouver à l'écran est une erreur.
const francais = {};
for (const l of langues)
  francais[l] =
    l === 'fr' ? [] : [...b.parEmpreinte].filter(([e, fr]) => b.langues[l].d[e] !== fr && fr.trim().length > 2).map(([, fr]) => fr.trim());

// Textes écrits dans le dossier d'exemple (noms de pièces, de circuits…) : ce sont des données,
// laissées telles qu'elles ont été écrites, en français.
const donnees = new Set();
const ramasser = (v) => (typeof v === 'string' ? donnees.add(v.trim()) : v && typeof v === 'object' && Object.values(v).forEach(ramasser));
ramasser(JSON.parse(fs.readFileSync(path.join(racine, 'src/guides/exemples/maison-dupont.unipos'), 'utf8')));
// Nom du choix de langue, écrit exprès dans les trois langues.
donnees.add('Langue / Taal / Sprache');

// Mots qui n'existent que dans les textes français (jamais dans une traduction, ni dans le dossier d'exemple) :
// un nom composé à moitié traduit (« Kabel encastré », légende, 24/12/2026) ou un texte jamais passé par t()
// n'est pas une phrase entière connue, mais un de ses mots le trahit.
const motsDe = (t) => t.toLowerCase().match(/\p{L}{4,}/gu) ?? [];
const motsDonnees = new Set([...donnees].flatMap(motsDe));
const mots = {};
for (const l of langues) {
  const traduits = new Set(Object.values(b.langues[l]?.d ?? {}).flatMap(motsDe));
  mots[l] =
    l === 'fr' ? [] : [...new Set([...b.parEmpreinte.values()].flatMap(motsDe))].filter((m) => !traduits.has(m) && !motsDonnees.has(m));
}

const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1444, strictPort: false } });
await serveur.listen();
const nav = await (await import('./navigateur-essai.mjs')).lancerNavigateur(); // MOTEUR=webkit : moteur de Safari
let total = 0;
for (const l of langues) {
  const page = await nav.newPage({ viewport: { width: 1600, height: 1000 } });
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
  page.on('dialog', (d) => d.dismiss().catch(() => {}));
  await page.addInitScript((l) => localStorage.setItem('unipos-plan.langue', l), l);
  await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  const restes = new Map();
  const debords = new Set();
  const relever = async (ou) => {
    const r = await page.evaluate(
      ([fr, mots]) => {
        const ensemble = new Set(fr);
        const seuls = new Set(mots);
        const reste = (t) => ensemble.has(t) || (t.toLowerCase().match(/\p{L}{4,}/gu) ?? []).some((m) => seuls.has(m));
        const vus = [];
        const marcheur = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let n = marcheur.nextNode(); n; n = marcheur.nextNode()) {
          const t = (n.textContent ?? '').trim();
          if (
            t &&
            reste(t) &&
            !n.parentElement?.closest('script, style') &&
            n.parentElement?.closest('[contenteditable], input, textarea') == null
          )
            vus.push(t);
        }
        for (const e of document.querySelectorAll('[title], [aria-label], [placeholder]'))
          for (const a of ['title', 'aria-label', 'placeholder']) {
            const v = e.getAttribute(a)?.trim();
            if (v && reste(v)) vus.push(`[${a}] ${v}`);
          }
        // Débordements : texte plus large que sa case (boutons, onglets, étiquettes de champ).
        const debords = [];
        for (const e of document.querySelectorAll('button, label, nav a, h2, h3, h4, .palette-legende, th, td')) {
          const s = getComputedStyle(e);
          if (e.offsetParent === null || s.overflow === 'visible' || s.textOverflow === 'ellipsis') continue;
          // Icônes des catégories (colonne de la bibliothèque) : dessin de 34 px dans un bouton de 40,
          // rien de coupé, mais scrollWidth compte 43 (fausse alerte « kWh » et « », 6/12/2026).
          if (e.closest('.palette-rail')) continue;
          if (e.scrollWidth > e.clientWidth + 2) debords.push((e.textContent ?? '').trim().slice(0, 60));
        }
        return { vus, debords };
      },
      [francais[l], mots[l]],
    );
    for (const v of r.vus) if (!donnees.has(v.replace(/^\[[a-z-]+\] /, ''))) restes.set(v, ou);
    r.debords.forEach((d) => debords.add(d));
  };
  const etat = (f, ...a) => page.evaluate(async ([f, a]) => (await import('/src/editeur/etat.ts'))[f](...a), [f, a]);
  // Dossier d'exemple : le schéma, le plan et les étiquettes ont du contenu.
  await page.evaluate(async () => {
    const { lireTexte } = await import('/src/modele/fichier.ts');
    const { ouvrirDocument } = await import('/src/editeur/etat.ts');
    ouvrirDocument(lireTexte(await (await fetch('/src/guides/exemples/maison-dupont.unipos')).text()).document, null);
  });
  for (const o of ['document', 'schema', 'plan', 'materiel', 'imprimer', 'extra', 'personnalisation']) {
    await etat('changerOnglet', o);
    await page.waitForTimeout(400);
    await relever(`onglet ${o}`);
    if (o === 'personnalisation') {
      // Tiroirs fermés d'office : tous ouverts, pour mesurer chaque texte.
      await page.evaluate(() => document.querySelectorAll('.onglet-personnalisation details').forEach((d) => (d.open = true)));
      await page.waitForTimeout(300);
      await relever('personnalisation ouverte');
    }
    if (o === 'schema') {
      // Chaque catégorie de la bibliothèque, et le premier dossier de chacune.
      const cats = await page.locator('.palette-rail button').count();
      for (let i = 0; i < Math.min(cats, 20); i++) {
        await page
          .locator('.palette-rail button')
          .nth(i)
          .click()
          .catch(() => {});
        await page.waitForTimeout(120);
        const dossier = page.locator('.palette-dossier').first();
        if (await dossier.count()) await dossier.click().catch(() => {});
        await page.waitForTimeout(120);
        await relever(`bibliothèque ${i}`);
      }
      // Panneau des propriétés : un élément de chaque sorte du schéma.
      const ids = await page.evaluate(async () => {
        const { lireEtat } = await import('/src/editeur/etat.ts');
        const vus = new Map();
        const tour = (n) => {
          if (!vus.has(n.type)) vus.set(n.type, n.id);
          n.enfants.forEach(tour);
        };
        tour(lireEtat().document.schema);
        return [...vus.values()];
      });
      for (const id of ids) {
        await etat('selectionner', { id, branche: false });
        await page.waitForTimeout(120);
        await relever('propriétés');
      }
      await etat('selectionner', null);
    }
    if (o === 'plan') {
      // Chaque catégorie de la colonne du plan, et un élément de chaque sorte sélectionné.
      const cats = await page.locator('.palette-plan .palette-rail button').count();
      for (let i = 0; i < cats; i++) {
        await page
          .locator('.palette-plan .palette-rail button')
          .nth(i)
          .click()
          .catch(() => {});
        await page.waitForTimeout(120);
        await relever(`plan, catégorie ${i}`);
      }
      const elements = await page.evaluate(async () => {
        const { lireEtatPlan } = await import('/src/plan/etat-plan.ts');
        const { lireEtat } = await import('/src/editeur/etat.ts');
        const page = lireEtat().document.plan.pages[0];
        const vus = new Map();
        for (const e of page.elements) if (!vus.has(e.type)) vus.set(e.type, e.id);
        if (page.symboles[0]) vus.set('symbole', page.symboles[0].id);
        void lireEtatPlan;
        return [...vus.values()];
      });
      for (const id of elements) {
        await page.evaluate(async (id) => (await import('/src/plan/etat-plan.ts')).selectionnerPlan([id]), id);
        await page.waitForTimeout(120);
        await relever('plan, propriétés');
      }
      await page.evaluate(async () => (await import('/src/plan/etat-plan.ts')).selectionnerPlan([]));
    }
  }
  await etat('afficherConfiguration', true);
  await page.waitForTimeout(300);
  for (const p of await page.locator('.config-onglets button').all()) {
    await p.click();
    await page.waitForTimeout(150);
    await relever('configuration');
  }
  await etat('afficherConfiguration', false);
  // Page « Légende des symboles » (onglet Extra).
  await page.evaluate(() => (location.hash = '#/legende'));
  await page.waitForTimeout(800);
  await relever('légende');
  await page.evaluate(() => (location.hash = '#/'));
  await page.waitForTimeout(300);
  // Pages du PDF (dessins SVG) : textes restés en français.
  const pdf = await page.evaluate(
    async ([fr, mots]) => {
      const { construirePages, OPTIONS_PAR_DEFAUT } = await import('/src/impression/pages.ts');
      const { lireEtat } = await import('/src/editeur/etat.ts');
      let pages = [];
      try {
        pages = construirePages(lireEtat().document, {
          ...OPTIONS_PAR_DEFAUT,
          schema: true,
          listeCircuits: true,
          legende: true,
          plan: true,
          journal: true,
          garde: true,
          date: true,
          tension: true,
          schemaTerre: true,
        });
      } catch (e) {
        return { erreur: String(e) };
      }
      const ensemble = new Set(fr);
      const seuls = new Set(mots);
      const vus = new Set();
      const d = new DOMParser();
      for (const p of pages)
        for (const t of d.parseFromString(p.svg, 'image/svg+xml').querySelectorAll('text, tspan')) {
          const x = (t.textContent ?? '').trim();
          if (ensemble.has(x) || (x.toLowerCase().match(/\p{L}{4,}/gu) ?? []).some((m) => seuls.has(m))) vus.add(x);
        }
      // Le vrai PDF : aucune lettre ne doit manquer dans la police (guillemets „ “, ß, ë…).
      const { creerPdf } = await import('/src/impression/pdf.ts');
      let absentes = 0;
      await creerPdf(pages, undefined, (n) => (absentes = n));
      return { pages: pages.length, vus: [...vus], absentes };
    },
    [francais[l], mots[l]],
  );
  if (pdf.vus) pdf.vus.filter((v) => !donnees.has(v)).forEach((v) => restes.set(v, 'PDF'));
  console.log(
    `\n=== ${l} : ${restes.size} textes restés en français, ${debords.size} débordements, ${erreurs.length} erreurs de page, PDF ${pdf.pages ?? pdf.erreur} pages, ${pdf.absentes ?? '?'} lettres absentes de la police`,
  );
  for (const [t, ou] of restes) console.log(`  [${ou}] ${t}`);
  for (const d of debords) console.log(`  débordement : ${d}`);
  for (const e of erreurs) console.log(`  erreur : ${e}`);
  total += restes.size + erreurs.length + (pdf.absentes ?? 1);
  await page.close();
}
await nav.close();
await serveur.close();
process.exit(total ? 1 : 0);
