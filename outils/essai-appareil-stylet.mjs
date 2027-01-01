// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Le stylet (S Pen) sur le vrai appareil Android (essai du 13/11/2026, jamais fait avant) : de
// vrais événements de stylet envoyés par Android (adb « input stylus »), pas de doigt ni de souris.
// Le stylet n'envoie pas les mêmes signaux que le doigt (pointerType « pen », survol…) :
//   - réglage : le programme reçoit bien un stylet, et où tombe la pointe ;
//   - onglets, guides, « Ouvrir cet exemple » au stylet ;
//   - un symbole choisi dans la bibliothèque puis posé sur plusieurs petits points orange ;
//   - toucher un symbole (choisi), appui long (menu), Annuler au stylet ;
//   - Ajout guidé du début à la fin au stylet ;
//   - plan : mur en deux touchers, puis mur dessiné d'un trait.
// Tout dans un exemple refermé à la fin ; stockage et sauvegardes d'essai remis comme avant.
//   node outils/essai-appareil-stylet.mjs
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
// Déjà ouvert mais derrière une autre appli : ramené devant, sinon les touchers tombent à côté (14 et 18/12/2026).
if (ouvert) sh(`monkey -p ${PAQUET} -c android.intent.category.LAUNCHER 1 > /dev/null 2>&1 || true`);
const { nav, page } = await relierAppareil({ serie, langue: null, relancer: !ouvert });
const titreDepart = await page.title();
const stockage = await lireStockage(page);
const sauvegardes = await listerSauvegardes(page);
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
page.on('dialog', (d) => d.dismiss().catch(() => {}));
// Chaque appui reçu par la page : type (pen, touch, mouse) et position.
await page.evaluate(() => {
  window.__appuis = [];
  addEventListener('pointerdown', (e) => window.__appuis.push({ type: e.pointerType, x: e.clientX, y: e.clientY }), true);
});

// Réglage : de la page (CSS) vers l'écran d'Android (pixels), avec deux touchers de stylet.
let ech = 1;
let ox = 0;
let oy = 0;
const versEcran = (x, y) => [Math.round(x * ech + ox), Math.round(y * ech + oy)];
const dernierAppui = () => page.evaluate(() => window.__appuis.at(-1) ?? null);

/** Toucher de la pointe du stylet au centre d'un élément (appui long : durée en ms). */
async function stylet(cible, long = 0) {
  const el = typeof cible === 'string' ? page.locator(cible).first() : cible;
  await el.scrollIntoViewIfNeeded({ timeout: 2000 }).catch(() => {});
  const b = await el.boundingBox().catch(() => null);
  if (!b) return false;
  const [x, y] = versEcran(b.x + b.width / 2, b.y + b.height / 2);
  sh(long ? `input stylus swipe ${x} ${y} ${x} ${y} ${long}` : `input stylus tap ${x} ${y}`);
  await dormir(450);
  return true;
}
const styletPoint = async (x, y) => {
  const [a, b] = versEcran(x, y);
  sh(`input stylus tap ${a} ${b}`);
  await dormir(350);
};
const trait = async (x1, y1, x2, y2) => {
  const [a, b] = versEcran(x1, y1);
  const [c, d] = versEcran(x2, y2);
  sh(`input stylus swipe ${a} ${b} ${c} ${d} 600`);
  await dormir(500);
};
const bouton = (nom, dans = page) => dans.getByRole('button', { name: nom, exact: true }).first();
const onglet = (i) => page.locator('nav.onglets-principaux button:not([title$="+ 9"])').nth(i);
const nbSymboles = () => page.locator('g.symbole-schema').count();

