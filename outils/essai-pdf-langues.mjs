// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Pages imprimées dans chaque langue (essai du 9/11/2026) : pour chaque exemple des guides, en
// français, néerlandais et allemand (dossier traduit), toutes les pages du PDF (garde, schéma,
// liste des circuits, légende, plan, journal) et les étiquettes du coffret sont dessinées dans un
// navigateur ; chaque texte est mesuré. Signale :
// - un texte qui sort de la page ;
// - deux textes qui se chevauchent (comptés aussi en français : seuls les nouveaux comptent) ;
// - « undefined », « NaN », une valeur {…} oubliée.
//   node outils/essai-pdf-langues.mjs [exemple…]
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { chromium, webkit } from 'playwright';
import { racine } from './commun.mjs';

const dossier = path.join(racine, 'src/guides/exemples');
const exemples = process.argv.slice(2).length
  ? process.argv.slice(2)
  : fs
      .readdirSync(dossier)
      .filter((f) => f.endsWith('.unipos'))
      .map((f) => f.replace('.unipos', ''));
const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1455, strictPort: false } });
await serveur.listen();
const nav = await (await import('./navigateur-essai.mjs')).lancerNavigateur(); // MOTEUR=webkit : moteur de Safari
const page = await nav.newPage({ viewport: { width: 1200, height: 900 } });
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });

const bilan = { fr: [], nl: [], de: [] };
let pagesVues = 0;
for (const ex of exemples)
  for (const l of ['fr', 'nl', 'de']) {
    const r = await page.evaluate(
      async ([ex, l]) => {
        const langues = await import('/src/langues/index.ts');
        const dico = l === 'fr' ? undefined : (await import(`/src/langues/${l}.json`)).default;
        langues.reglerLangueEssai(l, dico);
        const { lireTexte } = await import('/src/modele/fichier.ts');
        const { construirePages, OPTIONS_PAR_DEFAUT, casesEtiquettes } = await import('/src/impression/pages.ts');
        const { pagesEtiquettes, bandesDepuisSchema, reglagesSurs } = await import('/src/impression/etiquettes.ts');
        const { numeroter } = await import('/src/modele/numerotation.ts');
        const f = l === 'fr' ? ex : `${l}/${ex}`;
        const doc = lireTexte(await (await fetch(`/src/guides/exemples/${f}.unipos`)).text()).document;
        const pages = [];
        for (const format of ['A4', 'A3'])
          pages.push(
            ...construirePages(
              doc,
              { ...OPTIONS_PAR_DEFAUT, format, garde: true, journal: true, infos: window.__infos ?? 'Infos' },
              { aujourdhui: new Date(2026, 10, 9) },
            ).map((p) => ({ ...p, nom: `${format} ${p.genre}` })),
          );
        const r = reglagesSurs({});
        pages.push(
          ...pagesEtiquettes(bandesDepuisSchema(casesEtiquettes(doc.schema, numeroter(doc.schema)), r.cases), r).map((p) => ({
            ...p,
            nom: 'étiquettes',
          })),
        );
        const sortie = [];
        const hote = document.createElement('div');
        hote.style.cssText = 'position:absolute;left:0;top:0;';
        document.body.append(hote);
        for (const [i, p] of pages.entries()) {
          if (/undefined|NaN|\[object|\{[a-z0-9]+\}/.test(p.svg))
            sortie.push([p.nom, 'valeur fausse', p.svg.match(/.{30}(undefined|NaN|\[object|\{[a-z0-9]+\}).{20}/)?.[0] ?? '']);
          hote.innerHTML = p.svg;
          const svg = hote.querySelector('svg');
          svg.setAttribute('width', String(p.largeur * 4));
          svg.setAttribute('height', String(p.hauteur * 4));
          const cadre = svg.getBoundingClientRect();
          // Morceau d'un grand dessin découpé sur plusieurs feuilles (cadre ou masque) : la partie
          // qui dépasse est cachée exprès ; on mesure alors par rapport à ce cadre.
          const cadreDe = (t) => {
            const masque = t.closest('[clip-path]');
            if (masque) return masque.getBoundingClientRect();
            const s = t.parentElement?.closest('svg');
            return s && s !== svg ? s.getBoundingClientRect() : null;
          };
          const textes = [...svg.querySelectorAll('text')]
            .filter((t) => {
              const c = cadreDe(t);
              if (!c) return true;
              const b = t.getBoundingClientRect();
              return b.right > c.left && b.left < c.right && b.bottom > c.top && b.top < c.bottom;
            })
            .map((t) => ({ t: (t.textContent ?? '').trim(), b: t.getBoundingClientRect(), c: cadreDe(t) }))
            .filter((x) => x.t && x.b.width > 0);
          for (const x of textes) {
            // Texte à moitié coupé par le bord de la page, ou par le cadre de son morceau.
            const c = x.c ?? cadre;
            if (x.b.left < c.left - 1 || x.b.right > c.right + 1 || x.b.top < c.top - 1 || x.b.bottom > c.bottom + 1)
              sortie.push([`${p.nom} ${i}`, x.c ? 'texte coupé par le bord du dessin' : 'texte hors de la page', x.t]);
          }
          // Chevauchement net : plus de 25 % de la hauteur du plus petit et 2 points de large.
          for (let a = 0; a < textes.length; a++)
            for (let b = a + 1; b < textes.length; b++) {
              const [u, v] = [textes[a].b, textes[b].b];
              const l = Math.min(u.right, v.right) - Math.max(u.left, v.left);
              const h = Math.min(u.bottom, v.bottom) - Math.max(u.top, v.top);
              if (l > 2 && h > 0.25 * Math.min(u.height, v.height))
                sortie.push([`${p.nom}`, 'textes qui se chevauchent', `« ${textes[a].t.slice(0, 40)} » / « ${textes[b].t.slice(0, 40)} »`]);
            }
        }
        hote.remove();
        langues.reglerLangueEssai('fr');
        return { pages: pages.length, sortie };
      },
      [ex, l],
    );
    pagesVues += r.pages;
    for (const s of r.sortie) bilan[l].push([ex, ...s]);
  }
await nav.close();
await serveur.close();

console.log(`${exemples.length} exemples, ${pagesVues} pages dessinées et mesurées, ${erreurs.length} erreurs de page.`);
erreurs.forEach((e) => console.log(`  erreur : ${e}`));
const compte = (l, genre) => bilan[l].filter((x) => x[2] === genre).length;
for (const genre of ['valeur fausse', 'texte hors de la page', 'texte coupé par le bord du dessin', 'textes qui se chevauchent'])
  console.log(`${genre} : fr ${compte('fr', genre)}, nl ${compte('nl', genre)}, de ${compte('de', genre)}`);
for (const l of ['fr', 'nl', 'de']) {
  const vus = new Map();
  for (const [ex, p, genre, quoi] of bilan[l]) {
    const cle = `${genre} | ${p.replace(/ \d+$/, '')} | ${quoi}`;
    vus.set(cle, [...(vus.get(cle) ?? []), ex]);
  }
  if (vus.size) console.log(`\n== ${l}`);
  for (const [cle, ex] of [...vus].slice(0, 40)) console.log(`  ${cle}  (${[...new Set(ex)].join(', ')})`);
}
