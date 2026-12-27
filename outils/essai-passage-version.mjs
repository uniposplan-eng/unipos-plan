// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Passage d'un coup de la version publique à la version actuelle (essai du 18/12/2026). La version
// publique est celle du site (version web, ../site/app) : on y ouvre des dossiers, on change des
// réglages de partout (gestes au hasard, rejouables), on enregistre. Puis la version actuelle démarre
// avec exactement la même mémoire : elle s'ouvre sans erreur, garde chaque réglage, relit les dossiers
// enregistrés sans rien perdre, et calcule leur matériel. Dans l'autre sens aussi : un dossier enregistré
// par la version actuelle s'ouvre dans la version publique (un collègue pas encore à jour).
//   node outils/essai-passage-version.mjs [--publique ../site/app] [--graines 6]
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createServer } from 'vite';
import { lireArguments, racine } from './commun.mjs';

const { options } = lireArguments();
const publique = path.resolve(racine, String(options.publique ?? '../site/app'));
const graines = Number(options.graines ?? 6);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const site = http.createServer((q, r) => {
  const f = path.join(publique, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  if (!f.startsWith(publique) || !fs.existsSync(f)) return r.writeHead(404).end();
  r.writeHead(200, { 'content-type': TYPES[path.extname(f)] ?? 'application/octet-stream' }).end(fs.readFileSync(f));
});
await new Promise((ok) => site.listen(0, '127.0.0.1', ok));
const adressePublique = `http://127.0.0.1:${site.address().port}/`;
const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1491, strictPort: false } });
await serveur.listen();
const adresse = serveur.resolvedUrls.local[0];
const nav = await (await import('./navigateur-essai.mjs')).lancerNavigateur();

let n = 0;
const rates = [];
const verifier = (nom, ok, detail = '') => {
  n++;
  if (!ok) rates.push(`${nom} : ${detail}`);
  console.log(`${ok ? 'bon   ' : 'RATÉ  '} ${nom}${detail ? ` (${String(detail).slice(0, 300)})` : ''}`);
};
async function ouvrirPage(url, memoire) {
  const contexte = await nav.newContext({ viewport: { width: 1366, height: 800 }, acceptDownloads: true, serviceWorkers: 'block' });
  const page = await contexte.newPage();
  page.setDefaultTimeout(15000);
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && erreurs.push(m.text().slice(0, 200)));
  page.on('dialog', (d) => d.accept().catch(() => {}));
  await page.addInitScript((m) => {
    delete window.showOpenFilePicker;
    delete window.showSaveFilePicker;
    window.open = () => null;
    if (m && !sessionStorage.getItem('remis')) {
      for (const [k, v] of Object.entries(m)) localStorage.setItem(k, v);
      sessionStorage.setItem('remis', 'oui');
    }
  }, memoire);
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForSelector('nav.onglets-principaux');
  return { contexte, page, erreurs };
}
const ouvrirFichier = async (page, fichier) => {
  await page.waitForTimeout(300);
  const [choix] = await Promise.all([page.waitForEvent('filechooser'), page.keyboard.press('Control+o')]);
  await choix.setFiles(fichier);
  await page.waitForTimeout(700);
};
const compter = (x) => 1 + (x.enfants ?? []).reduce((a, b) => a + compter(b), 0);
const resume = (d) => ({
  schema: compter(d.schema),
  pages: d.plan.pages.map((p) => [p.elements.length, p.symboles.length]),
  libres: d.plan.libres?.length ?? 0,
  nom: d.infos?.installation?.adresse ?? '',
});
const lire = (f) => JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));

