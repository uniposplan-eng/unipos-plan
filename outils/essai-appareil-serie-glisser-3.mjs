// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Troisième série d'essais jamais faits du glisser, au doigt, sur un appareil Android (nuit du
// 16/11/2026), dans l'exemple du guide « Plan de position », refermé à la fin :
//   - « Plusieurs » dans le schéma du côte à côte : deux points touchés, l'un glissé sur un point
//     orange d'un autre circuit, les deux y partent ; un seul Ctrl + Z remet tout ;
//   - ce même glisser de groupe dans les trois langues, écran couché et debout (simulés) ;
//   - glisser coupé net par Android (touchCancel : appel qui arrive…) : rien ne bouge, plus de fantôme ;
//   - écran tourné (simulé) en plein glisser : le glisser se termine proprement ;
//   - deux glisser à la suite sans attendre : le second marche aussi ;
//   - appui long sans bouger sur un symbole : ni glisser, ni programme figé ;
//   - un disjoncteur glissé : tout son circuit part, autant de circuits après, Ctrl + Z ;
//   - onglet Schéma (pas le côte à côte) : un symbole glissé au doigt, Ctrl + Z.
//   node outils/essai-appareil-serie-glisser-3.mjs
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
// Message d'avant fermé (par sa croix, sans toucher l'écran) : seul celui du geste qui suit est lu.
const effacer = () => page.evaluate(() => document.querySelector('.message button.icone')?.click()).catch(() => {});
async function toucherEn(x, y, appui = 60) {
  await effacer();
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
  await effacer();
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

const francais = /Choisissez|Glissez|glissez|Tout voir|Affichage|Déplacé|déplacés|choisis/;
const restes = () =>
  page.evaluate(() => ({
    fantome: document.querySelectorAll('.fantome, .canevas-traine, .symbole-pris').length,
    orange: document.querySelectorAll('.schema-a-cote circle.emplacement').length,
  }));
const ecrans = {
  couche: {
    width: Math.max(ecran.l, ecran.h),
    height: Math.min(ecran.l, ecran.h),
    screenOrientation: { type: 'landscapePrimary', angle: 90 },
  },
  debout: {
    width: Math.min(ecran.l, ecran.h),
    height: Math.max(ecran.l, ecran.h),
    screenOrientation: { type: 'portraitPrimary', angle: 0 },
  },
};
const simuler = async (nom) => {
  await cdp.send('Emulation.setDeviceMetricsOverride', { ...ecrans[nom], deviceScaleFactor: 0, mobile: true });
  await dormir(900);
};

try {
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
  const liste = [...depart.values()];
  controle(liste.length >= 3, `circuits au départ : ${liste.map((c) => `${c.lettre} ${c.points}`).join(', ')}`);
  const estCircuit = (id) => liste.some((c) => c.dj === id);
  const X = liste.find((c) => c.ids.filter((id) => !estCircuit(id)).length >= 2);
  const Y = liste.find((c) => c !== X);
  const vers = (C) => async (pts) => {
    const z = await zone();
    return pts.filter((p) => p.action === 'enfant' && C.ids.includes(p.parent) && dansZone(p, z)).sort((p, q) => p.y - q.y)[0];
  };
  /** Deux points de X loin des bords, choisis seuls quand on les touche (ni le disjoncteur ni le câble). */
  const deuxPoints = async () => {
    const z = await zone();
    const l = [];
    for (const id of X.ids.filter((id) => !estCircuit(id))) {
      const c = await centre(id);
      if (!c || !dansZone(c, z, 40)) continue;
      await rienChoisir();
      await toucherEn(c.x, c.y);
      if ((await page.locator('.schema-a-cote g.symbole-schema.selectionne').count()) === 1) l.push({ id, ...c });
      await rienChoisir();
      if (l.length === 2) break;
    }
    return l;
  };
  /** Les points `ids` sont-ils dans le circuit C (touché : tout son circuit surligné) ? */
  const sontIci = async (C, ids) => {
    await rienChoisir();
    const c = await centre(C.dj);
    if (!c) return false;
    await toucherEn(c.x, c.y);
    const choisis = await page.locator('.schema-a-cote g.symbole-schema.selectionne').evaluateAll((l) => l.map((g) => g.dataset.noeud));
    await rienChoisir();
    return ids.every((id) => choisis.includes(id));
  };
  const bouton = page.getByRole('button', { name: /^(Plusieurs|Meerdere|Mehrere)$/ }).first();

  // 1 à 9. « Plusieurs » : deux points glissés d'un bloc, trois langues × couché et debout.
  for (const [langue, nomLangue] of [
    ['fr', 'Français'],
    ['nl', 'Nederlands'],
    ['de', 'Deutsch'],
  ]) {
    if (langue !== 'fr') await langueParEcran(nomLangue);
    for (const sens of ['couche', 'debout']) {
      console.log(`\nGroupe glissé : ${nomLangue}, écran ${sens === 'couche' ? 'couché' : 'debout'}`);
      await simuler(sens);
      await toutVoir();
      const pts = await deuxPoints();
      if (pts.length < 2) {
        controle(false, `${langue} ${sens} : pas deux points de ${X.lettre} loin des bords`);
        continue;
      }
      await toucher(bouton);
      await toucherEn(pts[0].x, pts[0].y);
      await toucherEn(pts[1].x, pts[1].y);
      const choisis = await page.locator('.schema-a-cote g.symbole-schema.selectionne').count();
      const annonce = await message();
      const m = await glisserVers(pts[0].id, vers(Y));
      await toucher(bouton);
      await rienChoisir();
      const partis = await sontIci(Y, [pts[0].id, pts[1].id]);
      const r = await restes();
      controle(
        choisis === 2 &&
          /^2\b/.test(annonce) &&
          m.startsWith('2') &&
          m.includes(Y.lettre) &&
          !(langue !== 'fr' && francais.test(annonce + m)) &&
          partis &&
          !r.fantome &&
          !r.orange,
        `${langue}, ${sens} : deux points choisis (« ${annonce.slice(0, 40)}… »), glissés : « ${m} », tous deux dans ${Y.lettre} : ${partis}`,
      );
      if (m.startsWith('2')) {
        await page.keyboard.press('Control+z');
        await dormir(400);
      }
      if (langue === 'fr')
        controle(await sontIci(X, [pts[0].id, pts[1].id]), `${sens} : un seul Ctrl + Z remet les deux points dans ${X.lettre}`);
    }
    await cdp.send('Emulation.clearDeviceMetricsOverride');
    await dormir(700);
  }
  await langueParEcran('Français');
  await toutVoir();

  const pris = (await deuxPoints())[0]?.id;
  if (!pris) throw new Error(`aucun point de ${X.lettre} loin des bords`);

  // 10. Glisser coupé net par Android (touchCancel) : rien ne bouge, plus de fantôme ni de point orange.
  console.log('\nGlisser coupé net');
  {
    const a = await centre(pris);
    await doigt('touchStart', [{ x: a.x, y: a.y, id: 1 }]);
    await trajet(a, { x: a.x + 30, y: a.y + 30 }, 5);
    await dormir(150);
    const cible = await vers(Y)(await pointsOrange());
    if (cible) await trajet({ x: a.x + 30, y: a.y + 30 }, cible, 8);
    const pendant = await restes();
    await doigt('touchCancel', []);
    await dormir(500);
    const r = await restes();
    const ici = await sontIci(X, [pris]);
    controle(
      pendant.orange > 0 && !r.fantome && !r.orange && ici,
      `coupé en plein glisser (${pendant.orange} points orange pendant) : rien ne bouge, plus rien à l’écran (fantôme ${r.fantome}, orange ${r.orange})`,
    );
    const m = await glisserVers(pris, vers(Y));
    controle(m.startsWith(`Déplacé : circuit ${Y.lettre}`), `glisser suivant normal : « ${m} »`);
    if (m.startsWith('Déplacé')) await page.keyboard.press('Control+z');
    await dormir(400);
  }

  // 11. Écran tourné (simulé) en plein glisser : le glisser se termine proprement.
  console.log('\nÉcran tourné en plein glisser');
  {
    await toutVoir();
    await effacer();
    const a = await centre(pris);
    await doigt('touchStart', [{ x: a.x, y: a.y, id: 1 }]);
    await trajet(a, { x: a.x + 30, y: a.y + 30 }, 5);
    await dormir(150);
    const cible = await vers(Y)(await pointsOrange());
    if (cible) await trajet({ x: a.x + 30, y: a.y + 30 }, cible, 8);
    await simuler(ecran.l > ecran.h ? 'debout' : 'couche');
    await doigt('touchMove', [{ x: a.x + 40, y: a.y + 40, id: 1 }]);
    await dormir(200);
    await doigt('touchEnd', []);
    await dormir(600);
    const m = await message();
    if (m.startsWith('Déplacé')) await page.keyboard.press('Control+z');
    await cdp.send('Emulation.clearDeviceMetricsOverride');
    await dormir(900);
    const r = await restes();
    const ici = await sontIci(X, [pris]);
    controle(
      !r.fantome && !r.orange && ici && !m.startsWith('Déplacé'),
      `écran tourné pendant le glisser : arrêté net, point toujours dans ${X.lettre} (« ${m} »)`,
    );
  }

  // 12. Deux glisser à la suite sans attendre : le second marche aussi.
  console.log('\nDeux glisser à la suite');
  {
    await toutVoir();
    const m1 = await glisserVers(pris, vers(Y));
    const m2 = await glisserVers(pris, vers(X));
    controle(
      m1.startsWith(`Déplacé : circuit ${Y.lettre}`) && m2.startsWith(`Déplacé : circuit ${X.lettre}`),
      `aller « ${m1} », retour aussitôt « ${m2} »`,
    );
    for (const m of [m1, m2])
      if (m.startsWith('Déplacé')) {
        await page.keyboard.press('Control+z');
        await dormir(300);
      }
  }

  // 13. Appui long sans bouger : ni glisser ni programme figé.
  console.log('\nAppui long sans bouger');
  {
    await toutVoir();
    const a = await centre(pris);
    await rienChoisir();
    await doigt('touchStart', [{ x: a.x, y: a.y, id: 1 }]);
    await dormir(1200);
    const pendant = await restes();
    await doigt('touchEnd', []);
    await dormir(500);
    await page.keyboard.press('Escape');
    await dormir(300);
    const t0 = Date.now();
    const vivant = await page.evaluate(() => 1 + 1).catch(() => 0);
    const duree = Date.now() - t0;
    const r = await restes();
    controle(
      vivant === 2 && duree < 2000 && !r.fantome && !r.orange && (await sontIci(X, [pris])),
      `appui long de 1,2 s : rien ne bouge, pas figé (pendant : ${pendant.orange} points orange, réponse en ${duree} ms)`,
    );
  }

  // 14 et 15. Un disjoncteur glissé : tout son circuit part avec lui ; Ctrl + Z.
  console.log('\nDisjoncteur glissé');
  {
    await toutVoir();
    const avant = await circuits();
    const m = await glisserVers(Y.dj, async (pts) => {
      const z = await zone();
      // Au tableau, entre deux circuits (pas sous un autre circuit, où il deviendrait une protection de plus).
      const dansUnCircuit = (id) => liste.some((c) => c.ids.includes(id));
      return pts.filter((p) => p.action === 'enfant' && dansZone(p, z, 30) && !dansUnCircuit(p.parent)).sort((p, q) => q.x - p.x)[0];
    });
    await toutVoir();
    const apres = await circuits();
    const tri = (m) =>
      [...m.values()]
        .map((c) => c.points)
        .sort()
        .join();
    controle(
      apres.size === avant.size && tri(avant) === tri(apres) && (await restes()).fantome === 0,
      `disjoncteur ${Y.lettre} glissé (« ${m} ») : ${apres.size} circuits, mêmes points (${[...apres.values()].map((c) => `${c.lettre} ${c.points}`).join(', ')})`,
    );
    if (/^Déplacé/.test(m)) await page.keyboard.press('Control+z');
    await dormir(400);
    await toutVoir();
    const fin = await circuits();
    controle(
      [...fin.values()].every((c) => avant.get(c.lettre)?.points === c.points),
      `Ctrl + Z : circuits comme avant (${[...fin.values()].map((c) => `${c.lettre} ${c.points}`).join(', ')})`,
    );
  }

  // 16 à 18. Onglet Schéma (pas le côte à côte) : un symbole glissé au doigt, puis Ctrl + Z.
  console.log('\nOnglet Schéma');
  {
    await toucher(page.locator('nav.onglets-principaux button:not([title$="+ 9"])').nth(1));
    await dormir(1200);
    await toucher(page.getByRole('button', { name: 'Tout voir', exact: true }).first());
    await dormir(500);
    await effacer();
    const g = page.locator(`g.symbole-schema[data-noeud="${pris}"] .zone-clic`).first();
    const b = await g.boundingBox().catch(() => null);
    if (!b) controle(false, 'symbole introuvable dans l’onglet Schéma');
    else {
      const a = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
      await doigt('touchStart', [{ x: a.x, y: a.y, id: 1 }]);
      await trajet(a, { x: a.x + 20, y: a.y + 20 }, 4);
      await dormir(150);
      const pts = await page.locator('circle.emplacement').evaluateAll((l) =>
        l.map((c) => {
          const r = c.getBoundingClientRect();
          return { action: c.dataset.action, parent: c.dataset.parent, x: r.x + r.width / 2, y: r.y + r.height / 2 };
        }),
      );
      const vue = await page.evaluate(() => ({ l: innerWidth, h: innerHeight }));
      const cible = pts.filter(
        (p) => p.action === 'enfant' && Y.ids.includes(p.parent) && p.x > 60 && p.y > 160 && p.x < vue.l - 60 && p.y < vue.h - 60,
      )[0];
      if (cible) await trajet({ x: a.x + 20, y: a.y + 20 }, cible, 10);
      await dormir(150);
      await doigt('touchEnd', []);
      await dormir(500);
      // Dans l'onglet Schéma, pas de message : le symbole arrivé reste choisi (surligné), plus de point orange.
      const choisi = await page.locator(`g.symbole-schema.selectionne[data-noeud="${pris}"]`).count();
      const restants = await page.locator('circle.emplacement').count();
      const bouge = !!cible && choisi > 0 && restants === 0;
      controle(bouge, `onglet Schéma, au doigt (${pts.length} points orange pendant) : symbole arrivé et choisi, plus de point orange`);
      if (bouge) await page.keyboard.press('Control+z');
      await dormir(400);
    }
    await toucher(page.locator('nav.onglets-principaux button:not([title$="+ 9"])').nth(2));
    await page.waitForSelector('.schema-a-cote g.symbole-schema', { timeout: 8000 });
    await toutVoir();
    const fin = await circuits();
    controle(
      [...depart.values()].every((c) => fin.get(c.lettre)?.points === c.points),
      `fin : chaque circuit retrouve ses points (${[...fin.values()].map((c) => `${c.lettre} ${c.points}`).join(', ')})`,
    );
  }
} catch (e) {
  controle(false, `arrêt de l’essai : ${e.message.split('\n')[0]}`);
}
await cdp.send('Emulation.clearDeviceMetricsOverride').catch(() => {});
await page
  .evaluate(() =>
    [...document.querySelectorAll('button')]
      .find((b) => /^(Fermer l’exemple|Voorbeeld sluiten|Beispiel schließen)$/.test(b.textContent.trim()))
      ?.click(),
  )
  .catch(() => {});
await dormir(800);
controle(erreurs.length === 0, `aucune erreur dans la page${erreurs.length ? ` : ${[...new Set(erreurs)].join(' | ')}` : ''}`);
await remettreStockage(page, stockage, { recharger: false }).catch(() => {}); // son dossier reste ouvert
const effacees = await effacerSauvegardesEssai(page, sauvegardes).catch(() => 0);
console.log(`\nRemis comme avant : stockage, ${effacees} sauvegarde(s) d’essai effacée(s).`);
console.log(echecs ? `${echecs} échec(s) sur ${etape} vérifications.` : `Tout est bon (${etape} vérifications).`);
await nav.close();
process.exit(echecs ? 1 : 0);
