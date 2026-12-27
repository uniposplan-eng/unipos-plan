// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Le « singe » (essai du 9/11/2026) : des centaines de gestes tirés au hasard (graine fixe, donc
// rejouables) dans le vrai programme : poser un élément de la bibliothèque sur un point orange,
// effacer, déplacer (Ctrl+X puis un point orange), clic droit et un bouton du menu, changer une
// option dans le panneau des propriétés, poser sur le plan, Annuler, Rétablir. Contrôles :
// - aucune erreur dans la page, programme toujours affiché ;
// - le dossier s'enregistre et se rouvre à l'identique, sans NaN ni « undefined » ;
// - à la fin, Annuler jusqu'au bout ramène exactement le dossier de départ, puis Rétablir
//   jusqu'au bout ramène exactement le dossier de la fin.
//   node outils/essai-singe.mjs [gestes] [graine] [exemple]     (LANGUE=nl|de, MOTEUR=webkit possibles)
import { createServer } from 'vite';
import { chromium, webkit } from 'playwright';
import { LANGUE, preparerLangue, racine, graineDuJour } from './commun.mjs';

const GESTES = Number(process.argv[2] ?? 300);
const GRAINE = graineDuJour(process.argv[3]);
const EXEMPLE = process.argv[4] ?? 'maison-dupont';
let g = GRAINE >>> 0;
const hasard = () => {
  g = (g + 0x6d2b79f5) >>> 0;
  let t = g;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const un = (n) => Math.floor(hasard() * n);

const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1457, strictPort: false } });
await serveur.listen();
const nav = await (await import('./navigateur-essai.mjs')).lancerNavigateur(); // MOTEUR=webkit : moteur de Safari
const page = await nav.newPage({ viewport: { width: 1600, height: 1000 } });
await preparerLangue(page);
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
page.on('console', (m) => m.type() === 'error' && erreurs.push(m.text().slice(0, 200)));
page.on('dialog', (d) => d.dismiss().catch(() => {}));
page.on('filechooser', () => {});
await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
await page.evaluate(
  async ([ex, l]) => {
    const { lireTexte } = await import('/src/modele/fichier.ts');
    const { ouvrirDocument, changerOnglet } = await import('/src/editeur/etat.ts');
    ouvrirDocument(lireTexte(await (await fetch(`/src/guides/exemples/${l === 'fr' ? ex : `${l}/${ex}`}.unipos`)).text()).document, null);
    changerOnglet('schema');
  },
  [EXEMPLE, LANGUE],
);
await page.waitForTimeout(400);
const etatJson = () => page.evaluate(async () => JSON.stringify((await import('/src/editeur/etat.ts')).lireEtat().document));
const depart = await etatJson();

const problemes = [];
const faits = new Map();
/** Clic « par programme » sur l'élément n° i de ceux qui correspondent (même hors de l'écran). */
const cliquerDans = (sel, i, droit = false) =>
  page.evaluate(
    ([sel, i, droit]) => {
      const l = [...document.querySelectorAll(sel)].filter((e) => e.getBoundingClientRect().width > 0);
      if (!l.length) return false;
      const e = l[i % l.length];
      const r = e.getBoundingClientRect();
      const o = { bubbles: true, cancelable: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, button: droit ? 2 : 0 };
      e.dispatchEvent(new PointerEvent('pointerdown', o));
      e.dispatchEvent(new PointerEvent('pointerup', o));
      e.dispatchEvent(new MouseEvent(droit ? 'contextmenu' : 'click', o));
      return true;
    },
    [sel, i, droit],
  );
const onglet = (o) => page.evaluate(async (o) => (await import('/src/editeur/etat.ts')).changerOnglet(o), o);
const echap = async () => {
  for (let i = 0; i < 2; i++) await page.keyboard.press('Escape');
};

const GESTES_POSSIBLES = [
  // Poser un élément de la bibliothèque (parfois rangé dans un dossier) sur un point orange.
  [
    30,
    'poser',
    async () => {
      await onglet('schema');
      await cliquerDans('.palette:not(.palette-plan) .palette-rail button[aria-pressed="false"]', un(14));
      await page.waitForTimeout(80);
      if (hasard() < 0.4) {
        await cliquerDans('.palette-dossier', un(3));
        await page.waitForTimeout(60);
      }
      const sel =
        hasard() < 0.5 ? '.palette-variantes button.palette-dessin' : '.palette-elements button.palette-dessin:not(.palette-dossier)';
      if (!(await cliquerDans(sel, un(40)))) await cliquerDans('.palette button.palette-dessin:not(.palette-dossier)', un(40));
      await page.waitForTimeout(80);
      await cliquerDans('circle.emplacement', un(500));
    },
  ],
  [
    12,
    'effacer',
    async () => {
      await onglet('schema');
      await echap();
      if (await cliquerDans('g.symbole-schema', un(500))) await page.keyboard.press('Delete');
    },
  ],
  [
    10,
    'déplacer',
    async () => {
      await onglet('schema');
      await echap();
      if (await cliquerDans('g.symbole-schema', un(500))) {
        await page.keyboard.press('Control+x');
        await page.waitForTimeout(80);
        await cliquerDans('circle.emplacement', un(500));
      }
    },
  ],
  [
    10,
    'menu du clic droit',
    async () => {
      await onglet('schema');
      await echap();
      if (await cliquerDans('g.symbole-schema', un(500), true)) {
        await page.waitForTimeout(80);
        await cliquerDans('.menu-rapide button:not([disabled])', un(20));
        await page.waitForTimeout(80);
        await cliquerDans('circle.emplacement', un(500));
      }
    },
  ],
  [
    10,
    'option',
    async () => {
      await onglet('schema');
      await echap();
      if (!(await cliquerDans('g.symbole-schema', un(500)))) return;
      await page.waitForTimeout(80);
      await page.evaluate((k) => {
        const champs = [...document.querySelectorAll('.proprietes select, .proprietes input[type="checkbox"]')].filter(
          (e) => e.getBoundingClientRect().width > 0,
        );
        if (!champs.length) return;
        const c = champs[k % champs.length];
        if (c.tagName === 'SELECT') {
          c.selectedIndex = (k * 7) % Math.max(1, c.options.length);
          c.dispatchEvent(new Event('change', { bubbles: true }));
        } else c.click();
      }, un(1000));
    },
  ],
  [
    8,
    'plan',
    async () => {
      await onglet('plan');
      await page.waitForTimeout(150);
      await cliquerDans('.palette-plan .palette-rail button[aria-pressed="false"]', un(10));
      await page.waitForTimeout(60);
      await cliquerDans('.palette-plan .palette-panneau button', un(30));
      const c = await page.locator('.canevas-plan').boundingBox();
      if (c) await page.mouse.click(c.x + 40 + hasard() * (c.width - 80), c.y + 40 + hasard() * (c.height - 80));
      await page.waitForTimeout(80);
      await echap();
    },
  ],
  [12, 'annuler', async () => page.keyboard.press('Control+z')],
  [6, 'rétablir', async () => page.keyboard.press('Control+y')],
];
const poids = GESTES_POSSIBLES.reduce((a, [p]) => a + p, 0);

