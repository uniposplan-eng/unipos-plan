// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Singe du côte à côte (nuit du 16/11/2026) : des centaines de gestes au hasard, au doigt, dans le plan
// et le schéma posés côte à côte de l'exemple « Plan de position » : toucher, glisser un symbole (sur un
// point orange, n'importe où, sur place), « Plusieurs » puis glisser le groupe, toucher le plan,
// « Tout voir », zoom, deux doigts, Ctrl + Z / Ctrl + Y, Échap, « Affichage », glisser coupé net,
// aller dans un autre onglet et revenir. Après chaque geste : aucun symbole resté pris à l'écran, page
// jamais figée ni vide, aucune erreur ; à la fin, tout annulé : chaque circuit retrouve ses points.
//   node outils/essai-appareil-singe-cote-a-cote.mjs [gestes=300] [graine=11]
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
import { graineDuJour } from './commun.mjs';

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

// Un autre essai a pu le laisser derrière l'écran d'accueil : les touchers restaient sans réponse (19/12/2026).
if (!process.env.NAVIGATEUR)
  execFileSync(ADB, ['-s', serie, 'shell', `monkey -p ${PAQUET} -c android.intent.category.LAUNCHER 1 > /dev/null 2>&1 || true`]);
await dormir(1500);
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
// Rappel « Pour un métré plus précis » (1.0.55) : il couvrait l'écran quand le geste « onglet » tombait sur Matériel.
await page.evaluate(() => localStorage.setItem('unipos-plan.rappel-materiel-jamais', 'oui'));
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

const effacer = () => page.evaluate(() => document.querySelector('.message button.icone')?.click()).catch(() => {});
const restes = () =>
  page.evaluate(() => ({
    fantome: document.querySelectorAll('.symbole-fantome, .canevas-traine, .symbole-pris').length,
    symboles: document.querySelectorAll('.schema-a-cote g.symbole-schema').length,
  }));
const GESTES = Number(process.argv[2]) || 300;
let graine = graineDuJour(process.argv[3]);
const hasard = (n) => ((graine = (graine * 16807) % 2147483647), graine % Math.max(1, n));
const un = (l) => l[hasard(l.length)];
const fautes = [];
const compte = {};

