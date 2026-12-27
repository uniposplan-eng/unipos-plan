// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Essai dans la vraie page du plan et du schéma « Côte à côte » (demande du 15/11/2026) :
// symboles choisis sur le plan puis clic sur un disjoncteur du schéma (entrer dans un circuit,
// passer de A à B), clic sur un disjoncteur sans rien de choisi (ses points montrés sur le plan),
// place dans le circuit (B2 → B1 ou B3), réglage gardé, écran en hauteur. Résultat en texte.
//
//   node outils/essai-cote-a-cote.mjs          (CAPTURE=image.png : image de l'écran, 3 symboles choisis)

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium, webkit } from 'playwright';

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1441, strictPort: false } });
await serveur.listen();
const navigateur = await (await import('./navigateur-essai.mjs')).lancerNavigateur(); // MOTEUR=webkit : moteur de Safari
const page = await navigateur.newPage({ viewport: { width: 1600, height: 900 } });
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(e.message));
page.on('console', (m) => m.type() === 'error' && erreurs.push(m.text()));

let etape = 0;
let echecs = 0;
function verifier(description, ok, detail = '') {
  etape++;
  console.log(`  ${ok ? 'OK    ' : 'ÉCHEC '} ${etape}. ${description}${!ok && detail ? ` (${detail})` : ''}`);
  if (!ok) echecs++;
  return ok;
}

/** Repères (« A2 ») des prises p1 à p5, et identifiants utiles, lus dans la page. */
const lire = () =>
  page.evaluate(async () => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const { lireEtatPlan } = await import('/src/plan/etat-plan.ts');
    const { numeroter } = await import('/src/modele/numerotation.ts');
    const { trouver } = await import('/src/modele/arbre.ts');
    const d = lireEtat().document;
    const r = numeroter(d.schema);
    const ids = window.__essai;
    const rep = (id) => (r.get(id)?.circuit ?? '?') + (r.get(id)?.numero ?? '');
    const dj = (id) => trouver(d.schema, id)?.ancetres.find((n) => n.type === 'disjoncteur')?.id ?? null;
    return {
      reperes: ids.prises.map(rep),
      djA: ids.djA,
      djB: ids.djB,
      disjoncteurs: ids.prises.map(dj),
      selection: lireEtatPlan().selection,
      places: ids.places,
      djAExiste: !!trouver(d.schema, ids.djA),
      parents: ids.prises.map((id) => trouver(d.schema, id)?.parent?.id ?? null),
      cableA: trouver(d.schema, ids.djA)?.noeud.enfants[0]?.id ?? null,
    };
  });

const choisirSurLePlan = (indices) =>
  page.evaluate(async (indices) => {
    const { selectionnerPlan } = await import('/src/plan/etat-plan.ts');
    selectionnerPlan(indices.map((i) => window.__essai.places[i]));
  }, indices);

const cliquerDisjoncteur = (id) => page.locator(`.schema-a-cote g.symbole-schema[data-noeud="${id}"]`).click();
const aide = () => page.locator('.aide-a-cote').textContent();

