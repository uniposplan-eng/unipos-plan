// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Mes symboles dans la bibliothèque (demande du 11/11/2026), dans le vrai programme, avec les
// boutons : anciens favoris rangés tout seuls, onglet Favoris disparu ; un symbole du schéma
// rangé dans un nouveau dossier ; « Modifier » un symbole prévu (le mien prend sa place, l'original
// est caché puis remis par la Configuration) ; renommer et retirer le mien ; en néerlandais, mes
// noms restent, les dossiers prévus sont traduits ; rien ne casse après un redémarrage.
//   npm run essai:mes-symboles
import { createServer } from 'vite';
import { chromium, webkit } from 'playwright';
import { racine } from './commun.mjs';

const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1457, strictPort: false } });
await serveur.listen();
const nav = await (await import('./navigateur-essai.mjs')).lancerNavigateur(); // MOTEUR=webkit : moteur de Safari
const page = await nav.newPage({ viewport: { width: 1500, height: 950 } });
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
page.on('console', (m) => m.type() === 'error' && erreurs.push(m.text().slice(0, 200)));
page.on('dialog', (d) => d.accept().catch(() => {}));
let fautes = 0;
const controle = (ok, quoi) => {
  console.log(`${ok ? 'OK    ' : 'ÉCHEC '} ${quoi}`);
  if (!ok) fautes++;
};
const pause = (ms = 300) => page.waitForTimeout(ms);

// Un ancien favori (relais), comme laissé par la version d'avant.
await page.addInitScript(() => {
  if (sessionStorage.getItem('deja')) return;
  sessionStorage.setItem('deja', '1');
  localStorage.clear();
  localStorage.setItem('unipos-plan.langue', 'fr');
  localStorage.setItem('unipos-plan.favoris', JSON.stringify([{ id: 'favori-x', nom: 'Mon ancien favori', modele: { type: 'relais' } }]));
});
await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
const etat = (f, ...a) => page.evaluate(async ([f, a]) => (await import('/src/editeur/etat.ts'))[f](...a), [f, a]);
const perso = () => page.evaluate(async () => (await import('/src/editeur/bibliotheque-perso.ts')).lireMaBibliotheque());
await page.evaluate(async () => {
  const { lireTexte } = await import('/src/modele/fichier.ts');
  const { ouvrirDocument } = await import('/src/editeur/etat.ts');
  ouvrirDocument(lireTexte(await (await fetch('/src/guides/exemples/maison-dupont-2.unipos')).text()).document, null);
});
await etat('changerOnglet', 'schema');
await pause();

/** Ouvre une catégorie de la bibliothèque et rend les noms de ses dossiers et symboles. */
const categorie = async (nom) => {
  const rail = page.locator(`.palette-rail button[aria-label="${nom}"]`);
  // Ouverte seulement si elle ne l'est pas déjà (un 2e clic la refermerait).
  if ((await rail.getAttribute('aria-pressed')) !== 'true') await rail.click();
  await pause();
  const r = await page.evaluate(() =>
    [...document.querySelectorAll('.palette-symboles .palette-groupe')].map((u) => ({
      dossier: u.getAttribute('aria-label'),
      symboles: [...u.querySelectorAll('.palette-dessin')].map(
        (b) => (b.getAttribute('aria-label') ?? '') + (b.classList.contains('palette-perso') ? ' [mien]' : ''),
      ),
    })),
  );
  await page.locator(`.palette-rail button[aria-label="${nom}"]`).click();
  await pause(150);
  return r;
};
const RELAIS = 'Relais, télérupteurs et détecteurs';

// 1. Anciens favoris rangés, plus d'onglet Favoris.
controle(
  (await page.locator('.palette-rail button[aria-label="Favoris"]').count()) === 0,
  'plus d’onglet « Favoris » dans la colonne de gauche',
);
let r = await categorie(RELAIS);
const mesSymboles = r.find((g) => g.dossier === 'Mes symboles');
controle(!!mesSymboles?.symboles.includes('Mon ancien favori [mien]'), `ancien favori rangé dans ${RELAIS} › Mes symboles`);

