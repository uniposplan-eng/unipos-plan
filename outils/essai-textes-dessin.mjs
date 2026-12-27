// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Textes posés sur un dessin (essai du 9/11/2026, mots allemands et néerlandais plus longs) : chaque
// page imprimée de chaque exemple (garde, schéma, liste des circuits, légende, plan, journal,
// étiquettes du coffret), en français, néerlandais et allemand, est dessinée deux fois : normalement
// (pour mesurer chaque texte) et sans aucun texte (en image). Un texte dont la place tombe sur des
// traits ou des dessins de cette image (bord de sa case, colonne voisine, symbole) est signalé.
// Les cas déjà présents en français sont comptés à part : seuls ceux propres à une langue viennent
// de mots plus longs.
//   node outils/essai-textes-dessin.mjs [exemple…]
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { chromium, webkit } from 'playwright';
import { racine } from './commun.mjs';

const dossier = path.join(racine, 'src/guides/exemples');
const libres = process.argv.slice(2).filter((a) => !a.startsWith('--'));
// --police-ecran : textes mesurés avec la police de l'écran (Inter) au lieu de celle du PDF.
const POLICE_PDF = !process.argv.includes('--police-ecran');
const exemples = libres.length
  ? libres
  : fs
      .readdirSync(dossier)
      .filter((f) => f.endsWith('.unipos'))
      .map((f) => f.replace('.unipos', ''));
const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1461, strictPort: false } });
await serveur.listen();
const nav = await (await import('./navigateur-essai.mjs')).lancerNavigateur(); // MOTEUR=webkit : moteur de Safari
const page = await nav.newPage({ viewport: { width: 1400, height: 1000 } });
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });

/** Dans la page : les textes de chaque page imprimée qui tombent sur un dessin. */
async function analyser([ex, l, policePdf]) {
  const langues = await import('/src/langues/index.ts');
  const dico = l === 'fr' ? undefined : (await import(`/src/langues/${l}.json`)).default;
  langues.reglerLangueEssai(l, dico);
  const { lireTexte } = await import('/src/modele/fichier.ts');
  const { construirePages, OPTIONS_PAR_DEFAUT, casesEtiquettes } = await import('/src/impression/pages.ts');
  const { pagesEtiquettes, bandesDepuisSchema, reglagesSurs } = await import('/src/impression/etiquettes.ts');
  const { numeroter } = await import('/src/modele/numerotation.ts');
  // Un chemin de fichier .unipos (essai de l'essai) : le même fichier dans toutes les langues.
  const adresse = ex.endsWith('.unipos') ? `/@fs/${ex}` : `/src/guides/exemples/${l === 'fr' ? ex : `${l}/${ex}`}.unipos`;
  const doc = lireTexte(await (await fetch(adresse)).text()).document;
  const pages = [];
  for (const format of ['A4', 'A3'])
    pages.push(
      ...construirePages(
        doc,
        { ...OPTIONS_PAR_DEFAUT, format, garde: true, journal: true, infos: 'Infos' },
        { aujourdhui: new Date(2026, 10, 9) },
      ).map((p, i) => ({ ...p, nom: `${format} ${p.genre} ${i}` })),
    );
  const r = reglagesSurs({});
  pages.push(
    ...pagesEtiquettes(bandesDepuisSchema(casesEtiquettes(doc.schema, numeroter(doc.schema)), r.cases), r).map((p, i) => ({
      ...p,
      nom: `étiquettes ${i}`,
    })),
  );
  // Police du vrai PDF (Liberation Sans, intégrée au fichier) : les textes sont mesurés avec elle,
  // comme dans le PDF, et pas avec la police de l'écran.
  if (policePdf && !document.fonts.check('12px LiberationSans')) {
    for (const [fichier, poids, style] of [
      ['Regular', 'normal', 'normal'],
      ['Bold', 'bold', 'normal'],
      ['Italic', 'normal', 'italic'],
      ['BoldItalic', 'bold', 'italic'],
    ]) {
      const f = new FontFace('LiberationSans', `url(/src/assets/polices/LiberationSans-${fichier}.ttf)`, { weight: poids, style });
      document.fonts.add(await f.load());
    }
  }
  if (policePdf) for (const p of pages) p.svg = p.svg.replace(/font-family="[^"]*"/g, 'font-family="LiberationSans"');
  const ECHELLE = 6; // pixels par mm
  const sortie = [];
  const hote = document.createElement('div');
  hote.style.cssText = 'position:absolute;left:0;top:0;background:#fff';
  document.body.append(hote);
  for (const p of pages) {
    const W = Math.round(p.largeur * ECHELLE);
    const H = Math.round(p.hauteur * ECHELLE);
    hote.innerHTML = p.svg;
    const svg = hote.querySelector('svg');
    svg.setAttribute('width', String(W));
    svg.setAttribute('height', String(H));
    const cadre = svg.getBoundingClientRect();
    const textes = [...svg.querySelectorAll('text')];
    const mesures = textes.map((t, i) => {
      const b = t.getBoundingClientRect();
      // Zone découpée : le rectangle du clipPath (coordonnées de la page), ramené à l'écran.
      const masque = t.closest('[clip-path]');
      let c = null;
      if (masque) {
        const id = /url\(#([^)]+)\)/.exec(masque.getAttribute('clip-path') ?? '')?.[1];
        const rect = id ? svg.querySelector(`[id="${id}"] rect`) : null;
        const mm = masque.getScreenCTM();
        if (rect && mm) {
          const a = new DOMPoint(+rect.getAttribute('x'), +rect.getAttribute('y')).matrixTransform(mm);
          const z = new DOMPoint(
            +rect.getAttribute('x') + +rect.getAttribute('width'),
            +rect.getAttribute('y') + +rect.getAttribute('height'),
          ).matrixTransform(mm);
          c = { left: Math.min(a.x, z.x), right: Math.max(a.x, z.x), top: Math.min(a.y, z.y), bottom: Math.max(a.y, z.y) };
        }
      }
      // Morceau d'un grand dessin découpé sur plusieurs feuilles : la partie cachée ne compte pas.
      const cache = c && !(b.right > c.left && b.left < c.right && b.bottom > c.top && b.top < c.bottom);
      // Zone visible du texte : la page, réduite au cadre de son morceau s'il en a un.
      const vis = c
        ? {
            l: Math.max(c.left, cadre.left),
            r: Math.min(c.right, cadre.right),
            t: Math.max(c.top, cadre.top),
            b: Math.min(c.bottom, cadre.bottom),
          }
        : { l: cadre.left, r: cadre.right, t: cadre.top, b: cadre.bottom };
      const coupe = !cache && (b.left < vis.l - 1 || b.right > vis.r + 1 || b.top < vis.t - 1 || b.bottom > vis.b + 1);
      // Corps des lettres dans le sens du texte (debout ou couché) : points de la boîte locale du
      // texte (sans le blanc au-dessus et au-dessous), ramenés sur la page.
      const bb = t.getBBox();
      const m = t.getScreenCTM();
      const points = [];
      if (m && bb.width > 0)
        for (let v = 0.3; v <= 0.76; v += 0.115)
          for (let u = 0.6; u <= bb.width - 0.6; u += Math.max(0.15, bb.width / 120)) {
            const p = new DOMPoint(bb.x + u, bb.y + bb.height * v).matrixTransform(m);
            points.push([Math.round(p.x - cadre.left), Math.round(p.y - cadre.top)]);
          }
      return { i, t: (t.textContent ?? '').trim(), coupe, points, cache, l: bb.width };
    });
    // Image de la page sans aucun texte.
    const copie = svg.cloneNode(true);
    copie.querySelectorAll('text').forEach((t) => t.remove());
    copie.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copie)], { type: 'image/svg+xml' }));
    const img = new Image();
    await new Promise((ok, ko) => {
      img.onload = ok;
      img.onerror = ko;
      img.src = url;
    }).catch(() => null);
    URL.revokeObjectURL(url);
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const g = canvas.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#fff';
    g.fillRect(0, 0, W, H);
    g.drawImage(img, 0, 0, W, H);
    const px = g.getImageData(0, 0, W, H).data;
    for (const m of mesures) {
      if (!m.t || m.cache || m.l < 0.5) continue;
      if (m.coupe) {
        sortie.push({ page: p.nom, i: m.i, t: m.t, genre: 'coupé par le bord de la page ou de son morceau' });
        continue;
      }
      let sombres = 0;
      let total = 0;
      for (const [x, y] of m.points) {
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        const k = (y * W + x) * 4;
        total++;
        if (0.3 * px[k] + 0.59 * px[k + 1] + 0.11 * px[k + 2] < 150) sombres++;
      }
      if (total && sombres >= 4 && sombres / total > 0.02)
        sortie.push({ page: p.nom, i: m.i, t: m.t, genre: 'sur un trait ou un dessin', part: Math.round((100 * sombres) / total) });
    }
  }
  hote.remove();
  langues.reglerLangueEssai('fr');
  return { pages: pages.length, sortie };
}

