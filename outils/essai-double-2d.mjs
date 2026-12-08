// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Essai du plan (Playwright) : un toucher pose les deux va-et-vient d'un double 2D, serrés côte à côte (deux symboles indépendants).
//
//   node outils/essai-double-2d.mjs

import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium, webkit } from 'playwright';

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const essais = path.resolve(racine, '..', 'essais');
const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1439, strictPort: false } });
await serveur.listen();
const navigateur = await (await import('./navigateur-essai.mjs')).lancerNavigateur(); // MOTEUR=webkit : moteur de Safari
const page = await navigateur.newPage({ viewport: { width: 1500, height: 900 } });
await page.addInitScript(() => {
  delete window.showOpenFilePicker;
  delete window.showSaveFilePicker;
});
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(e.message));
let echecs = 0;
const verifier = (d, ok, detail = '') => {
  console.log(`  ${ok ? 'OK    ' : 'ÉCHEC '} ${d}${!ok && detail ? ` (${detail})` : ''}`);
  if (!ok) echecs++;
};
async function clic(p, survolSeul = false) {
  const q = await page.evaluate((p) => {
    const svg = document.querySelector('[data-testid="canevas-plan"] svg');
    const m = /translate\(([-\d.e]+)[ ,]([-\d.e]+)\) scale\(([-\d.e]+)\)/.exec(svg.querySelector(':scope > g').getAttribute('transform'));
    const r = svg.getBoundingClientRect();
    return { x: r.left + Number(m[1]) + p.x * Number(m[3]), y: r.top + Number(m[2]) + p.y * Number(m[3]) };
  }, p);
  if (survolSeul) await page.mouse.move(q.x, q.y, { steps: 3 });
  else await page.mouse.click(q.x, q.y);
}
async function lire() {
  const [t] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+Shift+S')]);
  const f = path.join(essais, 'Essai double 2D - resultat.unipos');
  await t.saveAs(f);
  return JSON.parse(await readFile(f, 'utf8'));
}
try {
  await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Document', exact: true }).click();
  const [choix] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Ouvrir', exact: true }).click()]);
  await choix.setFiles(path.join(essais, 'Essai double 2D.unipos'));
  await page.getByRole('button', { name: 'Plan de position', exact: true }).click();
  await page.waitForTimeout(500);
  await page.locator('.palette-plan button[aria-label^="Circuit B"]').click();
  const liste = page.locator('.palette-plan li button:not([disabled]) .palette-symbole-plan');
  verifier('circuit B : 4 va-et-vient à placer', (await liste.count()) === 4, String(await liste.count()));
  await liste.first().click();
  await clic({ x: 5800, y: 3850 }, true);
  const apercu = await page.locator('[data-testid="canevas-plan"] g[opacity="0.6"] > g').count();
  verifier('avant de poser : les deux symboles suivent le curseur', apercu === 2, String(apercu));
  await clic({ x: 5800, y: 3850 }); // près du mur du bas du couloir
  let doc = await lire();
  let s = doc.plan.pages[0].symboles;
  const ids = ['f13e6d3c', '57343eac'];
  const deux = s.filter((x) => ids.some((i) => x.noeudId.startsWith(i)));
  verifier('un toucher : les deux va-et-vient B1 et B2 sont posés', deux.length === 2, String(s.length));
  verifier('deux symboles indépendants (plus de blocs)', deux.length === 2 && !deux[0].bloc && !deux[1].bloc);
  const ecart = deux.length === 2 ? Math.hypot(deux[0].position.x - deux[1].position.x, deux[0].position.y - deux[1].position.y) : 0;
  verifier(
    'côte à côte le long du mur (même distance du mur)',
    deux.length === 2 && Math.abs(deux[0].position.y - deux[1].position.y) < 1,
    deux.map((x) => JSON.stringify(x.position)).join(' '),
  );
  verifier('bien serrés (moins de 40 cm à cette échelle)', ecart > 0 && ecart < 400, `${Math.round(ecart)} mm`);
  // Au 2e endroit, le symbole proposé ensuite est le 2e va-et-vient de B1 : son jumeau suit aussi.
  await clic({ x: 8200, y: 3850 });
  doc = await lire();
  s = doc.plan.pages[0].symboles;
  const autres = s.filter((x) => ['c4c6535a', '41e4af50'].some((i) => x.noeudId.startsWith(i)));
  verifier('2e endroit : les deux autres va-et-vient posés ensemble', autres.length === 2, String(s.length));
  verifier('aucune erreur dans la page', !erreurs.length, erreurs.join(' | '));
} finally {
  await navigateur.close();
  await serveur.close();
}
console.log(echecs ? `\n${echecs} échec(s).` : '\nTout est bon.');
process.exit(echecs ? 1 : 0);
