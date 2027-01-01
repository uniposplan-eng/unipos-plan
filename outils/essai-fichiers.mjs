// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Fichiers abîmés (essai de la nuit du 2/11/2026) : un vrai dossier (exemples des guides) est
// abîmé au hasard (champ retiré, mis à null, remplacé par un nombre, un texte, une liste, un
// objet). À l'ouverture, le programme doit soit refuser avec un message clair (ErreurFichier),
// soit ouvrir un dossier qui se dessine, se numérote, se vérifie, s'imprime et se pose sur le plan.
//
//   node outils/essai-fichiers.mjs [nombre d'essais] [graine]

import { readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'vite';
import { graineDuJour } from './commun.mjs';

const NOMBRE = Number(process.argv[2] ?? 2000);
let graine = graineDuJour(process.argv[3]);
const hasard = () => {
  graine = (graine + 0x6d2b79f5) >>> 0;
  let t = graine;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const un = (l) => l[Math.floor(hasard() * l.length)];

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

const dossier = 'src/guides/exemples';
const sources = readdirSync(dossier)
  .filter((f) => f.endsWith('.unipos'))
  .map((f) => ({ nom: f, json: JSON.parse(readFileSync(`${dossier}/${f}`, 'utf8')) }));

/** Tous les chemins (clé par clé) d'un objet JSON. */
function chemins(x, base = []) {
  if (x === null || typeof x !== 'object') return [base];
  const res = [base];
  for (const k of Object.keys(x)) res.push(...chemins(x[k], [...base, k]));
  return res;
}
const BIZARRES = [null, 0, -1, 1e9, 'abc', '', [], {}, true, [1, 2], { x: 1 }, NaN];

function abimer(json) {
  const copie = structuredClone(json);
  const tous = chemins(copie).filter((c) => c.length);
  const fois = 1 + Math.floor(hasard() * 3);
  const faits = [];
  for (let i = 0; i < fois; i++) {
    const c = un(tous);
    let parent = copie;
    for (const k of c.slice(0, -1)) parent = parent?.[k];
    if (!parent || typeof parent !== 'object') continue;
    const cle = c.at(-1);
    if (hasard() < 0.3) {
      if (Array.isArray(parent)) parent.splice(Number(cle), 1);
      else delete parent[cle];
      faits.push(`retiré ${c.join('.')}`);
    } else {
      const v = un(BIZARRES);
      parent[cle] = v;
      faits.push(`${c.join('.')} = ${JSON.stringify(v)}`);
    }
  }
  return { texte: JSON.stringify(copie), faits };
}

const problemes = new Map();
const signaler = (genre, detail) => {
  const p = problemes.get(genre) ?? { n: 0, ex: [] };
  p.n++;
  if (p.ex.length < 4) p.ex.push(detail);
  problemes.set(genre, p);
};
let refuses = 0;
let ouverts = 0;
for (let k = 0; k < NOMBRE; k++) {
  const src = un(sources);
  const { texte, faits } = abimer(src.json);
  const contexte = `${src.nom} : ${faits.join(' ; ')}`;
  if (process.env.TRACE)
    process.stderr.write(`${k} ${contexte}
`);
  let doc;
  try {
    doc = lireTexte(texte).document;
  } catch (e) {
    if (e instanceof ErreurFichier) refuses++;
    else signaler(`plantage à l’ouverture (${String(e.message).split('\n')[0].slice(0, 80)})`, contexte);
    continue;
  }
  ouverts++;
  const etape = (genre, f) => {
    try {
      return f();
    } catch (e) {
      signaler(
        `plantage : ${genre} (${String(e.message).split('\n')[0].slice(0, 80)})`,
        `${contexte} | ${String(e.stack).split('\n')[1]?.trim()}`,
      );
      return undefined;
    }
  };
  // Comme le programme à l'ouverture.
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
  if (k % 10 === 0) etape('impression', () => construirePages(doc, { ...OPTIONS_PAR_DEFAUT, plan: true, garde: true, journal: true }));
  const t2 = etape('enregistrement', () => versTexte(doc));
  if (t2) etape('réouverture', () => lireTexte(t2));
}
await s.close();
console.log(`${NOMBRE} fichiers abîmés : ${refuses} refusés avec un message, ${ouverts} ouverts.`);
if (!problemes.size) console.log('Aucun problème.');
for (const [g, p] of [...problemes].sort((a, b) => b[1].n - a[1].n)) {
  console.log(`\n${g} : ${p.n} fois`);
  for (const x of p.ex) console.log(`   ${x.slice(0, 300)}`);
}
process.exitCode = problemes.size ? 1 : 0;
