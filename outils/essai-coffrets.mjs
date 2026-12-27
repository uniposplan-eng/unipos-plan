// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Essai clic par clic des coffrets (PLAN_coffrets.md) dans la vraie interface, résultat en texte :
// nouveau coffret, onglets, renvoi et « Alimenté par » cliquables, circuit placé dans le coffret,
// coffret ajouté depuis un fichier Trikker (« X 2.trik » du dossier privé, s'il est présent),
// pages du PDF et vérification RGIE.
//
//   npm run essai:coffrets

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium, webkit } from 'playwright';

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Dossier privé (jamais publié) : le premier fichier « … 2.trik » trouvé, sans nom écrit ici.
const prive = path.resolve(racine, '..', 'exemples');
const nom2 = fs.existsSync(prive) ? fs.readdirSync(prive).find((f) => / 2\.trik$/.test(f)) : undefined;
const fichier2 = nom2 ? path.join(prive, nom2) : '';
const onglet2 = `TD3 – ${(nom2 ?? '').replace(/\.trik$/, '')}`;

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
page.on('console', (m) => m.type() === 'error' && erreurs.push(m.text()));

let etape = 0;
let echecs = 0;
function verifier(description, ok, detail = '') {
  etape++;
  console.log(`  ${ok ? 'OK    ' : 'ÉCHEC '} ${etape}. ${description}${!ok && detail ? ` (${detail})` : ''}`);
  if (!ok) echecs++;
  return ok;
}

const onglets = () => page.locator('nav.coffrets button:not(.languette-multifilaire)').allTextContents();
const actif = () => page.locator('nav.coffrets button.active').textContent();
const textes = () => page.$$eval('.canevas text.etiquette', (t) => t.map((e) => e.textContent));
const etat = () =>
  page.evaluate(async () => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const { listeCoffrets } = await import('/src/modele/coffrets.ts');
    const e = lireEtat();
    return { coffret: e.coffret, coffrets: listeCoffrets(e.document.schema) };
  });