try {
  console.log('\nOuverture de l’exemple');
  // Jusqu'à trois essais : un menu resté ouvert (« Affichage »…) pouvait prendre le premier toucher,
  // et le singe tournait alors sur le dossier vide (nuit du 16/11/2026).
  const ouvert = () => page.getByRole('button', { name: 'Fermer l’exemple', exact: true }).count();
  for (let essai = 0; essai < 3 && !(await ouvert()); essai++) {
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await dormir(300);
    await toucher(page.locator('nav.onglets-principaux button:not([title$="+ 9"])').nth(5));
    await page.waitForSelector('.onglet-extra', { timeout: 5000 });
    if (await page.locator('.onglet-extra.guide').count())
      await toucher(page.getByRole('button', { name: 'Retour à l’aide', exact: true }));
    await toucher(
      page
        .locator('button[title^="Guide : "]')
        .filter({ hasText: /^Plan de position$/ })
        .first(),
    );
    await toucher(page.getByRole('button', { name: 'Ouvrir cet exemple', exact: true }));
    await dormir(1500);
  }
  if (!(await ouvert())) throw new Error('l’exemple « Plan de position » ne s’ouvre pas');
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
  const nDepart = (await restes()).symboles;
  controle(
    depart.size >= 3,
    `départ : ${[...depart.values()].map((c) => `${c.lettre} ${c.points}`).join(', ')} ; ${nDepart} symboles dans le schéma`,
  );

  const gestes = {
    async toucherSymbole() {
      const ids = await page.locator('.schema-a-cote g.symbole-schema').evaluateAll((l) => l.map((g) => g.dataset.noeud));
      const c = await centre(un(ids));
      const z = await zone();
      if (c && dansZone(c, z, 10)) await toucherEn(c.x, c.y);
    },
    async glisser() {
      const ids = await page.locator('.schema-a-cote g.symbole-schema').evaluateAll((l) => l.map((g) => g.dataset.noeud));
      const id = un(ids);
      const c = await centre(id);
      const z = await zone();
      if (!c || !dansZone(c, z, 20)) return;
      const choix = hasard(10);
      await glisserVers(id, async (pts) => {
        const dedans = pts.filter((p) => dansZone(p, z, 20));
        if (choix < 7 && dedans.length) return un(dedans);
        if (choix < 9) return { x: z.x + 30 + hasard(Math.max(1, z.width - 60)), y: z.y + 30 + hasard(Math.max(1, z.height - 60)) };
        return null; // lâché sur place
      });
    },
    async plusieurs() {
      const bouton = page.getByRole('button', { name: 'Plusieurs', exact: true }).first();
      await toucher(bouton);
      const ids = await page.locator('.schema-a-cote g.symbole-schema').evaluateAll((l) => l.map((g) => g.dataset.noeud));
      const z = await zone();
      const choisis = [];
      for (let i = 0; i < 2 + hasard(3); i++) {
        const id = un(ids);
        const c = await centre(id);
        if (c && dansZone(c, z, 20)) {
          await toucherEn(c.x, c.y);
          choisis.push(id);
        }
      }
      if (choisis.length && hasard(3)) await glisserVers(un(choisis), async (pts) => un(pts.filter((p) => dansZone(p, z, 20))));
      await toucher(bouton);
    },
    async toucherPlan() {
      const p = await page.locator('[data-testid="canevas-plan"]').boundingBox();
      if (p) await toucherEn(p.x + 20 + hasard(Math.max(1, p.width - 40)), p.y + 20 + hasard(Math.max(1, p.height - 40)));
    },
    async toutVoir() {
      await toutVoir();
    },
    async zoom() {
      const r = await page
        .locator('.zoom-a-cote input[type="range"]')
        .first()
        .boundingBox()
        .catch(() => null);
      if (r) await toucherEn(r.x + 4 + hasard(Math.max(1, r.width - 8)), r.y + r.height / 2);
    },
    async pincer() {
      const z = await zone();
      const cx = z.x + z.width / 2;
      const cy = z.y + z.height / 2;
      const s = hasard(2) ? 1 : -1;
      await doigt('touchStart', [
        { x: cx - 40, y: cy, id: 1 },
        { x: cx + 40, y: cy, id: 2 },
      ]);
      for (let i = 1; i <= 5; i++)
        await doigt('touchMove', [
          { x: cx - 40 - s * 8 * i, y: cy, id: 1 },
          { x: cx + 40 + s * 8 * i, y: cy, id: 2 },
        ]);
      await doigt('touchEnd', []);
      await dormir(250);
    },
    async annuler() {
      await page.keyboard.press('Control+z');
      await dormir(200);
    },
    async retablir() {
      await page.keyboard.press('Control+y');
      await dormir(200);
    },
    async echap() {
      await page.keyboard.press('Escape');
      await dormir(150);
    },
    async affichage() {
      const b = page.locator('.bouton-affichage');
      if (await b.isVisible().catch(() => false)) {
        await toucher(b);
        await dormir(200);
        await page.keyboard.press('Escape');
      }
    },
    async coupe() {
      const ids = await page.locator('.schema-a-cote g.symbole-schema').evaluateAll((l) => l.map((g) => g.dataset.noeud));
      const c = await centre(un(ids));
      if (!c) return;
      await doigt('touchStart', [{ x: c.x, y: c.y, id: 1 }]);
      await trajet(c, { x: c.x + 40, y: c.y + 25 }, 6);
      await doigt('touchCancel', []);
      await dormir(250);
    },
    async onglet() {
      await toucher(page.locator('nav.onglets-principaux button:not([title$="+ 9"])').nth(1 + hasard(2) * 2));
      await dormir(500);
      await toucher(page.locator('nav.onglets-principaux button:not([title$="+ 9"])').nth(2));
      await page.waitForSelector('.schema-a-cote g.symbole-schema', { timeout: 8000 });
    },
  };
  const poids = [
    ['glisser', 30],
    ['toucherSymbole', 12],
    ['plusieurs', 8],
    ['toucherPlan', 8],
    ['toutVoir', 6],
    ['zoom', 5],
    ['pincer', 5],
    ['annuler', 10],
    ['retablir', 5],
    ['echap', 4],
    ['affichage', 2],
    ['coupe', 4],
    ['onglet', 1],
  ];
  const total = poids.reduce((s, [, p]) => s + p, 0);
  const tirer = () => {
    let r = hasard(total);
    for (const [n, p] of poids) if ((r -= p) < 0) return n;
    return 'echap';
  };
  const t0 = Date.now();
  for (let i = 1; i <= GESTES; i++) {
    const nom = tirer();
    compte[nom] = (compte[nom] ?? 0) + 1;
    await effacer();
    try {
      await gestes[nom]();
    } catch (e) {
      fautes.push(`geste ${i} (${nom}) : ${e.message.split('\n')[0].slice(0, 120)}`);
    }
    await dormir(120);
    const debut = Date.now();
    const r = await Promise.race([restes(), dormir(4000).then(() => null)]);
    if (!r) fautes.push(`geste ${i} (${nom}) : page figée (plus de 4 s)`);
    else {
      if (r.fantome) fautes.push(`geste ${i} (${nom}) : symbole resté pris à l’écran`);
      if (!r.symboles) fautes.push(`geste ${i} (${nom}) : schéma vide`);
    }
    if (Date.now() - debut > 1500) fautes.push(`geste ${i} (${nom}) : réponse lente (${Date.now() - debut} ms)`);
    if (erreurs.length) fautes.push(`geste ${i} (${nom}) : erreur de la page : ${erreurs.splice(0).join(' | ')}`);
    if (fautes.length > 15) break;
    if (i % 50 === 0) console.log(`  … ${i} gestes, ${Math.round((Date.now() - t0) / 1000)} s, ${fautes.length} faute(s)`);
  }
  console.log(
    `  gestes faits : ${Object.entries(compte)
      .map(([n, c]) => `${n} ${c}`)
      .join(', ')}`,
  );
  controle(
    fautes.length === 0,
    `${GESTES} gestes au hasard : ${fautes.length ? fautes.slice(0, 15).join(' ; ') : 'aucun symbole resté pris, page jamais figée ni vide, aucune erreur'}`,
  );

  // Tout annuler : on retrouve l'exemple comme ouvert.
  await page.keyboard.press('Escape');
  for (let i = 0; i < 400; i++) await page.keyboard.press('Control+z');
  await dormir(800);
  await toutVoir();
  const fin = await circuits();
  const nFin = (await restes()).symboles;
  controle(
    nFin === nDepart && fin.size === depart.size && [...depart.values()].every((c) => fin.get(c.lettre)?.points === c.points),
    `tout annulé : ${[...fin.values()].map((c) => `${c.lettre} ${c.points}`).join(', ')} ; ${nFin} symboles (départ ${nDepart})`,
  );
} catch (e) {
  controle(false, `arrêt de l’essai : ${e.message.split('\n')[0]}`);
}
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