let limite = false;
for (let k = 0; k < GESTES; k++) {
  limite ||= await page.evaluate(async () => (await import('/src/editeur/etat.ts')).lireEtat().passe.length >= 200);
  let x = hasard() * poids;
  const [, nom, geste] = GESTES_POSSIBLES.find(([p]) => (x -= p) < 0);
  faits.set(nom, (faits.get(nom) ?? 0) + 1);
  try {
    await geste();
  } catch (e) {
    problemes.push(`geste ${k} (${nom}) : ${String(e).split('\n')[0]}`);
  }
  await page.waitForTimeout(60);
  if (erreurs.length) problemes.push(`geste ${k} (${nom}) : ${[...new Set(erreurs.splice(0))].join(' | ')}`);
  if (!(await page.evaluate(() => !!document.querySelector('nav.onglets-principaux')))) {
    problemes.push(`geste ${k} (${nom}) : écran blanc`);
    break;
  }
  if (k % 25 === 24 || k === GESTES - 1) {
    const r = await page.evaluate(async () => {
      const { lireEtat } = await import('/src/editeur/etat.ts');
      const { versTexte, lireTexte } = await import('/src/modele/fichier.ts');
      const { disposer } = await import('/src/schema/disposition.ts');
      const d = lireEtat().document;
      const texte = versTexte(d);
      const relu = versTexte(lireTexte(texte).document);
      const dessin = JSON.stringify(disposer(d.schema, { nomsCircuits: true }));
      return {
        pareil: relu === texte,
        ecart: ((a, b) => {
          const i = a.findIndex((l, n) => l !== b[n]);
          return i < 0
            ? ''
            : `ligne ${i} : « ${a.slice(Math.max(0, i - 3), i + 2).join(' ')} » relu « ${b.slice(i, i + 2).join(' ')} »`.replace(
                /\s+/g,
                ' ',
              );
        })(texte.split('\n'), relu.split('\n')),
        faux: /NaN|undefined|null,"y"/.test(dessin) ? (dessin.match(/.{40}(NaN|undefined).{20}/)?.[0] ?? 'NaN') : '',
      };
    });
    if (!r.pareil) problemes.push(`geste ${k} : le dossier change après enregistrer puis rouvrir ; ${r.ecart}`);
    if (r.faux) problemes.push(`geste ${k} : dessin faux ${r.faux}`);
  }
}

// Annuler jusqu'au bout, puis Rétablir jusqu'au bout.
await echap();
const fin = await etatJson();
const h = await page.evaluate(async () => {
  const e = await import('/src/editeur/etat.ts');
  const passe = e.lireEtat().passe.length;
  let n = 0;
  for (; e.lireEtat().passe.length && n < 1000; n++) e.annuler();
  const debut = JSON.stringify(e.lireEtat().document);
  // Autant de « Rétablir » que d'« Annuler » : si le dernier geste était un Annuler, il reste une suite.
  for (let m = 0; m < n; m++) e.retablir();
  return { passe, debut, finale: JSON.stringify(e.lireEtat().document) };
});
// Limite du programme : 200 retours en arrière ; une fois atteinte, le départ est oublié (essai du 19/12/2026).
if (!limite && h.passe < 200 && h.debut !== depart)
  problemes.push(`Annuler jusqu'au bout ne ramène pas le dossier de départ (${h.passe} étapes)`);
if (h.finale !== fin) problemes.push('Rétablir jusqu’au bout ne ramène pas le dossier de la fin');

await nav.close();
await serveur.close();
const ajoutes = (JSON.parse(fin).schema ? (fin.match(/"type":/g) ?? []).length : 0) - (depart.match(/"type":/g) ?? []).length;
console.log(`${LANGUE}, graine ${GRAINE}, ${EXEMPLE} : ${GESTES} gestes (${[...faits].map(([n, v]) => `${v} ${n}`).join(', ')}).`);
console.log(`Historique : ${h.passe} étapes ; ${ajoutes >= 0 ? '+' : ''}${ajoutes} éléments au total par rapport au départ.`);
problemes.forEach((p) => console.log(`  PROBLÈME ${p}`));
console.log(problemes.length ? `${problemes.length} problèmes.` : 'Aucun problème.');
process.exit(problemes.length ? 1 : 0);
