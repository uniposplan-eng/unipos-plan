// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Échelle exacte du PDF (17/11/2026) : un plan à deux étages, un mur droit de 8 m couché sur le
// premier, un mur de 5 m debout sur le second, à 1:50, 1:100 et 1:20 (et en échelle automatique),
// en A4 et en A3. Le PDF est fabriqué comme dans le programme, puis relu par pdf.js (le moteur de
// Firefox) et dessiné à 20 points par millimètre : la feuille doit mesurer 297 × 210 (A4) ou
// 420 × 297 (A3), et chaque mur sa longueur divisée par l'échelle écrite sur la page, à 0,2 mm près.
//
//   node outils/essai-pdf-echelle.mjs
import { createServer } from 'vite';
import { chromium, webkit } from 'playwright';
import { racine } from './commun.mjs';

const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1459, strictPort: false } });
await serveur.listen();
const nav = await (await import('./navigateur-essai.mjs')).lancerNavigateur(); // MOTEUR=webkit : moteur de Safari
const page = await nav.newPage();
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
let echecs = 0;
for (const format of ['A4', 'A3'])
  for (const echelle of [50, 100, 20, 'auto']) {
    const r = await page.evaluate(
      async ([format, echelle]) => {
        const { nouveauDocument } = await import('/src/modele/document.ts');
        const { construirePages, OPTIONS_PAR_DEFAUT } = await import('/src/impression/pages.ts');
        const { creerPdf } = await import('/src/impression/pdf.ts');
        const { ouvrirPdf } = await import('/src/plan/fond.ts');
        const doc = nouveauDocument();
        const ech = echelle === 'auto' ? { automatique: true, valeur: 50 } : { automatique: false, valeur: echelle };
        const murs = [
          { id: 'h', type: 'mur', p1: { x: 0, y: 0 }, p2: { x: 8000, y: 0 }, epaisseur: 200, fleche: 0 },
          { id: 'v', type: 'mur', p1: { x: 0, y: 0 }, p2: { x: 0, y: 5000 }, epaisseur: 200, fleche: 0 },
        ];
        const modele = doc.plan.pages[0];
        doc.plan.pages = murs.map((m, i) => ({
          ...modele,
          id: `p${i}`,
          titre: `Étage ${i}`,
          elements: [m],
          symboles: [],
          echelle: { ...modele.echelle, ...ech },
        }));
        const pages = construirePages(doc, {
          ...OPTIONS_PAR_DEFAUT,
          format,
          schema: false,
          listeCircuits: false,
          legende: false,
          journal: false,
          garde: false,
          plan: true,
        });
        const octets = await creerPdf(pages, 'Essai');
        // Réglage « taille réelle » demandé à l'impression (PrintScaling /None) ?
        const brut = new TextDecoder('latin1').decode(octets);
        const tailleReelle = /\/PrintScaling\s*\/None/.test(brut);
        const pdf = await ouvrirPdf(new File([octets], 'essai.pdf'));
        const mm = 25.4 / 72;
        const PX = 20; // points par millimètre
        const sortie = [];
        for (let n = 1; n <= pdf.numPages; n++) {
          const p = await pdf.getPage(n);
          const base = p.getViewport({ scale: 1 });
          const vue = p.getViewport({ scale: (PX * 25.4) / 72 });
          const toile = document.createElement('canvas');
          toile.width = Math.round(vue.width);
          toile.height = Math.round(vue.height);
          const ctx = toile.getContext('2d', { willReadFrequently: true });
          await p.render({ canvas: toile, canvasContext: ctx, viewport: vue, background: '#ffffff' }).promise;
          const texte = (await p.getTextContent()).items.map((i) => i.str).join(' ');
          const k = Number(/1:(\d+)/.exec(texte)?.[1]);
          // Mur : la plus longue suite de points foncés sur la ligne (couché) ou la colonne (debout)
          // qui passe par le milieu du mur ; le mur est seul, centré dans la zone du plan.
          const { width: W, height: H } = toile;
          const img = ctx.getImageData(0, 0, W, H).data;
          const fonce = (x, y) => {
            const i = (y * W + x) * 4;
            return img[i] + img[i + 1] + img[i + 2] < 600;
          };
          const plusLongue = (long, fixe, couche) => {
            let best = 0;
            let cur = 0;
            for (let i = 0; i < long; i++) {
              if (couche ? fonce(i, fixe) : fonce(fixe, i)) best = Math.max(best, ++cur);
              else cur = 0;
            }
            return best;
          };
          const couche = n === 1;
          // Ligne (ou colonne) du mur : celle où la suite foncée est la plus longue.
          let mesure = 0;
          const [debut, fin] = couche ? [Math.round(H * 0.08), Math.round(H * 0.75)] : [Math.round(W * 0.05), Math.round(W * 0.95)];
          for (let f = debut; f < fin; f += 2) mesure = Math.max(mesure, plusLongue(couche ? W : H, f, couche));
          const attendu = (couche ? 8000 : 5000) / k;
          sortie.push({
            feuille: `${(base.width * mm).toFixed(1)} × ${(base.height * mm).toFixed(1)}`,
            k,
            mesure: mesure / PX,
            attendu,
          });
        }
        return { tailleReelle, sortie };
      },
      [format, echelle],
    );
    const feuille = format === 'A4' ? '297.0 × 210.0' : '420.0 × 297.0';
    for (const [i, s] of r.sortie.entries()) {
      // Mesuré d'un bout à l'autre du dessin : le mur (longueur à l'échelle), ses deux bouts carrés
      // (une demi-épaisseur chacun) et son contour noir (environ 0,5 mm en tout).
      const ecart = s.mesure - s.attendu - 200 / s.k - 0.5;
      // Plan plus grand que la feuille (1:20) : coupé au bord, le programme le dit en dessinant.
      if (s.feuille === feuille && s.mesure < s.attendu + 200 / s.k) {
        console.log(
          `coupé ${format} échelle ${echelle}, ${i ? 'mur debout' : 'mur couché'} : plan plus grand que la feuille (prévenu dans le programme)`,
        );
        continue;
      }
      const ok = s.feuille === feuille && Number.isFinite(s.k) && Math.abs(ecart) <= 0.2;
      if (!ok) echecs++;
      console.log(
        `${ok ? 'OK    ' : 'ÉCHEC '}${format} échelle ${echelle}, ${i ? 'mur debout 5 m' : 'mur couché 8 m'} : feuille ${s.feuille} mm, écrit 1:${s.k}, mur ${s.mesure.toFixed(2)} mm pour ${s.attendu.toFixed(2)} attendus`,
      );
    }
    if (!r.tailleReelle) {
      echecs++;
      console.log(`ÉCHEC ${format} échelle ${echelle} : le PDF ne demande pas l'impression en taille réelle (PrintScaling)`);
    }
  }
if (erreurs.length) {
  echecs++;
  console.log(`Erreurs dans la page : ${erreurs.slice(0, 3).join(' | ')}`);
}
console.log(echecs ? `\n${echecs} échecs.` : '\nTout est exact.');
await nav.close();
await serveur.close();
process.exitCode = echecs ? 1 : 0;