try {
  await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  await page.waitForSelector('nav.onglets-principaux');
  // Dossier d'essai : prises p1, p2, p3 dans A, p4 dans B, p5 « à raccorder », toutes posées sur le plan.
  await page.evaluate(async () => {
    const { creerNoeud, nouveauDocument, nouvelId } = await import('/src/modele/document.ts');
    const { attribuer } = await import('/src/plan/raccorder.ts');
    const { ouvrirDocument } = await import('/src/editeur/etat.ts');
    const { trouver } = await import('/src/modele/arbre.ts');
    const prises = [1, 2, 3, 4, 5].map(() => creerNoeud('prise', { aRaccorder: true }));
    const base = nouveauDocument({ differentiels30: 1 });
    const places = prises.map((p, i) => ({
      id: nouvelId(),
      noeudId: p.id,
      position: { x: 1000 + i * 800, y: 2000 },
      rotation: 0,
      texte: 'auto',
      miroirH: false,
      miroirV: false,
      couleur: '',
      verrouille: false,
    }));
    const pages = base.plan.pages.map((pg, i) => (i === 0 ? { ...pg, symboles: places } : pg));
    let d = { ...base, plan: { ...base.plan, pages, libres: prises } };
    const defauts = { calibrePrises: 20, calibreEclairage: 16, typeCable: 'XVB' };
    d = attribuer(
      d,
      prises.slice(0, 3).map((p) => p.id),
      null,
      defauts,
    );
    d = attribuer(d, [prises[3].id], null, defauts);
    const dj = (id) => trouver(d.schema, id).ancetres.find((n) => n.type === 'disjoncteur').id;
    window.__essai = { prises: prises.map((p) => p.id), places: places.map((p) => p.id), djA: dj(prises[0].id), djB: dj(prises[3].id) };
    ouvrirDocument(d, null);
  });
  let e = await lire();
  verifier('départ : p1 à p3 dans A, p4 dans B, p5 à raccorder', e.reperes.join(' ') === 'A1 A2 A3 B1 ?', e.reperes.join(' '));

  // 1. Onglet du plan, bouton « Côte à côte ».
  await page
    .getByRole('tab', { name: /Plan de position/ })
    .click()
    .catch(() => page.keyboard.press('Control+3'));
  await page.waitForSelector('[data-testid="canevas-plan"]');
  verifier('le schéma n’est pas affiché au départ', (await page.locator('.schema-a-cote').count()) === 0);
  // Après « Tout voir », ouvrir le côte à côte garde tout le plan en vue (essai Linux du 20/11/2026).
  const horsZone = () =>
    page.evaluate(() => {
      const z = document.querySelector('[data-testid="canevas-plan"]').getBoundingClientRect();
      return [...document.querySelectorAll('[data-testid="canevas-plan"] svg g[color][transform*="rotate("]')]
        .map((g) => g.getBoundingClientRect())
        .filter((r) => r.width > 2 && (r.right > z.right || r.left < z.left || r.bottom > z.bottom || r.top < z.top)).length;
    });
  await page.getByRole('button', { name: 'Tout voir' }).first().click();
  await page.waitForTimeout(300);
  const horsAvant = await horsZone();
  await page.getByRole('button', { name: 'Côte à côte' }).click();
  await page.waitForSelector('.schema-a-cote g.symbole-schema');
  await page.waitForTimeout(400);
  const horsApres = await horsZone();
  verifier(
    'après « Tout voir », le côte à côte ouvert ne coupe aucun symbole du plan',
    horsAvant === 0 && horsApres === 0,
    `${horsAvant} puis ${horsApres}`,
  );
  const boitePlan = await page.locator('.plan-et-schema > .zone-schema').first().boundingBox();
  const boiteSchema = await page.locator('.schema-a-cote').boundingBox();
  verifier(
    'le schéma s’affiche à gauche du plan, chacun sur la moitié',
    boiteSchema.x + boiteSchema.width < boitePlan.x + 2 && Math.abs(boiteSchema.width - boitePlan.width) < 4,
    `${JSON.stringify(boitePlan)} ${JSON.stringify(boiteSchema)}`,
  );
  verifier(
    'les deux disjoncteurs sont dans le schéma de gauche',
    (await page.locator(`.schema-a-cote g.symbole-schema[data-noeud="${e.djA}"]`).count()) === 1 &&
      (await page.locator(`.schema-a-cote g.symbole-schema[data-noeud="${e.djB}"]`).count()) === 1,
  );
  verifier('aide sans rien de choisi', (await aide()).includes('Choisissez des symboles sur le plan'), await aide());

  // Panneau fermé, clic sur un symbole du plan : le panneau s'ouvre et le plan rétrécit, mais le
  // symbole ne bouge pas à l'écran (essai sur la tablette couchée du 15/11/2026 : 140 px de décalage,
  // le toucher suivant de « Plusieurs » tombait à côté).
  {
    const fermer = page.getByRole('button', { name: 'Fermer les propriétés' });
    if (await fermer.count()) await fermer.click({ timeout: 2000 }).catch(() => {}); // Échap a pu le fermer entre-temps
    // Le symbole le plus à gauche : assez loin du bord droit pour rester en vue panneau ouvert.
    const tous = page.locator('[data-testid="canevas-plan"] svg g[color][transform*="rotate("]');
    const xs = await tous.evaluateAll((l) => l.map((g) => g.getBoundingClientRect().left));
    const symbolePlan = tous.nth(xs.indexOf(Math.min(...xs)));
    // Le plan glissé (bouton du milieu) pour amener ce symbole au tiers gauche, loin des bords.
    const zoneAvant = await page.locator('[data-testid="canevas-plan"]').boundingBox();
    const depart = await symbolePlan.boundingBox();
    const sx = zoneAvant.x + 40;
    const sy = zoneAvant.y + 40;
    await page.mouse.move(sx, sy);
    await page.mouse.down({ button: 'middle' });
    await page.mouse.move(sx + zoneAvant.x + zoneAvant.width / 3 - depart.x, sy + zoneAvant.y + zoneAvant.height / 2 - depart.y, {
      steps: 5,
    });
    await page.mouse.up({ button: 'middle' });
    const avant = await symbolePlan.boundingBox();
    await page.mouse.click(avant.x + avant.width / 2, avant.y + avant.height / 2);
    await page.waitForTimeout(400);
    // Côte à côte : le clic choisit sans ouvrir le panneau (essai Linux du 20/11/2026 : le panneau
    // recouvrait la droite du plan, qui glissait, et le symbole n'était plus sous la souris).
    const auClic = await symbolePlan.boundingBox();
    verifier(
      'clic sur un symbole : choisi, panneau pas ouvert, le symbole ne bouge pas',
      (await fermer.count()) === 0 &&
        (await page.locator('.aide-a-cote').textContent()).startsWith('1 symbole choisi') &&
        Math.abs(auClic.x - avant.x) < 2,
      `panneau ${await fermer.count()}, symbole ${Math.round(avant.x)} → ${Math.round(auClic.x)}`,
    );
    await page.getByRole('button', { name: 'Ouvrir les propriétés' }).click();
    await page.getByRole('button', { name: 'Fermer les propriétés' }).waitFor();
    await page.waitForTimeout(300);
    const apres = await symbolePlan.boundingBox();
    const zoneApres = await page.locator('[data-testid="canevas-plan"]').boundingBox();
    verifier(
      'panneau ouvert à la main : le plan rétrécit mais le symbole reste sous le pointeur',
      zoneApres.width < zoneAvant.width - 50 && Math.abs(apres.x - avant.x) < 2 && Math.abs(apres.y - avant.y) < 2,
      `zone ${Math.round(zoneAvant.x)} → ${Math.round(zoneApres.x)}, symbole ${Math.round(avant.x)} → ${Math.round(apres.x)}`,
    );
    await page.keyboard.press('Escape');
    if (await fermer.count()) await fermer.click({ timeout: 2000 }).catch(() => {}); // Échap a pu le fermer entre-temps
    await page.waitForTimeout(300);
    const ferme = await symbolePlan.boundingBox();
    verifier(
      'panneau refermé : le symbole reste encore à la même place',
      Math.abs(ferme.x - avant.x) < 2,
      `${Math.round(avant.x)} → ${Math.round(ferme.x)}`,
    );
  }

  // 2. p5 (à raccorder) choisi sur le plan, puis clic sur le disjoncteur B.
  await choisirSurLePlan([4]);
  verifier('aide avec 1 symbole choisi', (await aide()).startsWith('1 symbole choisi'), await aide());
  verifier('la bande d’aide est mise en avant', await page.locator('.entete-a-cote.a-attribuer').isVisible());
  // Depuis le 21/11/2026, les différentiels portent aussi « Nouveau circuit sous D1 » : on ne garde
  // ici que les « Ajouter à ».
  const marques = () =>
    page
      .locator('.schema-a-cote .marque-ajout')
      .evaluateAll((l) => l.map((g) => g.getAttribute('aria-label')).filter((a) => a?.startsWith('Ajouter à')));
  const nouveaux = () => page.locator('.schema-a-cote .marque-ajout[aria-label^="Nouveau circuit"]').count();
  const boutonsAjout = async () => (await page.locator('.ajouter-a button').allTextContents()).filter((x) => !/^D\d+$/.test(x));
  verifier(
    '« Ajouter à A » et « Ajouter à B » sous les deux disjoncteurs',
    (await marques()).join(', ') === 'Ajouter à A, Ajouter à B',
    (await marques()).join(', '),
  );
  verifier(
    'les deux disjoncteurs sont marqués en orange',
    (await page.locator('.schema-a-cote g.symbole-schema.cible-ajout').count()) === 2 + (await nouveaux()),
    `${await page.locator('.schema-a-cote g.symbole-schema.cible-ajout').count()} marqués, dont ${await nouveaux()} différentiels`,
  );
  await cliquerDisjoncteur(e.djB);
  e = await lire();
  verifier('p5 entre dans B, derrière p4 (B2)', e.reperes[4] === 'B2', e.reperes.join(' '));
  verifier('la sélection du plan est vidée', e.selection.length === 0, String(e.selection.length));
  verifier('message « 1 symbole mis dans le circuit B. »', await page.getByText('1 symbole mis dans le circuit B.').isVisible());

  // 3. Erreur : p1, p2, p3 étaient dans A, on les passe dans B.
  await choisirSurLePlan([0, 1, 2]);
  // CAPTURE=fichier.png : image de l'écran à ce moment (pour regarder la mise en page).
  if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE });
  verifier('aide avec 3 symboles choisis', (await aide()).startsWith('3 symboles choisis'), await aide());
  verifier('tous dans A : seulement « Ajouter à B »', (await marques()).join(', ') === 'Ajouter à B', (await marques()).join(', '));
  verifier('bande d’aide : un seul bouton « Ajouter à : B »', (await boutonsAjout()).join(' ') === 'B', (await boutonsAjout()).join(' '));
  // Un clic sur l'étiquette fait comme un clic sur le disjoncteur.
  await page.locator('.schema-a-cote .marque-ajout[aria-label="Ajouter à B"]').click();
  e = await lire();
  verifier('p1, p2, p3 passent dans B (B3, B4, B5)', e.reperes.join(' ') === 'B3 B4 B5 B1 B2', e.reperes.join(' '));
  verifier('le disjoncteur A, vide, reste (rien retiré d’office)', e.djAExiste);

  // 4. Sans rien de choisi : un clic sur B montre ses 5 points sur le plan, sans rien déplacer.
  await cliquerDisjoncteur(e.djB);
  e = await lire();
  verifier('clic sur B : ses 5 points choisis sur le plan', e.selection.length === 5, String(e.selection.length));
  verifier(
    'le schéma surligne le circuit B',
    (await page.locator(`.schema-a-cote g.symbole-schema.selectionne[data-noeud="${e.djB}"]`).count()) === 1,
  );
  verifier('aide : rien à attribuer (simple vue)', !(await page.locator('.entete-a-cote.a-attribuer').count()));
  verifier('plus d’étiquette ni de bouton « Ajouter à »', (await marques()).length === 0 && (await boutonsAjout()).length === 0);
  await cliquerDisjoncteur(e.djA);
  e = await lire();
  verifier(
    'puis clic sur A : il ne prend pas les points de B (vue seulement)',
    e.reperes.join(' ') === 'B3 B4 B5 B1 B2',
    e.reperes.join(' '),
  );
  verifier(
    'message « aucun symbole sur cette page »',
    await page.getByText('Circuit A : aucun symbole sur cette page du plan.').isVisible(),
  );

  // 5. Place dans le circuit : p1 (B3) passe avant B2, puis après.
  await choisirSurLePlan([0]);
  const ouvrir = page.getByRole('button', { name: 'Ouvrir les propriétés' });
  if (await ouvrir.count()) await ouvrir.click();
  await page.getByText('Place dans le circuit : B3').waitFor();
  await page.getByRole('button', { name: 'Avant B2' }).click();
  e = await lire();
  verifier('« Avant B2 » : p1 devient B2, p5 devient B3', e.reperes[0] === 'B2' && e.reperes[4] === 'B3', e.reperes.join(' '));
  verifier('le panneau suit : « Place dans le circuit : B2 »', await page.getByText('Place dans le circuit : B2').isVisible());
  await page.getByRole('button', { name: 'Après B3' }).click();
  e = await lire();
  verifier('« Après B3 » : p1 revient en B3', e.reperes[0] === 'B3' && e.reperes[4] === 'B2', e.reperes.join(' '));

  // 5 bis. Glisser un symbole du schéma jusqu'à un point orange (demande du 16/11/2026) : p3 (B5)
  // lâché entre B1 et B2 devient B2 ; puis p4 lâché dans le circuit A, vide, devient A1.
  {
    await page.keyboard.press('Escape');
    await choisirSurLePlan([]);
    await page.locator('.schema-a-cote').getByRole('button', { name: 'Tout voir' }).click(); // tout le schéma en vue
    const glisserVers = async (prise, choisirPoint) => {
      const sym = await page.locator(`.schema-a-cote g.symbole-schema[data-noeud="${prise}"] .zone-clic`).boundingBox();
      await page.mouse.move(sym.x + sym.width / 2, sym.y + sym.height / 2);
      await page.mouse.down();
      await page.mouse.move(sym.x + sym.width / 2 + 15, sym.y + sym.height / 2 + 15, { steps: 3 });
      await page.waitForTimeout(100);
      const points = await page.locator('.schema-a-cote circle.emplacement').evaluateAll((l) =>
        l.map((c) => {
          const r = c.getBoundingClientRect();
          return {
            parent: c.dataset.parent,
            action: c.dataset.action,
            index: c.dataset.index,
            x: r.x + r.width / 2,
            y: r.y + r.height / 2,
          };
        }),
      );
      const fantome = await page.locator('.schema-a-cote .symbole-fantome').count();
      const point = choisirPoint(points);
      if (!point) {
        await page.mouse.up();
        return { points: points.length, fantome, proche: false };
      }
      await page.mouse.move(point.x + 6, point.y + 4, { steps: 6 });
      await page.waitForTimeout(100);
      const proche = (await page.locator('.schema-a-cote circle.emplacement-proche').count()) === 1;
      await page.mouse.up();
      await page.waitForTimeout(150);
      return { points: points.length, fantome, proche };
    };
    const ids = await page.evaluate(() => window.__essai.prises);
    let g = await glisserVers(ids[2], (p) => p.find((x) => x.parent === e.parents[3] && x.action === 'enfant' && x.index === '1'));
    verifier('symbole pris : points orange et dessin qui suit le pointeur', g.points > 0 && g.fantome === 1, JSON.stringify(g));
    verifier('près du point visé, il grossit (là où le symbole irait)', g.proche);
    e = await lire();
    verifier('p3 (B5) lâché entre B1 et B2 : il devient B2', e.reperes[2] === 'B2', e.reperes.join(' '));
    verifier('message « Déplacé : circuit B, point 2. »', await page.getByText('Déplacé : circuit B, point 2.').isVisible());
    g = await glisserVers(ids[3], (p) => p.find((x) => x.parent === e.cableA && x.action === 'enfant'));
    e = await lire();
    verifier('p4 lâché dans le circuit A, vide : il devient A1', e.reperes[3] === 'A1', `${e.reperes.join(' ')} ${JSON.stringify(g)}`);
    // Lâché loin de tout point : rien ne bouge.
    const avantRien = e.reperes.join(' ');
    const sym = await page.locator(`.schema-a-cote g.symbole-schema[data-noeud="${ids[0]}"] .zone-clic`).boundingBox();
    const zone = await page.locator('.schema-a-cote .canevas').boundingBox();
    await page.mouse.move(sym.x + sym.width / 2, sym.y + sym.height / 2);
    await page.mouse.down();
    await page.mouse.move(sym.x + sym.width / 2 + 15, sym.y + sym.height / 2 + 15, { steps: 3 });
    await page.waitForTimeout(100);
    // Un endroit à plus de 80 px de tout point orange (et loin des bords, qui font défiler).
    const pts = await page.locator('.schema-a-cote circle.emplacement').evaluateAll((l) =>
      l.map((c) => {
        const r = c.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      }),
    );
    let loin = null;
    for (let y = zone.y + 60; y < zone.y + zone.height - 60 && !loin; y += 20)
      for (let x = zone.x + 60; x < zone.x + zone.width - 60 && !loin; x += 20)
        if (pts.every((p) => Math.hypot(p.x - x, p.y - y) > 80)) loin = { x, y };
    await page.mouse.move(loin.x, loin.y, { steps: 6 });
    await page.waitForTimeout(100);
    const libre = (await page.locator('.schema-a-cote circle.emplacement-proche').count()) === 0;
    await page.mouse.up();
    e = await lire();
    verifier(
      'lâché loin des points orange : rien ne bouge',
      libre && e.reperes.join(' ') === avantRien,
      `${avantRien} → ${e.reperes.join(' ')}`,
    );
    verifier('après le lâcher, plus aucun point orange', (await page.locator('.schema-a-cote circle.emplacement').count()) === 0);
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+z');
    e = await lire();
    verifier('deux fois Ctrl + Z : les deux glisser sont annulés', e.reperes.join(' ') === 'B3 B4 B5 B1 B2', e.reperes.join(' '));

    // Un clic sur une prise du schéma : elle seule, pas tout son circuit (16/11/2026 soir).
    // Le clic qui suit un lâcher de moins de 120 ms est ignoré exprès (Canevas, avaleClic) : sur un
    // PC rapide, l'essai cliquait avant (échec du 18/11/2026). Aucune main ne va aussi vite.
    await page.waitForTimeout(200);
    await page.locator(`.schema-a-cote g.symbole-schema[data-noeud="${ids[1]}"]`).click();
    e = await lire();
    verifier(
      'clic sur une prise (B4) : elle seule choisie sur le plan et surlignée',
      e.selection.length === 1 &&
        e.selection[0] === e.places[1] &&
        (await page.locator('.schema-a-cote g.symbole-schema.selectionne').count()) === 1,
      `${e.selection.length} sur le plan, ${await page.locator('.schema-a-cote g.symbole-schema.selectionne').count()} dans le schéma`,
    );
    verifier(
      'message « Circuit B, point 4 : 1 symbole sur cette page du plan. »',
      await page.getByText('Circuit B, point 4 : 1 symbole sur cette page du plan.').isVisible(),
    );
    await page.keyboard.press('Escape');
    await choisirSurLePlan([]);

    // Lâché sur un symbole : sur un disjoncteur, au bout de son circuit ; sur une prise, à sa place.
    const glisserSur = async (prise, sous) => {
      const a = await page.locator(`.schema-a-cote g.symbole-schema[data-noeud="${prise}"] .zone-clic`).boundingBox();
      const b = await page.locator(`.schema-a-cote g.symbole-schema[data-noeud="${sous}"] .zone-clic`).boundingBox();
      await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
      await page.mouse.down();
      await page.mouse.move(a.x + a.width / 2 + 15, a.y + a.height / 2 + 15, { steps: 3 });
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
      await page.waitForTimeout(100);
      const marque = (await page.locator(`.schema-a-cote g.symbole-schema.cible-depot[data-noeud="${sous}"]`).count()) === 1;
      const proche = (await page.locator('.schema-a-cote circle.emplacement-proche').count()) === 1;
      await page.mouse.up();
      await page.waitForTimeout(150);
      return marque && proche;
    };
    let marque = await glisserSur(ids[0], e.djA);
    e = await lire();
    verifier(
      'p1 (B3) lâché sur le disjoncteur A : il est marqué, et p1 va au bout de A (A1)',
      marque && e.reperes[0] === 'A1',
      e.reperes.join(' '),
    );
    marque = await glisserSur(ids[1], ids[3]);
    e = await lire();
    verifier(
      'p2 (B3) lâché sur p4 (B1) : il prend sa place (B1), p4 devient B2',
      marque && e.reperes[1] === 'B1' && e.reperes[3] === 'B2',
      e.reperes.join(' '),
    );
    marque = await glisserSur(ids[1], ids[2]);
    e = await lire();
    verifier(
      'puis lâché plus bas, sur p3 (B4) : il prend sa place (B4)',
      marque && e.reperes[1] === 'B4' && e.reperes[2] === 'B3',
      e.reperes.join(' '),
    );
    for (let i = 0; i < 3; i++) await page.keyboard.press('Control+z');
    e = await lire();
    verifier('trois fois Ctrl + Z : tout revient', e.reperes.join(' ') === 'B3 B4 B5 B1 B2', e.reperes.join(' '));

    // « Plusieurs » : p1 (B3) et p2 (B4) touchés dans le schéma, puis p1 glissé sur le disjoncteur A :
    // les deux partent ensemble (demande du 16/11/2026 soir : un 3D complet d'un bloc).
    await page.getByRole('button', { name: 'Plusieurs' }).click();
    await page.locator(`.schema-a-cote g.symbole-schema[data-noeud="${ids[0]}"]`).click();
    await page.locator(`.schema-a-cote g.symbole-schema[data-noeud="${ids[1]}"]`).click();
    verifier(
      '« Plusieurs » : deux points touchés dans le schéma, les deux surlignés',
      (await page.locator('.schema-a-cote g.symbole-schema.selectionne').count()) === 2 &&
        (await page.getByText('2 points choisis dans le schéma').isVisible()),
    );
    marque = await glisserSur(ids[0], e.djA);
    e = await lire();
    verifier(
      'p1 glissé sur le disjoncteur A : p1 et p2 partent ensemble (A1, A2)',
      marque &&
        e.reperes[0] === 'A1' &&
        e.reperes[1] === 'A2' &&
        (await page.getByText('2 points déplacés dans le circuit A.').isVisible()),
      e.reperes.join(' '),
    );
    await page.keyboard.press('Control+z');
    e = await lire();
    verifier('un seul Ctrl + Z remet les deux', e.reperes.join(' ') === 'B3 B4 B5 B1 B2', e.reperes.join(' '));
    await page.getByRole('button', { name: 'Plusieurs' }).click();
    await page.keyboard.press('Escape');
    await choisirSurLePlan([]);

    // Zoom du schéma, avec « Tout voir » à côté, comme le plan.
    const echelleSchema = () =>
      page
        .locator('.schema-a-cote .canevas-svg > g')
        .getAttribute('transform')
        .then((t) => Number(/scale\(([\d.]+)/.exec(t)[1]));
    await page.locator('.schema-a-cote').getByRole('button', { name: 'Tout voir' }).click();
    const z0 = await echelleSchema();
    await page.locator('.schema-a-cote').getByRole('button', { name: 'Zoom avant' }).click();
    const z1 = await echelleSchema();
    verifier('« Zoom avant » du schéma : il grossit', z1 > z0 * 1.2, `${z0} → ${z1}`);
    verifier(
      '« Tout voir » à côté du zoom du schéma',
      (await page.locator('.schema-a-cote .zoom-a-cote').getByRole('button', { name: 'Tout voir' }).count()) === 1,
    );
    await page.locator('.schema-a-cote').getByRole('button', { name: 'Tout voir' }).click();
    verifier('« Tout voir » : retour au cadrage de départ', Math.abs((await echelleSchema()) - z0) < 0.01, String(await echelleSchema()));
    const barre = await page.locator('.barre-plan').boundingBox();
    verifier('barre du haut resserrée en côte à côte (une ligne)', barre.height < 56, String(Math.round(barre.height)));
    verifier('écran large : les cases restent dans la barre', await page.getByLabel('Transparent').isVisible());
  }

  // 6. Réglage gardé sur ce poste, puis retiré.
  verifier('réglage gardé (mémoire du poste)', (await page.evaluate(() => localStorage.getItem('unipos-plan-cote-a-cote'))) === 'oui');
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('nav.onglets-principaux');
  // Le dossier d'essai n'était pas enregistré : le programme propose de reprendre le travail.
  const reprise = page.getByRole('dialog', { name: 'Reprendre le travail' });
  await reprise.waitFor({ timeout: 5000 }).catch(() => {});
  if (await reprise.count()) await reprise.getByRole('button', { name: 'Reprendre' }).click();
  await page
    .getByRole('tab', { name: /Plan de position/ })
    .click()
    .catch(() => page.keyboard.press('Control+3'));
  verifier('après redémarrage, le schéma est toujours à côté', await page.locator('.schema-a-cote').isVisible());

  // 7. Écran en hauteur (Fold, tablette droite) : le schéma sous le plan.
  await page.setViewportSize({ width: 820, height: 1200 });
  await page.waitForTimeout(300);
  const p2 = await page.locator('.plan-et-schema > .zone-schema').first().boundingBox();
  const s2 = await page.locator('.schema-a-cote').boundingBox();
  verifier(
    'écran en hauteur : le schéma sous le plan',
    s2.y >= p2.y + p2.height - 2 && s2.height > 150,
    `${JSON.stringify(p2)} ${JSON.stringify(s2)}`,
  );
  {
    const barre = await page.locator('.barre-plan').boundingBox();
    verifier('écran en hauteur : la barre du haut tient sur une ligne', barre.height < 56, String(Math.round(barre.height)));
    await page.getByRole('button', { name: 'Affichage' }).click();
    const cases = page.locator('.menu-affichage input[type="checkbox"]');
    verifier(
      '« Affichage » ouvre les 6 cases (avec « Une couleur par circuit »)',
      (await cases.count()) === 6,
      String(await cases.count()),
    );
    const grille = page.locator('.menu-affichage').getByLabel('Afficher la grille');
    const avant = await grille.isChecked();
    await grille.click();
    verifier('une case du menu change le réglage', (await grille.isChecked()) !== avant);
    await grille.click();
    await page.mouse.click(400, 600);
    verifier('clic ailleurs : le menu se ferme', (await page.locator('.menu-affichage').count()) === 0);
  }
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.waitForTimeout(300);
  await page.getByRole('button', { name: 'Côte à côte' }).click();
  verifier('bouton de nouveau : le schéma disparaît', (await page.locator('.schema-a-cote').count()) === 0);
  verifier('aucune erreur dans la page', erreurs.length === 0, erreurs.slice(0, 3).join(' | '));
} catch (err) {
  verifier('l’essai va jusqu’au bout', false, String(err).split('\n')[0]);
} finally {
  await navigateur.close();
  await serveur.close();
}
console.log(echecs ? `\n${echecs} échec(s) sur ${etape}` : `\nTout est bon (${etape} vérifications).`);
process.exit(echecs ? 1 : 0);
