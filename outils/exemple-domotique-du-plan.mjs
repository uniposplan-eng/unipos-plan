// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Exemple demandé le 6/12/2026 : une petite domotique faite comme lui, d'abord le plan de position
// (sans murs), puis le schéma unifilaire. Sur le plan : boutons, lampes, détecteur, volets et prises
// posés et attribués comme des prises (trois circuits). Dans le schéma : un « Module domotique » de la
// bibliothèque posé sur chaque circuit par le point orange du bas, puis chaque liaison faite au clic
// droit sur le bouton, « Domotique : ce bouton commande… », « Avec un relais (sortie du module) ».
// Le dossier est écrit dans OneDrive\UniPos Plan (ses plans) ; à retirer quand il a regardé.
//
//   node outils/exemple-domotique-du-plan.mjs [chemin.unipos]

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const sortie = process.argv[2] ?? path.join(os.homedir(), 'OneDrive', 'UniPos Plan', 'Exemple domotique du plan (06-12-2026).unipos');
const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1447, strictPort: false } });
await serveur.listen();
const navigateur = await chromium.launch();
const page = await (await navigateur.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(e.message));
let echecs = 0;
const noter = (d, ok, detail = '') => {
  console.log(`  ${ok ? 'OK    ' : 'ÉCHEC '} ${d}${detail ? ` : ${detail}` : ''}`);
  if (!ok) echecs++;
};

/** Repère d'un point (A1, B3…) dans le schéma actuel. */
const repere = (id) =>
  page.evaluate(async (i) => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const { numeroter } = await import('/src/modele/numerotation.ts');
    const r = numeroter(lireEtat().document.schema).get(i);
    return `${r?.circuit ?? ''}${r?.numero ?? ''}`;
  }, id);

/** Forme d'un module : M(B(T(L)) …), B bouton, D détecteur, T relais, L lampe, V moteur, P prise. */
const forme = (moduleId) =>
  page.evaluate(async (id) => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const { trouver } = await import('/src/modele/arbre.ts');
    const l = (x) =>
      ({
        module: 'M',
        cable: 'C',
        'bouton-poussoir': 'B',
        'detecteur-mouvement': 'D',
        'point-lumineux': 'L',
        relais: 'T',
        moteur: 'V',
        prise: 'P',
      })[x.type] ?? '?';
    const f = (x) => (x.enfants.length ? `${l(x)}(${x.enfants.map(f).join(' ')})` : l(x));
    return f(trouver(lireEtat().document.schema, id).noeud);
  }, moduleId);

