// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Essai sur le vrai appareil Android branché (16/11/2026) : essais jamais faits du glisser dans le
// schéma du côte à côte, dans l'exemple du guide « Plan de position » ouvert par-dessus le dossier de
// l'utilisateur et refermé à la fin (son dossier reste ouvert : pas de rechargement de la page).
//   - stylet : survol d'un symbole (bulle), puis glisser au stylet vers un autre circuit ;
//   - le plan suit : points du plan comptés dans chaque circuit avant et après ;
//   - Ctrl + Z puis Ctrl + Y ;
//   - doigt tenu immobile 0,8 s sur un symbole, puis glissé : pas de menu, le glisser marche ;
//   - deuxième doigt pendant un glisser : le glisser est annulé, rien ne bouge ;
//   - doigt amené au bord : le schéma défile, puis ramené loin de tout point : rien ne bouge ;
//   - fluidité : 40 mouvements du doigt, le dessin suit (écart, tâches longues) ;
//   - zoom fort puis glisser précis ;
//   - menu « Affichage » au doigt (dans l'écran, cases assez grandes, fermeture) ;
//   - écran couché (simulé, l'appareil n'est pas tourné) : barre sur une ligne, cases visibles.
//   node outils/essai-appareil-glisser.mjs
import { execFileSync } from 'node:child_process';
import {
  ADB,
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
const sh = (c) => (process.env.NAVIGATEUR ? '' : execFileSync(ADB, ['-s', serie, 'shell', c], { encoding: 'utf8', timeout: 300000 }));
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
const titreDepart = await page.title();
const ecran = await page.evaluate(() => ({ l: innerWidth, h: innerHeight }));
console.log(`Appareil ${serie}, écran ${ecran.l} × ${ecran.h}, dossier ouvert : « ${titreDepart} »`);

// ----- Gestes -----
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
/** Doigt (ou stylet) qui va de a à b en n pas, de `pause` ms chacun. */
async function trajet(envoyer, a, b, n = 10, pause = 30) {
  for (let i = 1; i <= n; i++) {
    await dormir(pause);
    await envoyer(a.x + ((b.x - a.x) * i) / n, a.y + ((b.y - a.y) * i) / n);
  }
}
const doigtVers = (x, y) => doigt('touchMove', [{ x, y, id: 1 }]);
const stylet = (type, x, y, boutons) =>
  cdp.send('Input.dispatchMouseEvent', {
    type,
    x,
    y,
    button: type === 'mouseMoved' && !boutons ? 'none' : 'left',
    buttons: boutons,
    clickCount: type === 'mouseMoved' ? 0 : 1,
    pointerType: 'pen',
  });

// ----- Lecture de la page -----
const bouton = (nom) => page.getByRole('button', { name: nom, exact: true }).first();
const onglet = (nom) => page.locator('nav.onglets-principaux button').filter({ hasText: nom }).first();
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
const vueSchema = () => page.locator('.schema-a-cote .canevas-svg > g').first().getAttribute('transform');
const toutVoir = async () => {
  await toucher('.zoom-a-cote button[aria-label="Tout voir"]');
  await dormir(300);
};
const rienChoisir = async () => {
  await page.keyboard.press('Escape');
  await dormir(300);
};
/**
 * Touche un symbole du schéma (rien de choisi) : lettre du circuit et nombre de points sur le plan ;
 * `tout` : c'était le disjoncteur (ou le câble), qui montre tout le circuit (`ids` : ses éléments).
 */
async function circuitDe(noeud) {
  await rienChoisir();
  const c = await centre(noeud);
  if (!c) return null;
  await toucherEn(c.x, c.y);
  const m = /Circuit ([^\s,]+)(, point \d+)? : (\d+|aucun|pas)/.exec(await message());
  const ids = await page.locator('.schema-a-cote g.symbole-schema.selectionne').evaluateAll((l) => l.map((g) => g.dataset.noeud));
  await rienChoisir();
  return m ? { lettre: m[1], tout: !m[2], points: Number(m[3]) || 0, ids, dj: noeud } : null;
}
/** Points orange affichés (pendant un glisser). */
const pointsOrange = () =>
  page.locator('.schema-a-cote circle.emplacement').evaluateAll((l) =>
    l.map((c) => {
      const r = c.getBoundingClientRect();
      return { action: c.dataset.action, parent: c.dataset.parent, x: r.x + r.width / 2, y: r.y + r.height / 2 };
    }),
  );
const zone = () => page.locator('.schema-a-cote .canevas').boundingBox();
/** Point « enfant » d'un élément du circuit (son câble), loin des bords de la zone. */
async function pointDans(circuit, points) {
  const z = await zone();
  return points
    .filter(
      (p) =>
        p.action === 'enfant' &&
        circuit.ids.includes(p.parent) &&
        p.x > z.x + 50 &&
        p.x < z.x + z.width - 50 &&
        p.y > z.y + 50 &&
        p.y < z.y + z.height - 50,
    )
    .sort((p, q) => p.y - q.y)[0];
}

try {
  // 1. Exemple du guide « Plan de position », côte à côte.
  console.log('\nOuverture de l’exemple');
  await toucher(onglet('Extra'));
  await page.waitForSelector('.onglet-extra', { timeout: 5000 });
  if (await page.locator('.onglet-extra.guide').count()) await toucher(bouton('Retour à l’aide'));
  await toucher(
    page
      .locator('button[title^="Guide : "]')
      .filter({ hasText: /^Plan de position$/ })
      .first(),
  );
  await toucher(bouton('Ouvrir cet exemple'));
  await dormir(1500);
  if (
    !(await page
      .locator('[data-testid="canevas-plan"]')
      .isVisible()
      .catch(() => false))
  )
    await toucher(onglet('Plan'));
  await page.waitForSelector('[data-testid="canevas-plan"]', { timeout: 8000 });
  const coteAuDepart = (await page.locator('.schema-a-cote').count()) > 0;
  if (!coteAuDepart) await toucher(bouton('Côte à côte'));
  await page.waitForSelector('.schema-a-cote g.symbole-schema', { timeout: 8000 });
  controle((await bouton('Fermer l’exemple').count()) === 1, 'exemple ouvert, plan et schéma côte à côte');
  await toutVoir();

  // Deux circuits : X (celui du premier symbole du schéma qui a des points sur le plan) et Y.
  const noeuds = await page.locator('.schema-a-cote g.symbole-schema').evaluateAll((l) => l.map((g) => g.dataset.noeud));
  const circuits = new Map();
  for (const n of noeuds.slice(0, 60)) {
    if (circuits.size >= 3) break;
    const c = await circuitDe(n);
    if (c?.tout && !circuits.has(c.lettre)) circuits.set(c.lettre, c);
  }
  const liste = [...circuits.values()];
  const X = liste.find((c) => c.points >= 2);
  const Y = liste.find((c) => c !== X);
  if (!controle(!!X && !!Y, `circuits trouvés : ${liste.map((c) => `${c.lettre} (${c.points} points)`).join(', ')}`))
    throw new Error('circuits introuvables');
  /** Le haut de la colonne de X : le bout d'une ligne (le disjoncteur est en bas). */
  const hautDe = async (c) =>
    page.locator('.schema-a-cote g.symbole-schema').evaluateAll(
      (l, ids) =>
        l
          .filter((g) => ids.includes(g.dataset.noeud))
          .map((g) => ({ n: g.dataset.noeud, y: g.getBoundingClientRect().top }))
          .sort((a, b) => a.y - b.y)[0]?.n,
      c.ids,
    );
  const pris = await hautDe(X);

  // 2. Stylet : survol d'un symbole (bulle), puis glisser au stylet vers Y.
  console.log('\nStylet');
  {
    const a = await centre(pris);
    await stylet('mouseMoved', a.x - 40, a.y - 40, 0);
    await trajet((x, y) => stylet('mouseMoved', x, y, 0), { x: a.x - 40, y: a.y - 40 }, a, 5);
    await dormir(700);
    const bulle = (
      (await page
        .locator('.bulle-symbole')
        .first()
        .textContent({ timeout: 800 })
        .catch(() => '')) ?? ''
    ).trim();
    controle(bulle.length > 0, `stylet au-dessus d’un symbole, sans toucher : bulle « ${bulle.slice(0, 60)} »`);
    await stylet('mousePressed', a.x, a.y, 1);
    await trajet((x, y) => stylet('mouseMoved', x, y, 1), a, { x: a.x + 20, y: a.y + 20 }, 4);
    await dormir(200);
    const pts = await pointsOrange();
    const cible = await pointDans(Y, pts);
    const bulleCachee = (await page.locator('.bulle-symbole').count()) === 0;
    controle(pts.length > 0 && !!cible && bulleCachee, `symbole pris au stylet : ${pts.length} points orange, plus de bulle`);
    if (cible) {
      await trajet((x, y) => stylet('mouseMoved', x, y, 1), { x: a.x + 20, y: a.y + 20 }, { x: cible.x + 3, y: cible.y + 2 }, 12);
      await dormir(200);
      const proche = await page.locator('.schema-a-cote circle.emplacement-proche').count();
      await stylet('mouseReleased', cible.x + 3, cible.y + 2, 0);
      await dormir(500);
      const m = await message();
      controle(proche === 1 && m.startsWith(`Déplacé : circuit ${Y.lettre}`), `lâché au stylet dans ${Y.lettre} : « ${m} »`);
    } else await stylet('mouseReleased', a.x + 20, a.y + 20, 0);
    controle((await page.locator('.schema-a-cote circle.emplacement').count()) === 0, 'après le lâcher : plus de point orange');
  }

  // 3. Le plan suit : les points du plan comptés dans X et Y.
  {
    const x2 = await circuitDe(pris);
    const y2 = await circuitDe(Y.dj);
    const dx = X.points - (await circuitDe(X.dj)).points;
    controle(
      x2?.lettre === Y.lettre && y2 && y2.points - Y.points === dx && dx >= 0,
      `plan : ${X.lettre} ${X.points} → ${X.points - dx} points, ${Y.lettre} ${Y.points} → ${y2?.points} (le symbole déplacé y est compté)`,
    );
  }

  // 3 bis. Un point d'une ligne touché : lui seul, pas tout le circuit (16/11/2026 soir).
  {
    const c = await centre(pris);
    await rienChoisir();
    await toucherEn(c.x, c.y);
    const m = await message();
    const surligne = await page.locator('.schema-a-cote g.symbole-schema.selectionne').count();
    await rienChoisir();
    controle(/^Circuit \S+, point \d+ : /.test(m) && surligne === 1, `point touché seul : « ${m} », ${surligne} symbole surligné`);
  }

  // 4. Ctrl + Z, puis Ctrl + Y.
  await page.keyboard.press('Control+z');
  await dormir(500);
  controle((await circuitDe(pris))?.lettre === X.lettre, `Ctrl + Z : revenu dans ${X.lettre}`);
  await page.keyboard.press('Control+y');
  await dormir(500);
  controle((await circuitDe(pris))?.lettre === Y.lettre, `Ctrl + Y : de nouveau dans ${Y.lettre}`);
  await page.keyboard.press('Control+z');
  await dormir(500);
  await toutVoir();

  // 5. Doigt tenu immobile 0,8 s, puis glissé : pas de menu, le glisser marche.
  console.log('\nDoigt tenu, puis glissé');
  {
    const a = await centre(pris);
    await doigt('touchStart', [{ x: a.x, y: a.y, id: 1 }]);
    await dormir(800);
    const menu = await page.locator('.menu-rapide, [role="menu"]').count();
    await trajet(doigtVers, a, { x: a.x + 20, y: a.y + 20 }, 4);
    await dormir(200);
    const cible = await pointDans(Y, await pointsOrange());
    if (cible) {
      await trajet(doigtVers, { x: a.x + 20, y: a.y + 20 }, { x: cible.x + 4, y: cible.y + 3 }, 10);
      await dormir(200);
    }
    await doigt('touchEnd', []);
    await dormir(500);
    const m = await message();
    controle(
      menu === 0 && !!cible && m.startsWith(`Déplacé : circuit ${Y.lettre}`),
      `doigt tenu 0,8 s puis glissé : pas de menu, « ${m} »`,
    );
    await page.keyboard.press('Control+z');
    await dormir(500);
    controle((await circuitDe(pris))?.lettre === X.lettre, `Ctrl + Z : revenu dans ${X.lettre}`);
  }

  // 5 bis. Glissé au doigt et lâché sur le disjoncteur de Y : au bout de Y.
  console.log('\nLâché sur un disjoncteur');
  {
    await toutVoir();
    const a = await centre(pris);
    const d = await centre(Y.dj);
    await doigt('touchStart', [{ x: a.x, y: a.y, id: 1 }]);
    await trajet(doigtVers, a, { x: a.x + 20, y: a.y + 20 }, 4);
    await trajet(doigtVers, { x: a.x + 20, y: a.y + 20 }, d, 12);
    await dormir(200);
    const marque = await page.locator(`.schema-a-cote g.symbole-schema.cible-depot[data-noeud="${Y.dj}"]`).count();
    await doigt('touchEnd', []);
    await dormir(500);
    const m = await message();
    controle(
      marque === 1 && m.startsWith(`Déplacé : circuit ${Y.lettre}`),
      `lâché sur le disjoncteur de ${Y.lettre} (marqué en orange) : « ${m} »`,
    );
    await page.keyboard.press('Control+z');
    await dormir(500);
    controle((await circuitDe(pris))?.lettre === X.lettre, `Ctrl + Z : revenu dans ${X.lettre}`);
  }

  // 6. Deuxième doigt pendant un glisser : annulé, rien ne bouge (les deux doigts zooment).
  console.log('\nDeuxième doigt pendant le glisser');
  {
    await toutVoir();
    const a = await centre(pris);
    const avant = await vueSchema();
    await doigt('touchStart', [{ x: a.x, y: a.y, id: 1 }]);
    await trajet(doigtVers, a, { x: a.x + 30, y: a.y + 20 }, 4);
    await dormir(150);
    const pendant = await page.locator('.schema-a-cote circle.emplacement').count();
    const p1 = { x: a.x + 30, y: a.y + 20 };
    const z = await zone();
    const p2 = { x: z.x + z.width / 2, y: z.y + z.height / 2 };
    await doigt('touchStart', [
      { ...p1, id: 1 },
      { ...p2, id: 2 },
    ]);
    for (let i = 1; i <= 6; i++) {
      await dormir(30);
      await doigt('touchMove', [
        { x: p1.x - i * 8, y: p1.y - i * 8, id: 1 },
        { x: p2.x + i * 8, y: p2.y + i * 8, id: 2 },
      ]);
    }
    await doigt('touchEnd', []);
    await dormir(500);
    const apres = await page.locator('.schema-a-cote circle.emplacement').count();
    const c = await circuitDe(pris);
    controle(
      pendant > 0 && apres === 0 && c?.lettre === X.lettre && (await vueSchema()) !== avant,
      `deuxième doigt : glisser annulé (${pendant} → ${apres} points orange), symbole resté dans ${c?.lettre}, les deux doigts ont zoomé`,
    );
  }

  // 7. Doigt amené au bord : le schéma défile ; ramené loin de tout point : rien ne bouge.
  console.log('\nBord du schéma');
  {
    await toutVoir();
    const a = await centre(pris);
    const z = await zone();
    await doigt('touchStart', [{ x: a.x, y: a.y, id: 1 }]);
    await trajet(doigtVers, a, { x: a.x + 20, y: a.y + 20 }, 4);
    const bord = { x: z.x + z.width / 2, y: z.y + z.height - 8 };
    await trajet(doigtVers, { x: a.x + 20, y: a.y + 20 }, bord, 8);
    const v1 = await vueSchema();
    await dormir(700);
    const v2 = await vueSchema();
    // Endroit à plus de 90 px de tout point orange.
    const pts = await pointsOrange();
    let loin = null;
    for (let y = z.y + 60; y < z.y + z.height - 60 && !loin; y += 20)
      for (let x = z.x + 60; x < z.x + z.width - 60 && !loin; x += 20)
        if (pts.every((p) => Math.hypot(p.x - x, p.y - y) > 90)) loin = { x, y };
    if (loin) await trajet(doigtVers, bord, loin, 10);
    await dormir(200);
    const proche = await page.locator('.schema-a-cote circle.emplacement-proche').count();
    await doigt('touchEnd', []);
    await dormir(400);
    controle(v1 !== v2, 'doigt au bord du schéma : le schéma défile tout seul');
    controle(
      !!loin && proche === 0 && (await circuitDe(pris))?.lettre === X.lettre,
      'ramené loin des points orange et lâché : rien ne bouge',
    );
  }

  // 8. Fluidité : 40 mouvements du doigt, le dessin suit.
  console.log('\nFluidité');
  {
    await toutVoir();
    const a = await centre(pris);
    await page.evaluate(() => {
      window.__longues = 0;
      try {
        window.__obs = new PerformanceObserver((l) => (window.__longues += l.getEntries().filter((e) => e.duration > 100).length));
        window.__obs.observe({ type: 'longtask' });
      } catch {
        window.__longues = -1;
      }
    });
    await doigt('touchStart', [{ x: a.x, y: a.y, id: 1 }]);
    const t0 = Date.now();
    const fin = { x: a.x + 160, y: a.y - 120 };
    await trajet(doigtVers, a, fin, 40, 16);
    const duree = Date.now() - t0;
    await dormir(100);
    // Le dessin suit : son centre est au-dessus du doigt (décalé exprès vers le haut), à la même abscisse.
    const f = await page
      .locator('.schema-a-cote .symbole-fantome')
      .first()
      .boundingBox()
      .catch(() => null);
    const longues = await page.evaluate(() => (window.__obs?.disconnect(), window.__longues));
    await page.keyboard.press('Escape');
    await doigt('touchEnd', []);
    await dormir(400);
    const ecart = f ? Math.abs(f.x + f.width / 2 - fin.x) : Infinity;
    controle(
      ecart < 6 && f.y + f.height <= fin.y + 2 && longues <= 2,
      `40 mouvements en ${duree} ms : dessin à ${Math.round(ecart)} px du doigt, juste au-dessus ; ${longues} tâche(s) de plus de 0,1 s`,
    );
    controle((await circuitDe(pris))?.lettre === X.lettre, 'Échap pendant le glisser : annulé, rien n’a bougé');
  }

  // 9. Zoom fort (curseur au doigt), puis glisser précis vers un point voisin.
  console.log('\nZoom fort');
  {
    await toutVoir();
    const curseur = await page.locator('.zoom-a-cote input[type="range"]').boundingBox();
    const v0 = await vueSchema();
    await doigt('touchStart', [{ x: curseur.x + curseur.width / 2, y: curseur.y + curseur.height / 2, id: 1 }]);
    await trajet(
      doigtVers,
      { x: curseur.x + curseur.width / 2, y: curseur.y + curseur.height / 2 },
      { x: curseur.x + curseur.width * 0.85, y: curseur.y + curseur.height / 2 },
      6,
    );
    await doigt('touchEnd', []);
    await dormir(400);
    const echelle = (v) => Number(/scale\(([\d.]+)/.exec(v ?? '')?.[1] ?? 0);
    controle(
      echelle(await vueSchema()) > echelle(v0) * 1.5,
      `curseur de zoom glissé au doigt : échelle ${echelle(v0).toFixed(1)} → ${echelle(await vueSchema()).toFixed(1)}`,
    );
    // Puis « Tout voir » et zoom à deux doigts écartés autour du symbole : il reste en vue, en gros.
    await toutVoir();
    const s0 = await centre(pris);
    await doigt('touchStart', [
      { x: s0.x - 15, y: s0.y, id: 1 },
      { x: s0.x + 15, y: s0.y, id: 2 },
    ]);
    for (let i = 1; i <= 10; i++) {
      await dormir(30);
      await doigt('touchMove', [
        { x: s0.x - 15 - i * 7, y: s0.y, id: 1 },
        { x: s0.x + 15 + i * 7, y: s0.y, id: 2 },
      ]);
    }
    await doigt('touchEnd', []);
    await dormir(500);
    console.log(`  zoom à deux doigts autour du symbole : échelle ${echelle(await vueSchema()).toFixed(1)}`);
    const a = await centre(pris);
    const z = await zone();
    if (a && a.x > z.x + 50 && a.x < z.x + z.width - 50 && a.y > z.y + 50 && a.y < z.y + z.height - 50) {
      // Le point le plus proche est souvent la place du symbole lui-même : rien ne bouge (25/12/2026), on vise le suivant.
      let m = '';
      let detail = '';
      for (let rang = 0; rang < 3 && !m.startsWith('Déplacé'); rang++) {
        await doigt('touchStart', [{ x: a.x, y: a.y, id: 1 }]);
        await trajet(doigtVers, a, { x: a.x + 20, y: a.y + 10 }, 4);
        await dormir(200);
        const pts = (await pointsOrange()).filter(
          (p) => p.x > z.x + 50 && p.x < z.x + z.width - 50 && p.y > z.y + 50 && p.y < z.y + z.height - 50,
        );
        const cible = pts.sort((p, q) => Math.hypot(p.x - a.x, p.y - a.y) - Math.hypot(q.x - a.x, q.y - a.y))[rang];
        if (cible) await trajet(doigtVers, { x: a.x + 20, y: a.y + 10 }, cible, 8);
        await dormir(200);
        const proche = await page.locator('.schema-a-cote circle.emplacement-proche').count();
        await doigt('touchEnd', []);
        await dormir(500);
        m = await message();
        detail = `point ${rang + 1} sur ${pts.length}, ${proche} allumé`;
      }
      controle(m.startsWith('Déplacé'), `zoom fort, glissé vers un point voisin : « ${m} » (${detail})`);
      await page.keyboard.press('Control+z');
      await dormir(400);
    } else controle(true, 'zoom fort : le symbole est sorti de la vue, glisser précis pas essayé');
    await toutVoir();
  }

  // 10. Menu « Affichage » au doigt.
  console.log('\nMenu « Affichage »');
  {
    const b = page.locator('.bouton-affichage');
    const visible = await b.isVisible();
    if (visible) {
      await toucher(b);
      const m = await page.locator('.menu-affichage').boundingBox();
      const cases = await page.locator('.menu-affichage .case').evaluateAll((l) => l.map((c) => c.getBoundingClientRect().height));
      controle(
        !!m && m.x >= 0 && m.x + m.width <= ecran.l && m.y + m.height <= ecran.h && cases.length >= 5 && Math.min(...cases) >= 40,
        `« Affichage » touché : menu dans l’écran, ${cases.length} cases de ${Math.round(Math.min(...cases))} px de haut au moins`,
      );
      const transparent = page.locator('.menu-affichage').getByLabel('Transparent');
      const avant = await transparent.isChecked();
      await toucher(transparent);
      const change = (await transparent.isChecked()) !== avant;
      await toucher(transparent);
      controle(change && (await transparent.isChecked()) === avant, '« Transparent » touché deux fois : allumé puis éteint');
      const p = await page.locator('[data-testid="canevas-plan"]').boundingBox();
      await toucherEn(p.x + p.width - 30, p.y + p.height - 30);
      controle((await page.locator('.menu-affichage').count()) === 0, 'toucher ailleurs : le menu se ferme');
    } else controle(ecran.l > ecran.h, 'écran large : cases dans la barre, pas de bouton « Affichage »');
  }

  // 11. Écran couché, simulé (l'appareil n'est pas tourné) : barre sur une ligne, cases visibles.
  console.log('\nÉcran couché (simulé)');
  {
    const [l, h] = ecran.l < ecran.h ? [ecran.h, ecran.l] : [ecran.l, ecran.h];
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: l,
      height: h,
      deviceScaleFactor: 0,
      mobile: true,
      screenOrientation: { type: 'landscapePrimary', angle: 90 },
    });
    await dormir(800);
    const barre = await page.locator('.barre-plan').boundingBox();
    const cases = await page.locator('.barre-plan .cases-plan').isVisible();
    const affichage = await page.locator('.bouton-affichage').isVisible();
    const zp = await page.locator('[data-testid="canevas-plan"]').boundingBox();
    const zs = await page.locator('.schema-a-cote').boundingBox();
    const debord = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    await cdp.send('Emulation.clearDeviceMetricsOverride');
    await dormir(800);
    controle(
      barre.height < 56 && !cases && affichage && zs.x + zs.width <= zp.x + 4 && debord <= 1,
      `écran couché ${l} × ${h} : barre de ${Math.round(barre.height)} px, cases dans « Affichage » (doigt), schéma à gauche, rien ne déborde`,
    );
  }

  // Fin : côte à côte comme au départ, exemple fermé, le dossier de l'utilisateur revient.
  if (!coteAuDepart) await toucher(bouton('Côte à côte'));
  await toucher(bouton('Fermer l’exemple'));
  await dormir(800);
  controle((await page.title()) === titreDepart, `« Fermer l’exemple » rend son dossier (« ${await page.title()} »)`);
} catch (e) {
  controle(false, `arrêt de l’essai : ${e.message.split('\n')[0]}`);
  await cdp.send('Emulation.clearDeviceMetricsOverride').catch(() => {});
}
await page
  .evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Fermer l’exemple')?.click())
  .catch(() => {});
await dormir(800);
controle(erreurs.length === 0, `aucune erreur dans la page${erreurs.length ? ` : ${[...new Set(erreurs)].join(' | ')}` : ''}`);
await remettreStockage(page, stockage, { recharger: false }).catch(() => {});
const effacees = await effacerSauvegardesEssai(page, sauvegardes).catch(() => 0);
console.log(`\nRemis comme avant : stockage, ${effacees} sauvegarde(s) d’essai effacée(s) ; son dossier reste ouvert.`);
console.log(echecs ? `${echecs} échec(s) sur ${etape} vérifications.` : `Tout est bon (${etape} vérifications).`);
await nav.close();
process.exit(echecs ? 1 : 0);
