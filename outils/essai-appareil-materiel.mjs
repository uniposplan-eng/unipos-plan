// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Sur l'appareil Android branché : l'onglet « Matériel » au doigt (12/12/2026). Dans l'exemple
// « maison Dupont 2 » ouvert comme nouveau dossier (le dossier ouvert de l'utilisateur ne doit pas avoir
// de travail en attente, sinon l'essai s'arrête) : défiler ne coche rien, cocher au doigt,
// bouton « Petit matériel », clavier d'Android ouvert (la recherche et la case de quantité restent
// visibles), virgule au clavier, écran tourné clavier ouvert, vitesse, arrêt brutal puis « Reprendre »
// avec les cases cochées. Réglages, sauvegardes et rotation remis comme avant.
//   node outils/essai-appareil-materiel.mjs
import { execFileSync } from 'node:child_process';
import {
  ADB,
  PAQUET,
  effacerSauvegardesEssai,
  lireStockage,
  listerSauvegardes,
  relierAppareil,
  remettreStockage,
  serieAppareil,
} from './appareil.mjs';

const serie = serieAppareil();
if (!serie) {
  console.log('Aucun appareil branché et autorisé (adb devices).');
  process.exit(1);
}
const sh = (c) => execFileSync(ADB, ['-s', serie, 'shell', c], { encoding: 'utf8', timeout: 300000 });
if (/isKeyguardShowing=true/.test(sh('dumpsys window | grep isKeyguardShowing || true'))) {
  console.log('L’appareil est verrouillé : le déverrouiller et laisser l’écran allumé.');
  process.exit(1);
}
sh('input keyevent KEYCODE_WAKEUP');
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
let echecs = 0;
let etape = 0;
const controle = (ok, texte) => {
  etape++;
  if (!ok) echecs++;
  console.log(`  ${ok ? 'OK    ' : 'ÉCHEC '} ${etape}. ${texte}`);
};

const ouvert = sh(`pidof ${PAQUET} || true`).trim() !== '';
let { nav, page } = await relierAppareil({ serie, langue: null, relancer: !ouvert });
if ((await page.title()).includes('•')) {
  console.log('Le dossier ouvert a du travail non enregistré : essai arrêté pour ne rien perdre.');
  await nav.close();
  process.exit(1);
}
const stockage = await lireStockage(page);
const sauvegardesAvant = await listerSauvegardes(page);
// Rappel du Matériel (fenêtre « Pour un métré plus précis ») coupé d'office : ces gestes cliquent partout.
await page.evaluate(() => localStorage.setItem('unipos-plan.rappel-materiel-jamais', 'oui'));
const rotation = [sh('settings get system accelerometer_rotation').trim(), sh('settings get system user_rotation').trim()];
const erreurs = [];
let cdp;
async function brancher() {
  page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
  page.on('dialog', (d) => d.accept().catch(() => {}));
  cdp = await page.context().newCDPSession(page);
}
await brancher();
async function toucher(cible, appui = 60) {
  const el = typeof cible === 'string' ? page.locator(cible).first() : cible;
  await el.scrollIntoViewIfNeeded({ timeout: 2000 }).catch(() => {});
  const b = await el.boundingBox().catch(() => null);
  if (!b) return false;
  const p = { x: b.x + Math.min(b.width / 2, 200), y: b.y + b.height / 2, id: 1 };
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [p] });
  await dormir(appui);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await dormir(300);
  return true;
}
const onglet = (n) => page.locator('nav.onglets-principaux button:not([title$="+ 9"])').nth(n);
const cochees = () => page.locator('.metre-article input:checked').count();
const choisies = () => page.locator('.metre-table tr:has(.metre-main)').count();
const clavier = () => /mInputShown=true/.test(sh('dumpsys input_method | grep mInputShown || true'));
const ecran = () => page.evaluate(() => `${innerWidth} × ${innerHeight}`);
const fermerClavier = async () => {
  if (clavier()) sh('input keyevent KEYCODE_BACK');
  await dormir(700);
};
/** Le champ actif est-il entièrement visible, au-dessus du clavier et sous rien d'autre ? */
const champVisible = () =>
  page.evaluate(() => {
    const e = document.activeElement;
    if (!e || e.tagName !== 'INPUT') return 'aucun champ actif';
    const r = e.getBoundingClientRect();
    const v = window.visualViewport;
    const bas = v ? v.offsetTop + v.height : innerHeight;
    if (r.top < 0 || r.bottom > bas + 1)
      return `champ de ${Math.round(r.top)} à ${Math.round(r.bottom)}, visible jusqu’à ${Math.round(bas)}`;
    const dessus = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return dessus === e ? '' : `caché par ${dessus?.className || dessus?.tagName}`;
  });
