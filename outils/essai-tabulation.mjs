// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Tout au clavier (essai du 9/11/2026) : dans chaque onglet et dans la fenêtre Configuration, la
// touche Tab est pressée 250 fois (puis Maj+Tab 60 fois). Signale :
// - le curseur clavier bloqué (Tab ne fait plus avancer) ;
// - un élément qui reçoit le curseur sans être visible (caché, hors de l'écran) ;
// - un élément qui reçoit le curseur sans marque visible (contour, fond ou ombre inchangés) ;
// - une erreur dans la page.
//   node outils/essai-tabulation.mjs            (LANGUE=nl|de possible)
import { createServer } from 'vite';
import { chromium, webkit } from 'playwright';
import { LANGUE, preparerLangue, racine } from './commun.mjs';

const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1458, strictPort: false } });
await serveur.listen();
const nav = await (await import('./navigateur-essai.mjs')).lancerNavigateur(); // MOTEUR=webkit : moteur de Safari
const page = await nav.newPage({ viewport: { width: 1500, height: 950 } });
await preparerLangue(page);
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
page.on('dialog', (d) => d.dismiss().catch(() => {}));
await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
await page.evaluate(async (l) => {
  const { lireTexte } = await import('/src/modele/fichier.ts');
  const { ouvrirDocument } = await import('/src/editeur/etat.ts');
  ouvrirDocument(
    lireTexte(await (await fetch(`/src/guides/exemples/${l === 'fr' ? '' : `${l}/`}maison-dupont-2.unipos`)).text()).document,
    null,
  );
}, LANGUE);

/** Ce qui a le curseur : nom, visible ou non, marque visible ou non. */
const curseur = () =>
  page.evaluate(() => {
    const e = document.activeElement;
    if (!e || e === document.body) return null;
    const r = e.getBoundingClientRect();
    let visible = r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
    for (let x = e; x && visible; x = x.parentElement) {
      const s = getComputedStyle(x);
      if (s.visibility === 'hidden' || s.display === 'none' || Number(s.opacity) === 0) visible = false;
    }
    const s = getComputedStyle(e);
    // Champ de date : Tab passe du jour au mois puis à l'année (même champ, case surlignée).
    const date = e.tagName === 'INPUT' && /^(date|time|datetime-local|month)$/.test(e.type);
    const marque = date || (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0);
    const nom = (
      e.getAttribute('aria-label') ||
      e.getAttribute('title') ||
      e.labels?.[0]?.textContent ||
      e.closest('label')?.textContent ||
      e.textContent ||
      e.getAttribute('placeholder') ||
      `${e.tagName} ${e.getAttribute('type') ?? ''}`
    )
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, 50);
    const zone = e.closest('[class]:not(button):not(label)')?.className.toString().split(' ')[0] ?? '';
    e.dataset.essaiTab ??= String(Math.random());
    if (date) e.dataset.essaiTab += ` ${Math.random()}`;
    return {
      id: e.dataset.essaiTab,
      nom: `${nom} (${e.tagName.toLowerCase()}${zone ? `, ${zone}` : ''})`,
      visible,
      marque,
      svg: !!e.closest('svg'),
      detail: `focus-visible ${e.matches(':focus-visible')}, contour ${s.outlineStyle} ${s.outlineWidth}`,
    };
  });

const problemes = new Map();
const signaler = (genre, quoi, ou) => {
  const cle = `${genre} | ${quoi}`;
  problemes.set(cle, problemes.get(cle) ?? ou);
};
let pas = 0;
const parcourir = async (ou) => {
  let meme = 0;
  let avant = null;
  const vus = new Set();
  for (let i = 0; i < 310; i++) {
    await page.keyboard.press(i < 250 ? 'Tab' : 'Shift+Tab');
    // WebKit (Safari) ne fait défiler jusqu'au champ qu'à l'image suivante de l'écran.
    if (process.env.MOTEUR === 'webkit')
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    pas++;
    const c = await curseur();
    if (!c) continue;
    vus.add(c.nom);
    if (!c.visible) signaler('curseur sur un élément invisible', c.nom, ou);
    else if (!c.marque && !c.svg) signaler('curseur sans marque visible', `${c.nom} [${c.detail}]`, ou);
    meme = c.id === avant ? meme + 1 : 0;
    // Firefox : après le dernier élément de la page, Tab passe au navigateur et le curseur de la
    // page reste sur ce dernier élément (Chrome revient au début). C'est la fin de la page : on
    // repart en arrière (Shift+Tab) ; même chose au premier élément en arrière : la page est
    // parcourue (essai du 8/12/2026). Le nombre d'éléments atteints reste comparé à Chrome.
    if (meme === 3 && process.env.MOTEUR === 'firefox') {
      if (i >= 250) break;
      i = 249;
      meme = 0;
    } else if (meme === 3) signaler('curseur bloqué', c.nom, ou);
    avant = c.id;
  }
  if (erreurs.length) signaler('erreur dans la page', [...new Set(erreurs.splice(0))].join(' | '), ou);
  return vus.size;
};
const bilan = [];
for (const o of ['document', 'schema', 'plan', 'imprimer', 'extra', 'personnalisation']) {
  await page.evaluate(async (o) => (await import('/src/editeur/etat.ts')).changerOnglet(o), o);
  await page.waitForTimeout(300);
  await page.mouse.click(5, 5);
  bilan.push(`${o} ${await parcourir(`onglet ${o}`)}`);
}
await page.evaluate(async () => (await import('/src/editeur/etat.ts')).afficherConfiguration(true));
await page.waitForTimeout(300);
bilan.push(`configuration ${await parcourir('configuration')}`);
await nav.close();
await serveur.close();
console.log(`${LANGUE} : ${pas} touches ; éléments différents atteints : ${bilan.join(', ')}.`);
for (const [cle, ou] of problemes) console.log(`  ${cle}  [${ou}]`);
console.log(problemes.size ? `${problemes.size} problèmes.` : 'Aucun problème.');
process.exit(problemes.size ? 1 : 0);
