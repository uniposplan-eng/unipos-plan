// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Bouton « Vidéos » de l'onglet Extra : ouvre la liste YouTube de la langue choisie, montré à tout le monde
// depuis le 27/12/2026, et rentre dans la barre sur les petits écrans. Lancer : node outils/essai-videos.mjs
import path from 'node:path';
import { createServer } from 'vite';

const racine = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');
const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1494, strictPort: false } });
await serveur.listen();
const nav = await (await import('./navigateur-essai.mjs')).lancerNavigateur();
let rates = 0;
const voir = (quoi, bon, detail = '') => {
  if (!bon) rates++;
  console.log(`${bon ? 'bon ' : 'RATÉ'} ${quoi}${bon ? '' : ` : ${JSON.stringify(detail)}`}`);
};
const TEXTES = { fr: 'Vidéos', nl: 'Video’s', de: 'Videos' };
for (const [largeur, hauteur] of [
  [1500, 900],
  [820, 1180],
  [390, 800],
]) {
  const contexte = await nav.newContext({ viewport: { width: largeur, height: hauteur } });
  // Jamais d'appel à YouTube pendant l'essai : la page répond vide, son adresse suffit.
  await contexte.route(/youtube\.com/, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: 'ok' }));
  const page = await contexte.newPage();
  page.setDefaultTimeout(8000);
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message));
  await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  for (const l of ['fr', 'nl', 'de']) {
    await page.evaluate(async (x) => (await import('/src/langues/index.ts')).choisirLangue(x), l);
    await page.keyboard.press('Control+6');
    const bouton = page.getByRole('button', { name: TEXTES[l], exact: true });
    await bouton.scrollIntoViewIfNeeded();
    const b = await bouton.boundingBox();
    voir(`${largeur} ${l} : bouton entier à l'écran`, b && b.x >= 0 && b.x + b.width <= largeur + 1, b);
    const [ouverte] = await Promise.all([contexte.waitForEvent('page'), bouton.click()]);
    await ouverte.waitForLoadState();
    const voulue = await page.evaluate(async (x) => (await import('/src/config/videos.ts')).adresseVideos(x), l);
    voir(`${largeur} ${l} : ouvre sa liste`, ouverte.url() === voulue, ouverte.url());
    await ouverte.close();
  }
  voir(`${largeur} : aucune erreur`, erreurs.length === 0, erreurs);
  await contexte.close();
}
const autre = await (await nav.newContext({ viewport: { width: 1500, height: 900 } })).newPage();
await autre.addInitScript(() => localStorage.setItem('unipos-plan.a-l-essai', 'rien'));
await autre.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
await autre.keyboard.press('Control+6');
await autre.getByRole('button', { name: 'Aide', exact: true }).waitFor();
voir('chez les autres : bouton montré', (await autre.getByRole('button', { name: 'Vidéos', exact: true }).count()) === 1);
await nav.close();
await serveur.close();
console.log(rates ? `${rates} raté(s)` : 'Tout est bon.');
process.exit(rates ? 1 : 0);
