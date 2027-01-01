// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Touche Retour d'Android sur l'appareil (nuit du 16 au 17/11/2026 : elle met maintenant le programme
// en arrière-plan au lieu de le fermer) : en plein glisser du côte à côte (le glisser s'arrête, rien
// ne bouge), avec la configuration ouverte (même dossier au retour), dix fois de suite (même
// processus, aucun plantage, aucune question de reprise). Dans l'exemple « Plan de position ».
//   node outils/essai-appareil-retour.mjs
import { effacerSauvegardesEssai, lireStockage, listerSauvegardes, relierAppareil, remettreStockage, serieAppareil } from './appareil.mjs';

const serie = serieAppareil();
if (!serie) {
  console.log('Aucun appareil branché et autorisé (adb devices).');
  process.exit(1);
}
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
let echecs = 0;
let etape = 0;
const controle = (ok, texte) => {
  etape++;
  if (!ok) echecs++;
  console.log(`  ${ok ? 'OK    ' : 'ÉCHEC '} ${etape}. ${texte}`);
  return ok;
};

const { nav, page } = await relierAppareil({ serie, langue: null, relancer: false });
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
page.on('console', (m) => m.type() === 'error' && erreurs.push(`(console) ${m.text().slice(0, 160)}`));
page.on('dialog', (d) => d.dismiss().catch(() => {}));
const cdp = await page.context().newCDPSession(page);
if (await page.locator('[role="dialog"]').count()) {
  console.log('Une fenêtre attend une réponse sur l’appareil (« Reprendre le travail »…) : y répondre d’abord.');
  await nav.close();
  process.exit(1);
}
const stockage = await lireStockage(page);
const sauvegardes = await listerSauvegardes(page);
const ecran = await page.evaluate(() => ({ l: innerWidth, h: innerHeight }));
console.log(`Appareil ${serie}, écran ${ecran.l} × ${ecran.h}`);

const doigt = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
async function toucherEn(x, y, appui = 60) {
  await doigt('touchStart', [{ x, y, id: 1 }]);
  await dormir(appui);
  await doigt('touchEnd', []);
  await dormir(300);
}
async function toucher(cible) {
  const el = typeof cible === 'string' ? page.locator(cible).first() : cible;
  await el.scrollIntoViewIfNeeded({ timeout: 2000 }).catch(() => {});
  const b = await el.boundingBox().catch(() => null);
  if (!b) return false;
  await toucherEn(b.x + b.width / 2, b.y + b.height / 2);
  return true;
}
async function trajet(a, b, n = 10, pause = 30) {
  for (let i = 1; i <= n; i++) {
    await dormir(pause);
    await doigt('touchMove', [{ x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n, id: 1 }]);
  }
}
const message = async () =>
  (
    (await page
      .locator('.message')
      .last()
      .textContent({ timeout: 1500 })
      .catch(() => '')) ?? ''
  ).trim();
