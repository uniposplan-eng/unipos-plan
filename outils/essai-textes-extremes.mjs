// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Textes extrêmes (17/11/2026) : dans un vrai dossier (exemples des guides), chaque texte libre
// (client, adresses, installateur, organisme, journal, noms de circuits et de coffrets, références,
// textes du schéma et du plan, titres des étages, cases d'étiquettes) reçoit à tour de rôle un texte
// difficile : très long sans espace, très long avec espaces, emojis, arabe, hébreu, chinois,
// cyrillique, grec, retours à la ligne, tabulations, < > & " ' (balises), accents combinés,
// espaces invisibles, vide. Trois tours (textes décalés). Vérifié : chaque page imprimée (A4, A3,
// garde, plan, journal) et chaque feuille d'étiquettes est un dessin SVG valide ; le PDF se crée ;
// enregistrer puis rouvrir garde chaque texte à l'identique ; les onglets s'affichent sans erreur ni
// page plus large que l'écran.
//
//   node outils/essai-textes-extremes.mjs
import { createServer } from 'vite';
import { chromium, webkit } from 'playwright';
import { racine } from './commun.mjs';
import { releverPage } from './releve-page.mjs';

const TEXTES = [
  'A'.repeat(300),
  'Cuisine et salle à manger du rez-de-chaussée '.repeat(12).trim(),
  'Prises 🔌⚡️👍🏽 cuisine',
  'مطبخ الطابق الأرضي',
  'מטבח קומת קרקע',
  '厨房插座',
  'Кухня розетки',
  'Κουζίνα πρίζες',
  'ligne 1\nligne 2\n\nligne 4',
  'col1\tcol2\tcol3',
  '<b>Gras</b> & "guillemets" \'apostrophe\' </svg><script>x</script>',
  'Café étage',
  'Zéro​largeur insécable',
  '',
  '{v1} {n} %s $& $1',
];
const CLES_NOEUD = ['nomCircuit', 'nomCoffret', 'reference', 'texte'];

