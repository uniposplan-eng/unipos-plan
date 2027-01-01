// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Situations de tous les jours sur le vrai appareil Android (essai du 13/11/2026, jamais fait avant),
// dans un exemple ouvert par-dessus le dossier (refermé à la fin) :
// 1. tourner l'écran en pleine action : colonnes des câbles dépliées, Ajout guidé à moitié
//    rempli, propriétés du plan, Configuration : rien ne se ferme, ne se perd ni ne déborde, la
//    page n'est pas rechargée ;
// 2. le clavier d'Android : la case touchée en bas de l'écran reste visible au-dessus du clavier,
//    debout et couché ; un texte tapé au clavier arrive tel quel (virgule, chiffres) ;
// 3. une souris et un clavier branchés : clic droit (menu), Ctrl + Z, molette (zoom du plan) ;
// 4. une longue séance : 150 fois poser puis Annuler ; le geste ne ralentit pas, la mémoire ne
//    grossit pas sans fin.
// La rotation de l'écran est remise comme avant, le stockage aussi, sauvegardes d'essai effacées.
//   node outils/essai-appareil-situations.mjs [--tours=150]
import { execFileSync } from 'node:child_process';
import { lireArguments } from './commun.mjs';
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

const { options } = lireArguments([]);
const TOURS = Number(options.tours ?? 150);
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

// Rotation : notée avant, remise à la fin (même après un arrêt de l'essai).
const rotationAvant = /(free|lock\S*\s*\d*)/.exec(sh('cmd window user-rotation'))?.[1] ?? 'free';
const remettreRotation = () =>
  sh(
    rotationAvant.startsWith('lock')
      ? `cmd window user-rotation lock ${rotationAvant.split(/\s+/)[1] ?? 0}`
      : 'cmd window user-rotation free',
  );
const [lp, hp] = (/Physical size: (\d+)x(\d+)/.exec(sh('wm size')) ?? [0, 1, 2]).slice(1).map(Number);
const DEBOUT = hp > lp ? 0 : 1;
const COUCHE = 1 - DEBOUT;
const tourner = async (r) => {
  sh(`cmd window user-rotation lock ${r}`);
  await dormir(1800);
};

const ouvert = sh(`pidof ${PAQUET} || true`).trim() !== '';
const { nav, page } = await relierAppareil({ serie, langue: null, relancer: !ouvert });
const titreDepart = await page.title();
const stockage = await lireStockage(page);
const sauvegardes = await listerSauvegardes(page);
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
page.on('dialog', (d) => d.dismiss().catch(() => {}));
const cdp = await page.context().newCDPSession(page);
// Marque posée dans la page : si elle disparaît, la page a été rechargée.
await page.evaluate(() => (window.__marque = 'essai'));
const pageGardee = () => page.evaluate(() => window.__marque === 'essai').catch(() => false);

async function toucher(cible, appui = 60) {
  const el = typeof cible === 'string' ? page.locator(cible).first() : cible;
  await el.scrollIntoViewIfNeeded({ timeout: 2000 }).catch(() => {});
  const b = await el.boundingBox().catch(() => null);
  if (!b) return false;
  const p = { x: b.x + b.width / 2, y: b.y + b.height / 2, id: 1 };
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [p] });
  await dormir(appui);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await dormir(300);
  return true;
}
const bouton = (nom, dans = page) => dans.getByRole('button', { name: nom, exact: true }).first();
const onglet = (i) => page.locator('nav.onglets-principaux button:not([title$="+ 9"])').nth(i);
const nbSymboles = () => page.locator('g.symbole-schema').count();
const ecran = () => page.evaluate(() => [innerWidth, innerHeight]);
const dedans = async (loc) => {
  const b = await loc.boundingBox().catch(() => null);
  const [l, h] = await ecran();
  return !!b && b.x >= -1 && b.y >= -1 && b.x + b.width <= l + 1 && b.y + b.height <= h + 1;
};
const rail = page.locator('.palette-rail button[aria-pressed]:not(.palette-rail-recueil)');
const categorie = async (re) => {
  const cats = await rail.evaluateAll((l) => l.map((b) => b.getAttribute('aria-label')));
  await toucher(rail.nth(cats.findIndex((c) => re.test(c))));
};
/** Un point orange visible (pas caché par la bibliothèque ou un panneau). */
const pointVisible = () =>
  page.locator('circle.emplacement').evaluateAll((l) =>
    l.findIndex((c) => {
      const r = c.getBoundingClientRect();
      return r.width > 0 && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === c;
    }),
  );

