// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Essai dans la vraie page (demande du 20/11/2026) : 3D et 2x2D complets posés clic par clic dans
// « À raccorder », mis dans le schéma (nouveau circuit, puis « Ajouter à A » du côte à côte), et
// « Tout voir » de lui-même après chaque ajout. Résultat en texte.
//
//   node outils/essai-commandes-completes.mjs
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium, webkit } from 'playwright';

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1442, strictPort: false } });
await serveur.listen();
const navigateur = await (await import('./navigateur-essai.mjs')).lancerNavigateur();
const page = await navigateur.newPage({ viewport: { width: 1600, height: 900 } });
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(e.message));
page.on('console', (m) => m.type() === 'error' && erreurs.push(m.text()));
let n = 0;
let echecs = 0;
const verifier = (d, ok, detail = '') => {
  n++;
  console.log(`  ${ok ? 'OK    ' : 'ÉCHEC '} ${n}. ${d}${!ok && detail ? ` (${detail})` : ''}`);
  if (!ok) echecs++;
};
const etat = () =>
  page.evaluate(async () => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const { lireEtatPlan } = await import('/src/plan/etat-plan.ts');
    const { numeroter } = await import('/src/modele/numerotation.ts');
    const { parcourir } = await import('/src/modele/arbre.ts');
    const d = lireEtat().document;
    const r = numeroter(d.schema);
    const chaines = [];
    parcourir(d.schema, (x) => {
      if (x.type !== 'cable') return;
      for (const l of x.enfants) {
        const c = [];
        for (let y = l; y; y = y.enfants[0])
          c.push(
            (y.type === 'interrupteur' ? y.proprietes.type : y.type) + ':' + (r.get(y.id)?.circuit ?? '') + (r.get(y.id)?.numero ?? ''),
          );
        chaines.push(c.join(' > '));
      }
    });
    return {
      libres: d.plan.libres.filter((x) => x.proprietes.aRaccorder).length,
      poses: d.plan.pages[0].symboles.length,
      selection: lireEtatPlan().selection.length,
      pose: !!lireEtatPlan().pose,
      chaines,
    };
  });
/** Tous les symboles du schéma du côte à côte sont-ils dans sa zone visible ? */
const toutVisible = () =>
  page.evaluate(() => {
    const zone = document.querySelector('.schema-a-cote svg.canevas-svg')?.getBoundingClientRect();
    const sym = [...document.querySelectorAll('.schema-a-cote g.symbole-schema')].map((g) => g.getBoundingClientRect());
    return (
      !!zone &&
      sym.length > 0 &&
      sym.every((b) => b.left >= zone.left - 1 && b.right <= zone.right + 1 && b.top >= zone.top - 1 && b.bottom <= zone.bottom + 1)
    );
  });
const zoomerSchema = async () => {
  const b = await page.locator('.schema-a-cote svg.canevas-svg').first().boundingBox();
  await page.mouse.move(b.x + b.width * 0.2, b.y + b.height * 0.2);
  for (let i = 0; i < 12; i++) await page.mouse.wheel(0, -300);
  await page.waitForTimeout(200);
};
const poserEnsemble = async (nom, points) => {
  const rail = page.getByRole('button', { name: /^À raccorder/ });
  if ((await rail.getAttribute('aria-pressed')) !== 'true') await rail.click();
  while (await page.locator('.tiroir-raccorder-titre[aria-expanded="false"]').count())
    await page.locator('.tiroir-raccorder-titre[aria-expanded="false"]').first().click(); // tiroirs (2/12/2026)
  await page.getByRole('button', { name: nom }).click({ timeout: 5000 });
  const plan = await page.locator('[data-testid="canevas-plan"]').boundingBox();
  const textes = [];
  for (const [x, y] of points) {
    textes.push(
      await page
        .locator('.barre-bas .mode-dessin')
        .textContent()
        .catch(() => ''),
    );
    await page.mouse.click(plan.x + plan.width * x, plan.y + plan.height * y);
    await page.waitForTimeout(150);
  }
  return textes;
};
/** Un clic sur un seul symbole du plan (place relative), pour le choisir. */
const choisirUn = async (x, y) => {
  const plan = await page.locator('[data-testid="canevas-plan"]').boundingBox();
  await page.mouse.click(plan.x + plan.width * x, plan.y + plan.height * y);
  await page.waitForTimeout(200);
};

