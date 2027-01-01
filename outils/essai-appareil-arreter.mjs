// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Rendre ce qu'on a en main au doigt, sur la vraie tablette (sa question du 29/12/2026) : bouton « Arrêter » du schéma,
// du plan et du multifilaire libre, « Sélectionner », et le symbole retouché dans la liste. Le dossier ouvert est un
// dossier neuf ; langue, réglages et sauvegardes remis comme avant.
//   node outils/essai-appareil-arreter.mjs [image.png]
import { effacerSauvegardesEssai, lireStockage, listerSauvegardes, relierAppareil, remettreStockage } from './appareil.mjs';

let echecs = 0;
const controle = (ok, texte, detail) => {
  if (!ok) echecs++;
  console.log(`  ${ok ? 'OK    ' : 'ÉCHEC '} ${texte}${ok || detail === undefined ? '' : ` : ${JSON.stringify(detail)}`}`);
};
const { nav, page } = await relierAppareil({ langue: null, relancer: true });
if (await page.locator('.fenetre-reprise').count()) {
  console.log('Arrêt : le programme propose de reprendre un travail ; c’est à l’utilisateur de répondre.');
  await nav.close();
  process.exit(1);
}
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
const stockage = await lireStockage(page);
const sauvegardes = await listerSauvegardes(page);
const cdp = await page.context().newCDPSession(page);
/** Un vrai toucher du doigt, au milieu de l'élément ; refusé si autre chose est au-dessus. */
const toucher = async (cible) => {
  await cible.scrollIntoViewIfNeeded();
  const p = await cible.evaluate((e) => {
    const b = e.getBoundingClientRect();
    const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
    return { x, y, libre: e.contains(document.elementFromPoint(x, y)) };
  });
  if (!p.libre) throw new Error(`couvert par autre chose : ${await cible.textContent()}`);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y }] });
  await page.waitForTimeout(60);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(350);
};
const bouton = (nom) => page.getByRole('button', { name: nom, exact: true }).first();
const arreter = page.locator('.arreter-outil');
const enMain = async () => (await page.locator('.barre-bas .mode-dessin').count()) > 0;
const haut = () => page.locator('.barre-bas').evaluate((e) => Math.round(e.getBoundingClientRect().top));
const parLeBouton = async (quoi, prendre) => {
  const avant = await haut();
  await prendre();
  const b = await arreter.evaluate((e) => ({ h: Math.round(e.getBoundingClientRect().height), texte: e.innerText.trim() }));
  controle((await enMain()) && b.h >= 40 && b.texte === 'Arrêter', `${quoi} : en main, bouton « Arrêter » de ${b.h} points`, b);
  controle((await haut()) === avant, `${quoi} : le dessin ne bouge pas`);
  await toucher(arreter);
  controle(!(await enMain()), `${quoi} : rendu par « Arrêter »`);
};
try {
  await page.evaluate(() => localStorage.setItem('unipos-plan.langue', 'fr'));
  await page.reload();
  await page.waitForSelector('nav.onglets-principaux');
  await toucher(bouton('Schéma unifilaire'));
  await page.waitForSelector('g.symbole-schema');
  await parLeBouton('Schéma, ajout guidé', () => toucher(bouton('Ajout guidé')));
  await toucher(bouton('Plan de position'));
  await page.waitForTimeout(500);
  await parLeBouton('Plan, dernier outil', () => toucher(bouton('Dessiner')));
  await toucher(bouton('Dessiner'));
  await toucher(bouton('Sélectionner'));
  controle(!(await enMain()), 'Plan : rendu par « Sélectionner »');
  const multi = bouton('Schéma multifilaire');
  controle(await multi.count(), 'onglet multifilaire montré sur cette tablette');
  if (await multi.count()) {
    await toucher(multi);
    if (await bouton('Dessin libre').count()) await toucher(bouton('Dessin libre'));
    if (await bouton('Commencer une feuille vide').count()) await toucher(bouton('Commencer une feuille vide'));
    const symbole = page.locator('.biblio-multi-grille button').first();
    const prendre = async () => {
      if (!(await symbole.count())) await toucher(page.locator('.biblio-multi-tete').first());
      await toucher(symbole);
    };
    await parLeBouton('Multifilaire, symbole', prendre);
    await prendre();
    if (process.argv[2]) await page.screenshot({ path: process.argv[2] });
    await toucher(page.locator('.biblio-multi-grille button[aria-pressed="true"]').first());
    controle(!(await enMain()), 'Multifilaire : rendu en retouchant le symbole');
    await prendre();
    await toucher(bouton('Sélectionner'));
    controle(!(await enMain()), 'Multifilaire : rendu par « Sélectionner »');
    await parLeBouton('Multifilaire, fil', () => toucher(bouton('Tirer un fil')));
    // Un symbole posé reste en main : on en pose deux, puis on le rend.
    await prendre();
    const feuille = await page.locator('.canevas-multi').boundingBox();
    for (const x of [0.35, 0.65]) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ x: feuille.x + feuille.width * x, y: feuille.y + feuille.height * 0.5 }],
      });
      await page.waitForTimeout(80);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await page.waitForTimeout(500);
    }
    controle(await enMain(), 'Multifilaire : après deux poses au doigt, le symbole reste en main');
    await toucher(arreter);
    controle(!(await enMain()), 'Multifilaire : puis rendu par « Arrêter »');
  }
  controle(!erreurs.length, 'aucune erreur de la page', erreurs);
} catch (e) {
  controle(false, e.message.split('\n')[0]);
} finally {
  await remettreStockage(page, stockage);
  console.log(`  ${await effacerSauvegardesEssai(page, sauvegardes)} sauvegarde(s) d’essai effacée(s)`);
  await nav.close();
}
console.log(echecs ? `${echecs} échec(s)` : 'Tout est bon');
process.exit(echecs ? 1 : 0);
