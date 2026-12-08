// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Sa façon de faire la domotique (3/12/2026, « c'est moi qui gère ») : sur le plan, les boutons-poussoirs
// attribués à un disjoncteur (A) et les lampes à un autre (B), comme des prises ; dans le schéma,
// le module domotique de la bibliothèque posé à la main derrière le câble des lampes ; puis clic droit
// sur un bouton, « Ce bouton commande : », la lampe cochée ; derrière un module (6/12/2026) « Avec un relais (sortie du module) » ou « Sans relais ».
//
//   node outils/essai-domotique-a-la-main.mjs

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, webkit } from 'playwright';
import { createServer } from 'vite';

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1444, strictPort: false } });
await serveur.listen();
const navigateur = await (await import('./navigateur-essai.mjs')).lancerNavigateur(); // MOTEUR=webkit : moteur de Safari
const page = await (await navigateur.newContext({ viewport: { width: 1440, height: 860 } })).newPage();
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
    const { numeroter } = await import('/src/modele/numerotation.ts');
    const { parcourir, trouver } = await import('/src/modele/arbre.ts');
    const s = lireEtat().document.schema;
    const r = numeroter(s);
    const res = { bp: [], lampes: [], relais: [], modules: 0 };
    parcourir(s, (x) => {
      if (x.type === 'module') res.modules++;
      const a = trouver(s, x.id)?.ancetres ?? [];
      const info = {
        id: x.id,
        repere: `${r.get(x.id)?.circuit ?? ''}${r.get(x.id)?.numero ?? ''}`,
        adresse: String(x.proprietes.adresse ?? ''),
        module: a.some((y) => y.type === 'module'),
        parent: a.at(-1)?.type,
        type: String(x.proprietes.type ?? ''),
      };
      if (x.type === 'bouton-poussoir') res.bp.push(info);
      if (x.type === 'point-lumineux') res.lampes.push(info);
      if (x.type === 'relais') res.relais.push(info);
    });
    return res;
  });