const centre = async (noeud) => {
  const b = await page.locator(`.schema-a-cote g.symbole-schema[data-noeud="${noeud}"] .zone-clic`).first().boundingBox();
  return b && { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};
const zone = () => page.locator('.schema-a-cote .canevas').boundingBox();
const dansZone = (p, z, marge = 50) =>
  p.x > z.x + marge && p.x < z.x + z.width - marge && p.y > z.y + marge && p.y < z.y + z.height - marge;
const rienChoisir = async () => {
  await page.keyboard.press('Escape');
  await dormir(250);
};
const toutVoir = async () => {
  await toucher('.zoom-a-cote button.icone');
  await dormir(300);
};
const pointsOrange = () =>
  page.locator('.schema-a-cote circle.emplacement').evaluateAll((l) =>
    l.map((c) => {
      const r = c.getBoundingClientRect();
      return { action: c.dataset.action, parent: c.dataset.parent, x: r.x + r.width / 2, y: r.y + r.height / 2 };
    }),
  );
/** Disjoncteurs (ou câbles) qui montrent tout un circuit : lettre, nombre de points sur le plan, éléments. */
async function circuits() {
  const noeuds = await page.locator('.schema-a-cote g.symbole-schema').evaluateAll((l) => l.map((g) => g.dataset.noeud));
  const liste = new Map();
  for (const n of noeuds) {
    await rienChoisir();
    const c = await centre(n);
    if (!c) continue;
    await toucherEn(c.x, c.y);
    const m = /^Circuit ([^\s,:]+) : (\d+|aucun)/.exec(await message());
    if (m && !liste.has(m[1])) {
      const ids = await page.locator('.schema-a-cote g.symbole-schema.selectionne').evaluateAll((l) => l.map((g) => g.dataset.noeud));
      liste.set(m[1], { lettre: m[1], dj: n, points: Number(m[2]) || 0, ids });
    }
  }
  await rienChoisir();
  return liste;
}
/** Langue choisie au doigt dans Extra › Configuration › Langue (sans recharger : l'exemple reste ouvert). */
async function langueParEcran(nom) {
  await toucher(page.locator('nav.onglets-principaux button:not([title$="+ 9"])').nth(5));
  await page.waitForSelector('.onglet-extra', { timeout: 5000 });
  await toucher(page.getByRole('button', { name: /^(Configuration|Configuratie|Konfiguration)$/ }).first());
  await page.waitForSelector('.fenetre-configuration', { timeout: 5000 });
  await toucher(
    page
      .locator('.config-onglets button')
      .filter({ hasText: /^(Langue|Taal|Sprache)$/ })
      .first(),
  );
  await toucher(page.locator('.fenetre-configuration button').filter({ hasText: nom }).first());
  await dormir(500);
  await page.keyboard.press('Escape');
  await dormir(300);
  await toucher(page.locator('nav.onglets-principaux button:not([title$="+ 9"])').nth(2));
  await page.waitForSelector('.schema-a-cote g.symbole-schema', { timeout: 8000 });
}
/** Glisse `pris` au doigt jusqu'à `ou` (point, ou fonction qui le choisit parmi les points orange) et lâche ; renvoie le message. */
async function glisserVers(pris, ou) {
  const a = await centre(pris);
  await doigt('touchStart', [{ x: a.x, y: a.y, id: 1 }]);
  await trajet(a, { x: a.x + 20, y: a.y + 20 }, 4);
  await dormir(150);
  const cible = typeof ou === 'function' ? await ou(await pointsOrange()) : ou;
  if (cible) await trajet({ x: a.x + 20, y: a.y + 20 }, cible, 10);
  await dormir(150);
  await doigt('touchEnd', []);
  await dormir(450);
  return message();
}

import { execFileSync } from 'node:child_process';
import { ADB, PAQUET } from './appareil.mjs';
const sh = (c) => execFileSync(ADB, ['-s', serie, 'shell', c], { encoding: 'utf8', timeout: 300000 }).trim();
const devant = () => sh('dumpsys window | grep mCurrentFocus || true').includes(PAQUET);
const retour = async () => {
  sh('input keyevent KEYCODE_BACK');
  await dormir(1500);
};
const revenir = async () => {
  sh(`monkey -p ${PAQUET} -c android.intent.category.LAUNCHER 1 > /dev/null 2>&1 || true`);
  await dormir(1800);
};
const restes = () =>
  page.evaluate(() => ({
    fantome: document.querySelectorAll('.symbole-fantome, .canevas-traine, .symbole-pris').length,
    orange: document.querySelectorAll('.schema-a-cote circle.emplacement').length,
  }));

try {
  sh('logcat -b crash -c');
  const pid = sh(`pidof ${PAQUET} || true`);
  console.log('\nOuverture de l’exemple');
  await toucher(page.locator('nav.onglets-principaux button:not([title$="+ 9"])').nth(5));
  await page.waitForSelector('.onglet-extra', { timeout: 5000 });
  if (await page.locator('.onglet-extra.guide').count()) await toucher(page.getByRole('button', { name: 'Retour à l’aide', exact: true }));
  await toucher(
    page
      .locator('button[title^="Guide : "]')
      .filter({ hasText: /^Plan de position$/ })
      .first(),
  );
  await toucher(page.getByRole('button', { name: 'Ouvrir cet exemple', exact: true }));
  await dormir(1500);
  if (
    !(await page
      .locator('[data-testid="canevas-plan"]')
      .isVisible()
      .catch(() => false))
  )
    await toucher(page.locator('nav.onglets-principaux button:not([title$="+ 9"])').nth(2));
  await page.waitForSelector('[data-testid="canevas-plan"]', { timeout: 8000 });
  if (!(await page.locator('.schema-a-cote').count())) await toucher(page.getByRole('button', { name: 'Côte à côte', exact: true }));
  await page.waitForSelector('.schema-a-cote g.symbole-schema', { timeout: 8000 });
  await toutVoir();
  const depart = await circuits();
  const titre = await page.title();

  // 1. Retour en plein glisser : le programme passe derrière, le glisser s'arrête, rien ne bouge.
  console.log('\nRetour en plein glisser');
  {
    const liste = [...depart.values()];
    const X = liste.find((c) => c.points >= 2);
    const z = await zone();
    let pris = null;
    for (const id of X.ids.filter((id) => !liste.some((c) => c.dj === id))) {
      const c = await centre(id);
      if (c && dansZone(c, z, 40)) {
        pris = { id, ...c };
        break;
      }
    }
    await doigt('touchStart', [{ x: pris.x, y: pris.y, id: 1 }]);
    await trajet(pris, { x: pris.x + 60, y: pris.y + 40 }, 8);
    const pendant = await restes();
    await retour();
    const derriere = !devant();
    // Programme derrière : un toucher envoyé maintenant n'aurait jamais de réponse (essai bloqué).
    // Au retour, le doigt est levé (comme Android, qui annule le toucher en cours).
    await revenir();
    await Promise.race([doigt('touchCancel', []), dormir(2000)]).catch(() => {});
    await dormir(300);
    const r = await restes();
    await toutVoir();
    const apres = await circuits();
    const pareil = [...depart.values()].every((c) => apres.get(c.lettre)?.points === c.points);
    controle(
      pendant.orange > 0 && derriere && devant() && !r.fantome && !r.orange && pareil,
      `Retour pendant un glisser (${pendant.orange} points orange) : programme passé derrière (${derriere}), revenu, rien de pris ni de déplacé (${[...apres.values()].map((c) => `${c.lettre} ${c.points}`).join(', ')})`,
    );
  }

  // 2. Retour avec la configuration ouverte : au retour, même dossier, la page répond.
  console.log('\nRetour avec une fenêtre ouverte');
  {
    await toucher(page.locator('nav.onglets-principaux button:not([title$="+ 9"])').nth(5));
    await page.waitForSelector('.onglet-extra', { timeout: 5000 });
    await toucher(page.getByRole('button', { name: 'Configuration', exact: true }).first());
    const ouverte = await page
      .locator('.fenetre-configuration')
      .isVisible()
      .catch(() => false);
    await retour();
    const derriere = !devant();
    await revenir();
    const encore = await page
      .locator('.fenetre-configuration')
      .isVisible()
      .catch(() => false);
    controle(
      ouverte && derriere && devant() && (await page.title()) === titre,
      `Retour, configuration ouverte : passé derrière (${derriere}), revenu sur « ${await page.title()} », fenêtre ${encore ? 'toujours ouverte' : 'fermée'}`,
    );
    await page.keyboard.press('Escape');
    await dormir(300);
    await toucher(page.locator('nav.onglets-principaux button:not([title$="+ 9"])').nth(2));
  }

  // 3. Dix fois Retour puis retour dans l'appli : même processus, aucun plantage, aucune question de reprise.
  console.log('\nDix fois Retour');
  {
    let derrieres = 0;
    for (let i = 0; i < 10; i++) {
      await retour();
      if (!devant()) derrieres++;
      await revenir();
    }
    const pid2 = sh(`pidof ${PAQUET} || true`);
    const crash = sh('logcat -d -b crash || true')
      .split('\n')
      .filter((l) => l && !l.startsWith('---------'));
    const fenetres = await page.locator('[role="dialog"]').count();
    controle(
      derrieres === 10 && pid2 === pid && !crash.length && !fenetres && (await page.title()) === titre,
      `10 fois Retour : ${derrieres} fois derrière, même processus (${pid} → ${pid2}), ${crash.length} ligne(s) de plantage, ${fenetres} fenêtre ouverte, toujours « ${await page.title()} »`,
    );
  }
} catch (e) {
  controle(false, `arrêt de l’essai : ${e.message.split('\n')[0]}`);
}
if (!devant()) await revenir();
await page
  .evaluate(() =>
    [...document.querySelectorAll('button')]
      .find((b) => /^(Fermer l’exemple|Voorbeeld sluiten|Beispiel schließen)$/.test(b.textContent.trim()))
      ?.click(),
  )
  .catch(() => {});
await dormir(800);
controle(erreurs.length === 0, `aucune erreur dans la page${erreurs.length ? ` : ${[...new Set(erreurs)].join(' | ')}` : ''}`);
await remettreStockage(page, stockage, { recharger: false }).catch(() => {});
const effacees = await effacerSauvegardesEssai(page, sauvegardes).catch(() => 0);
console.log(`\nRemis comme avant : stockage, ${effacees} sauvegarde(s) d’essai effacée(s).`);
console.log(echecs ? `${echecs} échec(s) sur ${etape} vérifications.` : `Tout est bon (${etape} vérifications).`);
await nav.close();
process.exit(echecs ? 1 : 0);
