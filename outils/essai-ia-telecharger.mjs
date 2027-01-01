// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Onglet RGIE : proposer, télécharger, arrêter, reprendre et effacer l'IA plus complète (22/12/2026), avec un faux
// programme derrière la page (le vrai téléchargement est essayé par « cargo test ia_grande »). Rien ne doit partir
// sans clic ; rien ne doit se voir là où elle est déjà, sous Android ou Linux, ou sans assez de mémoire.
//   node outils/essai-ia-telecharger.mjs
import { createServer } from 'vite';
import { racine } from './commun.mjs';

const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1483, strictPort: false } });
await serveur.listen();
const nav = await (await import('./navigateur-essai.mjs')).lancerNavigateur();
let rates = 0;
const voir = (quoi, bon, detail = '') => {
  if (!bon) rates++;
  console.log(`${bon ? 'bon ' : 'RATÉ'} ${quoi}${!bon && detail ? ` : ${detail}` : ''}`);
};
const TOTAL = 585684205;
const ouvrir = async (langue, largeur, depart, memoire = 8) => {
  const contexte = await nav.newContext({ viewport: { width: largeur, height: 800 } });
  const page = await contexte.newPage();
  page.setDefaultTimeout(8000);
  await page.addInitScript(
    ([langue, depart, total, memoire]) => {
      localStorage.setItem('unipos-plan.langue', langue);
      Object.defineProperty(navigator, 'deviceMemory', { get: () => memoire });
      const ia = { etat: 'absente', recus: 0, total, erreur: null, effacable: false, ...depart };
      window.__ia = ia;
      window.__appels = [];
      window.__TAURI_INTERNALS__ = {
        metadata: { currentWindow: { label: 'main' }, currentWebview: { windowLabel: 'main', label: 'main' } },
        transformCallback: () => 0,
        invoke: async (c) => {
          if (c.startsWith('ia_grande')) window.__appels.push(c);
          if (c === 'ia_grande_suivi') return depart === null ? null : { ...ia };
          if (c === 'ia_grande_telecharger') Object.assign(ia, { etat: 'telechargement', erreur: null });
          if (c === 'ia_grande_arreter') Object.assign(ia, { etat: 'absente', effacable: true });
          if (c === 'ia_grande_effacer') Object.assign(ia, { etat: 'absente', recus: 0, effacable: false });
          return null;
        },
      };
    },
    [langue, depart, TOTAL, memoire],
  );
  await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  await page.evaluate(async () => {
    (await import('/src/editeur/etat.ts')).changerOnglet('rgie');
    await new Promise((r) => setTimeout(r, 700));
  });
  const T = (fr, v) => page.evaluate(async ([fr, v]) => (await import('/src/langues/index.ts')).t(fr, v), [fr, v]);
  return { page, T, ligne: page.locator('.grande-ia'), fermer: () => contexte.close() };
};
const parcours = async (langue, largeur) => {
  const { page, T, ligne, fermer } = await ouvrir(langue, largeur, {});
  const nom = `${langue} ${largeur}`;
  const appels = () => page.evaluate(() => window.__appels.filter((x) => x !== 'ia_grande_suivi').join());
  const bouton = async (fr, v) => ligne.getByRole('button', { name: await T(fr, v), exact: true });
  voir(
    `${nom} : une ligne repliée, rien n’est parti`,
    (await ligne.count()) === 1 && (await ligne.getAttribute('open')) === null && (await appels()) === '',
  );
  await ligne.locator('summary').click();
  await (await bouton('Télécharger ({total} Mo)', { total: 586 })).click();
  await page.evaluate(() => (window.__ia.recus = 200e6));
  await page.waitForTimeout(1300);
  const avance = await ligne.locator('progress').evaluate((p) => p.value / p.max);
  voir(
    `${nom} : avancement`,
    Math.abs(avance - 200e6 / TOTAL) < 0.01 &&
      (await ligne.innerText()).includes(await T('{recus} sur {total} Mo', { recus: 200, total: 586 })),
  );
  await (await bouton('Arrêter')).click();
  await (await bouton('Reprendre ({x})', { x: await T('{recus} sur {total} Mo', { recus: 200, total: 586 }) })).click();
  await page.waitForTimeout(200);
  voir(`${nom} : arrêté puis repris`, (await appels()) === 'ia_grande_telecharger,ia_grande_arreter,ia_grande_telecharger', await appels());
  for (const [erreur, texte] of [
    ['internet', 'Le téléchargement s’est arrêté. Vérifiez Internet, puis reprenez : ce qui est déjà reçu est gardé.'],
    ['indisponible', 'L’IA plus complète n’est pas disponible pour le moment. Réessayez plus tard.'],
    ['disque', 'Impossible d’écrire sur le disque. Vérifiez la place libre, puis reprenez.'],
    ['abime', 'Un morceau reçu était abîmé, il n’a pas été gardé. Reprenez le téléchargement.'],
  ]) {
    await page.evaluate((e) => Object.assign(window.__ia, { etat: 'telechargement', erreur: null }) && e, erreur);
    if (!(await ligne.locator('progress').count())) await ligne.getByRole('button').first().click();
    await ligne.locator('progress').waitFor();
    await page.evaluate((e) => Object.assign(window.__ia, { etat: 'absente', erreur: e, effacable: true }), erreur);
    await ligne.locator('.message-erreur').waitFor();
    voir(`${nom} : erreur « ${erreur} » dite`, (await ligne.locator('.message-erreur').innerText()) === (await T(texte)));
  }
  const deborde = await ligne.evaluate((x) => {
    const c = x.getBoundingClientRect();
    return [...x.querySelectorAll('*')].some((e) => e.getBoundingClientRect().right > c.right + 1);
  });
  voir(`${nom} : rien ne sort de sa colonne`, !deborde);
  await (await bouton('Effacer ce qui est déjà reçu')).click();
  await page.waitForTimeout(200);
  voir(`${nom} : effacé, reproposé en entier`, await (await bouton('Télécharger ({total} Mo)', { total: 586 })).isVisible());
  await fermer();
};
const cache = async (quoi, depart, memoire, attendu = 0) => {
  const { ligne, fermer } = await ouvrir('fr', 1200, depart, memoire);
  voir(quoi, (await ligne.count()) === attendu);
  await fermer();
};
await Promise.all([
  parcours('fr', 1366),
  parcours('nl', 1000),
  parcours('de', 760),
  cache('déjà là par OneDrive : rien', { etat: 'prete' }, 8),
  cache('copie OneDrive en cours : rien', { etat: 'copie' }, 8),
  cache('Linux : rien', { etat: 'non' }, 8),
  cache('Android : rien', null, 8),
  cache('4 Go de mémoire : rien', {}, 4),
  cache('téléchargée : peut s’effacer', { etat: 'prete', effacable: true }, 8, 1),
]);
await nav.close();
await serveur.close();
console.log(rates ? `${rates} raté(s)` : 'Tout est bon');
process.exit(rates ? 1 : 0);