// 2. Un symbole du schéma rangé dans un nouveau dossier, par le bouton « Ranger ».
const cible = await page.evaluate(async () => {
  const { lireEtat } = await import('/src/editeur/etat.ts');
  const tous = [];
  const voir = (n) => (tous.push(n), n.enfants.forEach(voir));
  voir(lireEtat().document.schema);
  const x = tous.find((n) => n.type === 'prise');
  return x.id;
});
await etat('selectionner', { id: cible, branche: false });
await pause();
await page.getByRole('button', { name: 'Ranger', exact: false }).first().click();
await pause();
const fenetre = page.locator('.fenetre-mon-symbole');
controle(await fenetre.isVisible(), 'fenêtre « Ajouter à la bibliothèque » ouverte');
await fenetre.locator('input').first().fill('Prise de la cuisine (essai)');
const selects = fenetre.locator('select');
await selects.nth(0).selectOption('prises');
await pause(150);
await selects.nth(1).selectOption('');
await pause(150);
await fenetre.locator('input[placeholder]').fill('Mes prises');
await fenetre.getByRole('button', { name: 'Ajouter', exact: true }).click();
await pause();
controle(!(await fenetre.isVisible()), 'fenêtre refermée après « Ajouter »');
r = await categorie('Prises');
const mesPrises = r.find((g) => g.dossier === 'Mes prises');
controle(!!mesPrises?.symboles.includes('Prise de la cuisine (essai) [mien]'), 'rangé dans Prises › nouveau dossier « Mes prises »');

// 3. « Modifier » un symbole prévu : clic droit, poser, puis l'ajouter à sa place.
await page.locator(`.palette-rail button[aria-label="${RELAIS}"]`).click();
await pause();
const premierPrevu = page.locator('.palette-symboles .palette-dessin:not(.palette-perso):not(.palette-dossier)').first();
const nomPrevu = await premierPrevu.getAttribute('aria-label');
const dossierPrevu = await premierPrevu.evaluate((b) => b.closest('.palette-groupe').getAttribute('aria-label'));
await premierPrevu.click({ button: 'right' });
await pause();
controle(await fenetre.isVisible(), `clic droit sur « ${nomPrevu} » : fenêtre du symbole prévu`);
await fenetre.getByRole('button', { name: 'Modifier', exact: true }).click();
await pause();
const outil = await page.evaluate(async () => (await import('/src/editeur/etat.ts')).lireEtat().outil?.nom);
controle(!!outil, `« Modifier » : le symbole est prêt à poser (${outil})`);
// Le poser : premier point orange.
await page
  .locator('.emplacement')
  .first()
  .click()
  .catch(() => {});
await pause();
const pose = await page.evaluate(async () => {
  const { lireEtat } = await import('/src/editeur/etat.ts');
  return lireEtat().selection?.id ?? null;
});
if (!pose) {
  // Sans point orange cliquable dans cette vue : on choisit un élément du même type déjà posé.
  const id = await page.evaluate(
    async (type) => {
      const { lireEtat } = await import('/src/editeur/etat.ts');
      const tous = [];
      const voir = (n) => (tous.push(n), n.enfants.forEach(voir));
      voir(lireEtat().document.schema);
      return tous.find((n) => n.type === type)?.id ?? tous.find((n) => n.type !== 'origine')?.id;
    },
    (await page.evaluate(async () => (await import('/src/editeur/etat.ts')).lireEtat().outil?.modele.type)) ?? 'relais',
  );
  await etat('selectionner', { id, branche: false });
}
await pause();
await page.getByRole('button', { name: 'Ranger', exact: false }).first().click();
await pause();
const caseRemplacer = fenetre.getByText(`À la place de « ${nomPrevu} »`);
controle(await caseRemplacer.isVisible(), 'la fenêtre propose « À la place de » le symbole modifié');
await fenetre.locator('input[type="checkbox"]').last().check();
await fenetre.getByRole('button', { name: 'Ajouter', exact: true }).click();
await pause();
r = await categorie(RELAIS);
const dossier = r.find((g) => g.dossier === dossierPrevu);
controle(
  !!dossier && !dossier.symboles.includes(nomPrevu) && dossier.symboles.some((s) => s.endsWith('[mien]')),
  `dans « ${dossierPrevu} », le mien a pris la place de l’original`,
);

// 4. Configuration › Bibliothèque : l'original est listé, « Faire revenir » le remet.
await etat('afficherConfiguration', true);
await pause();
await page.locator('.config-onglets button', { hasText: 'Bibliothèque' }).click();
await pause();
controle(
  await page.locator('.config-sauvegardes li', { hasText: nomPrevu }).isVisible(),
  'Configuration : l’original est dans « Symboles prévus supprimés »',
);
await page.locator('.config-sauvegardes li', { hasText: nomPrevu }).getByRole('button').click();
await pause();
await etat('afficherConfiguration', false);
r = await categorie(RELAIS);
controle(!!r.find((g) => g.dossier === dossierPrevu)?.symboles.includes(nomPrevu), '« Faire revenir » : l’original est de retour');

