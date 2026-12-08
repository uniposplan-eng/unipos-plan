// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Essai des réglages anciens ou abîmés (17/11/2026). Le programme garde ses réglages dans la
// mémoire du navigateur (localStorage) : une ancienne version, une coupure pendant l'écriture ou
// une main maladroite peuvent y laisser des valeurs d'une autre forme. Pour chaque clé, des valeurs
// abîmées (pas du JSON, vide, null, nombre, texte, liste, objet) et, à partir d'une valeur réelle,
// chaque champ retiré ou remplacé par null, un texte, un nombre négatif, une liste ou un objet.
// À chaque fois : le programme démarre, chaque onglet s'ouvre, la configuration et chacune de ses
// pages s'ouvrent, sans erreur de page ni écran blanc.
//   node outils/essai-reglages-abimes.mjs            (tout)
//   node outils/essai-reglages-abimes.mjs --cles unipos-plan.reglages
import { createServer } from 'vite';
import { chromium, webkit } from 'playwright';
import { lireArguments, racine } from './commun.mjs';

const { options } = lireArguments([]);

// Valeurs réelles (relevées sur la tablette le 16/11, ou celles d'office du programme).
const REELLES = {
  'unipos-plan-feuilles': 'oui',
  'unipos-plan-cote-a-cote': 'oui',
  'unipos-plan-bibliotheque': 'oui',
  'unipos-plan.affichage-bibliotheque': 'complet',
  'unipos-plan.langue': 'fr',
  'unipos-plan.reprise': { cle: 'k9aius-1', dossier: 'Essai 1', nom: 'Essai 1.unipos' },
  'unipos-plan.ajout-guide': {
    poles: 2,
    calibre: 16,
    courbe: 'C',
    pouvoirCoupure: 3,
    cable: true,
    pose: 'paroi',
    typeCable: 'XVB',
    nbConducteurs: 3,
    section: 2.5,
  },
  'unipos-plan.etiquettes.v2': {},
  'unipos-plan.favoris': [],
  'unipos-plan.bibliotheque-perso': [],
  'unipos-plan.sauvegardes': [],
  'unipos-plan.reglages-bibliotheque': {},
  'unipos-plan.atelier.reglages': {},
  'unipos-plan.impression': null, // relevée dans la page (valeur d'office)
  'unipos-plan.reglages': null, // idem
};
const ABIMEES = ['pas du json {', '', 'null', '42', '-1', '"texte"', '[]', '{}', '[null]', '[1,"a",{}]', '{"a":null}', 'true'];
const REMPLACEMENTS = [null, 'x', -1, [], {}];

const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1455, strictPort: false } });
await serveur.listen();
const url = serveur.resolvedUrls.local[0];
const nav = await (await import('./navigateur-essai.mjs')).lancerNavigateur(); // MOTEUR=webkit : moteur de Safari

// Valeurs d'office des réglages et de l'impression, prises dans le programme lui-même.
{
  const p = await (await nav.newContext()).newPage();
  await p.goto(url, { waitUntil: 'networkidle' });
  const v = await p.evaluate(async () => {
    const r = await import('/src/config/reglages.ts');
    return { reglages: r.lireReglages() };
  });
  REELLES['unipos-plan.reglages'] = v.reglages;
  await p.evaluate(async () => (await import('/src/editeur/etat.ts')).changerOnglet('imprimer'));
  await p.waitForTimeout(300);
  // L'onglet Imprimer écrit ses options d'office au premier réglage : on en change une, puis on la remet.
  await p.getByRole('checkbox').first().click();
  await p.getByRole('checkbox').first().click();
  const imp = await p.evaluate(() => localStorage.getItem('unipos-plan.impression'));
  REELLES['unipos-plan.impression'] = imp ? JSON.parse(imp) : { format: 'A4', schema: true };
  await p.context().close();
}