/** Ouvre l'exemple par le champ d'ouverture de la page, comme « Ouvrir ». */
async function ouvrirExemple() {
  await toucher(onglet(5));
  if (await page.locator('.onglet-extra.guide').count())
    await toucher(page.getByRole('button', { name: 'Retour à l’aide', exact: true }).first());
  const guides = page.locator('button[title^="Guide : "]');
  for (let i = 0; i < (await guides.count()); i++) {
    await toucher(guides.nth(i));
    const b = page.getByRole('button', { name: 'Ouvrir cet exemple', exact: true }).first();
    if (await b.count()) {
      await toucher(b);
      await dormir(1200);
      await toucher(onglet(3));
      await dormir(600);
      if ((await page.locator('.metre-table tr').count()) > 12) return true;
      await toucher(onglet(5));
    }
    const r = page.getByRole('button', { name: 'Retour à l’aide', exact: true }).first();
    if (await r.count()) await toucher(r);
  }
  return false;
}

/** Tiroir de l'onglet Matériel (13/12/2026) : ouvert au doigt s'il est fermé (ouverts gardés d'une fois à l'autre). */
const ouvrirTiroir = async (d) => {
  if (!(await d.evaluate((e) => e.open))) await toucher(d.locator(':scope > summary'));
  await dormir(300);
};

