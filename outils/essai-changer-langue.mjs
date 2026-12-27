// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Changer de langue en plein travail (essai du 9/11/2026) : un dossier ouvert, un texte tapé et
// pas enregistré, un symbole choisi, la 2e page du plan affichée ; la langue est changée par la
// fenêtre Configuration (FR → NL → DE → FR). Après chaque changement : rien de perdu (dossier,
// texte tapé, « pas enregistré », retour en arrière possible), même onglet, aucune erreur ; les
// textes de l'écran sont bien dans la nouvelle langue.
//   node outils/essai-changer-langue.mjs
import { createServer } from 'vite';
import { chromium, webkit } from 'playwright';
import { racine } from './commun.mjs';

const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1454, strictPort: false } });
await serveur.listen();
const nav = await (await import('./navigateur-essai.mjs')).lancerNavigateur(); // MOTEUR=webkit : moteur de Safari
const page = await nav.newPage({ viewport: { width: 1400, height: 900 } });
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
page.on('console', (m) => m.type() === 'error' && erreurs.push(m.text().slice(0, 200)));
// « Quitter sans enregistrer ? » au rechargement : oui (voulu à la fin de l'essai).
page.on('dialog', (d) => (d.type() === 'beforeunload' ? d.accept() : d.dismiss()).catch(() => {}));
await page.addInitScript(() => {
  if (!sessionStorage.getItem('deja')) localStorage.setItem('unipos-plan.langue', 'fr');
  sessionStorage.setItem('deja', '1');
});
await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
const etat = (f, ...a) => page.evaluate(async ([f, a]) => (await import('/src/editeur/etat.ts'))[f](...a), [f, a]);
await page.evaluate(async () => {
  const { lireTexte } = await import('/src/modele/fichier.ts');
  const { ouvrirDocument } = await import('/src/editeur/etat.ts');
  ouvrirDocument(lireTexte(await (await fetch('/src/guides/exemples/maison-dupont-2.unipos')).text()).document, null);
});
await page.waitForTimeout(300);
let fautes = 0;
const controle = (ok, quoi) => {
  console.log(`${ok ? 'OK    ' : 'ÉCHEC '} ${quoi}`);
  if (!ok) fautes++;
};

// Travail en cours : un texte tapé dans l'onglet Document (nom du client).
await etat('changerOnglet', 'document');
await page.waitForTimeout(300);
const rang = await page.locator('input').evaluateAll((l) => l.findIndex((i) => i.value.startsWith('Famille Dupont')));
const champ = page.locator('input').nth(rang);
await champ.click();
await champ.fill('Client essai langue');
await champ.press('Tab');
await page.waitForTimeout(200);
const lire = () =>
  page.evaluate(async () => {
    const e = (await import('/src/editeur/etat.ts')).lireEtat();
    const { lireEtatPlan } = await import('/src/plan/etat-plan.ts');
    return {
      texte: JSON.stringify(e.document).includes('Client essai langue'),
      pasEnregistre: (await import('/src/editeur/etat.ts')).travailNonEnregistre(),
      onglet: e.onglet,
      pagePlan: lireEtatPlan().page ?? 0,
      lang: document.documentElement.lang,
      // Mêmes éléments avec les mêmes réglages : seuls les noms posés par la bibliothèque (circuits
      // tout faits, modules) suivent la langue (correction du 10/11/2026) ; au retour en français,
      // le schéma redevient identique lettre pour lettre.
      noeuds: JSON.stringify(e.document.schema, (k, v) =>
        ['nomCircuit', 'nom', 'commande', 'texte', 'sorties', 'inscription'].includes(k) ? undefined : v,
      ),
      exact: JSON.stringify(e.document.schema),
    };
  });
// 2e page du plan, puis retour à l'onglet Document.
await etat('changerOnglet', 'plan');
await page.waitForTimeout(300);
await page.locator('.pages-plan button').nth(1).click();
await page.waitForTimeout(200);
await etat('changerOnglet', 'document');
const avant = await lire();
controle(avant.texte && avant.pasEnregistre, 'texte tapé, dossier marqué « pas enregistré »');

const MOTS = { fr: 'Client', nl: 'Klant', de: 'Kunde' };
for (const [l, nomBouton] of [
  ['nl', 'Nederlands'],
  ['de', 'Deutsch'],
  ['fr', 'Français'],
]) {
  await etat('afficherConfiguration', true);
  await page.waitForTimeout(250);
  await page
    .locator('.config-onglets button')
    .filter({ hasText: /Langue|Taal|Sprache/ })
    .first()
    .click();
  await page.waitForTimeout(150);
  await page.getByRole('button', { name: nomBouton, exact: true }).click();
  await page.waitForTimeout(600);
  const fenetreOuverte = await page.locator('.config-onglets').isVisible();
  await etat('afficherConfiguration', false);
  await page.waitForTimeout(200);
  const x = await lire();
  controle(x.lang === l, `${l} : langue de la page`);
  controle(x.texte && x.pasEnregistre, `${l} : texte tapé gardé, toujours « pas enregistré »`);
  controle(x.onglet === 'document', `${l} : même onglet`);
  controle(x.pagePlan === avant.pagePlan, `${l} : même page du plan (${x.pagePlan})`);
  controle(x.noeuds === avant.noeuds, `${l} : mêmes éléments, mêmes réglages`);
  if (l === 'fr') controle(x.exact === avant.exact, 'fr : schéma redevenu identique lettre pour lettre');
  controle(fenetreOuverte, `${l} : la fenêtre Configuration reste ouverte après le choix`);
  const ecran = await page.locator('main, .editeur').first().innerText();
  controle(ecran.includes(MOTS[l]), `${l} : l’écran est dans la langue (« ${MOTS[l]} »)`);
  controle((await page.evaluate(() => localStorage.getItem('unipos-plan.langue'))) === l, `${l} : langue retenue`);
}
// Retour en arrière après tous ces changements : le texte tapé disparaît.
// Plus de curseur dans une case, sans toucher à un onglet (un clic dans la barre tombait sur l'un d'eux).
await page.evaluate(() => document.activeElement?.blur());
await page.keyboard.press('Control+z');
await page.waitForTimeout(300);
const apres = await lire();
controle(!apres.texte, 'Ctrl+Z après les changements de langue : le texte tapé est retiré');
// La langue choisie reste après un redémarrage (rechargement).
await page.evaluate(() => localStorage.setItem('unipos-plan.langue', 'de'));
await page.reload({ waitUntil: 'networkidle' });
controle((await page.evaluate(() => document.documentElement.lang)) === 'de', 'langue gardée au redémarrage');
controle(erreurs.length === 0, `aucune erreur dans la page${erreurs.length ? ` : ${[...new Set(erreurs)].join(' | ')}` : ''}`);
await nav.close();
await serveur.close();
console.log(fautes ? `${fautes} problèmes.` : 'Tout est bon.');
process.exit(fautes ? 1 : 0);
