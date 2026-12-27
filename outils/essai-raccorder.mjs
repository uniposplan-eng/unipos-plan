// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// « Attribuer à » et « Assembler » du plan en masse (essai de la nuit du 2/11/2026) : partant de
// chaque exemple des guides, avec des symboles « à raccorder » de chaque sorte, des milliers de
// gestes tirés au hasard (graine fixe) : symboles choisis (à raccorder ou déjà dans le schéma),
// circuit existant ou nouveau, ligne, différentiel. Après chaque geste : aucun élément perdu ni en
// double, le schéma se dessine, se numérote et se réenregistre.
//
//   node outils/essai-raccorder.mjs [gestes par exemple] [graine]

import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { graineDuJour } from './commun.mjs';

const GESTES = Number(process.argv[2] ?? 300);
const GRAINE = graineDuJour(process.argv[3]);
const s = await createServer({ root: process.cwd(), logLevel: 'error', server: { middlewareMode: true } });
const L = (f) => s.ssrLoadModule(f);
const { creerNoeud } = await L('/src/modele/document.ts');
const { versTexte, lireTexte } = await L('/src/modele/fichier.ts');
const { parcourir, rangerCoffret } = await L('/src/modele/arbre.ts');
const { numeroter } = await L('/src/modele/numerotation.ts');
const { disposer } = await L('/src/schema/disposition.ts');
const { placables } = await L('/src/plan/symboles-plan.ts');
const r = await L('/src/plan/raccorder.ts');