const bilan = {};
let pagesVues = 0;
const pagesParLangue = {};
for (const ex of exemples)
  for (const l of ['fr', 'nl', 'de']) {
    const r = await page.evaluate(analyser, [ex, l, POLICE_PDF]);
    pagesVues += r.pages;
    pagesParLangue[`${ex} ${l}`] = r.pages;
    bilan[l] ??= [];
    for (const s of r.sortie) bilan[l].push({ ex, ...s });
  }
await nav.close();
await serveur.close();

console.log(`${exemples.length} exemples, ${pagesVues} pages dessinées, ${erreurs.length} erreurs de page.`);
for (const ex of exemples)
  if (new Set(['fr', 'nl', 'de'].map((l) => pagesParLangue[`${ex} ${l}`])).size > 1)
    console.log(
      `  nombre de pages différent selon la langue pour ${ex} : ${['fr', 'nl', 'de'].map((l) => `${l} ${pagesParLangue[`${ex} ${l}`]}`).join(', ')}`,
    );
const cle = (x) => `${x.ex}|${x.page}|${x.i}`;
const enFrancais = new Set(bilan.fr.map(cle));
console.log(`Français : ${bilan.fr.length} textes sur un dessin (communs à toutes les langues, voir --fr).`);
if (process.argv.includes('--fr')) for (const x of bilan.fr) console.log(`  fr ${x.ex} ${x.page} « ${x.t} » ${x.genre} ${x.part ?? ''}%`);
for (const l of ['nl', 'de']) {
  const propres = bilan[l].filter((x) => !enFrancais.has(cle(x)));
  console.log(`\n== ${l} : ${propres.length} textes sur un dessin qui ne le sont pas en français`);
  for (const x of propres) console.log(`  ${x.ex} ${x.page} « ${x.t.slice(0, 70)} » ${x.genre} ${x.part ?? ''}%`);
}