// 5. Renommer puis retirer mon symbole (clic droit dessus).
await page.locator('.palette-rail button[aria-label="Prises"]').click();
await pause();
await page.locator('.palette-dessin.palette-perso[aria-label="Prise de la cuisine (essai)"]').click({ button: 'right' });
await pause();
await fenetre.locator('input').first().fill('Prise renommée');
await fenetre.getByRole('button', { name: 'Enregistrer', exact: true }).click();
await pause();
controle(
  (await perso()).symboles.some((s) => s.nom === 'Prise renommée'),
  'mon symbole renommé',
);
await page.locator('.palette-dessin.palette-perso[aria-label="Prise renommée"]').click({ button: 'right' });
await pause();
await fenetre.getByRole('button', { name: 'Retirer', exact: true }).click();
await pause();
controle(!(await perso()).symboles.some((s) => s.nom === 'Prise renommée'), 'mon symbole retiré');
r = await categorie('Prises');
controle(!r.some((g) => g.dossier === 'Mes prises'), 'le dossier « Mes prises », vide, a disparu');

// 5 bis. Un circuit entier (2e clic : disjoncteur et tout ce qui suit) : proposé d'office dans
// « Circuits tout faits » ; il y apparaît. Puis un circuit prévu supprimé disparaît du dossier ouvert.
const disjoncteur = await page.evaluate(async () => {
  const { lireEtat } = await import('/src/editeur/etat.ts');
  const tous = [];
  const voir = (n) => (tous.push(n), n.enfants.forEach(voir));
  voir(lireEtat().document.schema);
  return tous.find((n) => n.type === 'disjoncteur' && n.enfants.some((c) => c.enfants.length))?.id;
});
await etat('selectionner', { id: disjoncteur, branche: true });
await pause();
await page.getByRole('button', { name: 'Ranger', exact: false }).first().click();
await pause();
const choix = await fenetre.locator('select').evaluateAll((s) => s.map((x) => x.value));
controle(choix[1] === 'Circuits tout faits', `circuit entier : dossier proposé « Circuits tout faits » (${choix.join(' › ')})`);
await fenetre.locator('input').first().fill('Mon circuit (essai)');
await fenetre.getByRole('button', { name: 'Ajouter', exact: true }).click();
await pause();
const ouvrirDossier = async () => {
  const rail = page.locator(
    `.palette-rail button[aria-label="${await page.evaluate(async (id) => {
      const { CATEGORIES } = await import('/src/editeur/bibliotheque.ts');
      return CATEGORIES.find((c) => c.id === id).nom;
    }, choix[0])}"]`,
  );
  if ((await rail.getAttribute('aria-pressed')) !== 'true') await rail.click();
  await pause();
  const d = page.locator('.palette-dossier[aria-label="Dossier : Circuits tout faits"]');
  if ((await d.getAttribute('aria-expanded')) !== 'true') await d.click();
  await pause();
  return page.locator('.palette-variantes');
};
let colonne = await ouvrirDossier();
controle(
  (await colonne.locator('.palette-dessin.palette-perso[aria-label="Mon circuit (essai)"]').count()) === 1,
  'mon circuit est dans le dossier « Circuits tout faits »',
);
const prevuCircuit = colonne.locator('.palette-dessin:not(.palette-perso)').first();
const nomCircuit = await prevuCircuit.getAttribute('aria-label');
await prevuCircuit.click({ button: 'right' });
await pause();
await fenetre.getByRole('button', { name: 'Supprimer', exact: true }).click();
await pause();
controle(
  (await colonne.locator(`.palette-dessin[aria-label="${nomCircuit}"]`).count()) === 0,
  `circuit prévu « ${nomCircuit} » supprimé : il sort tout de suite du dossier ouvert`,
);
controle((await perso()).caches.length === 1, 'il est seulement mis de côté (Configuration › Bibliothèque le fait revenir)');
await page.keyboard.press('Escape');
await pause(150);

// 6. En néerlandais : mes noms restent, « Mes symboles » est traduit.
await page.evaluate(async () => (await import('/src/editeur/etat.ts')).choisirLangueDossier('nl'));
await pause(500);
r = await categorie(await page.evaluate(async (fr) => (await import('/src/langues/index.ts')).t(fr), RELAIS));
controle(
  !!r.find((g) => g.dossier === 'Mijn symbolen')?.symboles.includes('Mon ancien favori [mien]'),
  'en néerlandais : « Mijn symbolen », mon nom gardé',
);

// 7. Redémarrage : tout est relu.
// Même contenu, dans le même ordre (symboles, puis cachés).
const lu = async () => ((b) => JSON.stringify({ symboles: b.symboles, caches: b.caches }))(await perso());
const avant = await lu();
await page.reload({ waitUntil: 'networkidle' });
const apres = await lu();
if (apres !== avant) console.log(`avant : ${avant.slice(0, 1500)}\naprès : ${apres.slice(0, 1500)}`);
controle(apres === avant, 'après redémarrage : mes symboles et les cachés relus à l’identique');
controle(erreurs.length === 0, `aucune erreur dans la page${erreurs.length ? ` : ${[...new Set(erreurs)].join(' | ')}` : ''}`);
await nav.close();
await serveur.close();
console.log(fautes ? `${fautes} problèmes.` : 'Tout est bon.');
process.exit(fautes ? 1 : 0);