const EXEMPLES = ['maison-dupont', 'maison-dupont-2', 'immeuble-lambert'];
const dossier = path.join(racine, '..', 'essais', 'tmp-passage');
fs.mkdirSync(dossier, { recursive: true });
try {
  for (let graine = 1; graine <= graines; graine++) {
    const langue = ['fr', 'nl', 'de'][(graine - 1) % 3];
    const exemple = path.join(
      racine,
      'src/guides/exemples',
      langue === 'fr' ? '' : langue,
      `${EXEMPLES[Math.floor((graine - 1) / 3) % 3]}.unipos`,
    );
    const nom = `utilisateur ${graine} (${langue})`;
    // 1. Dans la version publique.
    const a = await ouvrirPage(adressePublique, { 'unipos-plan.langue': langue });
    const version = await a.page.evaluate(() => document.documentElement.outerHTML.match(/1\.0\.\d+/)?.[0] ?? '');
    // L'exemple de la version actuelle contient des nouveautés : la version publique doit l'ouvrir quand même.
    await ouvrirFichier(a.page, exemple);
    const ouvertPublique = await a.page.locator('g.symbole-schema').count();
    verifier(
      `${nom} : un dossier d’aujourd’hui s’ouvre dans la version publique ${version}`,
      ouvertPublique > 5 && !a.erreurs.length,
      a.erreurs.join(' | ') || `${ouvertPublique} symboles`,
    );
    a.erreurs.length = 0;
    // Gestes au hasard dans les onglets et la configuration : réglages changés de partout.
    await a.page.evaluate(
      async ([g, gestes]) => {
        const hasard = () => {
          g = (g * 16807) % 2147483647;
          return g / 2147483647;
        };
        const interdits =
          /Ouvrir|Nouveau|Open|Öffnen|Nieuw|Neu|Français|Nederlands|Deutsch|PDF|Imprimer|Legend|Légende|Supprimer|Effacer|Wissen|Löschen|Verwijder/i;
        for (let i = 0; i < gestes; i++) {
          const onglets = [...document.querySelectorAll('nav.onglets-principaux button')];
          if (i % 12 === 0) onglets[Math.floor(hasard() * onglets.length)]?.click();
          await new Promise((r) => setTimeout(r, 15));
          const l = [
            ...document.querySelectorAll('button, summary, select, input[type=checkbox], input[type=radio], input[type=range]'),
          ].filter(
            (e) =>
              e.getBoundingClientRect().width > 1 &&
              !e.disabled &&
              !e.closest('nav.onglets-principaux') &&
              !interdits.test(`${e.textContent?.slice(0, 60)} ${e.getAttribute('aria-label') ?? ''} ${e.title ?? ''}`),
          );
          if (!l.length) continue;
          const e = l[Math.floor(hasard() * l.length)];
          if (e.tagName === 'SELECT') {
            e.selectedIndex = Math.floor(hasard() * e.options.length);
            e.dispatchEvent(new Event('change', { bubbles: true }));
          } else if (e.type === 'range') {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(
              e,
              String(Number(e.min || 0) + hasard() * (Number(e.max || 100) - Number(e.min || 0))),
            );
            e.dispatchEvent(new Event('input', { bubbles: true }));
          } else e.click();
        }
      },
      [graine * 7919, 400],
    );
    for (let i = 0; i < 3; i++) await a.page.keyboard.press('Escape');
    if (!(await a.page.locator('nav.onglets-principaux').count())) await a.page.goto(adressePublique);
    a.erreurs.length = 0;
    const [enregistre] = await Promise.all([a.page.waitForEvent('download'), a.page.keyboard.press('Control+Shift+S')]);
    const fichier = path.join(dossier, `${graine}.unipos`);
    await enregistre.saveAs(fichier);
    const memoire = await a.page.evaluate(() => Object.fromEntries(Object.entries(localStorage)));
    await a.contexte.close();

    // 2. La version actuelle démarre avec la même mémoire.
    const b = await ouvrirPage(adresse, memoire);
    await b.page.waitForTimeout(800);
    const gardee = await b.page.evaluate(() => Object.fromEntries(Object.entries(localStorage)));
    const perdues = [];
    const comparer = (cle, avant, apres, chemin = '') => {
      if (avant && typeof avant === 'object' && apres && typeof apres === 'object') {
        for (const k of Object.keys(avant)) comparer(cle, avant[k], apres[k], `${chemin}.${k}`);
      } else if (JSON.stringify(avant) !== JSON.stringify(apres))
        perdues.push(`${cle}${chemin} : ${JSON.stringify(avant)} puis ${JSON.stringify(apres)}`);
    };
    const valeur = (t) => {
      try {
        return JSON.parse(t);
      } catch {
        return t;
      }
    };
    for (const k of Object.keys(memoire))
      if (!/reprise|sauvegardes/.test(k)) comparer(k, valeur(memoire[k]), gardee[k] === undefined ? undefined : valeur(gardee[k]));
    verifier(
      `${nom} : ${Object.keys(memoire).length} réglages de la version publique gardés`,
      !perdues.length,
      perdues.slice(0, 4).join(' ; '),
    );
    // Fenêtre « Reprendre le travail » si un travail n'était pas enregistré : refermée.
    await b.page.keyboard.press('Escape');
    if (await b.page.locator('.fenetre-fond').count()) await b.page.locator('.fenetre-fond button').last().click();
    for (const o of ['document', 'schema', 'plan', 'materiel', 'imprimer', 'extra', 'rgie', 'personnalisation']) {
      await b.page.evaluate(async (o) => (await import('/src/editeur/etat.ts')).changerOnglet(o), o);
      await b.page.waitForTimeout(200);
      if (!(await b.page.locator('nav.onglets-principaux').count())) verifier(`${nom} : onglet ${o}`, false, 'écran blanc');
    }
    await b.page.evaluate(async () => (await import('/src/editeur/etat.ts')).changerOnglet('document'));
    await ouvrirFichier(b.page, fichier);
    const r = await b.page.evaluate(async () => {
      const { lireEtat } = await import('/src/editeur/etat.ts');
      const { metreDuDossier } = await import('/src/materiel/dossier.ts');
      const { versTexte } = await import('/src/modele/fichier.ts');
      const d = lireEtat().document;
      return { texte: versTexte(d), lignes: metreDuDossier(d).lignes.length };
    });
    const avant = JSON.stringify(resume(lire(fichier)));
    const apres = JSON.stringify(resume(JSON.parse(r.texte.replace(/^\uFEFF/, ''))));
    verifier(
      `${nom} : son dossier enregistré s’ouvre, rien de perdu`,
      avant === apres && r.lignes > 0,
      avant === apres ? `${r.lignes} lignes de matériel` : `${avant} puis ${apres}`,
    );
    verifier(`${nom} : aucune erreur dans les huit onglets`, !b.erreurs.length, b.erreurs.join(' | '));

    // 3. Dans l'autre sens : métré modifié dans la version actuelle, ouvert par la version publique.
    const nouveau = path.join(dossier, `${graine}-nouveau.unipos`);
    fs.writeFileSync(nouveau, r.texte);
    const c = await ouvrirPage(adressePublique, memoire);
    await c.page.keyboard.press('Escape');
    if (await c.page.locator('.fenetre-fond').count()) await c.page.locator('.fenetre-fond button').last().click();
    await ouvrirFichier(c.page, nouveau);
    const [retour] = await Promise.all([c.page.waitForEvent('download'), c.page.keyboard.press('Control+Shift+S')]);
    const revenu = JSON.stringify(resume(lire(await retour.path())));
    verifier(
      `${nom} : le dossier d’aujourd’hui repasse par la version publique sans perte`,
      revenu === apres && !c.erreurs.length,
      revenu === apres ? c.erreurs.join(' | ') : `${apres} puis ${revenu}`,
    );
    await c.contexte.close();
    await b.contexte.close();
  }
} catch (e) {
  verifier('essai jusqu’au bout', false, String(e.message).split('\n').slice(0, 3).join(' '));
}
console.log(`\n${n - rates.length} bons sur ${n}${rates.length ? '' : ' : tout est bon'}`);
for (const r of rates) console.log(`  RATÉ ${r.slice(0, 900)}`);
await nav.close();
await serveur.close();
site.close();
process.exit(rates.length ? 1 : 0);