let graine = GRAINE >>> 0;
const hasard = () => {
  graine = (graine + 0x6d2b79f5) >>> 0;
  let t = graine;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const un = (l) => l[Math.floor(hasard() * l.length)];
const DEFAUTS = { calibrePrises: 20, calibreEclairage: 16, typeCable: 'XVB' };
const ENTREES = r.GROUPES_RACCORDER.flatMap((g) => g.entrees);

const problemes = new Map();
function signaler(genre, detail) {
  const p = problemes.get(genre) ?? { nombre: 0, exemples: [] };
  p.nombre++;
  if (p.exemples.length < 4) p.exemples.push(detail);
  problemes.set(genre, p);
}
/** Identifiants du dossier (schéma et symboles à raccorder), avec leur nombre d'apparitions. */
function inventaire(d) {
  const ids = new Map();
  const compter = (n) => ids.set(n.id, (ids.get(n.id) ?? 0) + 1);
  parcourir(d.schema, compter);
  for (const l of d.plan.libres) parcourir(l, compter);
  return ids;
}

const dossier = path.join(process.cwd(), 'src/guides/exemples');
let total = 0;
for (const nom of readdirSync(dossier).filter((f) => f.endsWith('.unipos'))) {
  let d = lireTexte(readFileSync(path.join(dossier, nom), 'utf8')).document;
  // Des symboles « à raccorder » de chaque sorte.
  const libres = ENTREES.flatMap((e) => [creerNoeud(e.type, e.proprietes), creerNoeud(e.type, e.proprietes)]);
  d = { ...d, plan: { ...d.plan, libres: [...d.plan.libres, ...libres] } };
  // Avancement écrit (essais jamais muets, règle du 18/11/2026 : le lanceur annule après 10 min sans rien).
  console.log(`  ${nom} : ${GESTES} gestes…`);
  for (let k = 0; k < GESTES; k++) {
    const contexte = `[${nom}, geste ${k}, graine ${GRAINE}]`;
    const avant = inventaire(d);
    const candidats = [];
    parcourir(d.schema, (n) => r.reattribuable(n) && candidats.push(n.id));
    for (const l of d.plan.libres) if (l.proprietes.aRaccorder) candidats.push(l.id);
    if (!candidats.length) break;
    const ids = Array.from({ length: 1 + Math.floor(hasard() * 3) }, () => un(candidats));
    let apres;
    let geste;
    try {
      if (hasard() < 0.25) {
        geste = 'assembler';
        apres = r.assembler(d, ids.slice(0, 2));
      } else {
        const circuits = r.circuitsExistants(d.schema);
        const cible = hasard() < 0.6 && circuits.length ? un(circuits).protectionId : null;
        let ligne;
        if (cible && hasard() < 0.5) {
          const lignes = r.lignesCircuit(d.schema, cible);
          ligne = hasard() < 0.3 || !lignes.length ? 'nouvelle' : un(lignes).id;
        }
        let sous;
        if (!cible && hasard() < 0.5) {
          const diffs = r.differentielsPossibles(d.schema);
          sous = hasard() < 0.3 || !diffs.length ? r.NOUVEAU_DIFFERENTIEL : un(diffs).id;
        }
        geste = `attribuer ${ids.length} à ${cible ? 'un circuit existant' : 'un nouveau circuit'}${ligne ? ` (ligne ${ligne === 'nouvelle' ? 'nouvelle' : 'existante'})` : ''}${sous ? ` (sous ${sous === r.NOUVEAU_DIFFERENTIEL ? 'nouveau différentiel' : 'un différentiel'})` : ''}`;
        apres = r.attribuer(d, ids, cible, DEFAUTS, ligne, sous);
      }
      apres = { ...apres, schema: rangerCoffret(apres.schema) };
    } catch (e) {
      signaler(
        `plantage : ${geste}`,
        `${contexte} ${String(e?.stack ?? e)
          .split('\n')
          .slice(0, 5)
          .join(' | ')}`,
      );
      continue;
    }
    total++;
    const maintenant = inventaire(apres);
    // Câble dont tous les points sont partis ailleurs : retiré exprès (règle du 5/12/2026, raccorder.ts).
    const partis = new Set(ids);
    const cableVide = (id) => {
      let c;
      parcourir(d.schema, (n) => n.id === id && (c = n));
      return c?.type === 'cable' && c.enfants.length > 0 && c.enfants.every((e) => partis.has(e.id));
    };
    // Point ponté parti : le câble qui y menait rejoint directement le suivant, les deux n'en font plus qu'un.
    const cableRejoint = (id) => {
      let rejoint = false;
      parcourir(d.schema, (n) => {
        const point = n.type === 'cable' && n.enfants.length === 1 ? n.enfants[0] : null;
        if (point && partis.has(point.id) && point.enfants.length === 1 && point.enfants[0].id === id)
          rejoint = point.enfants[0].type === 'cable' && maintenant.has(n.id);
      });
      return rejoint;
    };
    for (const [id] of avant)
      if (!maintenant.has(id) && !cableVide(id) && !cableRejoint(id)) {
        let type = '?';
        parcourir(d.schema, (n) => n.id === id && (type = n.type));
        for (const l of d.plan.libres) parcourir(l, (n) => n.id === id && (type = `${n.type} (à raccorder)`));
        signaler(`élément perdu : ${geste.replace(/\d+/, 'n')}`, `${contexte} ${type}`);
      }
    for (const [id, n] of maintenant) if (n > 1) signaler(`élément en double : ${geste.replace(/\d+/, 'n')}`, `${contexte} ${id}`);
    try {
      disposer(apres.schema);
      const rep = numeroter(apres.schema);
      placables(apres.schema, apres.plan.libres, rep);
      const t = versTexte(apres);
      if (versTexte(lireTexte(t).document) !== t) signaler('dossier changé après enregistrer / rouvrir', `${contexte} ${geste}`);
    } catch (e) {
      signaler(`plantage après : ${geste}`, `${contexte} ${String(e?.message ?? e).slice(0, 200)}`);
    }
    d = apres;
  }
}
console.log(`${total} gestes « Attribuer à » / « Assembler », graine ${GRAINE}.`);
if (!problemes.size) console.log('Aucun problème.');
for (const [genre, p] of [...problemes].sort((a, b) => b[1].nombre - a[1].nombre)) {
  console.log(`\n${genre} : ${p.nombre} fois`);
  for (const x of p.exemples) console.log(`   ${x.slice(0, 400)}`);
}
await s.close();
process.exitCode = problemes.size ? 1 : 0;
