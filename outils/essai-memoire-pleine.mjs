// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Mémoire pleine sur le PC (17/11/2026), dans le navigateur : en plein travail pas enregistré,
// plus rien ne peut s'écrire dans la mémoire du programme (localStorage plein). Vérifié : la
// sauvegarde automatique ratée, la sauvegarde manuelle ratée et les réglages pas gardés sont
// signalés par un message ; changer de langue, d'options d'impression, de feuilles du plan, des
// cases d'étiquettes ne plante pas ; le travail reste à l'écran et continue ; une fois la place
// libérée, la sauvegarde suivante s'écrit. (Même essai sur un émulateur Android :
// essai-emulateur-memoire-pleine.mjs.)
//
//   node outils/essai-memoire-pleine.mjs
import { createServer } from 'vite';
import { chromium, webkit } from 'playwright';
import { racine } from './commun.mjs';

const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1461, strictPort: false } });
await serveur.listen();
const nav = await (await import('./navigateur-essai.mjs')).lancerNavigateur(); // MOTEUR=webkit : moteur de Safari
const page = await (await nav.newContext({ viewport: { width: 1366, height: 728 } })).newPage();
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
page.on('dialog', (d) => d.dismiss().catch(() => {}));
let echecs = 0;
const verifier = (nom, ok) => {
  if (!ok) echecs++;
  console.log(`${ok ? 'OK    ' : 'ÉCHEC '}${nom}`);
};
const etat = (code, arg) => page.evaluate(code, arg);
const texte = () => page.evaluate(() => document.body.innerText);
const vivant = async () => (await texte()).includes('Extra');
const message = async (m) => {
  for (let i = 0; i < 20; i++) {
    if ((await texte()).includes(m)) return true;
    await page.waitForTimeout(150);
  }
  return false;
};
const fermerMessage = () => page.evaluate(() => document.querySelector('.message button')?.click());
const ajouterLigne = (n) =>
  etat(async (n) => {
    const e = await import('/src/editeur/etat.ts');
    e.modifierDocument((d) => ({
      ...d,
      infos: { ...d.infos, journal: [...d.infos.journal, { version: `essai ${n}`, date: '', description: 'mémoire pleine' }] },
    }));
  }, n);
const lignes = () =>
  etat(
    async () =>
      (await import('/src/editeur/etat.ts')).lireEtat().document.infos.journal.filter((l) => l.description === 'mémoire pleine').length,
  );

await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
await etat(async () => {
  const { lireTexte } = await import('/src/modele/fichier.ts');
  const { ouvrirDocument } = await import('/src/editeur/etat.ts');
  ouvrirDocument(lireTexte(await (await fetch('/src/guides/exemples/maison-dupont-2.unipos')).text()).document, null);
});
await page.waitForTimeout(400);
await ajouterLigne(1);

// Plus rien ne s'écrit.
await etat(() => {
  window.__setItem = Storage.prototype.setItem;
  Storage.prototype.setItem = function () {
    throw new DOMException('Mémoire pleine (essai)', 'QuotaExceededError');
  };
});

await etat(() => window.dispatchEvent(new Event('unipos-arriere-plan')));
verifier('sauvegarde automatique ratée : message', await message('La sauvegarde automatique n’a pas pu être écrite.'));
await fermerMessage();

await etat(async () => (await import('/src/editeur/etat.ts')).afficherConfiguration(true));
await page.waitForTimeout(300);
const fen = page.locator('[role="dialog"]').last();
await fen.getByRole('button', { name: 'Installateur', exact: true }).click();
await fen.getByLabel('Nom', { exact: true }).first().fill('Essai mémoire pleine');
verifier('réglages pas gardés : message', await message('Les réglages n’ont pas pu être enregistrés'));
await fermerMessage();
await fen.getByRole('button', { name: 'Sauvegardes', exact: true }).click();
await fen.getByRole('button', { name: 'Sauvegarder maintenant' }).click();
verifier('sauvegarde manuelle ratée : message', await message('La sauvegarde n’a pas pu être écrite.'));
await fermerMessage();
await fen.getByRole('button', { name: 'Langue', exact: true }).click();
await fen.getByText('Nederlands').first().click();
await page.waitForTimeout(500);
verifier(
  'langue changée en néerlandais sans plantage',
  (await texte()).includes('Eendraadschema') || (await texte()).includes('eendraadschema'),
);
await fen
  .getByText('Français')
  .first()
  .click()
  .catch(() => {});
await page.waitForTimeout(500);
await page.keyboard.press('Escape');
verifier('langue revenue en français', (await texte()).includes('Schéma unifilaire'));

await etat(async () => (await import('/src/editeur/etat.ts')).changerOnglet('imprimer'));
await page.waitForTimeout(400);
for (let i = 0; i < 2; i++) await page.getByRole('checkbox').first().click();
await page
  .getByRole('button', { name: /A3 paysage/ })
  .first()
  .click()
  .catch(() => {});
// Une case d'étiquette.
await page
  .locator('.etiquettes-bandes button, .etiquettes-bandes [role="button"]')
  .first()
  .click()
  .catch(() => {});
await page.keyboard.type('X');
await page.keyboard.press('Escape');
verifier('onglet Imprimer (options, format, étiquettes) sans plantage', await vivant());

await etat(async () => (await import('/src/editeur/etat.ts')).changerOnglet('plan'));
await page.waitForTimeout(400);
for (const c of await page.getByRole('checkbox').all()) await c.click({ timeout: 1000 }).catch(() => {});
await page
  .getByRole('button', { name: 'Côte à côte' })
  .first()
  .click()
  .catch(() => {});
await page.waitForTimeout(300);
await page
  .getByRole('button', { name: 'Côte à côte' })
  .first()
  .click()
  .catch(() => {});
verifier('onglet Plan (cases, côte à côte) sans plantage', await vivant());

await ajouterLigne(2);
verifier('le travail continue : 2 modifications à l’écran', (await lignes()) === 2);

// Place libérée : la sauvegarde suivante s'écrit.
await etat(() => {
  Storage.prototype.setItem = window.__setItem;
});
await ajouterLigne(3);
await etat(() => window.dispatchEvent(new Event('unipos-arriere-plan')));
await page.waitForTimeout(800);
const gardee = await etat(() => {
  const l = JSON.parse(localStorage.getItem('unipos-plan.sauvegardes') ?? '[]');
  return l.some((s) => s.texte.includes('essai 3'));
});
verifier('place libérée : la sauvegarde suivante s’écrit, avec tout le travail', gardee);
verifier('aucune erreur dans la page', erreurs.length === 0);
if (erreurs.length) console.log(`  ${erreurs.slice(0, 5).join(' | ')}`);
console.log(echecs ? `\n${echecs} échecs.` : '\nTout est bon.');
await nav.close();
await serveur.close();
process.exitCode = echecs ? 1 : 0;