try {
  await tourner(DEBOUT);
  await toucher(onglet(5));
  if (await page.locator('.onglet-extra.guide').count()) await toucher(bouton('Retour à l’aide'));
  await toucher(page.locator('button[title^="Guide : "]').first());
  await toucher(bouton('Ouvrir cet exemple'));
  await dormir(1200);
  await toucher(onglet(1));

  // 1. Rotation en pleine action.
  console.log('\n1. Tourner l’écran en pleine action');
  await categorie(/Câbles/);
  await toucher(bouton('Tous les câbles'));
  for (const n of ['Sur paroi', 'XVB']) await toucher(bouton(`Suite : ${n}`));
  const colonnes = await page.locator('.palette-variantes').count();
  await tourner(COUCHE);
  controle(
    (await page.locator('.palette-variantes').count()) === colonnes &&
      colonnes >= 2 &&
      (await dedans(page.locator('.palette-variantes').last())),
    `colonnes des câbles dépliées (${colonnes}) : toujours là et entières après la rotation`,
  );
  await tourner(DEBOUT);
  // Échap referme une colonne à la fois : jusqu'à ce qu'il n'y en ait plus.
  for (let i = 0; i < 6 && (await page.locator('.palette-variantes').count()); i++) {
    await page.keyboard.press('Escape');
    await dormir(200);
  }
  await toucher(page.locator('.barre-schema').getByRole('button', { name: 'Ajout guidé', exact: true }));
  await toucher('circle.emplacement[data-action="enfant"]');
  const fenetre = page.locator('.fenetre-guide');
  for (const r of ['2 pôles', '16 A', 'C']) await toucher(bouton(r, fenetre));
  const reponses = await fenetre.locator('.guide-reponse').count();
  await tourner(COUCHE);
  controle(
    (await fenetre.count()) === 1 && (await fenetre.locator('.guide-reponse').count()) === reponses && (await dedans(fenetre)),
    `Ajout guidé à moitié rempli (${reponses} réponses) : gardé et entier à l’écran après la rotation`,
  );
  const avantGuide = await nbSymboles();
  for (const r of ['3 kA', 'Un câble', 'Encastré sous tube', 'XVB', '3 conducteurs (3G)', '2,5 mm²', 'Poser sans équipement'])
    await toucher(bouton(r, fenetre));
  await dormir(400);
  controle(
    (await fenetre.count()) === 0 && (await nbSymboles()) > avantGuide,
    `fini couché : ligne posée (${avantGuide} → ${await nbSymboles()} symboles)`,
  );
  await tourner(DEBOUT);
  await toucher(onglet(2));
  await dormir(800);
  const proprietes = page.locator('button[title="Ouvrir les propriétés"], button[aria-label="Ouvrir les propriétés"]');
  if (await proprietes.count()) await toucher(proprietes.first());
  const remplir = page.locator('button', { hasText: 'Remplir une feuille A3' }).first();
  const avantRot = await remplir.isVisible().catch(() => false);
  await tourner(COUCHE);
  controle(
    avantRot && (await remplir.isVisible().catch(() => false)) && (await dedans(remplir)),
    'propriétés de la page du plan ouvertes : toujours visibles après la rotation',
  );
  await tourner(DEBOUT);
  await toucher(onglet(5));
  await toucher(page.locator('.barre-boutons button').first()); // Configuration
  const config = page.locator('.fenetre-fond .fenetre').first();
  const configOuverte = (await config.count()) === 1;
  await tourner(COUCHE);
  controle(
    configOuverte && (await config.count()) === 1 && (await dedans(config)),
    'Configuration ouverte : gardée et entière après la rotation',
  );
  await page.keyboard.press('Escape');
  await tourner(DEBOUT);
  controle(await pageGardee(), 'la page n’a jamais été rechargée par les rotations (rien de perdu)');

  // 2. Le clavier d'Android.
  console.log('\n2. Clavier d’Android');
  await toucher(onglet(0));
  await dormir(600);
  const champs = page.locator('.onglet-document input[type="text"], .onglet-document input:not([type])');
  const nb = await champs.count();
  const clavierOuvert = () => /mInputShown=true/.test(sh('dumpsys input_method | grep mInputShown || true'));
  for (const r of [DEBOUT, COUCHE]) {
    await tourner(r);
    // Une case amenée aux trois quarts du bas de l'écran (pas sur le bord, réservé aux gestes
    // d'Android), touchée par un vrai toucher d'Android : c'est lui qui fait venir le clavier.
    const champ = champs.nth(Math.floor(nb / 2));
    await champ.evaluate((e) => {
      const r = e.getBoundingClientRect();
      const zone = e.closest('.onglet-document');
      zone.scrollTop += r.top + r.height / 2 - innerHeight * 0.78;
    });
    await dormir(400);
    const b = await champ.boundingBox();
    const dpr = await page.evaluate(() => devicePixelRatio);
    sh(`input tap ${Math.round((b.x + 20) * dpr)} ${Math.round((b.y + b.height / 2) * dpr)}`);
    await dormir(1800);
    const affiche = clavierOuvert();
    const vue = await page.evaluate(() => visualViewport.offsetTop + visualViewport.height);
    const b2 = await champ.boundingBox();
    const bas = b2 ? b2.y + b2.height : 1e9;
    controle(
      affiche && bas <= vue + 1,
      `${r === DEBOUT ? 'debout' : 'couché'} : le clavier s’ouvre et la case touchée en bas reste visible au-dessus (bas de la case ${Math.round(bas)}, partie visible ${Math.round(vue)})`,
    );
    if (affiche) sh('input keyevent 4'); // referme le clavier
    await dormir(800);
  }
  await tourner(DEBOUT);
  const champ = champs.first();
  await toucher(champ);
  await dormir(1000);
  await champ.evaluate((e) => e.select());
  sh('input text "Rue%sdes%sAcacias%s12%sbte%s2,5"');
  await dormir(1200);
  const tape = await champ.inputValue();
  controle(tape === 'Rue des Acacias 12 bte 2,5', `texte tapé au clavier d’Android arrivé tel quel : « ${tape} »`);
  if (clavierOuvert()) sh('input keyevent 4');
  await dormir(600);

  // 3. Une souris branchée.
  console.log('\n3. Souris');
  await toucher(onglet(1));
  await dormir(600);
  const sym = await page.locator('g.symbole-schema').nth(5).boundingBox();
  const souris = (type, x, y, extra = {}) => cdp.send('Input.dispatchMouseEvent', { type, x, y, ...extra });
  await souris('mouseMoved', sym.x + sym.width / 2, sym.y + sym.height / 2);
  await souris('mousePressed', sym.x + sym.width / 2, sym.y + sym.height / 2, { button: 'right', clickCount: 1 });
  await souris('mouseReleased', sym.x + sym.width / 2, sym.y + sym.height / 2, { button: 'right', clickCount: 1 });
  await dormir(500);
  controle((await page.locator('[role="menu"]').count()) > 0, 'clic droit de la souris sur un symbole : le menu s’ouvre');
  await page.keyboard.press('Escape');
  // Ctrl + Z : un symbole posé juste avant, puis retiré au clavier branché.
  await categorie(/^Prises/);
  await toucher(page.locator('.palette-symboles .palette-dessin:not([aria-label^="Dossier"])').first());
  const avantPose = await nbSymboles();
  await toucher(page.locator('circle.emplacement').nth(Math.max(0, await pointVisible())));
  await page.keyboard.press('Escape');
  const avantZ = await nbSymboles();
  await page.keyboard.press('Control+z');
  await dormir(600);
  controle(
    avantZ === avantPose + 1 && (await nbSymboles()) === avantPose,
    `Ctrl + Z au clavier branché retire le symbole posé (${avantPose} → ${avantZ} → ${await nbSymboles()})`,
  );
  await toucher(onglet(2));
  await dormir(800);
  const echelle = () =>
    page.evaluate(() =>
      Number(
        /scale\(([-\d.e]+)\)/.exec(document.querySelector('[data-testid="canevas-plan"] svg > g')?.getAttribute('transform') ?? '')?.[1] ??
          0,
      ),
    );
  const c = await page.locator('[data-testid="canevas-plan"]').boundingBox();
  const e0 = await echelle();
  await souris('mouseMoved', c.x + c.width / 2, c.y + c.height / 2);
  await souris('mouseWheel', c.x + c.width / 2, c.y + c.height / 2, { deltaX: 0, deltaY: -400 });
  await dormir(500);
  const e1 = await echelle();
  controle(e1 > e0, `molette de la souris sur le plan : zoom avant (${e0.toFixed(3)} → ${e1.toFixed(3)})`);

  // 4. Longue séance.
  console.log(`\n4. Longue séance (${TOURS} fois poser puis Annuler)`);
  await toucher(onglet(1));
  await dormir(600);
  await categorie(/^Prises/);
  await toucher(page.locator('.palette-symboles .palette-dessin:not([aria-label^="Dossier"])').first());
  const annuler = page.locator('button.icone').filter({ hasText: 'Annuler' }).first();
  const memoire = () => page.evaluate(() => (performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : 0));
  const elements = () => page.evaluate(() => document.getElementsByTagName('*').length);
  const m0 = await memoire();
  const d0 = await elements();
  const base = await nbSymboles();
  const temps = [];
  let rates = 0;
  for (let i = 0; i < TOURS; i++) {
    const p = await pointVisible();
    const t0 = Date.now();
    await toucher(page.locator('circle.emplacement').nth(Math.max(0, p)), 40);
    const ok = await page
      .waitForFunction((n) => document.querySelectorAll('g.symbole-schema').length > n, base, { timeout: 5000 })
      .then(
        () => true,
        () => false,
      );
    temps.push(Date.now() - t0);
    if (!ok) rates++;
    await toucher(annuler, 40);
    await page.waitForFunction((n) => document.querySelectorAll('g.symbole-schema').length === n, base, { timeout: 5000 }).catch(() => {});
  }
  await page.evaluate(() => new Promise((r) => setTimeout(r, 1500)));
  const m1 = await memoire();
  const d1 = await elements();
  const moy = (l) => Math.round(l.reduce((a, b) => a + b, 0) / l.length);
  const debut = moy(temps.slice(0, 15));
  const fin = moy(temps.slice(-15));
  controle(rates === 0, `${TOURS} poses au doigt réussies (${rates} ratée(s))`);
  controle(fin <= debut * 1.5 + 100, `le geste ne ralentit pas : ${debut} ms au début, ${fin} ms à la fin`);
  controle(m1 <= m0 * 1.5 + 20, `mémoire de la page : ${m0} Mo au début, ${m1} Mo à la fin`);
  controle(d1 <= d0 * 1.1 + 200, `éléments de la page : ${d0} au début, ${d1} à la fin`);
  await page.keyboard.press('Escape');
} catch (e) {
  controle(false, `arrêt de l’essai : ${e.message.split('\n')[0]}`);
}

remettreRotation();
await dormir(1000);
await page
  .evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Fermer l’exemple')?.click())
  .catch(() => {});
await dormir(800);
controle((await page.title()) === titreDepart, `« Fermer l’exemple » rend le dossier de départ (« ${await page.title()} »)`);
controle(erreurs.length === 0, `aucune erreur dans la page${erreurs.length ? ` : ${[...new Set(erreurs)].join(' | ')}` : ''}`);
await remettreStockage(page, stockage).catch(() => {});
const effacees = await effacerSauvegardesEssai(page, sauvegardes).catch(() => 0);
console.log(`\nRemis comme avant : rotation (${rotationAvant}), stockage, ${effacees} sauvegarde(s) d’essai effacée(s).`);
console.log(echecs ? `${echecs} échec(s) sur ${etape} vérifications.` : `Tout est bon (${etape} vérifications).`);
await nav.close();
process.exit(echecs ? 1 : 0);
