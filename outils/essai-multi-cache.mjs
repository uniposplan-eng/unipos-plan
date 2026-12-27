// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire à l'essai : chez les autres (« unipos-plan.a-l-essai » = « rien »), rien n'en est montré, ni l'onglet,
// ni Ctrl + 9, ni la case de l'impression ; un dossier qui en contient n'y perd rien quand il est enregistré.
//   node outils/essai-multi-cache.mjs
import { createServer } from 'vite';
import { racine } from './commun.mjs';

const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1493, strictPort: false } });
await serveur.listen();
const nav = await (await import('./navigateur-essai.mjs')).lancerNavigateur();
let rates = 0;
const voir = (quoi, bon, detail = '') => {
  if (!bon) rates++;
  console.log(`${bon ? 'bon ' : 'RATÉ'} ${quoi}${bon ? '' : ` : ${JSON.stringify(detail)}`}`);
};
for (const montre of [false, true]) {
  const page = await (await nav.newContext({ viewport: { width: 1500, height: 900 } })).newPage();
  page.setDefaultTimeout(8000);
  const nom = montre ? 'chez lui' : 'chez les autres';
  if (!montre) await page.addInitScript(() => localStorage.setItem('unipos-plan.a-l-essai', 'rien'));
  await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  // Un dossier qui contient un montage.
  await page.evaluate(async () => {
    const etat = await import('/src/editeur/etat.ts');
    const { feuillesDuMontage, MONTAGES } = await import('/src/multi/montages.ts');
    etat.modifierDocument((d) => ({
      ...d,
      multiLibre: {
        feuilles: feuillesDuMontage(
          { feuilles: [] },
          MONTAGES.find((m) => m.cle === 'direct'),
        ),
      },
    }));
  });
  const onglet = page.getByRole('button', { name: 'Schéma multifilaire', exact: true });
  voir(`${nom} : onglet ${montre ? 'montré' : 'absent'}`, (await onglet.count()) === (montre ? 1 : 0));
  await page.keyboard.press('Control+9');
  await page.waitForTimeout(200);
  voir(`${nom} : Ctrl + 9 ${montre ? 'ouvre' : 'ne fait rien'}`, (await page.locator('.canevas-multi').count()) === (montre ? 1 : 0));
  await page.getByRole('button', { name: 'Imprimer', exact: true }).first().click();
  await page.waitForTimeout(600);
  const vus = await page.getByText(/multifilaire/i).allInnerTexts();
  voir(`${nom} : impression ${montre ? 'avec' : 'sans'} multifilaire`, montre ? vus.length > 1 : vus.length === 0, vus);
  const garde = await page.evaluate(async () => {
    const { lireTexte, versTexte } = await import('/src/modele/fichier.ts');
    return lireTexte(versTexte((await import('/src/editeur/etat.ts')).lireEtat().document)).document.multiLibre?.feuilles[0].elements
      .length;
  });
  voir(`${nom} : feuilles gardées à l'enregistrement`, garde > 10, garde);
}
await nav.close();
await serveur.close();
console.log(rates ? `${rates} raté(s)` : 'Tout est bon');
process.exit(rates ? 1 : 0);
