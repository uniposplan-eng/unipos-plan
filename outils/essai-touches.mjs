// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Touches et raccourcis (essai de la nuit du 2/11/2026) : dans chaque onglet, sans rien de choisi
// puis avec un élément choisi (schéma : chaque sorte de symbole ; plan : un symbole et un mur),
// chaque touche (Ctrl + chaque lettre et chiffre, Suppr, Retour arrière, flèches, Échap, Entrée,
// Tab, Ctrl+Z / Ctrl+Y). Après chaque touche : aucune erreur, programme toujours là ; à la fin, le
// dossier se dessine, s'imprime et se réenregistre.
//
//   node outils/essai-touches.mjs [exemple des guides, immeuble-lambert par défaut]

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium, webkit } from 'playwright';
import { preparerLangue, T } from './commun.mjs';

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXEMPLE = process.argv[2] ?? 'immeuble-lambert';
const ONGLETS = ['document', 'schema', 'plan', 'imprimer', 'extra'];
// Ctrl+P (impression du navigateur) et Ctrl+W/Q (fermer) : pas essayés.
const TOUCHES = [
  ...'abcdefghijklmnorstuvxyz0123456789'.split('').map((c) => `Control+${c}`),
  'Delete',
  'Backspace',
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Escape',
  'Enter',
  'Tab',
  'Control+Shift+z',
  'r',
  'Space',
];

const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1453, strictPort: false } });
await serveur.listen();
const navigateur = await (await import('./navigateur-essai.mjs')).lancerNavigateur(); // MOTEUR=webkit : moteur de Safari
const page = await navigateur.newPage({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
await preparerLangue(page);
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(`page : ${e.message.split('\n')[0]}`));
page.on('console', (m) => m.type() === 'error' && erreurs.push(`console : ${m.text().split('\n')[0].slice(0, 200)}`));
page.on('dialog', (d) => d.dismiss().catch(() => {}));
page.on('filechooser', (f) => f.setFiles([]).catch(() => {}));

const problemes = [];
let touches = 0;
async function ouvrirDossier() {
  for (let i = 0; i < 3; i++) {
    const ok = await page
      .goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' })
      .then(() => true)
      .catch(() => false);
    if (ok) break;
    await page.waitForTimeout(500);
  }
  await page.evaluate(async (nom) => {
    const { lireTexte } = await import('/src/modele/fichier.ts');
    const { ouvrirDocument } = await import('/src/editeur/etat.ts');
    ouvrirDocument(lireTexte(await (await fetch(`/src/guides/exemples/${nom}.unipos`)).text()).document, null);
  }, EXEMPLE);
  await page.waitForTimeout(300);
}
const vivant = async () => {
  if (await page.evaluate(() => location.hash === '#/legende')) {
    await page.goBack();
    await page.waitForTimeout(300);
  }
  return page.evaluate(() => !!document.querySelector('nav.onglets-principaux'));
};

/** Prépare l'onglet et la sélection, puis essaie chaque touche (la situation est refaite avant chacune). */
async function essayer(contexte, preparer) {
  // Avancement écrit (lancer-essais.mjs annule un essai muet) ; DETAIL=1 : chaque touche.
  console.log(contexte);
  for (const t of TOUCHES) {
    if (process.env.DETAIL) console.log('  ', t);
    // WebKit de Playwright pour Windows : Retour arrière hors d'un champ = page précédente (le vrai
    // Safari et Chrome ne le font plus) ; la page partait et l'essai restait bloqué (nuit du 7/12/2026).
    if (process.env.MOTEUR === 'webkit' && t === 'Backspace') continue;
    await preparer();
    await page.keyboard.press(t).catch(() => {});
    touches++;
    await page.waitForTimeout(60);
    if (erreurs.length) problemes.push(`${contexte} › ${t} : ${[...new Set(erreurs.splice(0))].join(' | ')}`);
    if (!(await vivant())) {
      problemes.push(`${contexte} › ${t} : écran blanc`);
      await ouvrirDossier();
    }
  }
}

try {
  await ouvrirDossier();
  const vers = (onglet) =>
    page.evaluate(async (o) => {
      const e = await import('/src/editeur/etat.ts');
      e.afficherConfiguration(false);
      e.choisirOutil(null);
      if (e.lireEtat().onglet !== o) e.changerOnglet(o);
    }, onglet);
  for (const onglet of ONGLETS) {
    await essayer(`${onglet}, rien de choisi`, async () => {
      await page.keyboard.press('Escape');
      await vers(onglet);
      await page.evaluate(async () => (await import('/src/editeur/etat.ts')).selectionner(null));
    });
  }
  // Schéma : un élément de chaque sorte choisi.
  const sortes = await page.evaluate(async () => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const vus = new Map();
    const aller = (n) => {
      if (n.type !== 'origine' && !vus.has(n.type)) vus.set(n.type, n.id);
      n.enfants.forEach(aller);
    };
    aller(lireEtat().document.schema);
    return [...vus.entries()];
  });
  for (const [sorte, id] of sortes) {
    await essayer(`schéma, ${sorte} choisi`, async () => {
      await page.keyboard.press('Escape');
      await vers('schema');
      await page.evaluate(async (id) => {
        const e = await import('/src/editeur/etat.ts');
        // L'élément a pu être supprimé ou déplacé par la touche précédente : le dossier est rouvert.
        if (!JSON.stringify(e.lireEtat().document.schema).includes(id)) return;
        e.selectionner({ id, branche: false });
      }, id);
    });
    await ouvrirDossier();
  }
  // Plan : chaque élément de la première page choisi (symboles et murs).
  const objets = await page.evaluate(async () => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const p = lireEtat().document.plan.pages[0];
    if (!p) return [];
    const vus = new Map();
    for (const e of p.elements) if (!vus.has(e.type)) vus.set(e.type, e.id);
    for (const s of p.symboles.slice(0, 5)) vus.set(`symbole ${s.noeudId.slice(0, 4)}`, s.id);
    return [...vus.entries()];
  });
  for (const [sorte, id] of objets) {
    await essayer(`plan, ${sorte} choisi`, async () => {
      await page.keyboard.press('Escape');
      await vers('plan');
      await page.evaluate(async (id) => {
        const p = await import('/src/plan/etat-plan.ts');
        if (p.lireEtatPlan().page !== 0) p.changerPage(0);
        p.selectionnerPlan([id]);
      }, id);
    });
    await ouvrirDossier();
  }
  const r = await page.evaluate(async () => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const { construirePages, OPTIONS_PAR_DEFAUT } = await import('/src/impression/pages.ts');
    const { versTexte, lireTexte } = await import('/src/modele/fichier.ts');
    const doc = lireEtat().document;
    const pages = construirePages(doc, { ...OPTIONS_PAR_DEFAUT, garde: true, plan: true });
    const t = versTexte(doc);
    return { faux: pages.some((p) => /NaN|undefined|\[object/.test(p.svg)), relu: versTexte(lireTexte(t).document) === t };
  });
  if (r.faux) problemes.push('pages imprimées avec NaN ou undefined');
  if (!r.relu) problemes.push('dossier changé après enregistrer / rouvrir');
} catch (e) {
  problemes.push(`l'essai s'est arrêté : ${String(e.message).split('\n')[0]}`);
} finally {
  await navigateur.close();
  await serveur.close();
}
console.log(`\n${touches} touches essayées.`);
console.log(problemes.length ? `${problemes.length} problème(s) :\n${problemes.slice(0, 40).join('\n')}` : 'Aucun problème.');
process.exit(problemes.length ? 1 : 0);
