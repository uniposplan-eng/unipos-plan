// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Fenêtres et saisies idiotes (essai de la nuit du 2/11/2026) : dans chaque onglet, chaque bouton
// est cliqué ; s'il ouvre une fenêtre qui a des champs, chaque champ reçoit tour à tour un texte vide,
// un texte très long, des caractères spéciaux, un nombre négatif et un nombre énorme, puis la fenêtre
// est validée (Entrée, puis le bouton « OK », « Créer »… s'il y en a un). Après chaque geste : aucune
// erreur, programme toujours là ; à la fin, le dossier s'imprime et se réenregistre.
//
//   node outils/essai-fenetres.mjs [exemple des guides, immeuble-lambert par défaut]

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium, webkit } from 'playwright';
import { preparerLangue, T } from './commun.mjs';

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXEMPLE = process.argv[2] ?? 'immeuble-lambert';
const ONGLETS = { document: '1', schema: '2', plan: '3', materiel: '4', imprimer: '5', extra: '6' };
const EVITER = new RegExp(`^(${T('Quitter')})$`);
const VALIDER = new RegExp(
  `^(OK|${['Créer', 'Valider', 'Appliquer', 'Ajouter', 'Enregistrer', 'Renommer', 'Placer', 'Importer', 'Attribuer'].map(T).join('|')})`,
);
const VALEURS = ['', 'x'.repeat(300), '<b>&"\'é€</b>', '-5', '99999999999'];

