// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Plan scanné comme fond de plan, sur l'appareil Android branché (1/1/2027 ; ils s'ouvraient blancs avant la 1.0.139) :
// une page au format fax fabriquée ici, et chaque PDF donné, doivent montrer leur image dans la fenêtre d'import,
// refermée ensuite sans rien poser. Stockage et sauvegardes remis comme avant.
//   node outils/essai-appareil-scanne.mjs [autres.pdf…]
import fs from 'node:fs';
import path from 'node:path';
import {
  effacerSauvegardesEssai,
  lireStockage,
  listerSauvegardes,
  programmeEnCours,
  relierAppareil,
  remettreStockage,
} from './appareil.mjs';
import { partFoncee, pdfFax } from './pdf-fax.mjs';

if (programmeEnCours()) {
  console.log('UniPos Plan est ouvert sur l’appareil : enregistrez votre travail et fermez-le.');
  process.exit(1);
}
const { nav, page, adb } = await relierAppareil({ langue: null });
let echecs = 0;
const verifier = (nom, ok, detail = '') => {
  console.log(`  ${ok ? 'OK    ' : 'ÉCHEC '} ${nom}${detail ? ` (${detail})` : ''}`);
  if (!ok) echecs++;
};
if (await page.locator('.fenetre-reprise').count()) {
  console.log('Une fenêtre attend une réponse sur l’appareil (« Reprendre le travail ») : y répondre d’abord.');
  process.exit(1);
}
const avant = await listerSauvegardes(page);
const stockage = await lireStockage(page);
try {
  await page.locator('nav.onglets-principaux button', { hasText: /^(Plan de position|Situatieschema|Lageplan)$/ }).click({ timeout: 8000 });
  const rail = page.locator('nav.proprietes-rail button').first();
  if (await rail.count()) await rail.click({ timeout: 8000 });
  const champ = page.locator('input[type=file][accept*="dxf"]');
  await champ.waitFor({ state: 'attached', timeout: 15_000 });
  const fichiers = [
    { name: 'fax.pdf', buffer: Buffer.from(pdfFax()) },
    ...process.argv.slice(2).map((f) => ({ name: path.basename(f), buffer: fs.readFileSync(f) })),
  ];
  for (const [i, f] of fichiers.entries()) {
    const debut = Date.now();
    await champ.setInputFiles({ ...f, mimeType: 'application/pdf' });
    const premiere = page.locator('.import-page').first();
    const image = page.locator('.import-zone image');
    await premiere.or(image).first().waitFor({ timeout: 60_000 });
    // Un PDF d’une seule page passe tout seul au recadrage.
    if (await premiere.count()) await Promise.race([premiere.click().catch(() => {}), image.waitFor({ timeout: 60_000 })]);
    await image.waitFor({ timeout: 60_000 });
    const fonce = await image.evaluate(partFoncee);
    const message = await page.locator('.fenetre-import [role=alert]').count();
    const detail = `${(fonce * 100).toFixed(1)} % de points foncés, ${((Date.now() - debut) / 1000).toFixed(1)} s`;
    verifier(i ? `PDF donné n° ${i}` : 'page au format fax', !message && (i ? fonce > 0.001 : Math.abs(fonce - 0.5) < 0.02), detail);
    await page
      .locator('.fenetre-import')
      .getByRole('button', { name: /^(Fermer|Sluiten|Schließen)$/ })
      .first()
      .click({ timeout: 8000 });
    await page.locator('.fenetre-import').waitFor({ state: 'detached', timeout: 10_000 });
  }
} catch (e) {
  verifier('essai arrivé au bout', false, e.message.replace(/\x1b\[\d+m/g, '').slice(0, 1200));
} finally {
  await effacerSauvegardesEssai(page, avant);
  await remettreStockage(page, stockage);
  adb('shell', 'input keyevent KEYCODE_HOME');
  await nav.close();
}
console.log(echecs ? `${echecs} problème(s)` : 'Tout est bon.');
process.exit(echecs ? 1 : 0);
