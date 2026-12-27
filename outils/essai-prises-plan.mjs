// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Essai du 22/12/2026, dans la vraie interface : composer une prise (nombre, terre, protection enfant,
// hermétique) et la poser, la changer une fois posée, poser l'onduleur et les panneaux depuis le plan,
// et le nom du coffret dans son rectangle. À la souris (grand écran) et en largeur de téléphone.
//
//   node outils/essai-prises-plan.mjs [image.png]

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { lancerNavigateur } from './navigateur-essai.mjs';

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1458, strictPort: false } });
await serveur.listen();
const navigateur = await lancerNavigateur();
let echecs = 0;
const verifier = (nom, ok, detail = '') => {
  console.log(`  ${ok ? 'OK    ' : 'ÉCHEC '} ${nom}${ok ? '' : ` (${detail})`}`);
  if (!ok) echecs++;
};
try {
  for (const [ecran, largeur, hauteur] of [
    ['PC', 1500, 900],
    ['téléphone', 400, 850],
  ]) {
    console.log(ecran);
    const page = await navigateur.newPage({ viewport: { width: largeur, height: hauteur } });
    const erreurs = [];
    page.on('pageerror', (e) => erreurs.push(e.message));
    await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
    await page.keyboard.press('Control+3');
    const etat = () =>
      page.evaluate(async () => {
        const d = (await import('/src/editeur/etat.ts')).lireEtat().document;
        return { libres: d.plan.libres, symboles: d.plan.pages[0].symboles };
      });
    const tiroir = async (nom) => {
      const rail = page.locator('.palette-plan .palette-rail button[aria-label^="À raccorder"]');
      if ((await rail.getAttribute('aria-pressed')) !== 'true') await rail.click();
      const t = page.locator('.tiroir-raccorder-titre', { hasText: nom }).first();
      if ((await t.getAttribute('aria-expanded')) !== 'true') await t.click();
    };
    const canevas = page.getByTestId('canevas-plan');
    const poser = async (x, y) => {
      const b = await canevas.boundingBox();
      await page.mouse.click(b.x + b.width * x, b.y + b.height * y);
      await page.waitForTimeout(150);
    };
    await tiroir('Prises');
    const boite = page.locator('.composer-prise');
    const b = await boite.boundingBox();
    verifier('la case à composer tient dans l’écran', b && b.x >= 0 && b.x + b.width <= largeur, JSON.stringify(b));
    for (let i = 0; i < 4; i++) await boite.getByRole('button', { name: 'Une prise de plus' }).click();
    await boite.getByLabel('Avec terre').uncheck();
    await boite.getByRole('button', { name: 'Poser cette prise' }).click();
    // Changée en main : la prise tenue suit.
    if (!(await boite.isVisible())) await tiroir('Prises');
    await boite.getByLabel('Hermétique').check();
    await poser(0.7, 0.4);
    let e = await etat();
    const p = e.libres.at(-1)?.proprietes;
    verifier(
      'prise quintuple sans terre, protection enfant, hermétique posée',
      p?.nombre === 5 && p.terre === false && p.enfant === true && p.semiEtanche === true && e.symboles.length === 1,
      JSON.stringify(p),
    );
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    // Changée une fois posée, dans le panneau de droite.
    // Au milieu du dessin : sur l'écran étroit, la prise ne fait que quelques points et le même clic tombait à côté.
    const prise = await canevas.locator('svg g[color]').first().boundingBox();
    await page.mouse.click(prise.x + prise.width / 2, prise.y + prise.height / 2);
    const panneau = page.locator('aside.proprietes');
    await panneau.getByLabel('Terre (conducteur de protection)').check();
    await panneau.getByLabel('Nombre de prises', { exact: true }).fill('2');
    e = await etat();
    verifier('une fois posée : terre et nombre changés', e.libres[0].proprietes.terre === true && e.libres[0].proprietes.nombre === 2);
    await page.keyboard.press('Escape');
    // Onduleur et panneaux, sans rien dans le schéma.
    for (const [nom, type, x] of [
      ['Onduleur', 'onduleur', 0.5],
      ['Panneaux solaires', 'panneau-solaire', 0.85],
    ]) {
      await tiroir('Photovoltaïque');
      await page.locator('.palette-plan').getByRole('button', { name: nom, exact: true }).click();
      await poser(x, 0.65);
      e = await etat();
      verifier(`${nom} posé depuis le plan`, e.libres.at(-1)?.type === type, JSON.stringify(e.libres.at(-1)?.type));
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
    }
    // Coffret : son nom est dans le rectangle.
    const dans = await page.evaluate(async () => {
      const plan = await import('/src/plan/etat-plan.ts');
      const { lireEtat, modifierDocument } = await import('/src/editeur/etat.ts');
      const { nouvelId } = await import('/src/modele/document.ts');
      let id;
      const chercher = (n) => (n.type === 'tableau' && !id ? (id = n.id) : n.enfants.forEach(chercher));
      chercher(lireEtat().document.schema);
      modifierDocument((d) => ({
        ...d,
        plan: {
          ...d.plan,
          pages: d.plan.pages.map((pg, i) =>
            i
              ? pg
              : {
                  ...pg,
                  symboles: [
                    ...pg.symboles,
                    ...[0, 270].map((rotation, j) => ({
                      ...pg.symboles[0],
                      id: nouvelId(),
                      noeudId: j ? pg.symboles[0].noeudId : id,
                      position: { x: 2000, y: 2000 },
                      rotation,
                    })),
                  ].slice(0, -1),
                },
          ),
        },
      }));
      plan.cadrerPlan();
      await new Promise((r) => setTimeout(r, 400));
      const texte = [...document.querySelectorAll('[data-testid="canevas-plan"] svg text')].filter((x) => x.textContent === 'TGBT');
      const rect = [...document.querySelectorAll('[data-testid="canevas-plan"] svg rect')].find((r) => r.getAttribute('width') === '10');
      const a = texte[0]?.getBoundingClientRect();
      const c = rect?.getBoundingClientRect();
      return {
        nb: texte.length,
        dedans: a && c && a.left >= c.left && a.right <= c.right && Math.abs(a.top + a.bottom - c.top - c.bottom) < c.height,
      };
    });
    verifier('« TGBT » une seule fois, dans le rectangle', dans.nb === 1 && dans.dedans, JSON.stringify(dans));
    verifier('aucune erreur', erreurs.length === 0, erreurs.join(' / '));
    if (process.argv[2]) {
      await tiroir('Prises');
      await page.screenshot({ path: process.argv[2].replace('.png', `-${largeur}.png`) });
    }
    await page.close();
  }
} finally {
  await navigateur.close();
  await serveur.close();
}
process.exitCode = echecs ? 1 : 0;
