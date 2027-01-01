// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Câble de la rue au compteur (correction de l'auteur du 27/12/2026), sur l'appareil Android branché, en trois
// langues : le nouveau dossier et chaque exemple des guides montrent « EXVB 4x10 » une fois, et plus jamais deux
// câbles « XVB Cca 4x10 » ; les images des guides dans l'appareil sont exactement celles du PC. Rien n'est modifié ;
// langue et réglages remis comme avant.
//   node outils/essai-appareil-exvb.mjs
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { racine } from './commun.mjs';
import { changerLangue, effacerSauvegardesEssai, lireStockage, listerSauvegardes, relierAppareil, remettreStockage } from './appareil.mjs';
import { empreinteTexte } from './textes-commun.mjs';

let echecs = 0;
const controle = (ok, texte) => {
  if (!ok) echecs++;
  console.log(`  ${ok ? 'OK    ' : 'ÉCHEC '} ${texte}`);
};
const { nav, page } = await relierAppareil({ langue: null, relancer: true });
if (await page.locator('.fenetre-reprise').count()) {
  console.log('Arrêt : le programme propose de reprendre un travail ; c’est à l’utilisateur de répondre.');
  await nav.close();
  process.exit(1);
}
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
const stockage = await lireStockage(page);
const sauvegardes = await listerSauvegardes(page);
/** Câbles « 4x… » écrits dans le schéma affiché : { EXVB: n, XVB: n }. */
const cables = () =>
  page.evaluate(() => {
    const t = [...document.querySelectorAll('svg text')].map((x) => x.textContent.trim());
    return { exvb: t.filter((x) => x === 'EXVB 4x10').length, faux: t.filter((x) => /^EXVB Cca/.test(x)).length, symboles: t.length };
  });
try {
  for (const langue of ['fr', 'nl', 'de']) {
    const dico = langue === 'fr' ? {} : JSON.parse(fs.readFileSync(path.join(racine, `src/langues/${langue}.json`), 'utf8'));
    const T = (x) => dico[empreinteTexte(x)] ?? x;
    await changerLangue(page, langue);
    console.log(`\n${langue}`);
    const onglet = (nom) => page.locator('nav.onglets-principaux button', { hasText: new RegExp(`^${T(nom)}$`) }).first();
    await onglet('Schéma unifilaire').click();
    await page.waitForSelector('g.symbole-schema');
    let c = await cables();
    controle(c.exvb === 1 && c.faux === 0, `nouveau dossier : « EXVB 4x10 » écrit ${c.exvb} fois`);
    await onglet('Extra').click();
    const guides = page.locator(`button[title^="${T('Guide : {titre}, avec un exemple à ouvrir').split('{titre}')[0]}"]`);
    const n = await guides.count();
    let ouverts = 0;
    for (let i = 0; i < n; i++) {
      await onglet('Extra').click();
      const g = guides.nth(i);
      const nom = (await g.textContent()).trim();
      if ((await g.getAttribute('aria-pressed')) !== 'true' && !/\bactif\b/.test((await g.getAttribute('class')) ?? '')) await g.click();
      const ouvrir = page.locator('button', { hasText: T('Ouvrir cet exemple') }).first();
      if (!(await ouvrir.count())) continue;
      await ouvrir.click();
      await page.waitForTimeout(700);
      await onglet('Schéma unifilaire').click();
      await page.waitForTimeout(500);
      c = await cables();
      ouverts++;
      controle(c.exvb === 1 && c.faux === 0, `exemple du guide « ${nom} » : « EXVB 4x10 » écrit ${c.exvb} fois (${c.symboles} textes)`);
      await page
        .locator('button', { hasText: T('Fermer l’exemple') })
        .first()
        .click();
      await page.waitForTimeout(300);
    }
    controle(ouverts >= 3, `${ouverts} exemples ouverts sur ${n} guides`);
    // Images : empreinte de chacune dans l'appareil, comparée au fichier du PC.
    const dossier = path.join(racine, 'public/guide', langue === 'fr' ? '' : langue);
    const images = fs.readdirSync(dossier).filter((f) => f.endsWith('.png'));
    const vues = await page.evaluate(
      async (l) => {
        const r = [];
        for (const u of l) {
          const o = await (await fetch(u, { cache: 'no-store' })).arrayBuffer();
          const h = new Uint8Array(await crypto.subtle.digest('SHA-256', o));
          r.push([...h].map((x) => x.toString(16).padStart(2, '0')).join(''));
        }
        return r;
      },
      images.map((f) => `/guide/${langue === 'fr' ? '' : `${langue}/`}${f}`),
    );
    const autres = images.filter(
      (f, i) =>
        crypto
          .createHash('sha256')
          .update(fs.readFileSync(path.join(dossier, f)))
          .digest('hex') !== vues[i],
    );
    controle(
      !autres.length,
      `${images.length} images des guides, les mêmes que sur le PC${autres.length ? ` (autres : ${autres.join(', ')})` : ''}`,
    );
  }
  controle(!erreurs.length, `aucune erreur dans la page ${erreurs.slice(0, 3).join(' | ')}`);
} finally {
  await effacerSauvegardesEssai(page, sauvegardes);
  await remettreStockage(page, stockage);
  await nav.close();
}
console.log(echecs ? `\n  ${echecs} échec(s)` : '\n  Tout est bon');
process.exit(echecs ? 1 : 0);
