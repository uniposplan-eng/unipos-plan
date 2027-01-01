// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Centrales du plan dans la vraie page (16/12/2026) : deux centrales d'alarme posées depuis « Symboles
// libres », la fenêtre « Liaison entre les centrales » s'ouvre à la deuxième (pas à la première), la
// réponse est gardée et changeable dans les propriétés, le métré compte la liaison et l'alimentation.
//
//   node outils/essai-centrales.mjs [--langue=nl|de]
import { createServer } from 'vite';
import { lireArguments, racine } from './commun.mjs';

const { options } = lireArguments();
const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1463, strictPort: false } });
await serveur.listen();
const nav = await (await import('./navigateur-essai.mjs')).lancerNavigateur();
const page = await nav.newPage({ viewport: { width: 1366, height: 800 } });
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
await page.addInitScript((l) => localStorage.setItem('unipos-plan.langue', l), options.langue ?? 'fr');
await page.addInitScript(() => localStorage.setItem('unipos-plan.rappel-materiel-jamais', 'oui'));
await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
const T = (fr) => page.evaluate(async (fr) => (await import('/src/langues/index.ts')).t(fr), fr);

let bons = 0;
const rates = [];
const verifier = (nom, ok, detail = '') => {
  if (ok) bons++;
  else rates.push(nom);
  console.log(`${ok ? 'bon   ' : 'RATÉ  '} ${nom}${detail ? ` (${detail})` : ''}`);
};

// Dossier Dupont 2 (coffret posé dans la buanderie), onglet Plan.
await page.evaluate(async () => {
  const { lireTexte } = await import('/src/modele/fichier.ts');
  const etat = await import('/src/editeur/etat.ts');
  etat.ouvrirDocument(lireTexte(await (await fetch('/src/guides/exemples/maison-dupont-2.unipos')).text()).document, null);
  etat.changerOnglet('plan');
});
await page.waitForTimeout(800);
const ecranPlan = (x, y) =>
  page.evaluate(
    (p) => {
      const svg = document.querySelector('[data-testid="canevas-plan"] svg');
      const m = /translate\(([-\d.e]+)[ ,]([-\d.e]+)\) scale\(([-\d.e]+)\)/.exec(svg.querySelector(':scope > g').getAttribute('transform'));
      const r = svg.getBoundingClientRect();
      return { x: r.left + Number(m[1]) + p.x * Number(m[3]), y: r.top + Number(m[2]) + p.y * Number(m[3]) };
    },
    { x, y },
  );
const cliquerPlan = async (x, y) => {
  const p = await ecranPlan(x, y);
  await page.mouse.click(p.x, p.y);
  await page.waitForTimeout(400);
};
const fenetre = page.locator('.fenetre-liaison-centrale');
const centrales = () =>
  page.evaluate(async () =>
    (await import('/src/editeur/etat.ts'))
      .lireEtat()
      .document.plan.libres.filter((n) => n.type === 'centrale')
      .map((n) => n.proprietes.liaison ?? ''),
  );

const categorie = page.locator(`.palette-rail button[aria-label="${await T('Symboles libres (sans lien avec le schéma)')}"]`).first();
if ((await categorie.getAttribute('aria-pressed')) !== 'true') await categorie.click();
await page.waitForTimeout(300);
// Symboles libres en tiroirs (16/12/2026) : on les ouvre tous.
while (await page.locator('.tiroir-raccorder-titre[aria-expanded="false"]').count())
  await page.locator('.tiroir-raccorder-titre[aria-expanded="false"]').first().click();
const nomCentrale = await T('Centrale d’alarme');
const bouton = page.locator('.palette-plan .palette-panneau button', { hasText: nomCentrale }).first();
verifier('bouton « Centrale d’alarme » dans les symboles libres', (await bouton.count()) === 1);
await bouton.click();
await page.waitForTimeout(300);
await cliquerPlan(1200, 6800);
verifier('première centrale posée, sans question', (await centrales()).length === 1 && !(await fenetre.isVisible()));
await cliquerPlan(8000, 2000);
verifier('deuxième centrale : la fenêtre de liaison s’ouvre', await fenetre.isVisible());
const choix = await T('Câble alarme et câble UTP');
await fenetre.getByRole('button', { name: choix }).click();
await page.waitForTimeout(300);
const l = await centrales();
verifier('réponse gardée sur la deuxième centrale', l.length === 2 && l[1] === 'alarme-utp' && l[0] === '', JSON.stringify(l));
verifier('fenêtre refermée', !(await fenetre.isVisible()));
await page.keyboard.press('Escape');

// Métré : liaison en câble alarme et UTP, alimentation 3G1,5 depuis le coffret.
const metre = await page.evaluate(async () => {
  const { lireEtat } = await import('/src/editeur/etat.ts');
  const { metreDuDossier } = await import('/src/materiel/dossier.ts');
  return metreDuDossier(lireEtat().document).lignes.map((x) => ({ cle: x.cle, q: x.quantite, note: x.note ?? '' }));
});
const ligne = (cle) => metre.find((x) => x.cle === cle);
verifier('ligne « Centrale d’alarme » : 2', ligne('centrale:alarme')?.q === 2, JSON.stringify(ligne('centrale:alarme')));
verifier('câble alarme de liaison compté', (ligne('cable-alarme')?.q ?? 0) > 0, JSON.stringify(ligne('cable-alarme')));
verifier('câble UTP de liaison compté', (ligne('cable-utp:5')?.q ?? 0) > 0, JSON.stringify(ligne('cable-utp:5')));
verifier(
  'alimentation 3G1,5 des centrales comptée',
  (ligne('cable-alim-centrales:1,5')?.q ?? 0) > 0,
  JSON.stringify(ligne('cable-alim-centrales:1,5')),
);

// Annuler retire la réponse puis la deuxième centrale.
await page.keyboard.press('Control+z');
await page.waitForTimeout(300);
verifier('Ctrl + Z : réponse annulée', (await centrales())[1] === '', JSON.stringify(await centrales()));

verifier('aucune erreur de la page', erreurs.length === 0, erreurs.join(' | '));
console.log(`\n${bons} bons, ${rates.length} ratés${rates.length ? ' : ' + rates.join(' ; ') : ''}`);
await nav.close();
await serveur.close();
process.exit(rates.length ? 1 : 0);
