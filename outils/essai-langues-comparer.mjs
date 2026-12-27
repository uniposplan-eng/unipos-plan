// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Compare les textes affichés en français et en néerlandais / allemand (même dossier d'exemple,
// mêmes onglets) : un texte identique dans les deux, sans traduction identique voulue, est sans doute
// oublié par la traduction (petits mots que l'outil des textes ne repère pas).
//   node outils/essai-langues-comparer.mjs
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium, webkit } from 'playwright';
import { bilan } from './traductions.mjs';
const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const b = bilan();
const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1446, strictPort: false } });
await serveur.listen();
const nav = await (await import('./navigateur-essai.mjs')).lancerNavigateur(); // MOTEUR=webkit : moteur de Safari
async function textes(l) {
  const page = await nav.newPage({ viewport: { width: 1600, height: 1000 } });
  await page.addInitScript((l) => localStorage.setItem('unipos-plan.langue', l), l);
  await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  await page.evaluate(async () => {
    const { lireTexte } = await import('/src/modele/fichier.ts');
    const { ouvrirDocument } = await import('/src/editeur/etat.ts');
    ouvrirDocument(lireTexte(await (await fetch('/src/guides/exemples/maison-dupont.unipos')).text()).document, null);
  });
  const vus = new Set();
  const lire = async () => {
    for (const x of await page.evaluate(() => {
      const r = [];
      const m = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = m.nextNode(); n; n = m.nextNode()) {
        if (n.parentElement?.closest('svg, input, textarea, select, script, style')) continue;
        const t = (n.textContent ?? '').trim();
        if (/[a-zA-Zà-ÿ]{3}/.test(t)) r.push(t);
      }
      for (const e of document.querySelectorAll('[title], [aria-label], [placeholder]'))
        for (const a of ['title', 'aria-label', 'placeholder']) {
          const v = e.getAttribute(a)?.trim();
          if (v && /[a-zA-Zà-ÿ]{3}/.test(v)) r.push(v);
        }
      return r;
    }))
      vus.add(x);
  };
  for (const o of ['document', 'schema', 'plan', 'materiel', 'imprimer', 'extra', 'personnalisation']) {
    await page.evaluate(async (o) => (await import('/src/editeur/etat.ts')).changerOnglet(o), o);
    await page.waitForTimeout(350);
    await lire();
    if (o === 'schema')
      for (let i = 0; i < 14; i++) {
        await page
          .locator('.palette-rail button')
          .nth(i)
          .click()
          .catch(() => {});
        await page.waitForTimeout(100);
        await lire();
      }
  }
  await page.evaluate(async () => (await import('/src/editeur/etat.ts')).afficherConfiguration(true));
  await page.waitForTimeout(300);
  for (const p of await page.locator('.config-onglets button').all()) {
    await p.click();
    await page.waitForTimeout(120);
    await lire();
  }
  await page.close();
  return vus;
}
const fr = await textes('fr');
for (const l of ['nl', 'de']) {
  const memes = new Set([...b.parEmpreinte].filter(([e, f]) => b.langues[l].d[e] === f).map(([, f]) => f));
  const x = await textes(l);
  const restes = [...x].filter((t) => fr.has(t) && !memes.has(t));
  console.log(`== ${l} : ${restes.length} textes identiques au français`);
  console.log(restes.map((r) => '  ' + r.slice(0, 120)).join('\n'));
}
await nav.close();
await serveur.close();