const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1449, strictPort: false } });
await serveur.listen();
const navigateur = await (await import('./navigateur-essai.mjs')).lancerNavigateur(); // MOTEUR=webkit : moteur de Safari
const page = await navigateur.newPage({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
await preparerLangue(page);
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(`page : ${e.message.split('\n')[0]}`));
page.on('console', (m) => m.type() === 'error' && erreurs.push(`console : ${m.text().split('\n')[0].slice(0, 200)}`));
page.on('dialog', (d) => d.accept().catch(() => {}));
page.on('filechooser', (f) => f.setFiles([]).catch(() => {}));

const problemes = [];
let gestes = 0;
let fenetres = 0;

async function ouvrirDossier() {
  await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  await page.evaluate(async (nom) => {
    const { lireTexte } = await import('/src/modele/fichier.ts');
    const { ouvrirDocument } = await import('/src/editeur/etat.ts');
    ouvrirDocument(lireTexte(await (await fetch(`/src/guides/exemples/${nom}.unipos`)).text()).document, null);
  }, EXEMPLE);
  await page.waitForTimeout(300);
}
async function allerA(onglet) {
  for (let i = 0; i < 2; i++) await page.keyboard.press('Escape');
  await page.keyboard.press(`Control+${ONGLETS[onglet]}`);
  await page.waitForTimeout(150);
}
const vivant = async () => {
  if (await page.evaluate(() => location.hash === '#/legende')) {
    await page.goBack();
    await page.waitForTimeout(300);
    return true;
  }
  return page.evaluate(() => !!document.querySelector('nav.onglets-principaux'));
};
async function apres(contexte) {
  gestes++;
  await page.waitForTimeout(60);
  if (erreurs.length) problemes.push(`${contexte} : ${[...new Set(erreurs.splice(0))].join(' | ')}`);
  if (!(await vivant())) {
    problemes.push(`${contexte} : écran blanc`);
    await ouvrirDossier();
    return false;
  }
  return true;
}
const nomDe = (loc) =>
  loc.evaluate((e) =>
    (e.getAttribute('aria-label') || e.textContent || e.getAttribute('title') || e.tagName).trim().replace(/\s+/g, ' ').slice(0, 50),
  );
const champsDe = (zone) =>
  zone.locator('input:visible:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=color]):not([disabled]), textarea:visible');

try {
  await ouvrirDossier();
  for (const onglet of Object.keys(ONGLETS)) {
    await allerA(onglet);
    const boutons = () => page.locator('.editeur button:visible:not([disabled])');
    const n = await boutons().count();
    for (let i = 0; i < n; i++) {
      await allerA(onglet);
      const b = boutons().nth(i);
      if (!(await b.count())) continue;
      const nom = await nomDe(b).catch(() => '?');
      if (EVITER.test(nom) || (await b.evaluate((e) => !!e.closest('nav.onglets-principaux')).catch(() => true))) continue;
      await b.click({ timeout: 1500 }).catch(() => {});
      if (!(await apres(`${onglet} › « ${nom} »`))) continue;
      const fenetre = page.locator('[role="dialog"]:visible').last();
      if (!(await fenetre.count()) || !(await champsDe(fenetre).count())) continue;
      fenetres++;
      const m = await champsDe(fenetre).count();
      console.log(`${onglet} › « ${nom} » : fenêtre avec ${m} champ(s)`);
      for (let j = 0; j < m; j++) {
        for (const v of VALEURS) {
          // Fenêtre rouverte à chaque saisie (la validation la ferme souvent).
          if (!(await page.locator('[role="dialog"]:visible').count())) {
            await allerA(onglet);
            await boutons()
              .nth(i)
              .click({ timeout: 1500 })
              .catch(() => {});
          }
          const f = page.locator('[role="dialog"]:visible').last();
          const c = champsDe(f).nth(j);
          if (!(await c.count())) break;
          const nomc = await nomDe(c).catch(() => '?');
          await c.fill(v, { timeout: 1000 }).catch(() => {});
          await c.press('Enter').catch(() => {});
          if (!(await apres(`${onglet} › « ${nom} » › champ ${j + 1} « ${nomc} » = « ${v.slice(0, 12)} » puis Entrée`))) break;
          const ok = page.locator('[role="dialog"]:visible button:not([disabled])', { hasText: VALIDER }).first();
          if (await ok.count()) {
            const nomok = await nomDe(ok).catch(() => '?');
            await ok.click({ timeout: 1000 }).catch(() => {});
            if (!(await apres(`${onglet} › « ${nom} » › champ ${j + 1} = « ${v.slice(0, 12)} » puis « ${nomok} »`))) break;
          }
        }
      }
      for (let k = 0; k < 3; k++) await page.keyboard.press('Escape');
    }
  }
  const r = await page.evaluate(async () => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const { construirePages, OPTIONS_PAR_DEFAUT } = await import('/src/impression/pages.ts');
    const { versTexte, lireTexte } = await import('/src/modele/fichier.ts');
    const doc = lireEtat().document;
    const pages = construirePages(doc, { ...OPTIONS_PAR_DEFAUT, garde: true, plan: true, journal: true });
    // Clés dans l'ordre alphabétique : seul le contenu compte, pas l'ordre d'écriture (12/12/2026).
    const range = (x) =>
      JSON.stringify(
        JSON.parse(x),
        (k, v) =>
          v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v,
        1,
      );
    const t = range(versTexte(doc));
    return {
      faux: pages.filter((p) => /NaN|undefined|Infinity|\[object/.test(p.svg)).map((p) => p.genre),
      relu: range(versTexte(lireTexte(t).document)) === t,
      diff: (() => {
        const t2 = range(versTexte(lireTexte(t).document));
        let i = 0;
        while (i < t.length && t[i] === t2[i]) i++;
        return `${t.slice(Math.max(0, i - 150), i + 80)}  ///  ${t2.slice(Math.max(0, i - 150), i + 80)}`;
      })(),
    };
  });
  if (r.faux.length) problemes.push(`pages imprimées avec NaN ou undefined : ${r.faux.join(', ')}`);
  if (!r.relu) problemes.push(`dossier changé après enregistrer / rouvrir : ${r.diff}`);
} catch (e) {
  problemes.push(`l'essai s'est arrêté : ${String(e.message).split('\n')[0]}`);
} finally {
  await navigateur.close();
  await serveur.close();
}
console.log(`\n${gestes} gestes, ${fenetres} fenêtres avec des champs.`);
console.log(problemes.length ? `${problemes.length} problème(s) :\n${problemes.slice(0, 40).join('\n')}` : 'Aucun problème.');
process.exit(problemes.length ? 1 : 0);
