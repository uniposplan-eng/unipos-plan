// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Anciens fichiers (17/11/2026) : chaque dossier .unipos écrit par une ancienne version du
// programme (toutes les versions de chaque fichier dans l'historique de Git, plus les dossiers
// trouvés dans exemples, essais et OneDrive\UniPos Plan, lus sans jamais les modifier) est ouvert
// par la version actuelle. Vérifié : il s'ouvre, rien ne se perd (même nombre d'éléments dans le
// schéma et sur chaque page du plan), il se dessine, se numérote, se vérifie, s'imprime, se pose
// sur le plan, et un enregistrement suivi d'une réouverture redonne exactement le même dossier.
//
//   node outils/essai-anciens-fichiers.mjs
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer } from 'vite';

const s = await createServer({ root: process.cwd(), logLevel: 'error', server: { middlewareMode: true } });
const charger = (f) => s.ssrLoadModule(f);
const { lireTexte, versTexte, ErreurFichier } = await charger('/src/modele/fichier.ts');
const { disposer } = await charger('/src/schema/disposition.ts');
const { numeroter } = await charger('/src/modele/numerotation.ts');
const { listeCoffrets } = await charger('/src/modele/coffrets.ts');
const { verifier } = await charger('/src/verification/regles.ts');
const { construirePages, OPTIONS_PAR_DEFAUT, casesEtiquettes, legende } = await charger('/src/impression/pages.ts');
const { placables, dessinerPoses, etatPlacements } = await charger('/src/plan/symboles-plan.ts');
const { elementsVersSvg, boitePage } = await charger('/src/plan/rendu.ts');
const { rangerCoffret } = await charger('/src/modele/arbre.ts');

// 1. Toutes les versions de chaque .unipos dans l'historique de Git (dédoublonnées par contenu).
const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 1 << 28 });
const sources = new Map(); // empreinte → { nom, texte }
for (const ligne of git('log', '--all', '--format=@@%h %ad', '--date=short', '--name-only', '--', '*.unipos').split('@@')) {
  const [tete, ...fichiers] = ligne.trim().split('\n');
  const [commit, date] = (tete ?? '').split(' ');
  for (const f of fichiers.filter(Boolean)) {
    let blob;
    try {
      blob = git('rev-parse', `${commit}:${f}`).trim();
    } catch {
      continue; // fichier retiré dans ce commit
    }
    if (!sources.has(blob)) sources.set(blob, { nom: `git ${date} ${commit} ${f}`, texte: git('cat-file', 'blob', blob) });
  }
}
const deGit = sources.size;
// 2. Dossiers sur le disque (lus seulement).
const dossiers = [path.resolve('../exemples'), path.resolve('../essais'), path.join(os.homedir(), 'OneDrive', 'UniPos Plan')];
const parcourir = (d) => {
  for (const n of readdirSync(d)) {
    const p = path.join(d, n);
    const st = statSync(p);
    if (st.isDirectory()) parcourir(p);
    else if (n.endsWith('.unipos')) {
      const texte = readFileSync(p, 'utf8');
      sources.set(`disque:${p}`, { nom: `disque ${path.relative(path.resolve('..'), p)}`, texte });
    }
  }
};
for (const d of dossiers) if (existsSync(d)) parcourir(d);
console.log(`${sources.size} dossiers à rouvrir (${deGit} versions tirées de Git, ${sources.size - deGit} sur le disque).`);

const compterNoeuds = (n) =>
  n && typeof n === 'object' ? 1 + (Array.isArray(n.enfants) ? n.enfants.reduce((a, e) => a + compterNoeuds(e), 0) : 0) : 0;