try {
  await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  await page.waitForSelector('nav.coffrets');
  verifier(
    'un seul onglet au départ : « Coffret principal »',
    JSON.stringify(await onglets()) === '["Coffret principal"," TD"]',
    JSON.stringify(await onglets()),
  );

  // 1. Nouveau coffret « garage », alimenté par un nouveau disjoncteur 40 A dans le coffret principal.
  await page.locator('nav.coffrets .pages-plan-ajouter').click();
  await page.getByRole('dialog', { name: 'Nouveau tableau divisionnaire' }).locator('input:not([type])').first().fill('garage');
  await page.getByRole('dialog', { name: 'Nouveau tableau divisionnaire' }).getByText('Dans son propre onglet', { exact: false }).click();
  await page
    .getByRole('dialog', { name: 'Nouveau tableau divisionnaire' })
    .getByText('Un nouveau disjoncteur 40 A et un câble XVB 3G6 dans : Coffret principal')
    .click();
  await page.getByRole('button', { name: 'Créer le coffret' }).click();
  verifier('l’onglet « TD2 – garage » apparaît et s’affiche', (await actif()) === 'TD2 – garage', await actif());
  const t2 = await textes();
  verifier(
    'le coffret 2 commence par « Alimenté par le circuit … – Coffret principal »',
    t2.some((t) => /^Alimenté par le circuit \S+ – Coffret principal$/.test(t)),
    t2.join(' | '),
  );
  verifier(
    'les caractéristiques du disjoncteur 40 A et du câble XVB 3G6 sont écrites',
    t2.some((t) => t.includes('C40A')) && t2.some((t) => t.includes('3G6')),
  );

  // 2. Un circuit placé dans le coffret 2 reçoit une lettre « TD2/A ».
  const { coffret } = await etat();
  await page
    .getByPlaceholder('Rechercher un élément')
    .isVisible()
    .then(async (v) => {
      if (!v) await page.locator('.palette-rail').getByRole('button', { name: 'Rechercher un élément' }).click();
    });
  await page.getByPlaceholder('Rechercher un élément').fill("Circuit d'éclairage (16 A)");
  await page.locator('.palette-elements button').first().click();
  const point = page.locator(`circle.emplacement[data-parent="${coffret}"][data-action="enfant"]`).last();
  verifier('un point orange est proposé dans le coffret 2', (await point.count()) === 1);
  await point.dispatchEvent('click');
  await page.keyboard.press('Escape');
  verifier(
    'le circuit placé porte la lettre « TD2/A »',
    (await textes()).includes('TD2/A'),
    (await textes()).filter((t) => t.length < 5).join(' '),
  );

  // 3. Retour au coffret principal par la ligne « Alimenté par », puis renvoi « → Coffret 2 ».
  await page.locator('.canevas text.lien-coffret').first().dispatchEvent('click');
  verifier('un clic sur « Alimenté par » affiche le coffret principal', (await actif()) === 'Coffret principal', await actif());
  const t1 = await textes();
  verifier('le coffret principal montre le renvoi « → TD2 – garage »', t1.includes('→ TD2 – garage (voir son onglet)'));
  verifier('le circuit TD2/A n’est pas dessiné dans le coffret principal', !t1.includes('TD2/A'));
  await page.locator('.canevas text.lien-coffret').first().dispatchEvent('click');
  verifier('un clic sur le renvoi affiche le coffret 2', (await actif()) === 'TD2 – garage', await actif());

  // 4. Coffret depuis un fichier Trikker (dossier privé).
  if (fichier2) {
    await page.locator('nav.coffrets .pages-plan-ajouter').click();
    await page.getByRole('dialog', { name: 'Nouveau tableau divisionnaire' }).getByText('Dans son propre onglet', { exact: false }).click();
    await page
      .getByRole('dialog', { name: 'Nouveau tableau divisionnaire' })
      .getByText('Un nouveau disjoncteur 40 A et un câble XVB 3G6 dans : Coffret principal')
      .click();
    const [choix] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Depuis un fichier…' }).click()]);
    await choix.setFiles(fichier2);
    await page.waitForFunction(() => document.querySelectorAll('nav.coffrets button:not(.languette-multifilaire)').length === 4);
    verifier(`« ${nom2} » devient l’onglet « ${onglet2} »`, (await actif()) === onglet2, await actif());
    const n = await page.locator('g.symbole-schema').count();
    verifier(`le coffret 3 est dessiné (${n} symboles)`, n > 20);
    // Plan de position : chaque page ajoutée dit à quel coffret elle appartient.
    await page.getByRole('button', { name: 'Plan de position', exact: true }).click();
    const pagesPlan = await page.locator('nav.pages-plan:not(.coffrets) button').allTextContents();
    verifier(
      `les pages du plan du fichier privé sont marquées « ${onglet2} »`,
      pagesPlan.some((t) => t.includes(`· ${onglet2}`)),
      pagesPlan.join(' | '),
    );
    await page.getByRole('button', { name: 'Schéma unifilaire', exact: true }).click();
  } else console.log('  (dossier privé « … 2.trik » absent : essai du fichier passé)');

  // 5. PDF : les pages de chaque coffret ; vérification RGIE sur tout le dossier.
  const bilan = await page.evaluate(async () => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const { construirePages, OPTIONS_PAR_DEFAUT } = await import('/src/impression/pages.ts');
    const { verifier } = await import('/src/verification/regles.ts');
    const d = lireEtat().document;
    const pages = construirePages(d, OPTIONS_PAR_DEFAUT).filter((p) => p.genre === 'schema').length;
    return { pages, remarques: verifier(d.schema).map((r) => r.circuit ?? '') };
  });
  verifier(`le PDF compte une page de schéma par coffret au moins (${bilan.pages})`, bilan.pages >= (fichier2 ? 3 : 2));
  verifier('la vérification RGIE tourne sur tout le dossier', Array.isArray(bilan.remarques));
  verifier('aucune erreur dans la page', erreurs.length === 0, erreurs.slice(0, 3).join(' | '));
} finally {
  await navigateur.close();
  await serveur.close();
}
console.log(echecs ? `${echecs} échec(s) sur ${etape} vérifications.` : `Tout est bon (${etape} vérifications).`);
process.exit(echecs ? 1 : 0);
