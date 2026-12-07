// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Longue séance de travail (essai du 9/11/2026) : dans le même programme, sans redémarrer, les
// exemples des guides sont ouverts l'un après l'autre (60 fois), chaque onglet est affiché, le PDF
// est fabriqué et la langue change tous les 10 tours. On
// mesure la mémoire (après nettoyage) et le temps de chaque tour : ni fuite (mémoire qui grimpe
// sans arrêt), ni ralentissement.
//   node outils/essai-longue-seance.mjs [tours]
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { racine } from './commun.mjs';

const TOURS = Number(process.argv[2] ?? 60);
const exemples = fs
  .readdirSync(path.join(racine, 'src/guides/exemples'))
  .filter((f) => f.endsWith('.unipos'))
  .map((f) => f.replace('.unipos', ''));
const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1456, strictPort: false } });
await serveur.listen();
const nav = await chromium.launch({ args: ['--js-flags=--expose-gc'] });
const page = await nav.newPage({ viewport: { width: 1500, height: 950 } });
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
page.on('dialog', (d) => d.accept().catch(() => {}));
await page.addInitScript(() => localStorage.setItem('unipos-plan.langue', 'fr'));
await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
const cdp = await page.context().newCDPSession(page);
const memoire = async () => {
  await page.evaluate(() => globalThis.gc?.());
  await cdp.send('HeapProfiler.collectGarbage');
  const { usedSize } = await cdp.send('Runtime.getHeapUsage');
  const dom = await page.evaluate(() => document.getElementsByTagName('*').length);
  return { mo: usedSize / 1e6, dom };
};

const mesures = [];
for (let tour = 0; tour < TOURS; tour++) {
  const debut = Date.now();
  const ex = exemples[tour % exemples.length];
  const l = ['fr', 'nl', 'de'][Math.floor(tour / 10) % 3];
  await page.evaluate(
    async ([ex, l]) => {
      const langues = await import('/src/langues/index.ts');
      if (l !== document.documentElement.lang) await langues.choisirLangue(l);
      const { lireTexte } = await import('/src/modele/fichier.ts');
      const etat = await import('/src/editeur/etat.ts');
      const f = l === 'fr' ? ex : `${l}/${ex}`;
      etat.ouvrirDocument(lireTexte(await (await fetch(`/src/guides/exemples/${f}.unipos`)).text()).document, null);
    },
    [ex, l],
  );
  for (const o of ['document', 'schema', 'plan', 'imprimer', 'extra', 'schema']) {
    await page.evaluate(async (o) => (await import('/src/editeur/etat.ts')).changerOnglet(o), o);
    await page.waitForTimeout(120);
  }
  // Retour en arrière juste après l'ouverture : rien à annuler, rien ne doit casser.
  await page.keyboard.press('Control+z');
  await page.evaluate(async () => {
    const { construirePages, OPTIONS_PAR_DEFAUT } = await import('/src/impression/pages.ts');
    const { creerPdf } = await import('/src/impression/pdf.ts');
    const { lireEtat } = await import('/src/editeur/etat.ts');
    await creerPdf(construirePages(lireEtat().document, { ...OPTIONS_PAR_DEFAUT, garde: true }));
  });
  const m = await memoire();
  mesures.push({ tour, ex, l, ms: Date.now() - debut, ...m });
  if (tour % 10 === 9) console.log(`tour ${tour + 1} : ${m.mo.toFixed(1)} Mo, ${m.dom} éléments dans la page, ${Date.now() - debut} ms`);
}
await nav.close();
await serveur.close();

// Comparaison à exemple égal : premier passage de chaque exemple contre le dernier.
const parEx = (ex, dernier) => (dernier ? mesures.findLast((m) => m.ex === ex) : mesures.find((m) => m.ex === ex));
const debutMo = Math.min(...exemples.map((e) => parEx(e, false).mo));
const finMo = Math.min(...exemples.map((e) => parEx(e, true).mo));
const tempsDebut = mesures.slice(0, exemples.length).reduce((a, m) => a + m.ms, 0);
const tempsFin = mesures.slice(-exemples.length).reduce((a, m) => a + m.ms, 0);
console.log(`\nMémoire la plus basse : ${debutMo.toFixed(1)} Mo au début, ${finMo.toFixed(1)} Mo à la fin (${TOURS} tours).`);
console.log(`Temps d'un passage sur tous les exemples : ${tempsDebut} ms au début, ${tempsFin} ms à la fin.`);
console.log(`Erreurs dans la page : ${erreurs.length}${erreurs.length ? ` (${[...new Set(erreurs)].slice(0, 5).join(' | ')})` : ''}`);
const fuite = finMo > debutMo * 1.5 + 5;
const lent = tempsFin > tempsDebut * 1.5 + 2000;
console.log(
  fuite || lent || erreurs.length
    ? `PROBLÈME :${fuite ? ' mémoire qui grimpe' : ''}${lent ? ' ralentissement' : ''}`
    : 'Ni fuite de mémoire, ni ralentissement.',
);
process.exit(fuite || lent || erreurs.length ? 1 : 0);
