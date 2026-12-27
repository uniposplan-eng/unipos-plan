// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Essai sur le vrai appareil Android branché (15/11/2026) : plan et schéma « Côte à côte », au
// vrai doigt (événements tactiles), dans l'exemple du guide « Plan de position » ouvert par-dessus
// le dossier de l'utilisateur et refermé à la fin (son dossier n'est pas touché).
//   - bouton « Côte à côte » : schéma à côté (ou sous) le plan, dans l'écran ;
//   - un disjoncteur touché sans rien de choisi : ses points choisis sur le plan ;
//   - « Plusieurs », deux symboles du circuit X touchés, puis le disjoncteur de Y : ils passent dans Y ;
//   - « Place dans le circuit » : Avant / Après au doigt ;
//   - erreur corrigée : le symbole retouché, puis le disjoncteur de X : il y revient.
// Stockage du programme et sauvegardes d'essai remis comme avant.
//   node outils/essai-appareil-cote-a-cote.mjs        (DETAIL=1 : chaque symbole du plan touché, écrit)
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
const stockage = await lireStockage(page);
const sauvegardes = await listerSauvegardes(page);
const titreDepart = await page.title();
const ecran = await page.evaluate(() => ({ l: innerWidth, h: innerHeight }));
console.log(`Appareil ${serie}, écran ${ecran.l} × ${ecran.h}`);

/** Toucher du doigt en un point de l'écran. */
async function toucherEn(x, y, appui = 60) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
  await dormir(appui);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await dormir(300);
}
/** Toucher du doigt au centre d'un élément ; renvoie faux s'il n'est pas à l'écran. */
async function toucher(cible) {
  const el = typeof cible === 'string' ? page.locator(cible).first() : cible;
  await el.scrollIntoViewIfNeeded({ timeout: 2000 }).catch(() => {});
  const b = await el.boundingBox().catch(() => null);
  if (!b) return false;
  await toucherEn(b.x + b.width / 2, b.y + b.height / 2);
  return true;
}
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
/** Côte à côte : toucher un symbole ne rouvre plus le panneau (20/11/2026) ; on l'ouvre pour lire. */
async function panneauOuvert() {
  const ouvrir = page.locator('button[aria-label="Ouvrir les propriétés"]');
  if (
    (await ouvrir.count()) &&
    (await ouvrir
      .first()
      .isVisible()
      .catch(() => false))
  ) {
    await toucher(ouvrir.first());
    await dormir(400);
  }
}
const badgeBrut = async () =>
  (
    (await page
      .locator('.proprietes .badge-circuit')
      .first()
      .textContent({ timeout: 800 })
      .catch(() => '')) ?? ''
  ).trim();
const badge = async () => {
  await panneauOuvert();
  return badgeBrut();
};
const titrePanneau = async () =>
  (
    (await page
      .locator('.proprietes h2')
      .first()
      .textContent({ timeout: 800 })
      .catch(() => '')) ?? ''
  ).trim();
const lettre = (repere) => repere.replace(/\d+$/, '');
const numero = (repere) => Number(/\d+$/.exec(repere)?.[0] ?? 0);

/** Centres à l'écran des symboles posés sur la page du plan (groupes tournés et mis à l'échelle). */
const symbolesPlan = () =>
  page.evaluate(() => {
    const svg = document.querySelector('[data-testid="canevas-plan"] svg');
    const zone = svg.getBoundingClientRect();
    const schema = document.querySelector('.schema-a-cote')?.getBoundingClientRect();
    // Pas sous le schéma (à gauche du plan, ou dessous quand l'écran est debout).
    const libre = (r) => !schema || r.right < schema.left || r.left > schema.right || r.bottom < schema.top || r.top > schema.bottom;
    const panneau = document.querySelector('.proprietes-cadre')?.getBoundingClientRect();
    const horsPanneau = (r) => !panneau || r.right < panneau.left;
    return [...svg.querySelectorAll('g[color][transform*="rotate("]')]
      .map((g) => g.getBoundingClientRect())
      .filter(
        (r) =>
          r.width > 4 &&
          r.left >= zone.left &&
          r.right <= zone.right &&
          r.top >= zone.top &&
          r.bottom <= zone.bottom &&
          libre(r) &&
          horsPanneau(r),
      )
      .map((r) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 }));
  });