const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1462, strictPort: false } });
await serveur.listen();
const nav = await (await import('./navigateur-essai.mjs')).lancerNavigateur(); // MOTEUR=webkit : moteur de Safari
let echecs = 0;
const problemes = [];
for (const exemple of ['maison-dupont-2', 'immeuble-lambert', 'domotique-plan'])
  for (let tour = 0; tour < 3; tour++) {
    const page = await (await nav.newContext({ viewport: { width: 1366, height: 728 } })).newPage();
    const erreurs = [];
    page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
    page.on('dialog', (d) => d.dismiss().catch(() => {}));
    await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
    const r = await page.evaluate(
      async ([exemple, tour, TEXTES, CLES_NOEUD]) => {
        const sortie = [];
        const { lireTexte, versTexte } = await import('/src/modele/fichier.ts');
        const { construirePages, OPTIONS_PAR_DEFAUT, casesEtiquettes } = await import('/src/impression/pages.ts');
        const { pagesEtiquettes, bandesDepuisSchema, ETIQUETTES_PAR_DEFAUT } = await import('/src/impression/etiquettes.ts');
        const { numeroter } = await import('/src/modele/numerotation.ts');
        const { creerPdf } = await import('/src/impression/pdf.ts');
        const { ouvrirDocument } = await import('/src/editeur/etat.ts');
        const reponse = await fetch(`/src/guides/exemples/${exemple}.unipos`);
        if (!reponse.ok) return { sortie: [`exemple ${exemple} introuvable`], textes: 0 };
        const doc = lireTexte(await reponse.text()).document;
        let i = tour * 5;
        const suivant = () => TEXTES[i++ % TEXTES.length];
        const poses = [];
        const poser = (o, k) => {
          const v = suivant();
          o[k] = v;
          poses.push(v);
        };
        // Informations du dossier : tous les textes, sauf les choix (nature, époque, réseau).
        const infos = (o, chemin) => {
          for (const [k, v] of Object.entries(o)) {
            if (['nature', 'epoque', 'reseau', 'pays', 'ean', 'date', 'version'].includes(k)) continue;
            if (typeof v === 'string') poser(o, k);
            else if (v && typeof v === 'object' && !Array.isArray(v)) infos(v, [...chemin, k]);
          }
        };
        infos(doc.infos, []);
        for (const l of doc.infos.journal) poser(l, 'description');
        const noeuds = (n) => {
          for (const k of CLES_NOEUD) if (typeof n.proprietes?.[k] === 'string' || k === 'nomCircuit') poser(n.proprietes, k);
          n.enfants.forEach(noeuds);
        };
        noeuds(doc.schema);
        for (const p of doc.plan.pages) {
          poser(p, 'titre');
          for (const e of p.elements) if (e.type === 'texte') poser(e, 'texte');
        }
        // Pages imprimées : SVG valide.
        const svgValide = (svg) => !new DOMParser().parseFromString(svg, 'image/svg+xml').querySelector('parsererror');
        for (const format of ['A4', 'A3']) {
          let pages = [];
          try {
            pages = construirePages(doc, { ...OPTIONS_PAR_DEFAUT, format, garde: true, plan: true, journal: true });
          } catch (e) {
            sortie.push(`pages ${format} : plantage ${e.message}`);
          }
          pages.forEach((p, n) => svgValide(p.svg) || sortie.push(`page ${n + 1} ${format} : dessin SVG abîmé`));
          // Aucun texte ne sort de la feuille (hors du plan lui-même, coupé exprès à son cadre).
          for (const [n, p] of pages.entries()) {
            const hote = document.createElement('div');
            hote.style.cssText = `position:absolute;left:0;top:0;width:${p.largeur * 4}px;height:${p.hauteur * 4}px`;
            hote.innerHTML = p.svg;
            document.body.appendChild(hote);
            const svg = hote.querySelector('svg');
            svg.setAttribute('width', `${p.largeur * 4}`);
            svg.setAttribute('height', `${p.hauteur * 4}`);
            const cadre = svg.getBoundingClientRect();
            for (const tx of svg.querySelectorAll('text')) {
              if (tx.closest('[clip-path]') || !tx.textContent.trim()) continue;
              const r = tx.getBoundingClientRect();
              if (r.left < cadre.left - 2 || r.right > cadre.right + 2 || r.top < cadre.top - 2 || r.bottom > cadre.bottom + 2)
                sortie.push(`page ${n + 1} ${format} : texte hors de la feuille « ${tx.textContent.slice(0, 30)} »`);
            }
            hote.remove();
          }
          if (format === 'A4')
            try {
              const o = await creerPdf(pages);
              if (o.length < 5000) sortie.push('PDF presque vide');
            } catch (e) {
              sortie.push(`PDF : plantage ${e.message}`);
            }
        }
        try {
          const cases = casesEtiquettes(doc.schema, numeroter(doc.schema)).map((g) => g.map(() => suivant()));
          const bandes = bandesDepuisSchema(cases, ETIQUETTES_PAR_DEFAUT.cases);
          const pe = pagesEtiquettes(bandes, ETIQUETTES_PAR_DEFAUT);
          pe.forEach((p, n) => svgValide(p.svg) || sortie.push(`étiquettes, feuille ${n + 1} : dessin SVG abîmé`));
          await creerPdf(pe, 'Étiquettes');
        } catch (e) {
          sortie.push(`étiquettes : plantage ${e.message}`);
        }
        // Enregistrer puis rouvrir : textes identiques.
        const t1 = versTexte(doc);
        const t2 = versTexte(lireTexte(t1).document);
        if (t1 !== t2) sortie.push('enregistré puis rouvert : le dossier change');
        for (const v of poses)
          if (v && !t2.includes(JSON.stringify(v).slice(1, -1)))
            sortie.push(`texte perdu à l’enregistrement : ${JSON.stringify(v).slice(0, 40)}`);
        ouvrirDocument(doc, null);
        return { sortie, textes: poses.length };
      },
      [exemple, tour, TEXTES, CLES_NOEUD],
    );
    const ecran = new Set();
    for (const o of ['document', 'schema', 'plan', 'imprimer']) {
      await page.evaluate(async (o) => (await import('/src/editeur/etat.ts')).changerOnglet(o), o);
      await page.waitForTimeout(o === 'imprimer' ? 1500 : 400);
      for (const [genre, quoi] of await page.evaluate(releverPage, false))
        if (/page plus large|texte cassé|bulle ou menu sorti/.test(genre) && !String(quoi).includes('{v1} {n} %s'))
          ecran.add(`${o} : ${genre} ${String(quoi).slice(0, 50)}`);
    }
    const tout = [...r.sortie, ...ecran, ...erreurs.map((e) => `erreur de page : ${e}`)];
    if (tout.length) {
      echecs++;
      problemes.push(`${exemple}, tour ${tour + 1} :\n    ${tout.slice(0, 8).join('\n    ')}`);
    }
    console.log(
      `${tout.length ? 'ÉCHEC ' : 'OK    '}${exemple}, tour ${tour + 1} : ${r.textes} textes remplacés, ${tout.length} problèmes`,
    );
    await page.context().close();
  }
for (const p of problemes) console.log(`\n${p}`);
console.log(echecs ? `\n${echecs} échecs.` : '\nTout est bon.');
await nav.close();
await serveur.close();
process.exitCode = echecs ? 1 : 0;