const problemes = [];
let ouverts = 0;
let refuses = 0;
const avertis = new Map();
for (const { nom, texte } of sources.values()) {
  const signaler = (quoi) => problemes.push(`${nom} : ${quoi}`);
  let lecture;
  try {
    lecture = lireTexte(texte);
  } catch (e) {
    if (e instanceof ErreurFichier) {
      refuses++;
      signaler(`refusé (${e.message})`);
    } else signaler(`plantage à l’ouverture (${String(e.message).split('\n')[0]})`);
    continue;
  }
  ouverts++;
  for (const a of lecture.avertissements ?? []) avertis.set(a, (avertis.get(a) ?? 0) + 1);
  let doc = lecture.document;
  const brut = JSON.parse(texte.replace(/^﻿/, ''));
  // Rien de perdu.
  const avant = compterNoeuds(brut.schema);
  const apres = compterNoeuds(doc.schema);
  if (avant !== apres) signaler(`schéma : ${avant} éléments dans le fichier, ${apres} ouverts`);
  const pagesBrutes = Array.isArray(brut.plan?.pages) ? brut.plan.pages : [];
  // Très vieux dossier sans plan : le programme y met une page vide (normal).
  const pageVideAjoutee = pagesBrutes.length === 0 && doc.plan.pages.length === 1 && doc.plan.pages[0].elements.length === 0;
  if (pagesBrutes.length !== doc.plan.pages.length && !pageVideAjoutee)
    signaler(`plan : ${pagesBrutes.length} pages dans le fichier, ${doc.plan.pages.length} ouvertes`);
  pagesBrutes.forEach((p, i) => {
    const a = Array.isArray(p?.elements) ? p.elements.length : 0;
    const b = doc.plan.pages[i]?.elements.length ?? 0;
    if (a !== b) signaler(`plan, page ${i + 1} : ${a} éléments dans le fichier, ${b} ouverts`);
  });
  const etape = (genre, f) => {
    try {
      return f();
    } catch (e) {
      signaler(`plantage : ${genre} (${String(e.message).split('\n')[0].slice(0, 90)})`);
      return undefined;
    }
  };
  // Comme le programme à l'ouverture et à l'usage.
  const schema = etape('rangement du coffret', () => rangerCoffret(doc.schema)) ?? doc.schema;
  doc = { ...doc, schema };
  for (const c of etape('liste des coffrets', () => listeCoffrets(schema)) ?? [])
    etape('dessin du schéma', () => disposer(schema, { coffret: c.id }));
  const reperes = etape('numérotation', () => numeroter(schema));
  etape('vérification RGIE', () => verifier(schema, doc.infos?.installation?.nature, '', doc.infos?.reseau));
  if (reperes) {
    etape('étiquettes', () => casesEtiquettes(schema, reperes));
    const pl = etape('plan', () => placables(schema, doc.plan.libres, reperes));
    if (pl) {
      const index = new Map(pl.map((p) => [p.noeud.id, p]));
      for (const pg of doc.plan.pages) {
        etape('symboles du plan', () => dessinerPoses(pg, index, new Set(index.keys())));
        etape('dessin du plan', () => elementsVersSvg(pg.elements, { k: 1, transparent: false }));
        etape('cadre de la page', () => boitePage(pg));
      }
      etape('pages posées', () => etatPlacements(doc.plan, index));
    }
  }
  etape('légende', () => legende(schema));
  for (const format of ['A4', 'A3'])
    etape(`impression ${format}`, () => construirePages(doc, { ...OPTIONS_PAR_DEFAUT, format, plan: true, garde: true, journal: true }));
  // Enregistrer puis rouvrir : exactement le même dossier, et stable.
  const t1 = etape('enregistrement', () => versTexte(lecture.document));
  if (t1) {
    const t2 = etape('réouverture', () => versTexte(lireTexte(t1).document));
    if (t2 && t1 !== t2) signaler('enregistré puis rouvert : le dossier change');
  }
}
await s.close();
console.log(`${ouverts} ouverts, ${refuses} refusés avec un message.`);
if (avertis.size) {
  console.log('\nAvertissements à l’ouverture :');
  for (const [a, n] of avertis) console.log(`  ${n} × ${a}`);
}
console.log(problemes.length ? `\n${problemes.length} problèmes :` : '\nAucun problème.');
for (const p of problemes) console.log(`  ${p}`);
