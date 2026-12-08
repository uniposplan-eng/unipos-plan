// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Repère du circuit (« A1 ») et « h » des interrupteurs hermétiques sur le plan : aucun ne doit
// toucher un trait du symbole, ni l'autre (rapport de Claude Linux du 20/11/2026 : dans le PDF,
// « A1 » touchait le rond des interrupteurs tournés de 270° et on lisait « h A1 » collés).
// Chaque interrupteur hermétique est dessiné dans les 4 sens du mur, tourné à la main dans les
// 4 sens, avec le repère à chacune de ses 8 places, puis mesuré dans Chromium (police Arial,
// mêmes mesures que Liberation Sans du PDF ; le PDF ignore dominant-baseline, l'écran aussi ici).
//
//   node outils/essai-reperes-plan.mjs             →  tous les dessins
//   node outils/essai-reperes-plan.mjs "tourné 0°"  →  seulement ceux dont le nom contient ce texte

import { createServer } from 'vite';
import { chromium, webkit } from 'playwright';

const s = await createServer({ root: process.cwd(), logLevel: 'error', server: { middlewareMode: true } });
const { creerNoeud } = await s.ssrLoadModule('/src/modele/document.ts');
const { dessinerPose } = await s.ssrLoadModule('/src/plan/symboles-plan.ts');

const F = 30;
const SORTES = {
  'unipolaire hermétique': { poles: 1 },
  'bipolaire hermétique': { poles: 2 },
  'va-et-vient hermétique': { poles: 1, type: 'va-et-vient' },
  'double allumage hermétique': { poles: 1, type: 'double-allumage' },
  'permutateur hermétique': { poles: 1, type: 'permutateur' },
  'unipolaire sans h': { poles: 1, semi: false },
};
const PLACES = ['bas', 'droite', 'haut', 'gauche', 'bas-droite', 'haut-droite', 'bas-gauche', 'haut-gauche'];
const filtre = process.argv[2] ?? '';
const cas = [];
for (const [nom, o] of Object.entries(SORTES)) {
  const { semi, ...props } = o;
  const n = creerNoeud('interrupteur', { ...props, semiEtanche: semi ?? true });
  const p = { noeud: n, circuit: 'A', numero: 1, nombre: 1, mural: true, libre: false };
  for (const rotation of [0, 90, 180, 270])
    for (const orientation of [0, 90, 180, 270])
      for (const texte of PLACES) {
        const place = {
          id: 'x',
          noeudId: n.id,
          position: { x: 0, y: 0 },
          rotation,
          texte,
          miroirH: false,
          miroirV: false,
          couleur: '',
          verrouille: false,
          ...(orientation ? { orientation } : {}),
        };
        const d = dessinerPose(place, p, F, 'A1');
        const nomCas = `${nom}, mur ${rotation}°, tourné ${orientation}°, repère ${texte}`;
        if (d && nomCas.includes(filtre)) cas.push({ nom: nomCas, svg: d.svg });
      }
}
await s.close();

