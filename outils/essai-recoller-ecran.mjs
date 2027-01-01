// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// À l'écran, dans les trois langues, à la souris et au doigt (22/12/2026) : « Recoller aux murs » dans la fenêtre
// « Vérifier » du plan ; un article écrit à la main est proposé dans un autre dossier sans y être ajouté, reste après
// un redémarrage et se retire dans Personnalisation ; boîte de 50 mm au choix.
//   node outils/essai-recoller-ecran.mjs
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { racine } from './commun.mjs';

const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1481, strictPort: false } });
await serveur.listen();
const nav = await (await import('./navigateur-essai.mjs')).lancerNavigateur();
// La maison d'exemple est bien collée depuis le 31/12/2026 : ses symboles sont d'abord décalés de 2,5 cm.
const decale = JSON.parse(fs.readFileSync(path.join(racine, 'src/guides/exemples/maison-dupont.unipos'), 'utf8'));
for (const p of decale.plan.pages) for (const x of p.symboles) x.position.y += 25;
const dossier = JSON.stringify(decale);
let rates = 0;
const voir = (quoi, bon, detail = '') => {
  if (!bon) rates++;
  console.log(`${bon ? 'bon ' : 'RATÉ'} ${quoi}${!bon && detail ? ` : ${detail}` : ''}`);
};
const essayer = async (langue, largeur, doigt) => {
  const contexte = await nav.newContext({ viewport: { width: largeur, height: 850 }, hasTouch: doigt });
  const page = await contexte.newPage();
  page.setDefaultTimeout(8000);
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
  await page.addInitScript((l) => {
    localStorage.setItem('unipos-plan.langue', l);
    localStorage.setItem('unipos-plan.rappel-materiel-jamais', 'oui');
  }, langue);
  const demarrer = () => page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  const T = (fr) => page.evaluate(async (fr) => (await import('/src/langues/index.ts')).t(fr), fr);
  const ouvrir = (onglet) =>
    page.evaluate(
      async ([texte, onglet]) => {
        const etat = await import('/src/editeur/etat.ts');
        etat.ouvrirDocument((await import('/src/modele/fichier.ts')).lireTexte(texte).document, null);
        etat.changerOnglet(onglet);
        await new Promise((r) => setTimeout(r, 500));
      },
      [dossier, onglet],
    );
  const places = () =>
    page.evaluate(async () =>
      JSON.stringify((await import('/src/editeur/etat.ts')).lireEtat().document.plan.pages.map((p) => p.symboles.map((s) => s.position))),
    );
  const ajouts = () =>
    page.evaluate(async () => ((await import('/src/editeur/etat.ts')).lireEtat().document.metre?.ajouts ?? []).map((a) => a.designation));
  const appuyer = (cible) => (doigt ? cible.tap() : cible.click());
  const tiroir = async (cle) => {
    const t = page.locator(`[data-tiroir="${cle}"]`).first();
    await t.scrollIntoViewIfNeeded();
    if ((await t.getAttribute('open')) === null) await appuyer(t.locator('summary').first());
    await page.waitForTimeout(150);
    return t;
  };
  const nom = `${langue} ${largeur}${doigt ? ' doigt' : ''}`;

  await demarrer();
  await ouvrir('plan');
  const avant = await places();
  const verifier = page.getByRole('button', { name: await T('Vérifier'), exact: true }).first();
  await verifier.scrollIntoViewIfNeeded();
  await appuyer(verifier);
  // Dans la fenêtre « Vérifier » (le bouton de la barre, toujours là, est essayé par essai-relier.mjs).
  const recoller = page.locator('.fenetre-verifier-plan').getByRole('button', { name: await T('Recoller aux murs'), exact: true });
  voir(`${nom} : bouton proposé, rien ne bouge tout seul`, (await recoller.count()) === 1 && (await places()) === avant);
  const cadre = await recoller.boundingBox();
  voir(`${nom} : bouton entier à l’écran`, !!cadre && cadre.x >= 0 && cadre.x + cadre.width <= largeur, JSON.stringify(cadre));
  await appuyer(recoller);
  await page.waitForTimeout(200);
  voir(`${nom} : recollés, bouton parti`, (await places()) !== avant && (await recoller.count()) === 0);
  await page.evaluate(async () => (await import('/src/editeur/etat.ts')).annuler());
  await page.waitForTimeout(200);
  voir(`${nom} : une seule annulation remet tout`, (await places()) === avant && (await recoller.count()) === 1);

  await ouvrir('materiel');
  await tiroir('catalogue');
  await page.evaluate(() => document.querySelectorAll('[data-tiroir="catalogue"] details').forEach((d) => (d.open = true)));
  const ecrire = page.locator('.metre-ecrire input').first();
  await ecrire.fill('Équerre « maison » 12 cm');
  await ecrire.press('Enter');
  voir(`${nom} : article ajouté à ce dossier`, (await ajouts()).includes('Équerre « maison » 12 cm'));
  await demarrer();
  // Page rechargée sans enregistrer : le programme propose de reprendre le travail ; ici, non.
  const non = page.locator('.fenetre-fond').getByRole('button', { name: await T('Non'), exact: true });
  await non.waitFor({ timeout: 4000 }).catch(() => undefined);
  if (await non.count()) await appuyer(non);
  await ouvrir('materiel');
  const propose = await page.locator('#articles-ecrits option').evaluateAll((o) => o.map((x) => x.value));
  voir(
    `${nom} : proposé après redémarrage, pas ajouté`,
    propose.includes('Équerre « maison » 12 cm') && !(await ajouts()).length,
    `${propose} / ${await ajouts()}`,
  );
  await page.evaluate(async () => (await import('/src/editeur/etat.ts')).changerOnglet('personnalisation'));
  await page.waitForTimeout(400);
  const retenus = await tiroir('perso:articles');
  const large = await page.evaluate(() =>
    [...document.querySelectorAll('.article-retenu')].every((x) => x.getBoundingClientRect().right <= innerWidth),
  );
  voir(`${nom} : liste dans l’écran`, large);
  await appuyer(retenus.locator('.article-retenu button').first());
  await page.waitForTimeout(150);
  voir(`${nom} : retiré, tiroir parti`, (await page.locator('[data-tiroir="perso:articles"]').count()) === 0);
  await tiroir('perso:boites');
  const cinquante = await T('Moyenne (50 mm)');
  const choix = page.locator('select', { has: page.locator(`option:text-is("${cinquante}")`) }).first();
  await choix.selectOption({ label: cinquante });
  const lignes = await page.evaluate(async () => {
    const { metreDuDossier } = await import('/src/materiel/dossier.ts');
    return metreDuDossier((await import('/src/editeur/etat.ts')).lireEtat().document).lignes.map((l) => l.cle);
  });
  voir(`${nom} : boîtes de 50 mm comptées`, lignes.includes('boitier-prise:moyenne') && !lignes.includes('boitier-prise'));
  voir(`${nom} : aucune erreur`, !erreurs.length, erreurs.join(' | '));
  await contexte.close();
};
await Promise.all([essayer('fr', 1366, false), essayer('nl', 800, true), essayer('de', 720, true)]);
await nav.close();
await serveur.close();
console.log(rates ? `${rates} raté(s)` : 'Tout est bon');
process.exit(rates ? 1 : 0);
