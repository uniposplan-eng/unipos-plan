// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Le singe se promène dans les huit onglets (essai du 18/12/2026) : à chaque geste, un onglet au hasard
// et n'importe quoi de visible (bouton, tiroir, liste, case, champ rempli de textes ordinaires ou
// absurdes, clic droit), plus Annuler, Rétablir et un nouvel exemple de temps en temps. Contrôles :
// aucune erreur de page, jamais d'écran blanc, aucun « NaN » affiché, dossier enregistré puis rouvert
// à l'identique, même matériel après relecture ; à la fin, tout s'annule puis se refait exactement.
//   node outils/essai-singe-onglets.mjs [gestes] [graine] [exemple]     (LANGUE=nl|de, MOTEUR=webkit possibles)
import { createServer } from 'vite';
import { LANGUE, preparerLangue, racine, graineDuJour } from './commun.mjs';

const GESTES = Number(process.argv[2] ?? 600);
const GRAINE = graineDuJour(process.argv[3]);
const EXEMPLE = process.argv[4] ?? 'maison-dupont-2';
let g = GRAINE >>> 0;
const hasard = () => {
  g = (g + 0x6d2b79f5) >>> 0;
  let t = g;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const un = (n) => Math.floor(hasard() * n);

const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1481, strictPort: false } });
await serveur.listen();
const nav = await (await import('./navigateur-essai.mjs')).lancerNavigateur();
const page = await nav.newPage({ viewport: { width: 1366, height: 800 } });
await preparerLangue(page);
await page.addInitScript(() => {
  delete window.showOpenFilePicker;
  delete window.showSaveFilePicker;
  window.print = () => {};
  window.open = () => null;
});
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(`${e.message.split('\n')[0]} ${(e.stack ?? '').split('\n')[1] ?? ''}`));
page.on(
  'console',
  (m) => m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text()) && erreurs.push(m.text().slice(0, 220)),
);
page.on('dialog', (d) => d.dismiss().catch(() => {}));
page.on('filechooser', () => {});
page.on('popup', (p) => p.close().catch(() => {}));
await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
const adresse = page.url();
const ouvrir = () =>
  page.evaluate(
    async ([ex, l]) => {
      const { lireTexte } = await import('/src/modele/fichier.ts');
      const { ouvrirDocument, changerOnglet } = await import('/src/editeur/etat.ts');
      ouvrirDocument(lireTexte(await (await fetch(`/src/guides/exemples/${l === 'fr' ? ex : `${l}/${ex}`}.unipos`)).text()).document, null);
      changerOnglet('materiel');
    },
    [EXEMPLE, LANGUE],
  );
await ouvrir();
const etatJson = () => page.evaluate(async () => JSON.stringify((await import('/src/editeur/etat.ts')).lireEtat().document));
let depart = await etatJson();

const TEXTES = ['3', '12,5', '0', '-4', 'abc', '1e999', '', '<b>"; ’é', '99999999999', 'Vis 4 x 40', '٣', '2.5.1'];
const ONGLETS = ['document', 'schema', 'plan', 'materiel', 'materiel', 'imprimer', 'extra', 'rgie', 'personnalisation', 'personnalisation'];
// Laissé de côté : ce qui change la langue, ouvre un autre dossier ou sort du programme (essayé ailleurs).
const INTERDITS =
  /Légende des|Legende van|Legende der|Ouvrir$|Nouveau|Open|Öffnen|Nieuw|Neu$|Français|Nederlands|Deutsch|exemple|voorbeeld|Beispiel|PDF|CSV|Créer|maken|erstellen/i;