try {
  console.log('\nRéglage du stylet');
  await page.evaluate(() => document.querySelectorAll('nav.onglets-principaux button')[5].click());
  await dormir(500);
  if (await page.locator('.onglet-extra.guide').count()) await bouton('Retour à l’aide').evaluate((b) => b.click());
  // Deux touchers sur le texte des « Premiers pas » (rien ne s'y passe).
  const zone = await page.locator('#aide').boundingBox();
  const dpr = await page.evaluate(() => devicePixelRatio);
  const essais = [];
  for (const [fx, fy] of [
    [0.25, 0.3],
    [0.75, 0.7],
  ]) {
    const cx = zone.x + zone.width * fx;
    const cy = zone.y + zone.height * fy;
    const X = Math.round(cx * dpr);
    const Y = Math.round(cy * dpr);
    sh(`input stylus tap ${X} ${Y}`);
    await dormir(500);
    essais.push({ X, Y, appui: await dernierAppui() });
  }
  const [a1, a2] = essais;
  const ok = a1.appui && a2.appui && a2.appui.x !== a1.appui.x;
  if (ok) {
    ech = (a2.X - a1.X) / (a2.appui.x - a1.appui.x);
    ox = a1.X - a1.appui.x * ech;
    oy = a1.Y - a1.appui.y * ech;
  }
  controle(
    ok && a1.appui.type === 'pen' && a2.appui.type === 'pen',
    `le programme reçoit un stylet (« ${a1.appui?.type} »), pointe réglée (échelle ${ech.toFixed(3)}, décalage ${Math.round(ox)} × ${Math.round(oy)} px)`,
  );

  console.log('\nOnglets et exemple au stylet');
  await stylet(page.locator('button[title^="Guide : "]').first());
  const guide = (await page.locator('.onglet-extra.guide').count()) === 1;
  await stylet(bouton('Ouvrir cet exemple'));
  await dormir(1200);
  controle(guide && (await bouton('Fermer l’exemple').count()) === 1, 'guide puis « Ouvrir cet exemple » touchés au stylet');
  await stylet(onglet(1));
  await dormir(500);
  const depart = await nbSymboles();
  controle(depart > 0, `onglet du schéma touché au stylet : ${depart} symboles`);

  console.log('\nSymbole posé sur des petits points orange');
  const rail = page.locator('.palette-rail button[aria-pressed]:not(.palette-rail-recueil)');
  const cats = await rail.evaluateAll((l) => l.map((b) => b.getAttribute('aria-label')));
  await stylet(rail.nth(cats.findIndex((c) => /^Prises/.test(c))));
  const prise = page.locator('.palette-symboles .palette-dessin:not([aria-label^="Dossier"])').first();
  const nomPrise = await prise.getAttribute('aria-label');
  await stylet(prise);
  // Points orange visibles, pas cachés par la bibliothèque ou un autre élément.
  const points = await page.locator('circle.emplacement').evaluateAll((l) =>
    l
      .map((c) => {
        const r = c.getBoundingClientRect();
        const x = r.x + r.width / 2;
        const y = r.y + r.height / 2;
        return { x, y, d: r.width, dessus: document.elementFromPoint(x, y) === c };
      })
      .filter((p) => p.dessus),
  );
  const choisis = points.filter((_, i) => i % Math.max(1, Math.floor(points.length / 3)) === 0).slice(0, 3);
  let poses = 0;
  for (const p of choisis) {
    const avant = await nbSymboles();
    await styletPoint(p.x, p.y);
    await dormir(300);
    if ((await nbSymboles()) > avant) poses++;
  }
  await page.keyboard.press('Escape');
  controle(
    choisis.length === 3 && poses === 3,
    `« ${nomPrise} » posé sur ${poses} points orange sur ${choisis.length} (points de ${Math.round(choisis[0]?.d ?? 0)} px de large)`,
  );

  console.log('\nSymbole touché, appui long, Annuler');
  const symbole = page.locator('g.symbole-schema').nth(5);
  await stylet(symbole);
  controle((await page.locator('g.symbole-schema.selectionne').count()) >= 1, 'un symbole touché au stylet est choisi');
  await page.keyboard.press('Escape');
  await stylet(symbole, 900);
  const menu = (await page.locator('[role="menu"]').count()) > 0;
  controle(menu, 'appui long du stylet sur un symbole : le menu s’ouvre');
  await page.keyboard.press('Escape');
  await dormir(300);
  const annuler = page.locator('button.icone').filter({ hasText: 'Annuler' }).first();
  for (let i = 0; i < poses; i++) await stylet(annuler);
  controle(
    (await nbSymboles()) === depart,
    `« Annuler » ${poses} fois au stylet : ${await nbSymboles()} symboles, comme au départ (${depart})`,
  );

  console.log('\nAjout guidé au stylet');
  await stylet(page.locator('.barre-schema').getByRole('button', { name: 'Ajout guidé', exact: true }));
  await stylet('circle.emplacement[data-action="enfant"]');
  const fenetre = page.locator('.fenetre-guide');
  const ratees = [];
  for (const r of [
    '2 pôles',
    '16 A',
    'C',
    '3 kA',
    'Un câble',
    'Encastré sous tube',
    'XVB',
    '3 conducteurs (3G)',
    '2,5 mm²',
    'Prise double',
    'Poser la ligne',
  ])
    if (!(await stylet(bouton(r, fenetre)))) ratees.push(r);
  await dormir(400);
  controle(
    ratees.length === 0 && (await fenetre.count()) === 0 && (await nbSymboles()) > depart,
    `11 réponses au stylet, ligne posée (${depart} → ${await nbSymboles()} symboles)${ratees.length ? ` ; pas trouvé : ${ratees.join(', ')}` : ''}`,
  );

  console.log('\nMurs au stylet');
  await stylet(onglet(2));
  await dormir(800);
  const canevas = await page.locator('[data-testid="canevas-plan"]').boundingBox();
  const cx = canevas.x + canevas.width / 2;
  const cy = canevas.y + canevas.height / 2;
  const traits = () => page.locator('[data-testid="canevas-plan"] svg path, [data-testid="canevas-plan"] svg polygon').count();
  const outilMur = async () => {
    const construction = page.locator('.palette-plan .palette-rail button[aria-label^="Construction"]');
    if ((await construction.getAttribute('aria-pressed')) !== 'true') await stylet(construction);
    await stylet(bouton('Mur', page.locator('.palette-plan')));
  };
  const c0 = await traits();
  await outilMur();
  await styletPoint(cx - 150, cy - 100);
  await styletPoint(cx + 100, cy - 100);
  await page.keyboard.press('Escape');
  const c1 = await traits();
  controle(c1 > c0, `mur posé en deux touchers de stylet (${c1 - c0} traits de plus)`);
  await outilMur();
  await trait(cx - 150, cy + 60, cx + 100, cy + 60);
  await page.keyboard.press('Escape');
  const c2 = await traits();
  controle(c2 - c1 === c1 - c0, `mur dessiné d’un seul trait de stylet (${c2 - c1} traits de plus)`);
  const types = await page.evaluate(() => [...new Set(window.__appuis.map((a) => a.type))]);
  controle(types.length === 1 && types[0] === 'pen', `tous les appuis reçus sont des appuis de stylet (${types.join(', ')})`);
} catch (e) {
  controle(false, `arrêt de l’essai : ${e.message.split('\n')[0]}`);
}

await page
  .evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Fermer l’exemple')?.click())
  .catch(() => {});
await dormir(800);
controle((await page.title()) === titreDepart, `« Fermer l’exemple » rend le dossier de départ (« ${await page.title()} »)`);
controle(erreurs.length === 0, `aucune erreur dans la page${erreurs.length ? ` : ${[...new Set(erreurs)].join(' | ')}` : ''}`);
await remettreStockage(page, stockage).catch(() => {});
const effacees = await effacerSauvegardesEssai(page, sauvegardes).catch(() => 0);
console.log(`\nRemis comme avant : stockage, ${effacees} sauvegarde(s) d’essai effacée(s).`);
console.log(echecs ? `${echecs} échec(s) sur ${etape} vérifications.` : `Tout est bon (${etape} vérifications).`);
await nav.close();
process.exit(echecs ? 1 : 0);