try {
  if ((await page.evaluate(() => localStorage.getItem('unipos-plan.langue') ?? 'fr')) !== 'fr')
    throw new Error('mettre le programme en français');
  console.log(`Appareil ${serie}, écran ${await ecran()}`);
  controle(
    await ouvrirExemple(),
    `exemple ouvert, onglet Matériel : ${await page.locator('.metre-table input.metre-designation').count()} lignes (« ${await page.title()} »)`,
  );
  const large = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  controle(large <= 0, `rien ne dépasse en largeur (${large} px)`);

  console.log('\nAu doigt');
  await toucher(page.getByRole('button', { name: 'Petit matériel' }).first());
  await dormir(1200);
  const focus = await page.evaluate(() => document.activeElement?.className ?? '');
  const haut = await page.evaluate(() => Math.round(document.getElementById('metre-catalogue').getBoundingClientRect().top));
  controle(
    haut >= 0 && haut < (await page.evaluate(() => innerHeight)) - 80,
    `« Petit matériel » amène au catalogue (à ${haut} px du haut)`,
  );
  const ouvertClavier = clavier();
  console.log(
    `  NOTE      clavier d’Android ${ouvertClavier ? 'ouvert' : 'fermé'}, champ actif : ${focus || 'aucun'}, écran ${await ecran()}`,
  );
  if (focus.includes('metre-recherche')) {
    const v = await champVisible();
    controle(!v, `la case de recherche reste visible${v ? ` : ${v}` : ''}`);
  }
  await fermerClavier();

  const familles = page.locator('.metre-famille');
  await ouvrirTiroir(familles.nth(0));
  await ouvrirTiroir(familles.nth(1));
  controle(
    (await familles.nth(0).evaluate((e) => e.open)) && (await familles.nth(1).evaluate((e) => e.open)),
    'deux familles dépliées au doigt',
  );
  // Défiler en posant le doigt sur les cases : rien ne se coche.
  const boite = await familles.nth(0).locator('.metre-article').nth(6).boundingBox();
  for (const sens of [-1, 1, -1]) {
    let y = boite.y;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: boite.x + 12, y, id: 1 }] });
    for (let i = 0; i < 12; i++) {
      y += sens * 14;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: boite.x + 12, y: Math.max(5, y), id: 1 }] });
      await dormir(16);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await dormir(500);
  }
  controle((await cochees()) === 0, `défiler avec le doigt posé sur les cases ne coche rien (${await cochees()} cochées)`);
  const hauteurs = await page
    .locator('.metre-famille[open] .metre-article')
    .evaluateAll((l) => l.map((e) => Math.round(e.getBoundingClientRect().height)));
  console.log(`  NOTE      hauteur d’une ligne à cocher au doigt : ${Math.min(...hauteurs)} à ${Math.max(...hauteurs)} px`);
  for (const n of [0, 4, 7]) await toucher(familles.nth(0).locator('.metre-article').nth(n));
  await toucher(familles.nth(1).locator('.metre-article').nth(1));
  controle((await cochees()) === 4 && (await choisies()) === 4, `4 articles cochés au doigt, ${await choisies()} lignes « choisi »`);
  await toucher(familles.nth(0).locator('.metre-article').nth(4));
  controle((await cochees()) === 3 && (await choisies()) === 3, 'un article décoché au doigt, sa ligne part');

  console.log('\nClavier d’Android');
  const quantite = () => page.locator('.metre-table tr:has(.metre-main) .metre-quantite input').last();
  // La ligne cochée est dans le tiroir de sa famille de la liste : ouvert au doigt.
  await ouvrirTiroir(page.locator('.metre-categorie:has(.metre-main)').last());
  controle(await quantite().isVisible(), 'le tiroir de la ligne cochée s’ouvre au doigt');
  await toucher(quantite());
  await dormir(1200);
  controle(clavier(), `le clavier s’ouvre sur la quantité (écran ${await ecran()})`);
  let v = await champVisible();
  controle(!v, `la case de quantité reste visible au-dessus du clavier${v ? ` : ${v}` : ''}`);
  sh('input text 12,5');
  await dormir(900);
  controle((await quantite().inputValue()) === '12,5', `« 12,5 » tapé au clavier : ${await quantite().inputValue()}`);
  sh('cmd statusbar collapse');
  sh('settings put system accelerometer_rotation 0');
  const autre = rotation[1] === '0' ? 1 : 0;
  sh(`settings put system user_rotation ${autre}`);
  await dormir(2500);
  v = await champVisible();
  const val = await quantite().inputValue();
  controle(val === '12,5', `écran tourné clavier ouvert (${await ecran()}) : la quantité reste « ${val} »`);
  console.log(`  NOTE      après rotation, champ : ${v || 'visible'}`);
  await fermerClavier();
  const large2 = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  controle(large2 <= 0, `écran tourné : rien ne dépasse en largeur (${large2} px)`);
  controle((await cochees()) === 3, 'écran tourné : les cases restent cochées');
  sh(`settings put system user_rotation ${rotation[1]}`);
  await dormir(2000);

  const nom = page.locator('.metre-table tr:has(.metre-main) input.metre-designation').last();
  await toucher(nom);
  await dormir(1000);
  v = await champVisible();
  controle(!v, `la désignation reste visible au-dessus du clavier${v ? ` : ${v}` : ''}`);
  sh('input keyevent KEYCODE_MOVE_END');
  sh('input text 105x50');
  await dormir(900);
  const nomTape = await nom.inputValue();
  controle(nomTape.endsWith('105x50'), `désignation complétée au clavier : « ${nomTape} »`);
  await fermerClavier();
  await toucher('.metre-recherche');
  await dormir(1000);
  v = await champVisible();
  controle(!v, `la recherche reste visible au-dessus du clavier${v ? ` : ${v}` : ''}`);
  sh('input text attache%spvc');
  await dormir(900);
  const trouves = await page.locator('.metre-articles .metre-article').allInnerTexts();
  controle(
    trouves.some((x) => /Attache pour tube PVC/.test(x)),
    `recherche « attache pvc » au clavier : ${trouves.join(', ') || 'rien'}`,
  );
  const resultat = await page.evaluate(() => {
    const r = document.querySelector('.metre-articles .metre-article')?.getBoundingClientRect();
    return r ? [Math.round(r.bottom), Math.round(visualViewport.offsetTop + visualViewport.height)] : null;
  });
  controle(!!resultat && resultat[0] <= resultat[1], `le premier résultat se voit sans fermer le clavier (${resultat?.join(' sur ')} px)`);
  await page.locator('.metre-recherche').fill('');
  await fermerClavier();

  // Même recherche, écran dans l'autre sens (moins de place au-dessus du clavier).
  sh('settings put system accelerometer_rotation 0');
  sh(`settings put system user_rotation ${autre}`);
  await dormir(2500);
  await toucher('.metre-recherche');
  await dormir(1300);
  sh('input text colson');
  await dormir(900);
  v = await champVisible();
  const bas = await page.evaluate(() => {
    const r = document.querySelector('.metre-articles .metre-article')?.getBoundingClientRect();
    return r ? [Math.round(r.bottom), Math.round(visualViewport.offsetTop + visualViewport.height)] : [1, 0];
  });
  controle(
    !v && bas[0] <= bas[1],
    `écran tourné (${await ecran()}), clavier ouvert : case et premier résultat visibles (${bas.join(' sur ')} px${v ? `, ${v}` : ''})`,
  );
  await page.locator('.metre-recherche').fill('');
  await fermerClavier();
  sh(`settings put system user_rotation ${rotation[1]}`);
  await dormir(2000);

  console.log('\nVitesse et listes');
  const temps = await page.evaluate(async () => {
    const t = [];
    const c = document.querySelectorAll('.metre-article input');
    for (let i = 20; i < 40; i++) {
      const d = performance.now();
      c[i].click();
      await new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
      t.push(performance.now() - d);
    }
    for (let i = 20; i < 40; i++) c[i].click();
    return Math.round(t.sort((a, b) => a - b)[18]);
  });
  controle(temps < 200, `cocher une case : ${temps} ms au plus lent`);
  await dormir(500);
  controle((await cochees()) === 3, `cochées puis décochées en rafale : il en reste ${await cochees()} sur 3`);

  console.log('\nArrêt brutal puis « Reprendre »');
  // Dans un nouveau dossier : un exemple des guides n'est jamais proposé à « Reprendre » (voulu).
  await toucher(onglet(0));
  await dormir(500);
  const fermerEx = page.getByRole('button', { name: /^Fermer l.exemple/ }).first();
  if (await fermerEx.count()) await toucher(fermerEx);
  await toucher(
    page
      .locator('.gros-bouton:visible')
      .filter({ hasText: /^Nouveau/ })
      .first(),
  );
  await dormir(1000);
  await toucher(onglet(3));
  await ouvrirTiroir(page.locator('[data-tiroir="catalogue"]'));
  await ouvrirTiroir(familles.nth(1));
  for (const n of [1, 3, 4]) await toucher(familles.nth(1).locator('.metre-article').nth(n));
  await ouvrirTiroir(page.locator('.metre-categorie:has(.metre-main)').last());
  await toucher(quantite());
  await dormir(900);
  sh('input text 7,5');
  await dormir(700);
  await fermerClavier();
  console.log(`  NOTE      dossier « ${await page.title()} », ${await cochees()} cochés`);
  const avant = await page
    .locator('.metre-table tr:has(.metre-main)')
    .evaluateAll((l) => l.map((r) => [...r.querySelectorAll('input, select')].map((x) => x.value).join(' | ')));
  sh('input keyevent KEYCODE_HOME');
  await dormir(3500);
  sh(`am force-stop ${PAQUET}`);
  await nav.close().catch(() => {});
  await dormir(1500);
  ({ nav, page } = await relierAppareil({ serie, langue: null, relancer: true }));
  await brancher();
  const fenetre = page.locator('.fenetre-reprise');
  await fenetre.waitFor({ timeout: 10000 }).catch(() => {});
  controle(await toucher(fenetre.getByRole('button', { name: 'Reprendre', exact: true })), 'la question « Reprendre » arrive');
  await dormir(1500);
  await toucher(onglet(3));
  await dormir(800);
  const apres = await page
    .locator('.metre-table tr:has(.metre-main)')
    .evaluateAll((l) => l.map((r) => [...r.querySelectorAll('input, select')].map((x) => x.value).join(' | ')));
  controle(apres.length === 3 && apres.join('\n') === avant.join('\n'), `le petit matériel est revenu : ${apres.join(' ; ') || 'rien'}`);
} catch (e) {
  controle(false, `arrêt de l’essai : ${e.message.split('\n')[0]}`);
}
controle(!erreurs.length, `aucune erreur dans la page${erreurs.length ? ` : ${[...new Set(erreurs)].join(' | ')}` : ''}`);
// Remise en état.
sh(`settings put system user_rotation ${rotation[1]}`);
sh(`settings put system accelerometer_rotation ${rotation[0]}`);
const effacees = await effacerSauvegardesEssai(page, sauvegardesAvant).catch(() => 0);
await page
  .evaluate(() => Object.keys(localStorage).forEach((k) => k.startsWith('unipos-plan.reprise') && localStorage.removeItem(k)))
  .catch(() => {});
await remettreStockage(page, stockage).catch(() => {});
await nav.close().catch(() => {});
console.log(`\nRemis comme avant : stockage, rotation, ${effacees} sauvegarde(s) d’essai effacée(s).`);
console.log(echecs ? `${echecs} échec(s) sur ${etape} vérifications.` : `Tout est bon (${etape} vérifications).`);
process.exit(echecs ? 1 : 0);