try {
  await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  await page.waitForSelector('nav.onglets-principaux');

  // 1. Le plan de position : chaque point posé sur la page, puis attribué comme des prises.
  const ids = await page.evaluate(async () => {
    const { nouveauDocument, creerNoeud } = await import('/src/modele/document.ts');
    const { ouvrirDocument } = await import('/src/editeur/etat.ts');
    const { attribuer } = await import('/src/plan/raccorder.ts');
    const N = (type, p = {}) => creerNoeud(type, { aRaccorder: true, ...p });
    // Éclairage : séjour (bouton de 4, quatre lampes), cuisine (deux boutons, une lampe), couloir (détecteur).
    const bp4 = N('bouton-poussoir', { contacts: 4, nom: 'Séjour' });
    const lSejour = [1, 2, 3, 4].map(() => N('point-lumineux'));
    const bpCuisine = [N('bouton-poussoir', { nom: 'Cuisine porte' }), N('bouton-poussoir', { nom: 'Cuisine jardin' })];
    const lCuisine = N('point-lumineux');
    const det = N('detecteur-mouvement', { nom: 'Couloir' });
    const lCouloir = N('point-lumineux');
    // Volets : un bouton par volet (montée, descente), et un bouton double pour deux volets.
    const bpV = [
      N('bouton-poussoir', { volets: true, contacts: 2, nom: 'Volet séjour' }),
      N('bouton-poussoir', { volets: true, contacts: 2, nom: 'Volet cuisine' }),
    ];
    const bpV2 = N('bouton-poussoir', { volets: true, contacts: 4, nom: 'Volets chambres' });
    const moteurs = [1, 2, 3, 4].map(() => N('moteur'));
    // Prises commandées : un bouton, deux prises.
    const bpP = N('bouton-poussoir', { nom: 'Prises terrasse' });
    const prises = [N('prise'), N('prise')];
    const tous = [bp4, ...lSejour, ...bpCuisine, lCuisine, det, lCouloir, ...bpV, bpV2, ...moteurs, bpP, ...prises];
    // Positions sur la page (sans murs) : une rangée par pièce.
    const pos = new Map();
    const rangee = (y, liste) => liste.forEach((n, i) => pos.set(n.id, { x: 1500 + i * 1500, y }));
    rangee(1500, [bp4, ...lSejour]);
    rangee(3500, [...bpCuisine, lCuisine, det, lCouloir]);
    rangee(5500, [...bpV, bpV2, ...moteurs]);
    rangee(7500, [bpP, ...prises]);
    let d = nouveauDocument({ differentiels30: 1 });
    const symboles = tous.map((n, i) => ({
      id: `exemple-${i}`,
      noeudId: n.id,
      position: pos.get(n.id),
      rotation: 0,
      texte: 'auto',
      miroirH: false,
      miroirV: false,
      couleur: '',
      verrouille: false,
    }));
    d = {
      ...d,
      plan: {
        ...d.plan,
        libres: tous,
        pages: d.plan.pages.map((g, i) => (i === 0 ? { ...g, symboles: [...g.symboles, ...symboles] } : g)),
      },
    };
    const defauts = { calibrePrises: 16, calibreEclairage: 10, typeCable: 'XVB 3G1,5' };
    const id = (l) => l.map((x) => x.id);
    d = attribuer(d, id([bp4, ...lSejour, ...bpCuisine, lCuisine, det, lCouloir]), null, defauts);
    d = attribuer(d, id([...bpV, bpV2, ...moteurs]), null, { ...defauts, calibreEclairage: 16, typeCable: 'XVB 5G1,5' });
    d = attribuer(d, id([bpP, ...prises]), null, { ...defauts, typeCable: 'XVB 3G2,5' });
    ouvrirDocument(d, null);
    return {
      bp4: bp4.id,
      lSejour: id(lSejour),
      bpCuisine: id(bpCuisine),
      lCuisine: lCuisine.id,
      det: det.id,
      lCouloir: lCouloir.id,
      bpV: id(bpV),
      bpV2: bpV2.id,
      moteurs: id(moteurs),
      bpP: bpP.id,
      prises: id(prises),
      libresRestants: 0,
    };
  });
  const sansCircuit = await page.evaluate(async () => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    return lireEtat().document.plan.libres.length;
  });
  noter('plan : 25 points posés et attribués sur trois circuits', sansCircuit === 0, `${sansCircuit} encore à raccorder`);

  // 2. Le schéma : un module domotique sur chaque circuit, par le point orange du bas.
  await page.keyboard.press('Control+2');
  await page.waitForTimeout(500);
  const cableDe = (id) =>
    page.evaluate(async (x) => {
      const { lireEtat } = await import('/src/editeur/etat.ts');
      const { trouver } = await import('/src/modele/arbre.ts');
      return trouver(lireEtat().document.schema, x).ancetres.at(-1).id;
    }, id);
  const moduleDe = (id) =>
    page.evaluate(async (x) => {
      const { lireEtat } = await import('/src/editeur/etat.ts');
      const { trouver } = await import('/src/modele/arbre.ts');
      return trouver(lireEtat().document.schema, x).ancetres.findLast((a) => a.type === 'module')?.id ?? '';
    }, id);
  const poserModule = async (cable) => {
    if (!(await page.getByPlaceholder('Rechercher un élément').first().isVisible()))
      await page.locator('.palette-rail').getByRole('button', { name: 'Rechercher un élément' }).click();
    await page.getByPlaceholder('Rechercher un élément').first().fill('Module domotique');
    await page.waitForTimeout(300);
    await page.locator('.palette').getByRole('button', { name: 'Module domotique', exact: true }).first().click();
    await page.waitForTimeout(300);
    const point = page.locator(`circle.emplacement[data-action="enfant"][data-parent="${cable}"][data-index="0"]`);
    const trouve = (await point.count()) >= 1;
    if (trouve) await point.first().dispatchEvent('click');
    await page.waitForTimeout(400);
    await page.keyboard.press('Escape');
    return trouve;
  };
  const modules = [];
  for (const [nom, premier] of [
    ['éclairage', ids.bp4],
    ['volets', ids.bpV[0]],
    ['prises', ids.bpP],
  ]) {
    const ok = await poserModule(await cableDe(premier));
    modules.push(await moduleDe(premier));
    noter(`module domotique posé sur le circuit ${nom}, il prend toutes les lignes`, ok && !!modules.at(-1));
  }

  // 3. Les liaisons, au clic droit sur chaque bouton, « Avec un relais (sortie du module) ».
  let etape = '';
  const relier = async (bouton, cible) => {
    const rep = await repere(cible);
    etape = 'clic droit';
    await page.keyboard.press('Escape');
    const g = page.locator(`.onglet-schema [data-noeud="${bouton}"]`).first();
    await g.scrollIntoViewIfNeeded();
    // Un bouton tout en bas peut être sous la barre des coffrets : on fait défiler le schéma, comme lui.
    for (let essai = 0; ; essai++) {
      try {
        await g.click({ button: 'right', timeout: 3000 });
        break;
      } catch (e) {
        if (essai >= 4) throw e;
        await page.mouse.move(700, 450);
        await page.mouse.wheel(0, 300);
        await page.waitForTimeout(300);
      }
    }
    await page.waitForTimeout(300);
    const menu = page.locator('.menu-rapide');
    etape = 'Domotique';
    await menu.getByRole('button', { name: /^Domotique : ce bouton commande/ }).click();
    etape = 'case';
    await page.waitForTimeout(200);
    const ligne = menu.locator('.menu-commande').filter({ hasText: new RegExp(`\\b${rep}(?!\\d)`) });
    if ((await ligne.count()) !== 1) return `${rep} trouvé ${await ligne.count()} fois dans le menu`;
    await ligne.locator('input').click();
    await page.waitForTimeout(200);
    etape = 'avec un relais';
    const avec = menu.getByRole('button', { name: 'Avec un relais (sortie du module)' });
    if (await avec.count()) await avec.click();
    await page.waitForTimeout(300);
    return 'ok';
  };
  const lier = async (texte, bouton, cibles) => {
    const res = [];
    for (const c of cibles)
      res.push(await relier(bouton, c).catch((e) => `arrêt (${etape}) : ${e.message.split('\n').slice(0, 12).join(' / ')}`));
    noter(
      texte,
      res.every((x) => x === 'ok'),
      res.filter((x) => x !== 'ok').join(' ; '),
    );
  };
  await lier('bouton de 4 du séjour → ses quatre lampes', ids.bp4, ids.lSejour);
  await lier('1er bouton de la cuisine → la lampe de la cuisine', ids.bpCuisine[0], [ids.lCuisine]);
  // Le 2e bouton : la lampe est maintenant derrière son relais, c'est le relais qu'on coche.
  const relaisCuisine = await page.evaluate(async (l) => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const { trouver } = await import('/src/modele/arbre.ts');
    return trouver(lireEtat().document.schema, l).ancetres.at(-1).id;
  }, ids.lCuisine);
  await lier('2e bouton de la cuisine → la même lampe (son relais)', ids.bpCuisine[1], [relaisCuisine]);
  await lier('détecteur du couloir → la lampe du couloir', ids.det, [ids.lCouloir]);
  await lier('bouton du volet séjour → son moteur', ids.bpV[0], [ids.moteurs[0]]);
  await lier('bouton du volet cuisine → son moteur', ids.bpV[1], [ids.moteurs[1]]);
  await lier('bouton double des chambres → deux moteurs', ids.bpV2, ids.moteurs.slice(2));
  await lier('bouton de la terrasse → deux prises', ids.bpP, ids.prises);

  // 4. Ce que ça donne.
  const formes = [];
  for (const m of modules) formes.push(await forme(m));
  console.log('\n  Schéma derrière chaque module :');
  for (const f of formes) console.log(`    ${f}`);
  const bilan = await page.evaluate(async (i) => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const { trouver, parcourir } = await import('/src/modele/arbre.ts');
    const { numeroter } = await import('/src/modele/numerotation.ts');
    const { textesAdresses } = await import('/src/schema/disposition.ts');
    const s = lireEtat().document.schema;
    const r = numeroter(s);
    const textes = textesAdresses(s, r);
    const rep = (id) => `${r.get(id)?.circuit ?? ''}${r.get(id)?.numero ?? ''}`;
    const txt = (id) => (textes.get(id) ?? []).map((x) => x.texte).join(' ');
    const adr = (id) => String(trouver(s, id).noeud.proprietes.adresse ?? '');
    const ligne = (nom, id) => `${nom} ${rep(id)} adresse « ${adr(id)} » écrit « ${txt(id)} »`;
    const lignes = [
      ligne('Bouton de 4', i.bp4),
      ...i.lSejour.map((x, k) => ligne(`Lampe séjour ${k + 1}`, x)),
      ...i.bpCuisine.map((x, k) => ligne(`Bouton cuisine ${k + 1}`, x)),
      ligne('Lampe cuisine', i.lCuisine),
      ligne('Détecteur', i.det),
      ligne('Lampe couloir', i.lCouloir),
      ...i.bpV.map((x, k) => ligne(`Bouton volet ${k + 1}`, x)),
      ligne('Bouton double volets', i.bpV2),
      ...i.moteurs.map((x, k) => ligne(`Moteur ${k + 1}`, x)),
      ligne('Bouton terrasse', i.bpP),
      ...i.prises.map((x, k) => ligne(`Prise ${k + 1}`, x)),
    ];
    let relais = 0;
    let telerupteurs = 0;
    parcourir(s, (x) => {
      if (x.type === 'relais') x.proprietes.type === 'telerupteur' ? telerupteurs++ : relais++;
    });
    const charges = [...i.lSejour, i.lCuisine, i.lCouloir, ...i.moteurs, ...i.prises].map(rep);
    return { lignes, relais, telerupteurs, differents: new Set(charges).size === charges.length };
  }, ids);
  console.log('\n  Repères et adresses :');
  for (const l of bilan.lignes) console.log(`    ${l}`);
  console.log('');
  noter('chaque lampe, moteur et prise a un repère différent', bilan.differents);
  noter(`relais posés : ${bilan.relais}, télérupteurs : ${bilan.telerupteurs}`, bilan.telerupteurs === 0);
  noter('aucune erreur dans la page', erreurs.length === 0, erreurs.join(' | '));
  const texte = await page.evaluate(async () => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const { versTexte } = await import('/src/modele/fichier.ts');
    return versTexte(lireEtat().document);
  });
  fs.writeFileSync(sortie, texte);
  console.log(`  Dossier écrit : ${sortie}`);
} catch (e) {
  noter('exemple sans plantage', false, e.message.split('\n')[0]);
} finally {
  await navigateur.close();
  await serveur.close();
}
process.exit(echecs ? 1 : 0);
