// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Tous les symboles posés un par un (sa demande du 2/12/2026) : chaque symbole de « À raccorder », de
// la bibliothèque et des symboles libres, dessiné dans le schéma, dans la colonne du plan et posé sur
// le plan (mur à gauche, en haut, à droite, en bas ; au milieu s'il n'est pas mural), sur une page
// HTML à regarder. TYPES=prise,borne… : seulement ces types (ou noms qui contiennent ces mots).
//
//   node outils/tous-symboles-plan.mjs sortie.html
import { writeFileSync } from 'node:fs';
import { createServer } from 'vite';

const sortie = process.argv[2];
const s = await createServer({ root: process.cwd(), logLevel: 'error', server: { middlewareMode: true } });
const charger = (f) => s.ssrLoadModule(f);
const { ENTREES } = await charger('/src/editeur/bibliotheque.ts');
const { creerNoeud } = await charger('/src/modele/document.ts');
const { dessinerNoeud } = await charger('/src/schema/disposition.ts');
const { dessinVersGroupeSvg } = await charger('/src/symboles/rendu-svg.ts');
const { dessinerPose, iconeNoeud, estMural } = await charger('/src/plan/symboles-plan.ts');
const { boiteEnglobante } = await charger('/src/symboles/geometrie.ts').catch(() => charger('/src/symboles/crayon.ts'));
const { LIBRES } = await charger('/src/plan/PalettePlan.tsx');
const { GROUPES_RACCORDER, poseAppareil } = await charger('/src/plan/raccorder.ts');

const n2 = (v) => Math.round(v * 100) / 100;
function noeudDe(modele) {
  const n = creerNoeud(modele.type, { ...(modele.proprietes ?? {}) });
  if (modele.enfants) n.enfants = modele.enfants.map((e) => noeudDe(e));
  return n;
}
function schemaSvg(n) {
  const c = dessinerNoeud(n, 'gauche');
  if (!c) return '';
  const b = boiteEnglobante({ primitives: c.dessin.primitives, connexions: [] });
  const m = 1;
  return `<svg viewBox="${n2(b.x - m)} ${n2(b.y - m)} ${n2(b.l + 2 * m)} ${n2(b.h + 2 * m)}" height="${n2((b.h + 2 * m) * 6)}" style="color:#111">${dessinVersGroupeSvg(c.dessin)}</svg>`;
}
function poseSvg(n, mural, rotation) {
  const place = {
    id: 'x',
    noeudId: n.id,
    position: { x: 0, y: 0 },
    rotation,
    texte: 'auto',
    miroirH: false,
    miroirV: false,
    couleur: '',
    verrouille: false,
  };
  const p = { noeud: n, circuit: 'A', nombre: 1, mural, libre: false };
  const d = dessinerPose(place, p, 1, 'A1');
  if (!d) return '';
  const xs = [...d.coins.map((c) => c.x), d.cadreRepere?.x1 ?? 0, d.cadreRepere?.x2 ?? 0, 0];
  const ys = [...d.coins.map((c) => c.y), d.cadreRepere?.y1 ?? 0, d.cadreRepere?.y2 ?? 0, 0];
  const m = 1.5;
  const x1 = Math.min(...xs) - m,
    x2 = Math.max(...xs) + m,
    y1 = Math.min(...ys) - m,
    y2 = Math.max(...ys) + m;
  // Le mur : trait gris épais passant par le point de pose, le long de la direction du mur.
  let mur = '';
  if (mural) {
    const L = 12;
    const a = (rotation * Math.PI) / 180;
    // Dessin mural : x=0 contre le mur, le dessin vers +x ; le mur suit l'axe y local.
    const ux = -Math.sin(a),
      uy = Math.cos(a);
    mur = `<line x1="${n2(-ux * L)}" y1="${n2(-uy * L)}" x2="${n2(ux * L)}" y2="${n2(uy * L)}" stroke="#bbb" stroke-width="0.8"/>`;
  }
  return `<svg viewBox="${n2(x1)} ${n2(y1)} ${n2(x2 - x1)} ${n2(y2 - y1)}" height="${n2((y2 - y1) * 6)}" style="color:#111">${mur}${d.svg}</svg>`;
}

const lignes = [];
const vus = new Set();
const ajouter = (nom, modele, origine) => {
  if (process.env.TYPES && !process.env.TYPES.split(',').some((t) => modele.type === t || nom.includes(t))) return;
  let n;
  try {
    n = noeudDe(modele);
  } catch {
    return;
  }
  if (
    [
      'origine',
      'cable',
      'texte-libre',
      'borne',
      'jeu-de-barres',
      'bornier',
      'disjoncteur',
      'differentiel',
      'fusible',
      'sectionneur-fusible',
      'protection',
      'parafoudre',
      'module',
      'tableau-divisionnaire',
      'coffret',
    ].includes(modele.type)
  )
    return;
  if (modele.type === 'relais' && !['thermostat', 'crepusculaire'].includes(modele.proprietes?.type)) return;
  const { aRaccorder: _a, nom: _n, ...pr } = modele.proprietes ?? {};
  const cle = JSON.stringify([modele.type, pr, modele.enfants ?? []]);
  if (vus.has(cle)) return;
  vus.add(cle);
  let poses = [];
  try {
    const mural = estMural(n);
    poses = mural ? [0, 90, 180, 270].map((r) => poseSvg(n, true, r)) : [poseSvg(n, false, 0)];
    if (!poses.some(Boolean)) return;
    lignes.push(
      `<tr><td>${origine}<br><b>${nom}</b><br><small>${modele.type}</small></td><td>${schemaSvg(n)}</td><td>${iconeNoeud(n)}</td>${poses.map((x) => `<td>${x}</td>`).join('')}</tr>`,
    );
  } catch (e) {
    lignes.push(`<tr><td>${origine} <b>${nom}</b></td><td colspan="6">ERREUR ${String(e).slice(0, 200)}</td></tr>`);
  }
};
for (const g of GROUPES_RACCORDER)
  for (const e of g.entrees) {
    ajouter(e.nom, { type: e.type, proprietes: e.proprietes }, `À raccorder › ${g.nom}`);
    // Appareils posés avec leur prise ou leur boîte de connexion.
    if (g.appareils)
      for (const avec of ['prise', 'boite']) {
        const p = poseAppareil(e, avec);
        ajouter(`${e.nom} (${avec})`, p, `À raccorder › ${g.nom}`);
      }
  }
for (const e of ENTREES) ajouter(e.nom, e.modele, 'Bibliothèque');
for (const l of LIBRES) ajouter(l.nom, { type: l.type, proprietes: l.proprietes }, 'Libres');

writeFileSync(
  sortie,
  `<!doctype html><meta charset="utf-8"><style>body{font:12px Arial;background:#fff}td{border:1px solid #ddd;padding:4px;vertical-align:middle;text-align:center}td:first-child{text-align:left;width:200px}</style><table><tr><th>Symbole</th><th>Schéma</th><th>Colonne du plan</th><th>Posé mur à gauche (0°)</th><th>90°</th><th>180°</th><th>270°</th></tr>${lignes.join('\n')}</table>`,
);
console.log(lignes.length, 'symboles');
await s.close();