/** Chaque champ (jusqu'à 2 niveaux) retiré ou remplacé. */
function mutations(valeur) {
  const sortie = [];
  const parcourir = (v, chemin) => {
    if (chemin.length >= 2 || v === null || typeof v !== 'object') return;
    for (const k of Object.keys(v)) {
      const ch = [...chemin, k];
      for (const r of [undefined, ...REMPLACEMENTS]) {
        const copie = structuredClone(valeur);
        let o = copie;
        for (const c of chemin) o = o[c];
        if (r === undefined) {
          if (Array.isArray(o)) continue;
          delete o[k];
        } else o[k] = r;
        sortie.push([`${ch.join('.')} = ${r === undefined ? '(retiré)' : JSON.stringify(r)}`, JSON.stringify(copie)]);
      }
      parcourir(v[k], ch);
    }
  };
  parcourir(valeur, []);
  // Liste vide dans la vraie valeur : y mettre des éléments abîmés.
  if (Array.isArray(valeur) && valeur.length === 0)
    for (const e of [null, 'x', 1, {}, { id: null }, { nom: 5, dessin: 'x' }]) sortie.push([`[${JSON.stringify(e)}]`, JSON.stringify([e])]);
  return sortie;
}

const cles = options.cles ? String(options.cles).split(',') : Object.keys(REELLES);
const cas = [];
for (const cle of cles) {
  for (const a of ABIMEES) cas.push([cle, `abîmée ${JSON.stringify(a)}`, a]);
  const v = REELLES[cle];
  if (v !== null && typeof v === 'object') for (const [nom, texte] of mutations(v)) cas.push([cle, nom, texte]);
}
console.log(`${cas.length} cas à essayer.`);

const defauts = [];
let n = 0;
// Quatre essais à la fois, chacun dans son propre navigateur (mémoire séparée).
const file = [...cas];
const ouvrier = async () => {
  const contexte = await nav.newContext({ viewport: { width: 1366, height: 728 } });
  for (let c = file.shift(); c; c = file.shift()) await essayerCas(contexte, c);
  await contexte.close();
};
await Promise.all([ouvrier(), ouvrier(), ouvrier(), ouvrier()]);
console.log(`\n${cas.length} cas, ${defauts.length} défauts.`);
for (const d of defauts) console.log(`  ${d}`);
await nav.close();
await serveur.close();

async function essayerCas(contexte, [cle, nom, texte]) {
  n++;
  const page = await contexte.newPage();
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
  page.on('dialog', (d) => d.dismiss().catch(() => {}));
  await page.addInitScript(
    ([cle, texte]) => {
      if (sessionStorage.getItem('pose')) return;
      sessionStorage.setItem('pose', '1');
      localStorage.clear();
      localStorage.setItem(cle, texte);
    },
    [cle, texte],
  );
  const lieu = [];
  const vivant = () =>
    page
      .evaluate(() => (document.body.innerText ?? '').includes('Extra') || (document.body.innerText ?? '').length > 200)
      .catch(() => false);
  try {
    await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 });
    await page.waitForTimeout(300);
    if (!(await vivant())) lieu.push('écran blanc au démarrage');
    for (const o of ['document', 'schema', 'plan', 'imprimer', 'extra']) {
      const ok = await page
        .evaluate(async (o) => (await import('/src/editeur/etat.ts')).changerOnglet(o), o)
        .then(() => true)
        .catch((e) => (lieu.push(`onglet ${o} : ${e.message.split('\n')[0]}`), false));
      if (ok) await page.waitForTimeout(150);
    }
    // Bibliothèque du schéma : chaque catégorie.
    await page.evaluate(async () => (await import('/src/editeur/etat.ts')).changerOnglet('schema'));
    await page.waitForTimeout(150);
    for (const b of await page.locator('.palette:not(.palette-plan) .palette-rail button').all())
      await b.click({ timeout: 2000 }).catch(() => {});
    // Configuration et chacune de ses pages.
    await page.evaluate(async () => (await import('/src/editeur/etat.ts')).afficherConfiguration(true));
    await page.waitForTimeout(200);
    const fen = page.locator('[role="dialog"]').last();
    if (!(await fen.isVisible().catch(() => false))) lieu.push('configuration pas ouverte');
    else
      for (const b of await fen.locator('nav button, [role="tab"]').all()) {
        await b.click({ timeout: 2000 }).catch(() => {});
        await page.waitForTimeout(80);
      }
    await page.keyboard.press('Escape');
    if (!(await vivant())) lieu.push('écran blanc à la fin');
  } catch (e) {
    lieu.push(`bloqué : ${e.message.split('\n')[0]}`);
  }
  if (erreurs.length || lieu.length) defauts.push(`${cle} | ${nom} : ${[...new Set([...lieu, ...erreurs])].join(' ; ')}`);
  await page.close();
  if (n % 50 === 0) console.log(`${n} / ${cas.length}, ${defauts.length} défauts`);
}