/** Centre à l'écran d'un symbole du schéma. */
const centreSchema = (noeud) => page.locator(`.schema-a-cote g.symbole-schema[data-noeud="${noeud}"]`).first().boundingBox();
async function toucherSchema(noeud) {
  const b = await centreSchema(noeud);
  if (!b) return false;
  await toucherEn(b.x + b.width / 2, b.y + b.height / 2);
  return true;
}
/** Vide la sélection du plan (bouton Échap de l'écran, sinon touche Échap). */
async function rienChoisir() {
  await page.keyboard.press('Escape');
  await dormir(300);
}

let coteAuDepart = false;
try {
  // 1. Exemple du guide « Plan de position ».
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
  controle((await bouton('Fermer l’exemple').count()) === 1, 'exemple « Plan de position » ouvert, onglet du plan affiché');

  // 2. Bouton « Côte à côte ».
  console.log('\nCôte à côte');
  const btn = bouton('Côte à côte');
  // Laissé allumé par l'utilisateur (réglage gardé) : on l'éteint d'abord, et on le rallume à la fin.
  if (await page.locator('.schema-a-cote').count()) {
    coteAuDepart = true;
    await toucher(btn);
    await dormir(400);
  }
  const bb = await btn.boundingBox();
  controle(
    !!bb && bb.x >= 0 && bb.x + bb.width <= ecran.l && bb.width >= 40 && bb.height >= 40,
    `bouton « Côte à côte » dans l’écran, assez grand pour le doigt (${bb ? `${Math.round(bb.width)} × ${Math.round(bb.height)}` : 'absent'})`,
  );
  let t0 = Date.now();
  await toucher(btn);
  await page.waitForSelector('.schema-a-cote g.symbole-schema', { timeout: 8000 });
  controle(true, `schéma unifilaire affiché au doigt (${Date.now() - t0} ms)`);
  const zp = await page.locator('[data-testid="canevas-plan"]').boundingBox();
  const zs = await page.locator('.schema-a-cote').boundingBox();
  const debout = ecran.h > ecran.l;
  controle(
    debout ? zs.y >= zp.y + zp.height - 4 && zs.height > 150 : zs.x + zs.width <= zp.x + 4 && zs.width > 250,
    `${debout ? 'écran debout : schéma sous le plan' : 'écran couché : schéma à gauche du plan'} (plan ${Math.round(zp.width)} × ${Math.round(zp.height)}, schéma ${Math.round(zs.width)} × ${Math.round(zs.height)})`,
  );
  controle(zs.x + zs.width <= ecran.l + 1 && zs.y + zs.height <= ecran.h + 1, 'le schéma reste dans l’écran');
  const debord = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  controle(debord <= 1, `rien ne déborde sur le côté (${debord} px)`);

  // Nom d'un bouton : appui long sur « Plusieurs » (bulle, sans le déclencher).
  {
    const plus = bouton('Plusieurs');
    const avant = await plus.getAttribute('aria-pressed');
    const b = await plus.boundingBox();
    const x = b.x + b.width / 2;
    const y = b.y + b.height / 2;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
    await dormir(900);
    const bulle = (
      (await page
        .locator('.bulle-nom')
        .textContent({ timeout: 500 })
        .catch(() => '')) ?? ''
    ).trim();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await dormir(400);
    controle(
      // Écran couché : « Plusieurs » est écrit sous l'icône, la bulle ne donne que la précision.
      (bulle.startsWith('Plusieurs') || bulle.startsWith('Choisir plusieurs')) && (await plus.getAttribute('aria-pressed')) === avant,
      `appui long sur une icône : bulle « ${bulle.slice(0, 60)}… », bouton pas déclenché`,
    );
    await toucher(plus);
    controle((await plus.getAttribute('aria-pressed')) !== avant, 'toucher court ensuite : le bouton marche normalement');
    await toucher(plus);
  }
  // « Tout voir » du schéma : après un glissé, le dessin revient où il était à l'ouverture (centré).
  {
    const place = () =>
      page.evaluate(() => {
        const r = document.querySelector('.schema-a-cote g.symbole-schema').getBoundingClientRect();
        return { x: Math.round(r.left), y: Math.round(r.top) };
      });
    const depart = await place();
    const z = await page.locator('.schema-a-cote .canevas').first().boundingBox();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: z.x + 40, y: z.y + 40, id: 1 }] });
    for (let i = 1; i <= 10; i++) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: z.x + 40 + i * 25, y: z.y + 40 + i * 15, id: 1 }],
      });
      await dormir(30);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await dormir(300);
    const loin = await place();
    await toucher('.zoom-a-cote button[aria-label="Tout voir"]');
    await dormir(300);
    const retour = await place();
    const bouge = Math.hypot(loin.x - depart.x, loin.y - depart.y);
    const ecart = Math.hypot(retour.x - depart.x, retour.y - depart.y);
    controle(
      bouge > 50 && ecart < 3,
      `« Tout voir » du schéma : glissé de ${Math.round(bouge)} px au doigt, puis revenu à ${Math.round(ecart)} px de sa place d’ouverture`,
    );
  }

  // Panneau des propriétés (fermé au départ) : on l'ouvre, comme l'utilisateur, pour lire les repères.
  const ouvrirPanneau = page.locator('button[aria-label="Ouvrir les propriétés"]');
  if (await ouvrirPanneau.count()) await toucher(ouvrirPanneau.first());
  await dormir(400);
  const zs2 = await page.locator('.schema-a-cote').boundingBox();
  controle(
    (await page.locator('.proprietes').count()) > 0 && zs2.width > 200,
    `panneau des propriétés ouvert : plan et schéma gardent ${Math.round(zs2.width)} px de large`,
  );

  // 3. Repérer deux circuits au doigt : un symbole du schéma touché sans rien de choisi montre son circuit.
  console.log('\nCircuits montrés par le schéma');
  await rienChoisir();
  const noeuds = await page.locator('.schema-a-cote g.symbole-schema').evaluateAll((l) => l.map((g) => g.dataset.noeud));
  const circuits = new Map(); // lettre -> { dj, points }
  for (const n of noeuds.slice(0, 60)) {
    if (circuits.size >= 4) break;
    await toucherSchema(n);
    const m = /Circuit (\S+) : (\d+|aucun)/.exec(await message());
    if (!m || circuits.has(m[1])) continue;
    // Tout le circuit n'est montré que par son disjoncteur (ou son câble) : c'est le symbole touché.
    // (Un point d'une ligne ne montre que lui : « Circuit A, point 2 : … », sans correspondance ici.)
    circuits.set(m[1], { dj: n, points: m[2] === 'aucun' ? 0 : Number(m[2]) });
  }
  const parPoints = [...circuits].filter(([, c]) => c.points >= 2);
  controle(
    circuits.size >= 2 && parPoints.length >= 1,
    `disjoncteurs touchés : ${[...circuits].map(([l, c]) => `${l} (${c.points} sur le plan)`).join(', ')}`,
  );
  const [X, cX] = parPoints[0];
  const [Y, cY] = [...circuits].find(([l]) => l !== X);
  await toucherSchema(cX.dj);
  await panneauOuvert();
  const tp = await titrePanneau();
  controle(
    (await message()).startsWith(`Circuit ${X} :`) && (cX.points === 1 || tp.startsWith(`${cX.points} `)),
    `disjoncteur ${X} touché : ses ${cX.points} points choisis sur le plan (« ${tp} »)`,
  );
  await rienChoisir();

  // 4. Deux symboles du circuit X, trouvés au doigt sur le plan.
  console.log(`\nDéplacer deux symboles de ${X} vers ${Y}`);
  await toucher(bouton('Tout voir'));
  await dormir(500);
  const dansX = [];
  const points = await symbolesPlan();
  if (process.env.DETAIL)
    console.log(
      '  symboles du plan :',
      points.length,
      JSON.stringify(
        await page.evaluate(() => {
          const svg = document.querySelector('[data-testid="canevas-plan"] svg');
          return {
            g: svg?.querySelectorAll('g[color]').length,
            rot: svg?.querySelectorAll('g[transform*="rotate("]').length,
            z: document.querySelector('[data-testid="canevas-plan"]').getBoundingClientRect().toJSON(),
          };
        }),
      ),
    );
  for (const p of points) {
    if (dansX.length >= 2) break;
    await rienChoisir();
    await toucherEn(p.x, p.y);
    await panneauOuvert();
    const r = await badge();
    if (process.env.DETAIL) console.log('  toucher', Math.round(p.x), Math.round(p.y), '→', r, '|', await titrePanneau());
    if (lettre(r) === X) dansX.push({ ...p, repere: r });
  }
  await rienChoisir();
  if (!controle(dansX.length === 2, `deux symboles de ${X} trouvés sur le plan : ${dansX.map((s) => s.repere).join(', ') || 'aucun'}`))
    throw new Error('symboles du plan introuvables au doigt');
  await toucher(bouton('Plusieurs'));
  for (const s of dansX) {
    await toucherEn(s.x, s.y);
    if (process.env.DETAIL) console.log('  touché', s.repere, Math.round(s.x), Math.round(s.y), '→', await titrePanneau());
  }
  await panneauOuvert();
  controle((await titrePanneau()).startsWith('2 '), `« Plusieurs » : 2 symboles choisis au doigt (« ${await titrePanneau()} »)`);
  const aide = (await page.locator('.aide-a-cote').textContent()) ?? '';
  controle(
    aide.startsWith('2 symboles choisis') && (await page.locator('.entete-a-cote.a-attribuer').count()) === 1,
    'bande d’aide : « 2 symboles choisis… cliquez sur le disjoncteur »',
  );
  // Étiquettes sous les disjoncteurs (pas sous celui de X, d'où ils viennent) et gros boutons
  // « Ajouter à : B C… » dans la bande d'aide : le bouton de Y touché au doigt.
  const marque = (l) => page.locator(`.schema-a-cote .marque-ajout[aria-label="Ajouter à ${l}"]`);
  const bm = (await marque(Y).count()) ? await marque(Y).boundingBox() : null;
  const lu = await page.locator('.schema-a-cote .marque-ajout text').allTextContents();
  controle(
    !!bm && (await marque(X).count()) === 0,
    `étiquettes sous les disjoncteurs : ${lu.join(' ') || 'aucune'}${bm ? ` (${Math.round(bm.width)} × ${Math.round(bm.height)})` : ''}`,
  );
  const lettres = await page.locator('.ajouter-a button').allTextContents();
  const boutonY = page.locator('.ajouter-a button').nth(lettres.indexOf(Y));
  const boiteBouton = lettres.includes(Y) ? await boutonY.boundingBox() : null;
  controle(
    !!boiteBouton && boiteBouton.width >= 36 && boiteBouton.height >= 36 && !lettres.includes(X),
    `boutons « Ajouter à : ${lettres.join(' ')} »${boiteBouton ? ` (${Math.round(boiteBouton.width)} × ${Math.round(boiteBouton.height)})` : ''}`,
  );
  t0 = Date.now();
  if (boiteBouton) await toucherEn(boiteBouton.x + boiteBouton.width / 2, boiteBouton.y + boiteBouton.height / 2);
  else await toucherSchema(cY.dj);
  const ms = Date.now() - t0;
  controle((await message()) === `2 symboles mis dans le circuit ${Y}.`, `bouton « ${Y} » touché : « ${await message()} » (${ms} ms)`);
  await toucher(bouton('Plusieurs'));
  await rienChoisir();

  // 5. Le premier des deux, seul : il est dans Y ; place dans le circuit au doigt.
  console.log('\nPlace dans le circuit');
  await toucherEn(dansX[0].x, dansX[0].y);
  const r1 = await badge();
  controle(lettre(r1) === Y, `le symbole touché est maintenant ${r1} (était ${dansX[0].repere})`);
  const place =
    (await page
      .locator('.place-circuit')
      .first()
      .textContent()
      .catch(() => '')) ?? '';
  controle(place.includes(`Place dans le circuit : ${r1}`), `« Place dans le circuit : ${r1} » affiché`);
  if (numero(r1) > 1) {
    await toucher(page.locator('.place-circuit button').first());
    const r2 = await badge();
    controle(numero(r2) === numero(r1) - 1, `« Avant » touché : ${r1} devient ${r2}`);
    await toucher(page.locator('.place-circuit button').last());
    const r3 = await badge();
    controle(r3 === r1, `« Après » touché : revient en ${r3}`);
  } else controle(false, `le symbole déplacé devrait être derrière les autres (${r1})`);

  // 6. Erreur corrigée : ce symbole retourne dans X.
  console.log('\nErreur corrigée');
  await toucherSchema(cX.dj);
  controle((await message()) === `1 symbole mis dans le circuit ${X}.`, `disjoncteur ${X} touché : « ${await message()} »`);
  await rienChoisir();
  await toucherEn(dansX[0].x, dansX[0].y);
  controle(lettre(await badge()) === X, `le symbole est revenu dans ${X} (${await badge()})`);
  await rienChoisir();

  // 6 bis. Glisser au doigt dans le schéma (demande du 16/11/2026) : le symbole du haut de X,
  // pris et lâché sur un point orange de la colonne du circuit Y ; puis Ctrl + Z.
  console.log('\nGlisser un symbole du schéma au doigt');
  {
    await toucher('.zoom-a-cote button[aria-label="Tout voir"]');
    await toucherSchema(cX.dj);
    const bas = await page
      .locator('.schema-a-cote g.symbole-schema.selectionne')
      .evaluateAll((l) => l.map((g) => ({ n: g.dataset.noeud, y: g.getBoundingClientRect().top })).sort((a, b) => a.y - b.y)[0]?.n); // le haut de la colonne : le bout d’une ligne (le disjoncteur est en bas)
    await rienChoisir();
    // Colonne du circuit Y : ses symboles surlignés quand on touche son disjoncteur.
    await toucherSchema(cY.dj);
    const colonne = await page.locator('.schema-a-cote g.symbole-schema.selectionne').evaluateAll((l) => {
      const r = l.map((g) => g.getBoundingClientRect());
      return {
        g: Math.min(...r.map((x) => x.left)),
        d: Math.max(...r.map((x) => x.right)),
        h: Math.min(...r.map((x) => x.top)),
        b: Math.max(...r.map((x) => x.bottom)),
        ids: l.map((g) => g.dataset.noeud),
      };
    });
    await rienChoisir();
    const zoneSchema = await page.locator('.schema-a-cote .canevas').boundingBox();
    const a = await centreSchema(bas);
    const ax = a.x + a.width / 2;
    const ay = a.y + a.height / 2;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: ax, y: ay, id: 1 }] });
    for (let i = 1; i <= 4; i++) {
      await dormir(30);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: ax + i * 6, y: ay + i * 6, id: 1 }] });
    }
    await dormir(200);
    const points = await page.locator('.schema-a-cote circle.emplacement').evaluateAll((l) =>
      l.map((c) => {
        const r = c.getBoundingClientRect();
        return { action: c.dataset.action, parent: c.dataset.parent, x: r.x + r.width / 2, y: r.y + r.height / 2 };
      }),
    );
    const fantome = await page.locator('.schema-a-cote .symbole-fantome').count();
    // Un point « enfant » d'un élément du circuit Y (son câble), loin des bords de la zone (qui font défiler).
    const cx = (colonne.g + colonne.d) / 2;
    const cy = (colonne.h + colonne.b) / 2;
    const sousY = points
      .filter(
        (p) =>
          p.action === 'enfant' &&
          colonne.ids.includes(p.parent) &&
          p.x > zoneSchema.x + 45 &&
          p.x < zoneSchema.x + zoneSchema.width - 45 &&
          p.y > zoneSchema.y + 45 &&
          p.y < zoneSchema.y + zoneSchema.height - 45,
      )
      .sort((p, q) => Math.hypot(p.x - cx, p.y - cy) - Math.hypot(q.x - cx, q.y - cy))[0];
    if (process.env.DETAIL)
      console.log(
        '  colonne',
        JSON.stringify(colonne),
        'point',
        JSON.stringify(sousY),
        'départ',
        ax,
        ay,
        'zone',
        JSON.stringify(zoneSchema),
        'vue',
        await page.locator('.schema-a-cote .canevas-svg > g').getAttribute('transform'),
      );
    controle(
      points.length > 0 && fantome === 1 && !!sousY,
      `symbole de ${X} pris au doigt : ${points.length} points orange, dessin qui suit le doigt`,
    );
    if (sousY) {
      const [dx, dy] = [sousY.x - ax - 24, sousY.y - ay - 24];
      for (let i = 1; i <= 10; i++) {
        await dormir(30);
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x: ax + 24 + (dx * i) / 10 + 5, y: ay + 24 + (dy * i) / 10 + 3, id: 1 }],
        });
      }
      await dormir(200);
      const proche = await page.locator('.schema-a-cote circle.emplacement-proche').count();
      if (process.env.DETAIL)
        console.log(
          '  visé',
          JSON.stringify(
            await page
              .locator('.schema-a-cote circle.emplacement-proche')
              .evaluateAll((l) => l.map((c) => ({ ...c.getBoundingClientRect().toJSON(), p: c.dataset.parent }))),
          ),
          'vue',
          await page.locator('.schema-a-cote .canevas-svg > g').getAttribute('transform'),
        );
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await dormir(500);
      const m = await message();
      controle(proche === 1 && m.startsWith(`Déplacé : circuit ${Y}, point`), `lâché dans la colonne de ${Y} : « ${m} »`);
      await page.keyboard.press('Control+z');
      await dormir(500);
      await toucherSchema(bas);
      controle(new RegExp(`^Circuit ${X}[ ,]`).test(await message()), `Ctrl + Z : il est revenu dans ${X} (« ${await message()} »)`);
      await rienChoisir();
    } else await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    // Zoom du schéma, et la barre du haut resserrée.
    const zoomPlus = page.locator('.schema-a-cote button[aria-label="Zoom avant"]');
    const bz = await zoomPlus.boundingBox();
    controle(
      !!bz && bz.width >= 32 && bz.height >= 32,
      `zoom du schéma à côté de « Tout voir » (${bz ? `${Math.round(bz.width)} × ${Math.round(bz.height)}` : 'absent'})`,
    );
    const barre = await page.locator('.barre-plan').boundingBox();
    const zs3 = await page.locator('.schema-a-cote .canevas').boundingBox();
    controle(
      barre.height < 56,
      `barre du haut sur une ligne (${Math.round(barre.height)} px), zone du schéma ${Math.round(zs3.width)} × ${Math.round(zs3.height)}`,
    );
  }

  // 7. Bouton de nouveau : le schéma disparaît.
  await toucher(bouton('Côte à côte'));
  await dormir(500);
  controle(
    (await page.locator('.schema-a-cote').count()) === 0,
    '« Côte à côte » retouché : le schéma disparaît, le plan reprend la place',
  );
  if (coteAuDepart) await toucher(bouton('Côte à côte'));

  // 8. Fermer l'exemple.
  await toucher(bouton('Fermer l’exemple'));
  await dormir(800);
  controle((await page.title()) === titreDepart, `« Fermer l’exemple » rend le dossier de départ (« ${await page.title()} »)`);
} catch (e) {
  controle(false, `arrêt de l’essai : ${e.message.split('\n')[0]}`);
}
// Arrêt en plein milieu : l'exemple resterait ouvert par-dessus le dossier.
await page
  .evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Fermer l’exemple')?.click())
  .catch(() => {});
await dormir(800);
controle(erreurs.length === 0, `aucune erreur dans la page${erreurs.length ? ` : ${[...new Set(erreurs)].join(' | ')}` : ''}`);
// Sans recharger : son dossier reste ouvert (affichage remis comme au départ par l'essai lui-même).
await remettreStockage(page, stockage, { recharger: false }).catch(() => {});
const effacees = await effacerSauvegardesEssai(page, sauvegardes).catch(() => 0);
await page.waitForSelector('nav.onglets-principaux', { timeout: 20000 }).catch(() => {});
console.log(`\nRemis comme avant : stockage, ${effacees} sauvegarde(s) d’essai effacée(s).`);
console.log(echecs ? `${echecs} échec(s) sur ${etape} vérifications.` : `Tout est bon (${etape} vérifications).`);
await nav.close();
process.exit(echecs ? 1 : 0);
