// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Fichiers Trikker abîmés (essai de la nuit du 2/11/2026) : les .trik du dossier exemples sont lus
// (jamais modifiés), abîmés EN MÉMOIRE (valeur remplacée, balise retirée, fichier coupé), puis
// importés. L'import doit refuser avec un message ou donner un dossier qui se dessine, se numérote,
// se pose sur le plan et s'enregistre. Rien n'est écrit sur le disque.
//
//   node outils/essai-trik.mjs [nombre d'essais] [graine]

import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { Window } from 'happy-dom';
import { createServer } from 'vite';
import { graineDuJour } from './commun.mjs';

const NOMBRE = Number(process.argv[2] ?? 600);
let graine = graineDuJour(process.argv[3]);
const hasard = () => {
  graine = (graine + 0x6d2b79f5) >>> 0;
  let t = graine;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const un = (l) => l[Math.floor(hasard() * l.length)];

globalThis.DOMParser ??= new Window().DOMParser;
const s = await createServer({ root: process.cwd(), logLevel: 'error', server: { middlewareMode: true } });
const charger = (f) => s.ssrLoadModule(f);
const { importerTrik } = await charger('/src/import/trik.ts');
const { versTexte, lireTexte } = await charger('/src/modele/fichier.ts');
const { disposer } = await charger('/src/schema/disposition.ts');
const { numeroter } = await charger('/src/modele/numerotation.ts');
const { listeCoffrets } = await charger('/src/modele/coffrets.ts');
const { placables, dessinerPoses } = await charger('/src/plan/symboles-plan.ts');
const { elementsVersSvg } = await charger('/src/plan/rendu.ts');
const { rangerCoffret } = await charger('/src/modele/arbre.ts');
// LANGUE=nl ou de : messages et textes posés par l'import dans cette langue.
if (process.env.LANGUE) {
  const { reglerLangueEssai } = await charger('/src/langues/index.ts');
  reglerLangueEssai(
    process.env.LANGUE,
    JSON.parse((await import('node:fs')).readFileSync(`src/langues/${process.env.LANGUE}.json`, 'utf8')),
  );
}

const dossier = path.resolve('..', 'exemples');
const sources = readdirSync(dossier)
  .filter((f) => f.endsWith('.trik'))
  .map((f) => ({ nom: f, texte: readFileSync(path.join(dossier, f), 'utf8') }));
const BIZARRES = ['', '-1', '0', '999999999', 'abc', 'NaN', '1e400', '&amp;', '3,5', ' '];

function abimer(texte) {
  const geste = hasard();
  if (geste < 0.1) {
    const n = Math.floor(hasard() * texte.length);
    return { t: texte.slice(0, n), fait: `coupé à ${n}` };
  }
  if (geste < 0.4) {
    // Une balise ouvrante retirée (le XML devient souvent invalide).
    const balises = [...texte.matchAll(/<[A-Za-z][^>]*>/g)];
    const b = un(balises);
    return b
      ? { t: texte.slice(0, b.index) + texte.slice(b.index + b[0].length), fait: `balise retirée ${b[0].slice(0, 40)}` }
      : { t: texte, fait: '' };
  }
  // Valeurs remplacées (attributs ou texte entre balises).
  let t = texte;
  const faits = [];
  for (let i = 0; i < 1 + Math.floor(hasard() * 4); i++) {
    const valeurs = [...t.matchAll(/="([^"]*)"|>([^<>]{1,40})</g)];
    const v = un(valeurs);
    if (!v) break;
    const nouveau = un(BIZARRES);
    const remplace = v[1] !== undefined ? `="${nouveau}"` : `>${nouveau}<`;
    t = t.slice(0, v.index) + remplace + t.slice(v.index + v[0].length);
    faits.push(`${v[0].slice(0, 30)} → ${remplace}`);
  }
  return { t, fait: faits.join(' ; ') };
}

const problemes = new Map();
const signaler = (genre, detail) => {
  const p = problemes.get(genre) ?? { n: 0, ex: [] };
  p.n++;
  if (p.ex.length < 4) p.ex.push(detail);
  problemes.set(genre, p);
};
let refuses = 0;
const messagesRefus = new Set();
let ouverts = 0;
for (let k = 0; k < NOMBRE; k++) {
  const src = un(sources);
  const { t, fait } = abimer(src.texte);
  const contexte = `${src.nom} : ${fait}`;
  let doc;
  try {
    doc = importerTrik(t).document;
  } catch (e) {
    if (/trik|Trikker|fichier|lire|illisible/i.test(e.message)) {
      refuses++;
      messagesRefus.add(e.message);
    } else
      signaler(
        `plantage à l’import (${String(e.message).split('\n')[0].slice(0, 90)})`,
        `${contexte} | ${String(e.stack).split('\n')[1]?.trim()}`,
      );
    continue;
  }
  ouverts++;
  const etape = (genre, f) => {
    try {
      return f();
    } catch (e) {
      signaler(
        `plantage : ${genre} (${String(e.message).split('\n')[0].slice(0, 90)})`,
        `${contexte} | ${String(e.stack).split('\n')[1]?.trim()}`,
      );
      return undefined;
    }
  };
  const schema = etape('rangement', () => rangerCoffret(doc.schema)) ?? doc.schema;
  for (const c of etape('coffrets', () => listeCoffrets(schema)) ?? [])
    etape('dessin du schéma', () => disposer(schema, { coffret: c.id }));
  const reperes = etape('numérotation', () => numeroter(schema));
  if (reperes) {
    const pl = etape('plan', () => placables(schema, doc.plan.libres, reperes));
    if (pl) {
      const index = new Map(pl.map((p) => [p.noeud.id, p]));
      for (const pg of doc.plan.pages) {
        etape('symboles du plan', () => dessinerPoses(pg, index, new Set(index.keys())));
        etape('dessin du plan', () => elementsVersSvg(pg.elements, { k: 1, transparent: false }));
      }
    }
  }
  const texte = etape('enregistrement', () => versTexte({ ...doc, schema }));
  if (texte) etape('réouverture', () => lireTexte(texte));
}
await s.close();
console.log(
  `${NOMBRE} fichiers Trikker abîmés (${sources.length} fichiers de départ) : ${refuses} refusés avec un message, ${ouverts} importés.`,
);
if (!problemes.size) console.log('Aucun problème.');
for (const [g, p] of [...problemes].sort((a, b) => b[1].n - a[1].n)) {
  console.log(`\n${g} : ${p.n} fois`);
  for (const x of p.ex) console.log(`   ${x.slice(0, 300)}`);
}
process.exitCode = problemes.size ? 1 : 0;
if (process.env.LANGUE) console.log(`Messages de refus (${process.env.LANGUE}) :\n  ${[...messagesRefus].join('\n  ')}`);