const problemes = [];
const journal = [];
const faits = new Map();
for (let k = 0; k < GESTES; k++) {
  const choix = hasard();
  let geste = '';
  try {
    if (choix < 0.12) {
      geste = 'annuler';
      await page.keyboard.press('Control+z');
    } else if (choix < 0.18) {
      geste = 'rétablir';
      await page.keyboard.press('Control+y');
    } else if (choix < 0.24) {
      geste = 'échap';
      await page.keyboard.press('Escape');
    } else if (choix < 0.45) {
      const o = ONGLETS[un(ONGLETS.length)];
      geste = `onglet ${o}`;
      await page.evaluate(async (o) => (await import('/src/editeur/etat.ts')).changerOnglet(o), o);
    } else {
      geste = await page.evaluate(
        ([r, r2, texte, interdits, droit]) => {
          const re = new RegExp(interdits, 'i');
          const visibles = [
            ...document.querySelectorAll('button, summary, select, input, textarea, g.symbole-schema, .metre-table tr'),
          ].filter((e) => {
            const b = e.getBoundingClientRect();
            if (b.width < 2 || b.height < 2 || e.disabled || e.type === 'file') return false;
            if (e.closest('.barre-titre, .onglets-principaux')) return false;
            return !re.test(`${e.textContent?.trim().slice(0, 60)} ${e.getAttribute('aria-label') ?? ''} ${e.title ?? ''}`);
          });
          if (!visibles.length) return 'rien';
          const e = visibles[Math.floor(r * visibles.length)];
          const quoi = `${e.tagName.toLowerCase()} « ${(e.getAttribute('aria-label') || e.title || e.textContent || '').trim().slice(0, 40)} »`;
          const b = e.getBoundingClientRect();
          const o = { bubbles: true, cancelable: true, clientX: b.x + b.width / 2, clientY: b.y + b.height / 2 };
          if (e.tagName === 'SELECT') {
            e.selectedIndex = Math.floor(r2 * e.options.length);
            e.dispatchEvent(new Event('change', { bubbles: true }));
            return `${quoi} = ${e.value}`;
          }
          if ((e.tagName === 'INPUT' && !['checkbox', 'radio', 'range', 'color', 'button'].includes(e.type)) || e.tagName === 'TEXTAREA') {
            const modele = e.tagName === 'INPUT' ? HTMLInputElement : HTMLTextAreaElement;
            e.focus();
            Object.getOwnPropertyDescriptor(modele.prototype, 'value').set.call(e, texte);
            e.dispatchEvent(new Event('input', { bubbles: true }));
            e.blur();
            return `${quoi} ← « ${texte} »`;
          }
          if (droit) {
            e.dispatchEvent(new PointerEvent('pointerdown', { ...o, button: 2 }));
            e.dispatchEvent(new PointerEvent('pointerup', { ...o, button: 2 }));
            e.dispatchEvent(new MouseEvent('contextmenu', { ...o, button: 2 }));
            return `clic droit ${quoi}`;
          }
          if (e.tagName === 'INPUT' || e.tagName === 'SUMMARY' || e.tagName === 'BUTTON') e.click();
          else {
            e.dispatchEvent(new PointerEvent('pointerdown', o));
            e.dispatchEvent(new PointerEvent('pointerup', o));
            e.dispatchEvent(new MouseEvent('click', o));
          }
          return quoi;
        },
        [hasard(), hasard(), TEXTES[un(TEXTES.length)], INTERDITS.source, hasard() < 0.1],
      );
    }
  } catch (e) {
    problemes.push(`geste ${k} (${geste}) : ${String(e.message).split('\n')[0]}`);
  }
  journal.push(`${k} ${geste}`);
  const sorte = geste.split(' ')[0];
  faits.set(sorte, (faits.get(sorte) ?? 0) + 1);
  await page.waitForTimeout(25);
  if (page.url().split('#')[0] !== adresse.split('#')[0]) {
    problemes.push(`geste ${k} (${geste}) : la page a changé d’adresse`);
    await page.goto(adresse, { waitUntil: 'networkidle' });
    await ouvrir();
  }
  if (erreurs.length) problemes.push(`geste ${k} (${geste}) : ${[...new Set(erreurs.splice(0))].join(' | ')}`);
  const vu = await page.evaluate(() => {
    if (!document.querySelector('nav.onglets-principaux')) return 'écran blanc';
    const m = document.querySelector('.editeur')?.innerText.match(/.{0,30}\b(NaN|undefined|Infinity|\[object)\b.{0,20}/);
    return m ? `affiché : ${m[0]}` : '';
  });
  if (vu) problemes.push(`geste ${k} (${geste}) : ${vu}`);
  if (vu === 'écran blanc') break;
  if (k % 4 === 3 || k === GESTES - 1) {
    const r = await page.evaluate(async () => {
      const { lireEtat } = await import('/src/editeur/etat.ts');
      const { lireTexte, versTexte } = await import('/src/modele/fichier.ts');
      const { metreDuDossier } = await import('/src/materiel/dossier.ts');
      const d = lireEtat().document;
      const t1 = versTexte(d);
      const relu = lireTexte(t1).document;
      if (versTexte(relu) !== t1) {
        const ecarts = [];
        const voir = (a, b, chemin) => {
          if (a && b && typeof a === 'object' && typeof b === 'object')
            for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) voir(a[k], b[k], `${chemin}.${k}`);
          else if (a !== b) ecarts.push(`${chemin} : ${JSON.stringify(a)} devient ${JSON.stringify(b)}`);
        };
        voir(JSON.parse(t1), JSON.parse(versTexte(relu)), '');
        // L'ordre d'écriture des champs (bandes d'étiquettes) ne compte pas : seulement les valeurs.
        if (ecarts.length) return `enregistré puis rouvert, le dossier change : ${ecarts.slice(0, 3).join(' ; ')}`;
      }
      const a = JSON.stringify(metreDuDossier(d).lignes);
      const b = JSON.stringify(metreDuDossier(relu).lignes);
      if (a !== b) {
        const x = JSON.parse(a);
        const y = JSON.parse(b);
        const i = x.findIndex((l, i) => JSON.stringify(l) !== JSON.stringify(y[i]));
        return `matériel différent après relecture : ${JSON.stringify(x[i])} puis ${JSON.stringify(y[i])}`;
      }
      if (/NaN|"quantite":-/.test(a + t1)) return 'nombre faux dans le dossier ou la liste';
      return '';
    });
    if (r && !problemes.some((p) => p.endsWith(r))) problemes.push(`après ${k + 1} gestes (${journal.slice(-4).join(' / ')}) : ${r}`);
    if (problemes.length > 12) break;
  }
}
// Tout annuler, tout refaire.
const fin = await etatJson();
const bout = (nom, voulu, limite = 5000) =>
  page.evaluate(
    async ([nom, voulu, limite]) => {
      const etat = await import('/src/editeur/etat.ts');
      document.activeElement?.blur();
      let avant;
      let tours = 0;
      do {
        avant = etat.lireEtat().document;
        etat[nom]();
      } while (etat.lireEtat().document !== avant && ++tours < limite);
      return { juste: JSON.stringify(etat.lireEtat().document) === voulu, tours };
    },
    [nom, voulu, limite],
  );
await page.keyboard.press('Escape');
const a = await bout('annuler', depart);
const historiquePlein = a.tours >= 99;
if (!a.juste && !historiquePlein) problemes.push(`tout annulé (${a.tours} fois) : pas le dossier de départ`);
const r = await bout('retablir', fin, a.tours);
if (!r.juste) problemes.push(`tout refait (${r.tours} fois) : pas le dossier de la fin`);
console.log(`${GESTES} gestes, graine ${GRAINE}, ${EXEMPLE}, ${LANGUE} : ${[...faits].map(([n, c]) => `${n} ${c}`).join(', ')}`);
console.log(`annulé ${a.tours} fois, refait ${r.tours} fois`);
for (const p of problemes) console.log(`  PROBLÈME ${p}`);
if (problemes.length && process.env.DEBUG) console.log(journal.slice(-60).join('\n'));
console.log(problemes.length ? `${problemes.length} problème(s).` : 'Tout est bon.');
await nav.close();
await serveur.close();
process.exit(problemes.length ? 1 : 0);