try {
  await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  await page.waitForSelector('nav.onglets-principaux');
  // 1. Le plan : deux boutons sur un nouveau circuit, deux lampes sur un autre, comme des prises.
  const ids = await page.evaluate(async () => {
    const { nouveauDocument, creerNoeud } = await import('/src/modele/document.ts');
    const { ouvrirDocument, lireEtat } = await import('/src/editeur/etat.ts');
    const { attribuer } = await import('/src/plan/raccorder.ts');
    const defauts = { calibrePrises: 16, calibreEclairage: 10, typeCable: 'XVB 3G2,5' };
    let d = nouveauDocument({ differentiels30: 1 });
    const bp = [creerNoeud('bouton-poussoir', { aRaccorder: true }), creerNoeud('bouton-poussoir', { aRaccorder: true })];
    const lampes = [creerNoeud('point-lumineux', { aRaccorder: true }), creerNoeud('point-lumineux', { aRaccorder: true })];
    d = { ...d, plan: { ...d.plan, libres: [...bp, ...lampes] } };
    d = attribuer(
      d,
      bp.map((x) => x.id),
      null,
      defauts,
    );
    d = attribuer(
      d,
      lampes.map((x) => x.id),
      null,
      defauts,
    );
    ouvrirDocument(d, null);
    return { bp: bp.map((x) => x.id), lampes: lampes.map((x) => x.id), domotique: !!lireEtat().document.plan.domotique };
  });
  let e = await etat();
  verifier(
    'boutons sur A, lampes sur B, sans domotique',
    e.bp.every((x) => x.repere.startsWith('A')) && e.lampes.every((x) => x.repere.startsWith('B')) && e.modules === 0,
    JSON.stringify(e),
  );
  await page.keyboard.press('Control+3');
  await page.waitForSelector('[data-testid="canevas-plan"]');
  verifier('plan : plus de « Créer une domotique »', (await page.getByRole('button', { name: /Créer une domotique/ }).count()) === 0);

  // 2. Le schéma : module domotique de la bibliothèque, posé par le point du bas (entre le câble des
  // lampes et la 1re ligne), comme lui le 5/12/2026 : il doit prendre les deux lampes.
  await page.keyboard.press('Control+2');
  await page.waitForTimeout(400);
  const poserModule = async (nom, selecteur) => {
    if (!(await page.getByPlaceholder('Rechercher un élément').first().isVisible()))
      await page.locator('.palette-rail').getByRole('button', { name: 'Rechercher un élément' }).click();
    await page.getByPlaceholder('Rechercher un élément').first().fill(nom);
    await page.waitForTimeout(300);
    await page.locator('.palette').getByRole('button', { name: nom, exact: true }).first().click();
    await page.waitForTimeout(300);
    const point = page.locator(selecteur);
    const trouve = (await point.count()) >= 1;
    if (trouve) await point.first().dispatchEvent('click');
    await page.waitForTimeout(400);
    await page.keyboard.press('Escape');
    return trouve;
  };
  const cableDe = (id) =>
    page.evaluate(async (x) => {
      const { lireEtat } = await import('/src/editeur/etat.ts');
      const { trouver } = await import('/src/modele/arbre.ts');
      return trouver(lireEtat().document.schema, x).ancetres.at(-1).id;
    }, id);
  const cableB = await cableDe(ids.lampes[0]);
  verifier(
    'un point orange en bas, entre le câble des lampes et la 1re ligne',
    await poserModule('Module domotique', `circle.emplacement[data-action="enfant"][data-parent="${cableB}"][data-index="0"]`),
  );
  e = await etat();
  verifier('module posé : les deux lampes de B sont derrière lui', e.modules === 1 && e.lampes.every((x) => x.module), JSON.stringify(e));
  // Alimentation du bus sur les boutons de A, par le point du haut (après la dernière ligne) : elle les prend aussi.
  const cableA = await cableDe(ids.bp[0]);
  const nbA = await page.evaluate(async (c) => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const { trouver } = await import('/src/modele/arbre.ts');
    return trouver(lireEtat().document.schema, c).noeud.enfants.length;
  }, cableA);
  verifier(
    'un point orange en haut du câble des boutons',
    await poserModule(
      'Alimentation de la domotique',
      `circle.emplacement[data-action="enfant"][data-parent="${cableA}"][data-index="${nbA}"]`,
    ),
  );
  e = await etat();
  verifier('alimentation posée : les boutons de A sont derrière elle', e.modules === 2 && e.bp.every((x) => x.module), JSON.stringify(e));

  // 2 bis. Câbles TGGF derrière l'alimentation (ses demandes du 5/12/2026 au soir) : un TGGF posé
  // devant un bouton va du module à ce bouton seulement ; clic droit sur un bouton : ponté depuis le
  // point d'avant, ou câble séparé depuis le module ; clic droit sur le module : tous d'un coup.
  // Les repères ne bougent pas. Forme écrite : « C B C B » (pontés) ou « C B | C B » (un câble par bouton).
  const structureDe = (point) =>
    page.evaluate(async (bp) => {
      const { lireEtat } = await import('/src/editeur/etat.ts');
      const { trouver } = await import('/src/modele/arbre.ts');
      const s = lireEtat().document.schema;
      const m = trouver(s, bp).ancetres.findLast((a) => a.type === 'module');
      const lettre = (x) => ({ cable: 'C', 'bouton-poussoir': 'B', 'point-lumineux': 'L', relais: 'T' })[x.type] ?? '?';
      const suite = (x) => [lettre(x), ...x.enfants.filter((y) => y.type !== 'relais').flatMap(suite)];
      return m.enfants.map((x) => suite(x).join(' ')).join(' | ');
    }, point);
  const structureA = () => structureDe(ids.bp[0]);
  const repBp = () => e.bp.map((x) => x.repere).join(' ');
  const avantCable = repBp();
  const alimId = await page.evaluate(async (bp) => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const { trouver } = await import('/src/modele/arbre.ts');
    return trouver(lireEtat().document.schema, bp).ancetres.at(-1).id;
  }, ids.bp[0]);
  const poserTggf = async (bp) => {
    await page.evaluate(async () => {
      const { choisirOutil } = await import('/src/editeur/etat.ts');
      choisirOutil({ id: 'essai-tggf', nom: 'TGGF', modele: { type: 'cable', proprietes: { typeCable: 'TGGF 4×2×0,8', terre: false } } });
    });
    await page.waitForTimeout(300);
    const point = page.locator(`circle.emplacement[data-action="entre"][data-enfant="${bp}"]`);
    const trouve = (await point.count()) >= 1;
    if (trouve) await point.first().dispatchEvent('click');
    await page.waitForTimeout(400);
    await page.keyboard.press('Escape');
    e = await etat();
    return trouve;
  };
  verifier('un point orange devant le 1er bouton', await poserTggf(ids.bp[0]));
  verifier('TGGF posé devant le 1er bouton : à lui seul', (await structureA()) === 'C B | B', await structureA());
  verifier('un point orange devant le 2e bouton', await poserTggf(ids.bp[1]));
  verifier(
    'TGGF posé devant le 2e bouton : son câble à lui depuis l’alimentation, repères inchangés',
    (await structureA()) === 'C B | C B' && repBp() === avantCable,
    `${await structureA()} ${repBp()} / ${avantCable}`,
  );
  const menuDe = async (id) => {
    await page.keyboard.press('Escape');
    const g = page.locator(`.onglet-schema [data-noeud="${id}"]`).first();
    await g.scrollIntoViewIfNeeded();
    await g.click({ button: 'right' });
    await page.waitForTimeout(300);
    return page.locator('.menu-rapide');
  };
  let m = await menuDe(ids.bp[0]);
  verifier('1er bouton : rien à ponter avant lui', (await m.getByRole('button', { name: /^Ce point :/ }).count()) === 0);
  m = await menuDe(ids.bp[1]);
  await m.getByRole('button', { name: 'Ce point : ponté depuis le point d’avant' }).click();
  await page.waitForTimeout(300);
  e = await etat();
  verifier(
    'clic droit sur le 2e bouton, « ponté depuis le point d’avant » : sur le TGGF du 1er, au-dessus (6/12/2026)',
    (await structureA()) === 'C B B' && repBp() === avantCable,
    `${await structureA()} ${repBp()}`,
  );
  m = await menuDe(ids.bp[1]);
  await m.getByRole('button', { name: 'Ce point : câble séparé depuis le module' }).click();
  await page.waitForTimeout(300);
  e = await etat();
  verifier(
    '« câble séparé depuis le module » : de nouveau un TGGF par bouton',
    (await structureA()) === 'C B | C B' && repBp() === avantCable,
    `${await structureA()} ${repBp()}`,
  );
  m = await menuDe(alimId);
  verifier(
    'clic droit sur l’alimentation : pas « un câble séparé chacun » quand c’est déjà le cas',
    (await m.getByRole('button', { name: /^Tous les points : un câble séparé/ }).count()) === 0,
  );
  verifier(
    'clic droit sur l’alimentation : jamais « Tous les points : pontés » (sa décision du 5/12 au soir)',
    (await m.getByRole('button', { name: /^Tous les points : pontés/ }).count()) === 0,
  );
  // Une boucle TGGF : le 2e bouton de nouveau ponté depuis le 1er, point par point.
  m = await menuDe(ids.bp[1]);
  await m.getByRole('button', { name: 'Ce point : ponté depuis le point d’avant' }).click();
  await page.waitForTimeout(300);
  verifier('boucle refaite point par point : un seul TGGF pour les deux', (await structureA()) === 'C B B', await structureA());
  // Les lampes : clic droit sur le module domotique, un câble séparé vers chaque lampe.
  const modId = await page.evaluate(async (l) => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const { trouver } = await import('/src/modele/arbre.ts');
    return trouver(lireEtat().document.schema, l).ancetres.findLast((a) => a.type === 'module').id;
  }, ids.lampes[0]);
  m = await menuDe(modId);
  await m.getByRole('button', { name: 'Tous les points : un câble séparé chacun depuis le module' }).click();
  await page.waitForTimeout(300);
  verifier(
    'clic droit sur le module domotique : un câble séparé vers chaque lampe',
    (await structureDe(ids.lampes[0])) === 'C L | C L',
    await structureDe(ids.lampes[0]),
  );
  await page.keyboard.press('Escape');

  // 3. Clic droit sur le 1er bouton : « Ce bouton commande : », la 1re lampe, « Avec un relais ».
  const clicDroit = async (id) => {
    await page.keyboard.press('Escape');
    const g = page.locator(`.onglet-schema [data-noeud="${id}"]`).first();
    await g.scrollIntoViewIfNeeded();
    await g.click({ button: 'right' });
    await page.waitForTimeout(300);
    const m = page.locator('.menu-rapide');
    // Replié d'office sous les actions (la liste de toutes les lampes est longue).
    await m.getByRole('button', { name: /^Domotique : ce bouton commande/ }).click();
    await page.waitForTimeout(200);
    return m;
  };
  let menu = await clicDroit(ids.bp[0]);
  verifier(
    'clic droit sur le bouton : « Domotique : ce bouton commande… », replié puis ouvert',
    (await menu.locator('.menu-commande').count()) >= 2,
  );
  const repL1 = e.lampes.find((x) => x.id === ids.lampes[0]).repere;
  const repL2 = e.lampes.find((x) => x.id === ids.lampes[1]).repere;
  const ligne = (rep) => menu.locator('.menu-commande').filter({ hasText: new RegExp(`${rep}$`) });
  verifier(
    'les deux lampes de B sont proposées',
    (await ligne(repL1).count()) === 1 && (await ligne(repL2).count()) === 1,
    `${repL1} ${repL2}`,
  );
  await ligne(repL1).locator('input').click();
  verifier(
    'derrière un module, cocher une lampe demande : avec un relais ou sans relais (sa décision du 6/12)',
    (
      await menu
        .getByRole('group', { name: /^Relais pour/ })
        .getByRole('button')
        .allTextContents()
    ).join(' / ') === 'Avec un relais (sortie du module) / Sans relais',
  );
  await menu.getByRole('button', { name: 'Avec un relais (sortie du module)' }).click();
  await page.waitForTimeout(300);
  e = await etat();
  const l1 = e.lampes.find((x) => x.id === ids.lampes[0]);
  const b1 = e.bp.find((x) => x.id === ids.bp[0]);
  verifier(
    '« Avec un relais » : un relais (pas un télérupteur) devant la lampe, même adresse que le bouton',
    l1.parent === 'relais' && e.relais.length === 1 && !!b1.adresse && e.relais[0].adresse === b1.adresse && e.relais[0].type === 'relais',
    JSON.stringify(e),
  );

  // 4. Le 2e bouton commande la 2e lampe, sans relais ; et aussi le relais du 1er (deux boutons, une lampe).
  menu = await clicDroit(ids.bp[1]);
  await ligne(repL2).locator('input').click();
  await menu.getByRole('button', { name: 'Sans relais' }).click();
  await page.waitForTimeout(300);
  await menu.locator('.menu-commande').filter({ hasText: / : / }).locator('input').click();
  await page.waitForTimeout(300);
  e = await etat();
  const b2 = e.bp.find((x) => x.id === ids.bp[1]);
  const l2 = e.lampes.find((x) => x.id === ids.lampes[1]);
  verifier(
    '2e bouton : la 2e lampe sans relais, et le relais du 1er sans question',
    e.relais.length === 1 &&
      !!l2.adresse &&
      b2.adresse.split(', ').includes(l2.adresse) &&
      b2.adresse.split(', ').includes(e.relais[0].adresse),
    JSON.stringify(e),
  );
  // 5. Décocher : délié.
  await menu
    .locator('.menu-commande')
    .filter({ hasText: new RegExp(`${repL2}$`) })
    .locator('input')
    .click();
  await page.waitForTimeout(300);
  e = await etat();
  verifier(
    'décocher la 2e lampe : le 2e bouton ne la commande plus',
    !e.bp
      .find((x) => x.id === ids.bp[1])
      .adresse.split(', ')
      .includes(e.lampes.find((x) => x.id === ids.lampes[1]).adresse),
  );
  await page.keyboard.press('Escape');
  // 6. Annuler revient en arrière d'un pas.
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(300);
  e = await etat();
  verifier(
    'Ctrl+Z : la 2e lampe de nouveau commandée',
    e.bp
      .find((x) => x.id === ids.bp[1])
      .adresse.split(', ')
      .includes(e.lampes.find((x) => x.id === ids.lampes[1]).adresse),
  );
  // 7. Une 3e lampe ajoutée plus tard à B, comme une prise : elle va derrière le module, et se commande.
  const l3 = await page.evaluate(async (lampe) => {
    const { creerNoeud } = await import('/src/modele/document.ts');
    const { lireEtat, modifierDocument } = await import('/src/editeur/etat.ts');
    const { attribuer } = await import('/src/plan/raccorder.ts');
    const { trouver } = await import('/src/modele/arbre.ts');
    const defauts = { calibrePrises: 16, calibreEclairage: 10, typeCable: 'XVB 3G2,5' };
    const s = lireEtat().document.schema;
    const b = trouver(s, lampe).ancetres.find((a) => a.type === 'disjoncteur').id;
    const n = creerNoeud('point-lumineux', { aRaccorder: true });
    modifierDocument((d) => attribuer({ ...d, plan: { ...d.plan, libres: [...d.plan.libres, n] } }, [n.id], b, defauts));
    return n.id;
  }, ids.lampes[0]);
  e = await etat();
  const l3e = e.lampes.find((x) => x.id === l3);
  verifier(
    '3e lampe ajoutée à B plus tard : sur B, derrière le module',
    !!l3e && l3e.repere.startsWith('B') && l3e.module,
    JSON.stringify(l3e),
  );
  menu = await clicDroit(ids.bp[0]);
  verifier('elle est proposée au clic droit du bouton', (await ligne(l3e.repere).count()) === 1);
  await page.keyboard.press('Escape');
  // 7 bis. Un 3e bouton attribué plus tard à A depuis le plan : au bout, ponté en TGGF comme les autres.
  await page.evaluate(async (bp) => {
    const { creerNoeud } = await import('/src/modele/document.ts');
    const { lireEtat, modifierDocument } = await import('/src/editeur/etat.ts');
    const { attribuer } = await import('/src/plan/raccorder.ts');
    const { trouver } = await import('/src/modele/arbre.ts');
    const defauts = { calibrePrises: 16, calibreEclairage: 10, typeCable: 'XVB 3G2,5' };
    const a = trouver(lireEtat().document.schema, bp).ancetres.find((x) => x.type === 'disjoncteur').id;
    const n = creerNoeud('bouton-poussoir', { aRaccorder: true });
    modifierDocument((d) => attribuer({ ...d, plan: { ...d.plan, libres: [...d.plan.libres, n] } }, [n.id], a, defauts));
  }, ids.bp[0]);
  e = await etat();
  verifier(
    '3e bouton ajouté à A plus tard : ponté sur le même TGGF, A3',
    (await structureA()) === 'C B B B' &&
      e.bp
        .map((x) => x.repere)
        .sort()
        .join(' ') === 'A1 A2 A3',
    `${await structureA()} ${e.bp.map((x) => x.repere).join(' ')}`,
  );
  await page.keyboard.press('Escape');
  // 8. Délier depuis le plan (bande « Choisir ce qu'il commande ») : la lampe reste à sa place dans B.
  const reste = await page.evaluate(
    async ([b, l]) => {
      const { lireEtat, modifierDocument } = await import('/src/editeur/etat.ts');
      const { trouver } = await import('/src/modele/arbre.ts');
      const { commandesDe } = await import('/src/editeur/commande-domotique.ts');
      const { indexPage, commencerLiaison, toucherPendantLiaison, finirLiaison } = await import('/src/plan/etat-plan.ts');
      // Le bouton et la lampe posés sur le plan.
      const pose = (id, noeudId, x) => ({
        id,
        noeudId,
        position: { x, y: 1000 },
        rotation: 0,
        texte: {},
        miroirH: false,
        miroirV: false,
        couleur: '',
        verrouille: false,
      });
      modifierDocument((d) => ({
        ...d,
        plan: {
          ...d.plan,
          pages: d.plan.pages.map((g, i) =>
            i === 0 ? { ...g, symboles: [...g.symboles, pose('p-b', b, 1000), pose('p-l', l, 3000)] } : g,
          ),
        },
      }));
      const d = lireEtat().document;
      const place = d.plan.pages[indexPage(d.plan)].symboles.find((x) => x.noeudId === l);
      if (!place) return 'lampe pas sur le plan';
      commencerLiaison(b);
      toucherPendantLiaison(place.id);
      finirLiaison();
      const apres = lireEtat().document;
      return !commandesDe(apres, b).includes(l) && !!trouver(apres.schema, l) ? 'ok' : 'perdue';
    },
    [ids.bp[1], ids.lampes[1]],
  );
  verifier('délier sur le plan : la lampe reste dans le schéma, sur B', reste === 'ok', reste);

  // 7 ter. Suppr sur le bouton du milieu : un seul câble entre les deux autres ; Ctrl+Z le remet.
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+2');
  await page.waitForTimeout(400);
  const milieu = page.locator(`.onglet-schema [data-noeud="${ids.bp[1]}"]`).first();
  await milieu.scrollIntoViewIfNeeded();
  await milieu.click();
  await page.waitForTimeout(200);
  await page.keyboard.press('Delete');
  await page.waitForTimeout(300);
  const sansMilieu = await structureA();
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(300);
  verifier(
    'Suppr sur le bouton du milieu : les deux autres restent sur le TGGF, Ctrl+Z le remet',
    sansMilieu === 'C B B' && (await structureA()) === 'C B B B',
    `${sansMilieu} / ${await structureA()}`,
  );

  // 8. Le 1er bouton commande la 3e lampe : derrière un module, pas de télérupteur côté bouton (6/12/2026).
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+2');
  await page.waitForTimeout(400);
  menu = await clicDroit(ids.bp[0]);
  e = await etat();
  await ligne(e.lampes.find((x) => x.id === l3).repere)
    .locator('input')
    .click();
  verifier(
    'derrière un module : relais ou sans relais, plus de télérupteur proposé',
    (await menu
      .getByRole('group', { name: /^Relais pour/ })
      .getByRole('button')
      .count()) === 2 && (await menu.getByRole('button', { name: /^Télérupteur/ }).count()) === 0,
  );
  await menu.getByRole('button', { name: 'Avec un relais (sortie du module)' }).click();
  await page.waitForTimeout(300);
  const cote = await page.evaluate(
    async ([bp, lampe]) => {
      const { lireEtat } = await import('/src/editeur/etat.ts');
      const { trouver } = await import('/src/modele/arbre.ts');
      const { sontLies } = await import('/src/editeur/commande-domotique.ts');
      const s = lireEtat().document.schema;
      const l = trouver(s, lampe);
      const rel = l.ancetres.at(-1);
      return rel?.type === 'relais' && rel.proprietes.type === 'relais' && sontLies(trouver(s, bp).noeud, rel) ? 'ok' : JSON.stringify(rel);
    },
    [ids.bp[0], l3],
  );
  verifier('« Avec un relais » : un relais devant la 3e lampe, relié au bouton', cote === 'ok', cote);
  verifier('aucune erreur dans la page', erreurs.length === 0, erreurs.join(' | '));
} catch (err) {
  verifier(`arrêt de l’essai : ${err.message.split('\n')[0]}`, false);
} finally {
  await navigateur.close();
  await serveur.close();
}
console.log(echecs ? `${echecs} échec(s)` : 'Tout est bon');
process.exit(echecs ? 1 : 0);