const navigateur = await (await import('./navigateur-essai.mjs')).lancerNavigateur(); // MOTEUR=webkit : moteur de Safari
const page = await navigateur.newPage();
await page.setContent('<html><body style="margin:0"></body></html>');
const resultats = await page.evaluate(
  ({ cas, F }) => {
    const NS = 'http://www.w3.org/2000/svg';
    const sortie = [];
    for (const c of cas) {
      const svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('width', '2000');
      svg.setAttribute('height', '2000');
      svg.setAttribute('viewBox', '-1000 -1000 2000 2000');
      svg.style.fontFamily = 'Arial';
      svg.innerHTML = c.svg.replace(/font-family="[^"]*"/g, 'font-family="Arial"').replace(/dominant-baseline="[^"]*"/g, '');
      document.body.appendChild(svg);
      const versRacine = (e, x, y) => {
        const m = e.getCTM();
        const r = svg.getCTM().inverse().multiply(m);
        return { x: r.a * x + r.c * y + r.e, y: r.b * x + r.d * y + r.f };
      };
      // Encre d'un texte (majuscules, chiffres et « h » : de la ligne de base à 0,72 × taille au-dessus).
      const encre = (t) => {
        const pts = [];
        for (let i = 0; i < t.getNumberOfChars(); i++) {
          const ext = t.getExtentOfChar(i);
          const base = t.getStartPositionOfChar(i).y;
          const taille = Number(getComputedStyle(t).fontSize.replace('px', ''));
          for (const [x, y] of [
            [ext.x + taille * 0.05, base - taille * 0.72],
            [ext.x + ext.width - taille * 0.05, base - taille * 0.72],
            [ext.x + taille * 0.05, base],
            [ext.x + ext.width - taille * 0.05, base],
          ])
            pts.push(versRacine(t, x, y));
        }
        const xs = pts.map((p) => p.x);
        const ys = pts.map((p) => p.y);
        return { x1: Math.min(...xs), x2: Math.max(...xs), y1: Math.min(...ys), y2: Math.max(...ys) };
      };
      const textes = [...svg.querySelectorAll('text')];
      const repere = textes.find((t) => t.textContent === 'A1');
      const h = textes.find((t) => t.textContent === 'h');
      const points = [];
      for (const l of svg.querySelectorAll('line')) {
        const [x1, y1, x2, y2] = ['x1', 'y1', 'x2', 'y2'].map((k) => Number(l.getAttribute(k)));
        for (let i = 0; i <= 40; i++) points.push(versRacine(l, x1 + ((x2 - x1) * i) / 40, y1 + ((y2 - y1) * i) / 40));
      }
      for (const e of svg.querySelectorAll('circle')) {
        const [cx, cy, r] = ['cx', 'cy', 'r'].map((k) => Number(e.getAttribute(k)));
        for (let i = 0; i < 72; i++)
          points.push(versRacine(e, cx + r * Math.cos((i * Math.PI) / 36), cy + r * Math.sin((i * Math.PI) / 36)));
      }
      for (const e of svg.querySelectorAll('path, polyline')) {
        const total = e.getTotalLength();
        for (let i = 0; i <= 40; i++) {
          const q = e.getPointAtLength((total * i) / 40);
          points.push(versRacine(e, q.x, q.y));
        }
      }
      const ecart = (b) =>
        Math.min(...points.map((p) => Math.hypot(Math.max(b.x1 - p.x, 0, p.x - b.x2), Math.max(b.y1 - p.y, 0, p.y - b.y2))));
      const entre = (a, b) => Math.hypot(Math.max(a.x1 - b.x2, 0, b.x1 - a.x2), Math.max(a.y1 - b.y2, 0, b.y1 - a.y2));
      const ra = repere && encre(repere);
      const rh = h && encre(h);
      sortie.push({
        nom: c.nom,
        repereTrait: ra ? ecart(ra) / F : null,
        hTrait: rh ? ecart(rh) / F : null,
        hRepere: ra && rh ? entre(ra, rh) / F : null,
      });
      svg.remove();
    }
    return sortie;
  },
  { cas, F },
);
await navigateur.close();

// Écart minimal (mm du symbole, à multiplier par l'échelle) : trait de 0,25 mm, donc 0,125 mm
// de demi-épaisseur, plus 0,15 mm pour qu'on voie le blanc entre les deux.
const MIN_TRAIT = 0.125 + 0.15;
const MIN_TEXTE = 0.3;
let defauts = 0;
const pire = { repereTrait: Infinity, hTrait: Infinity, hRepere: Infinity };
const ou = {};
for (const r of resultats) {
  for (const k of Object.keys(pire)) if (r[k] !== null && r[k] < pire[k]) [pire[k], ou[k]] = [r[k], r.nom];
  const fautes = [];
  if (r.repereTrait !== null && r.repereTrait < MIN_TRAIT) fautes.push(`A1 à ${r.repereTrait.toFixed(2)} mm d'un trait`);
  if (r.hTrait !== null && r.hTrait < MIN_TRAIT) fautes.push(`h à ${r.hTrait.toFixed(2)} mm d'un trait`);
  if (r.hRepere !== null && r.hRepere < MIN_TEXTE) fautes.push(`h à ${r.hRepere.toFixed(2)} mm de A1`);
  if (fautes.length) {
    defauts++;
    if (defauts <= 40) console.log(`DÉFAUT ${r.nom} : ${fautes.join(', ')}`);
  }
}
console.log(
  `${resultats.length} dessins, ${defauts} avec défaut. Plus petits écarts : A1-trait ${pire.repereTrait.toFixed(2)} mm, ` +
    `h-trait ${pire.hTrait.toFixed(2)} mm, h-A1 ${pire.hRepere.toFixed(2)} mm.`,
);
for (const k of Object.keys(pire)) console.log(`  plus petit ${k} : ${ou[k]}`);
process.exit(defauts ? 1 : 0);
