// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Interrupteurs et portes d'un plan de position (sa remarque du 25/12/2026, vidéo 8) : un interrupteur se met du côté
// de la poignée, jamais derrière la porte ouverte. Regarde chaque porte (charnière, côté où elle s'ouvre) et dit quel
// interrupteur serait caché par le battant ouvert ou se trouve du côté des charnières.
//   node outils/verifier-portes.mjs dossier.unipos… [--tout] [--corriger]
//     --tout : aussi ceux qui sont bien placés ; --corriger : change le côté des charnières quand c'est mieux
import fs from 'node:fs';
import path from 'node:path';

const INTER = /interrupteur|bouton-poussoir|variateur|gradateur|codeur/;
const milieu = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** Interrupteurs mal placés d'un document lu (objet), page par page. */
export function interrupteursMalPlaces(doc) {
  const noms = new Map();
  const tour = (n) => {
    noms.set(n.id, n);
    (n.enfants ?? []).forEach(tour);
  };
  tour(doc.schema);
  (doc.plan.libres ?? []).forEach(tour);
  const res = [];
  for (const page of doc.plan.pages) {
    const portes = page.elements.filter((e) => e.type === 'porte' && e.modele !== 'aucune' && e.modele !== 'coulissante');
    for (const s of page.symboles) {
      const n = noms.get(s.noeudId);
      if (!n || !INTER.test(`${n.type} ${n.proprietes.type ?? ''}`)) continue;
      const p = s.position;
      for (const e of portes) {
        const l = dist(e.p1, e.p2);
        if (dist(p, milieu(e.p1, e.p2)) > l / 2 + 900) continue;
        const d = { x: (e.p2.x - e.p1.x) / l, y: (e.p2.y - e.p1.y) / l };
        // « gauche » du programme : (dy, -dx), voir src/plan/geometrie.ts.
        const c = { x: d.y * (e.retournee ? -1 : 1), y: -d.x * (e.retournee ? -1 : 1) };
        const long = (p.x - e.p1.x) * d.x + (p.y - e.p1.y) * d.y;
        const large = (p.x - e.p1.x) * c.x + (p.y - e.p1.y) * c.y;
        const duCoteOuvert = large > 0;
        const charnieres = e.modele === 'double' ? [0, l] : [e.sens === 'droite' ? l : 0];
        const cote = long < 0 ? 0 : long > l ? l : null;
        // Porte double : aucun côté « poignée », on regarde seulement le battant ouvert à 90°.
        // Plus loin que la largeur du battant : jamais caché, même porte rabattue contre le mur.
        const charniere = cote !== null && charnieres.includes(cote) && e.modele !== 'double' && Math.abs(long - cote) < l;
        const devant = cote === null && large > 0 && large < l + 200;
        res.push({
          page: page.titre || page.id,
          type: `${n.type} ${n.proprietes.type ?? ''}`.trim(),
          x: Math.round(p.x),
          y: Math.round(p.y),
          porte: `(${[e.p1.x, e.p1.y].map(Math.round)}) → (${[e.p2.x, e.p2.y].map(Math.round)}), charnière ${e.modele === 'double' ? 'double' : charnieres[0] ? '2e bout' : '1er bout'}`,
          duCoteOuvert,
          mal:
            (charniere && duCoteOuvert && 'DERRIÈRE LA PORTE') || (charniere && 'côté charnières') || (devant && 'dans le passage') || '',
        });
      }
    }
  }
  return res;
}

/** Change le côté des charnières de chaque porte où un interrupteur serait mieux placé. Renvoie le nombre de portes changées. */
export function corrigerCharnieres(doc) {
  const cout = () => interrupteursMalPlaces(doc).reduce((s, x) => s + (x.mal === 'DERRIÈRE LA PORTE' ? 10 : x.mal ? 1 : 0), 0);
  let n = 0;
  for (const e of doc.plan.pages.flatMap((p) => p.elements).filter((x) => x.type === 'porte' && x.modele === 'pivotante')) {
    const avant = cout();
    const sens = e.sens;
    e.sens = sens === 'droite' ? 'gauche' : 'droite';
    if (cout() < avant) n++;
    else e.sens = sens;
  }
  return n;
}

if (process.argv[1]?.endsWith('verifier-portes.mjs')) {
  const tout = process.argv.includes('--tout');
  let mal = 0;
  for (const f of process.argv.slice(2).filter((a) => !a.startsWith('--'))) {
    const texte = fs.readFileSync(f, 'utf8');
    const lu = JSON.parse(texte);
    const doc = lu.schema ? lu : lu.document;
    if (process.argv.includes('--corriger')) {
      const n = corrigerCharnieres(doc);
      if (n)
        fs.writeFileSync(f, JSON.stringify(lu, null, /^\{\r?\n( *)/.exec(texte)?.[1].length ?? 0) + (texte.endsWith('\n') ? '\n' : ''));
      console.log(`${path.basename(f)} : ${n} porte(s) changée(s)`);
    }
    const l = interrupteursMalPlaces(doc).filter((x) => tout || x.mal);
    mal += l.filter((x) => x.mal).length;
    console.log(`${path.basename(f)} : ${l.length ? '' : 'rien à dire'}`);
    for (const x of l)
      console.log(
        `  ${x.page} | ${x.type} en ${x.x}, ${x.y} | ${x.porte} | ${x.duCoteOuvert ? 'côté où elle s’ouvre' : 'autre côté'} | ${x.mal || 'bon'}`,
      );
  }
  process.exit(mal ? 1 : 0);
}