try {
  await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  await page.waitForSelector('nav.onglets-principaux');
  await page.evaluate(async () => {
    const { nouveauDocument } = await import('/src/modele/document.ts');
    const { ouvrirDocument } = await import('/src/editeur/etat.ts');
    ouvrirDocument(nouveauDocument({ differentiels30: 1 }), null);
  });
  await page
    .getByRole('tab', { name: /Plan de position/ })
    .click({ timeout: 5000 })
    .catch(() => page.keyboard.press('Control+3'));
  await page.waitForSelector('[data-testid="canevas-plan"]');
  await page.getByRole('button', { name: 'Côte à côte' }).click();
  await page.waitForSelector('.schema-a-cote svg.canevas-svg');

  // 1. 3D complet : quatre clics.
  const t3 = await poserEnsemble(/^3D complet/, [
    [0.2, 0.3],
    [0.4, 0.3],
    [0.6, 0.3],
    [0.4, 0.6],
  ]);
  verifier(
    '3D : la barre du bas dit quoi poser à chaque clic',
    t3[0].includes('1er va-et-vient (1 sur 4)') && t3[1].includes('le permutateur (2 sur 4)') && t3[3].includes('la lampe (4 sur 4)'),
    t3.join(' | '),
  );
  let e = await etat();
  verifier(
    '3D : 4 symboles posés « à raccorder », rien de choisi ni demandé, plus rien en main (21/11)',
    e.libres === 4 && e.poses === 4 && e.selection === 0 && !e.pose,
    JSON.stringify(e),
  );

  // 2. Plus tard : la lampe seule choisie, schéma zoomé fort, puis « Attribuer à un circuit » :
  // toute la commande suit, et le schéma se recadre seul.
  await choisirUn(0.4, 0.6);
  e = await etat();
  verifier('3D : un clic sur la lampe choisit toute la commande (21/11)', e.selection === 4, JSON.stringify(e));
  await choisirUn(0.4, 0.6);
  e = await etat();
  verifier('3D : un 2e clic sur la lampe ne choisit plus qu’elle', e.selection === 1, JSON.stringify(e));
  await zoomerSchema();
  const ouvrir = page.getByRole('button', { name: 'Ouvrir les propriétés' });
  if (await ouvrir.count()) await ouvrir.click();
  await page
    .getByRole('button', { name: /Attribuer à un circuit/ })
    .first()
    .click({ timeout: 5000 });
  await page.waitForTimeout(300);
  // Fenêtre du nouveau circuit éventuelle : on la valide.
  const ok = page.getByRole('button', { name: /^(Créer|Attribuer|OK)/ });
  if (await page.locator('.fenetre, [role="dialog"]').count())
    await ok
      .last()
      .click()
      .catch(() => {});
  await page.waitForTimeout(400);
  e = await etat();
  verifier(
    '3D dans le schéma : va-et-vient > permutateur > va-et-vient > lampe, un seul point',
    e.chaines.some((c) => /^va-et-vient:A1 > permutateur:A1 > va-et-vient:A1 > point-lumineux:A1$/.test(c)),
    e.chaines.join(' / '),
  );
  verifier('après l’ajout, tout le schéma est visible (Tout voir de lui-même)', await toutVisible());

  // 3. 2x2D complet, puis clic sur le disjoncteur A dans le schéma.
  const t22 = await poserEnsemble(/^2x2D complet/, [
    [0.2, 0.75],
    [0.7, 0.75],
    [0.3, 0.9],
    [0.6, 0.9],
  ]);
  verifier(
    '2x2D : 1er clic = les deux va-et-vient côte à côte',
    t22[0].includes('1er endroit') && t22[2].includes('la lampe 1'),
    t22.join(' | '),
  );
  e = await etat();
  verifier('2x2D : 6 symboles posés en 4 clics, rien de choisi', e.libres === 6 && e.poses === 10 && e.selection === 0, JSON.stringify(e));
  // Plus tard : la lampe 2 seule choisie ; les cinq autres suivent.
  await choisirUn(0.6, 0.9);
  await zoomerSchema();
  const dj = await page.evaluate(async () => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const { parcourir } = await import('/src/modele/arbre.ts');
    let id = '';
    parcourir(lireEtat().document.schema, (x) => x.type === 'disjoncteur' && !id && (id = x.id));
    return id;
  });
  await page.getByRole('button', { name: 'Ajouter à A' }).first().click();
  await page.waitForTimeout(400);
  e = await etat();
  const lignes = e.chaines.filter((c) => /^va-et-vient:A\d > va-et-vient:A\d > point-lumineux:A\d$/.test(c));
  verifier(
    '2x2D dans A : deux lignes 2D, chacune avec sa lampe (A2 et A3)',
    lignes.length === 2 && lignes[0].includes('A2') && lignes[1].includes('A3'),
    e.chaines.join(' / ') + ' dj ' + dj,
  );
  verifier('après l’ajout, tout le schéma est visible', await toutVisible());

  // 4. 2D complet, un clic dessus, puis « Nouveau circuit sous » un différentiel (21/11/2026).
  await poserEnsemble(/^2D complet/, [
    [0.75, 0.3],
    [0.85, 0.3],
    [0.8, 0.5],
  ]);
  await choisirUn(0.8, 0.5);
  e = await etat();
  verifier('2D : un clic, ses 3 symboles choisis', e.selection === 3, JSON.stringify(e));
  const avant = e.chaines.length;
  await page
    .getByRole('button', { name: /^Nouveau circuit sous / })
    .last()
    .click({ timeout: 5000 });
  await page.waitForTimeout(400);
  e = await etat();
  verifier(
    '2D : nouveau circuit sous le différentiel, va-et-vient > va-et-vient > lampe, plus rien à raccorder',
    e.libres === 0 && e.chaines.length > avant && e.chaines.some((c) => /^va-et-vient:B1 > va-et-vient:B1 > point-lumineux:B1$/.test(c)),
    e.chaines.join(' / '),
  );

  // 5. Four posé avec sa prise (« Raccordé par : Une prise »), puis moteur de volet proposé.
  const rail = page.getByRole('button', { name: /^À raccorder/ });
  if ((await rail.getAttribute('aria-pressed')) !== 'true') await rail.click();
  while (await page.locator('.tiroir-raccorder-titre[aria-expanded="false"]').count())
    await page.locator('.tiroir-raccorder-titre[aria-expanded="false"]').first().click(); // tiroirs (2/12/2026)
  await page.waitForTimeout(200);
  verifier('« Moteur de volet » proposé dans À raccorder', (await page.getByRole('button', { name: 'Moteur de volet' }).count()) === 1);
  const boutons = await page.locator('.raccord-appareil button').allTextContents();
  if (!boutons.length)
    console.log(
      '  (boutons « Raccordé par » absents ; palette : ' +
        (await page.locator('.palette-plan, aside').first().innerText()).slice(0, 300) +
        ')',
    );
  await page.getByRole('button', { name: 'Une prise', exact: true }).click({ timeout: 5000 });
  await page
    .getByRole('button', { name: /^Four$/ })
    .first()
    .click({ timeout: 5000 });
  await choisirUn(0.9, 0.85);
  const four = await page.evaluate(async () => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    return lireEtat().document.plan.libres.map((n) => [n.type, n.enfants.map((x) => x.proprietes.type)]);
  });
  verifier(
    'four avec une prise : la prise posée, le four derrière elle',
    JSON.stringify(four) === '[["prise",["four"]]]',
    JSON.stringify(four),
  );
  await page.keyboard.press('Escape');

  // 6. Tous les symboles des pièces dans « À raccorder », domotique comprise, et bouton « Vérifier »
  //    (demandes du 21/11/2026, après-midi).
  if ((await rail.getAttribute('aria-pressed')) !== 'true') await rail.click();
  while (await page.locator('.tiroir-raccorder-titre[aria-expanded="false"]').count())
    await page.locator('.tiroir-raccorder-titre[aria-expanded="false"]').first().click(); // tiroirs (2/12/2026)
  await page.waitForTimeout(200);
  verifier(
    'domotique, bouton-poussoir et détecteur proposés dans À raccorder',
    (await page.getByRole('button', { name: 'Bouton-poussoir domotique' }).count()) === 1 &&
      (await page.getByRole('button', { name: /^Bouton-poussoir$/ }).count()) === 1 &&
      (await page.getByRole('button', { name: /^Détecteur de mouvement$/ }).count()) === 1,
  );
  await page.getByRole('button', { name: /^Vérifier$/ }).click({ timeout: 5000 });
  const fenetre = page.getByRole('dialog', { name: 'Vérifier le plan et le schéma' });
  const ligne = fenetre.locator('.remarque button', { hasText: /^Prise$/ });
  verifier(
    'Vérifier : la prise du four est « pas encore dans le schéma »',
    (await fenetre.getByText(/^Sur le plan, pas encore dans le schéma/).count()) === 1 && (await ligne.count()) === 1,
    (await fenetre.innerText()).slice(0, 300),
  );
  await ligne.click();
  e = await etat();
  verifier('Vérifier : un clic sur la ligne choisit la prise sur le plan', e.selection === 1, JSON.stringify(e));
  await page
    .getByRole('button', { name: /^Nouveau circuit sous / })
    .last()
    .click({ timeout: 5000 });
  await page.waitForTimeout(400);
  verifier(
    'Vérifier : la fenêtre se met à jour, la prise attribuée n’y est plus',
    (await ligne.count()) === 0 && (await fenetre.getByText(/^Sur le plan, pas encore dans le schéma/).count()) === 0,
    (await fenetre.innerText()).slice(0, 300),
  );
  await page.keyboard.press('Escape');
  verifier('Échap ferme la fenêtre de vérification', (await fenetre.count()) === 0);

  // 7. Entre deux ajouts, le zoom reste libre.
  await zoomerSchema();
  verifier('le zoom à la main reste possible (le schéma n’est plus entier)', !(await toutVisible()));
  verifier('aucune erreur dans la page', erreurs.length === 0, erreurs.join(' | '));
} catch (err) {
  console.log('  ÉCHEC : ' + err.message.split('\n')[0]);
  echecs++;
} finally {
  await navigateur.close();
  await serveur.close();
}
console.log(echecs ? `${echecs} échec(s)` : 'Tout est bon');
process.exit(echecs ? 1 : 0);
