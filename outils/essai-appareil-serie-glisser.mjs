// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Deuxième série d'essais jamais faits du schéma du côte à côte, au doigt, sur un appareil Android
// (16/11/2026 soir ; tablette verrouillée : faite d'abord sur la tablette simulée Android 16),
// dans l'exemple du guide « Plan de position », refermé à la fin :
//   - double toucher rapide sur une prise : elle seule choisie ;
//   - lâché hors du schéma (sur le plan) : rien ne bouge ;
//   - lâché sur une prise d'un autre circuit : il prend son numéro ;
//   - glisser pendant « Plusieurs » avec deux symboles choisis ;
//   - 15 glisser au hasard, puis autant de Ctrl + Z : chaque circuit retrouve tous ses points ;
//   - néerlandais et allemand (choisis au doigt dans la configuration, sans recharger) : textes de
//     la bande du schéma, du bouton « Affichage » et du message après un glisser, sans français.
//   APPAREIL=emulator-5554 node outils/essai-appareil-serie-glisser.mjs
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
  const X = liste.find((c) => c.points >= 2);
  const Y = liste.find((c) => c !== X);
  const estCircuit = (id) => liste.some((c) => c.dj === id);
  const haut = async (ids) =>
    page.locator('.schema-a-cote g.symbole-schema').evaluateAll(
      (l, ids) =>
        l
          .filter((g) => ids.includes(g.dataset.noeud))
          .map((g) => ({ n: g.dataset.noeud, y: g.getBoundingClientRect().top }))
          .sort((a, b) => a.y - b.y)[0]?.n,
      ids,
    );
  // Le haut de la colonne de X : le bout d'une ligne (le disjoncteur est en bas).
  const pris = await haut(X.ids.filter((id) => !estCircuit(id)));
  const versY = async (pts) => {
    const z = await zone();
    return pts.filter((p) => p.action === 'enfant' && Y.ids.includes(p.parent) && dansZone(p, z)).sort((p, q) => p.y - q.y)[0];
  };

  // 1. Double toucher rapide sur une prise : elle seule.
  console.log('\nDouble toucher');
  {
    const c = await centre(pris);
    await rienChoisir();
    await toucherEn(c.x, c.y, 40);
    await toucherEn(c.x, c.y, 40);
    const n = await page.locator('.schema-a-cote g.symbole-schema.selectionne').count();
    controle(n === 1, `deux touchers rapides sur un point : ${n} symbole surligné (« ${await message()} »)`);
    await rienChoisir();
  }

  // 2. Lâché hors du schéma, sur le plan : rien ne bouge.
  console.log('\nLâché sur le plan');
  {
    const p = await page.locator('[data-testid="canevas-plan"]').boundingBox();
    const m = await glisserVers(pris, { x: p.x + p.width / 2, y: p.y + p.height / 2 });
    const pts = await page.locator('.schema-a-cote circle.emplacement').count();
    controle(!m.startsWith('Déplacé') && pts === 0, `lâché sur le plan : rien ne bouge, plus de point orange (« ${m} »)`);
  }

  // 3. Lâché sur une prise d'un autre circuit : il prend son numéro.
  console.log('\nLâché sur une prise d’un autre circuit');
  {
    const z = await zone();
    let sous = null;
    let numero;
    for (const id of Y.ids.filter((id) => !estCircuit(id))) {
      const c = await centre(id);
      if (!c || !dansZone(c, z)) continue;
      await rienChoisir();
      await toucherEn(c.x, c.y);
      numero = /point (\d+)/.exec(await message())?.[1];
      await rienChoisir();
      if (numero) {
        sous = { id, ...c };
        break;
      }
    }
    if (sous) {
      const m = await glisserVers(pris, { x: sous.x, y: sous.y });
      controle(!!numero && m === `Déplacé : circuit ${Y.lettre}, point ${numero}.`, `lâché sur le point ${Y.lettre}${numero} : « ${m} »`);
      if (m.startsWith('Déplacé')) await page.keyboard.press('Control+z');
      await dormir(400);
    } else controle(false, `aucun point de ${Y.lettre} loin des bords`);
  }

  // 4. « Plusieurs » allumé, deux symboles du plan choisis : le glisser marche, le choix reste.
  console.log('\nGlisser pendant « Plusieurs »');
  {
    await toucher(page.getByRole('button', { name: 'Plusieurs', exact: true }));
    const svg = await page.locator('[data-testid="canevas-plan"]').boundingBox();
    const plan = await page.evaluate(() =>
      [...document.querySelectorAll('[data-testid="canevas-plan"] svg g[color][transform*="rotate("]')]
        .map((g) => g.getBoundingClientRect())
        .filter((r) => r.width > 4)
        .map((r) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 })),
    );
    for (const p of plan.filter((p) => dansZone(p, svg, 30)).slice(0, 2)) await toucherEn(p.x, p.y);
    const avant = ((await page.locator('.aide-a-cote').textContent()) ?? '').trim();
    const m = await glisserVers(pris, versY);
    const apres = ((await page.locator('.aide-a-cote').textContent()) ?? '').trim();
    controle(
      m.startsWith(`Déplacé : circuit ${Y.lettre}`) && /^\d+ symboles? choisis?/.test(avant) && apres === avant,
      `« Plusieurs » avec des symboles choisis : « ${m} », choix gardé (« ${apres.slice(0, 22)}… »)`,
    );
    if (m.startsWith('Déplacé')) await page.keyboard.press('Control+z');
    await dormir(400);
    await toucher(page.getByRole('button', { name: 'Plusieurs', exact: true }));
    await rienChoisir();
  }

  // 5. 15 glisser au hasard (graine fixe), puis autant de Ctrl + Z : tout revient.
  console.log('\n15 glisser, puis autant de Ctrl + Z');
  {
    let graine = 7;
    const hasard = (n) => ((graine = (graine * 16807) % 2147483647), graine % n);
    let faits = 0;
    for (let i = 0; i < 15; i++) {
      await toutVoir();
      const z = await zone();
      const tous = await page.locator('.schema-a-cote g.symbole-schema').evaluateAll((l) => l.map((g) => g.dataset.noeud));
      const lignes = tous.filter((id) => !estCircuit(id));
      const n = lignes[hasard(lignes.length)];
      const c = await centre(n);
      if (!c || !dansZone(c, z, 40)) continue;
      const m = await glisserVers(n, (pts) => {
        const ok = pts.filter((p) => dansZone(p, z));
        return ok[hasard(Math.max(1, ok.length))];
      });
      if (m.startsWith('Déplacé')) faits++;
    }
    for (let i = 0; i < faits; i++) {
      await page.keyboard.press('Control+z');
      await dormir(250);
    }
    await toutVoir();
    const fin = await circuits();
    const pareil = fin.size === depart.size && [...depart.values()].every((c) => fin.get(c.lettre)?.points === c.points);
    controle(
      faits >= 8 && pareil,
      `${faits} glisser faits puis autant de Ctrl + Z : ${[...fin.values()].map((c) => `${c.lettre} ${c.points}`).join(', ')}`,
    );
  }

  // 6. Néerlandais puis allemand : pas de français dans la bande du schéma, le bouton et le message.
  const francais = /Choisissez|Glissez|Tout voir|Affichage|Déplacé/;
  for (const [nom, deplace] of [
    ['Nederlands', 'Verplaatst'],
    ['Deutsch', 'Verschoben'],
  ]) {
    console.log(`\nLangue : ${nom}`);
    await langueParEcran(nom);
    await toutVoir();
    const bande = `${(await page.locator('.entete-a-cote').innerText()) ?? ''} ${await page.locator('.zoom-a-cote button.icone').first().getAttribute('aria-label')}`;
    const affichage = (await page.locator('.bouton-affichage').getAttribute('aria-label')) ?? '';
    const m = await glisserVers(pris, versY);
    controle(
      !francais.test(bande + affichage + m) && m.startsWith(deplace),
      `${nom} : bande « ${bande.replace(/\s+/g, ' ').slice(0, 70)}… », bouton « ${affichage} », message « ${m} »`,
    );
    if (m.startsWith(deplace)) await page.keyboard.press('Control+z');
    await dormir(300);
  }
  await langueParEcran('Français');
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
