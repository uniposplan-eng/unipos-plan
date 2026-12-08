// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Deuxième exemple demandé le 6/12/2026 : la même petite domotique que exemple-domotique-du-plan.mjs,
// d'abord le plan de position (sans murs), puis le schéma unifilaire, mais avec le bus à part :
//   - A : tous les boutons et le détecteur, derrière l'« Alimentation de la domotique », en TGGF :
//     un TGGF depuis l'alimentation jusqu'au 1er bouton, puis ponté d'un bouton au suivant (rez) ;
//     un 2e TGGF depuis l'alimentation pour l'étage : bouton des chambres, puis détecteur du palier ponté ;
//   - B, C, D : relais et lampes, relais et volets, relais et prises, derrière un « Module domotique ».
// Liaisons au clic droit sur le bouton, « Domotique : ce bouton commande… », « Avec un relais ».
// Le dossier est écrit dans OneDrive\UniPos Plan (ses plans) ; à retirer quand il a regardé.
//
//   node outils/exemple-domotique-bus-tggf.mjs [chemin.unipos]

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const sortie = process.argv[2] ?? path.join(os.homedir(), 'OneDrive', 'UniPos Plan', 'Exemple domotique bus TGGF (06-12-2026).unipos');
const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1449, strictPort: false } });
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

/** Lit le schéma actuel dans la page. */
const lire = (f, arg) =>
  page.evaluate(
    async ([src, a]) => {
      const { lireEtat } = await import('/src/editeur/etat.ts');
      const arbre = await import('/src/modele/arbre.ts');
      const { numeroter } = await import('/src/modele/numerotation.ts');
      const s = lireEtat().document.schema;
      return new Function('s', 'arbre', 'numeroter', 'a', src)(s, arbre, numeroter, a);
    },
    [f, arg],
  );
const repere = (id) => lire(`const r = numeroter(s).get(a); return (r?.circuit ?? '') + (r?.numero ?? '');`, id);
const parentDe = (id) => lire(`return arbre.trouver(s, a).ancetres.at(-1).id;`, id);
const moduleDe = (id) => lire(`return arbre.trouver(s, a).ancetres.findLast((x) => x.type === 'module')?.id ?? '';`, id);
/** Forme : A alimentation, M module, C câble, B bouton, D détecteur, T relais, L lampe, V moteur, P prise. */
const forme = (id) =>
  lire(
    `const l = (x) => x.type === 'module' ? ((x.proprietes.sorties ?? []).includes('Bus') ? 'A' : 'M')
       : ({ cable: 'C', 'bouton-poussoir': 'B', 'detecteur-mouvement': 'D', 'point-lumineux': 'L', relais: 'T', moteur: 'V', prise: 'P' })[x.type] ?? '?';
     const f = (x) => (x.enfants.length ? l(x) + '(' + x.enfants.map(f).join(' ') + ')' : l(x));
     return f(arbre.trouver(s, a).noeud);`,
    id,
  );

try {
  await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  await page.waitForSelector('nav.onglets-principaux');

  // 1. Le plan de position : chaque point posé sur la page, puis attribué comme des prises.
  //    Tous les boutons ensemble sur un circuit, les lampes, les volets, les prises chacun sur le sien.
  const ids = await page.evaluate(async () => {
    const { nouveauDocument, creerNoeud } = await import('/src/modele/document.ts');
    const { ouvrirDocument } = await import('/src/editeur/etat.ts');
    const { attribuer } = await import('/src/plan/raccorder.ts');
    const N = (type, p = {}) => creerNoeud(type, { aRaccorder: true, ...p });
    const bp4 = N('bouton-poussoir', { contacts: 4, nom: 'Séjour' });
    const lSejour = [1, 2, 3, 4].map(() => N('point-lumineux'));
    const bpCuisine = [N('bouton-poussoir', { nom: 'Cuisine porte' }), N('bouton-poussoir', { nom: 'Cuisine jardin' })];
    const lCuisine = N('point-lumineux');
    const det = N('detecteur-mouvement', { nom: 'Palier' });
    const lCouloir = N('point-lumineux');
    const bpV = [
      N('bouton-poussoir', { volets: true, contacts: 2, nom: 'Volet séjour' }),
      N('bouton-poussoir', { volets: true, contacts: 2, nom: 'Volet cuisine' }),
    ];
    const bpV2 = N('bouton-poussoir', { volets: true, contacts: 4, nom: 'Volets chambres' });
    const moteurs = [1, 2, 3, 4].map(() => N('moteur'));
    const bpP = N('bouton-poussoir', { nom: 'Prises terrasse' });
    const prises = [N('prise'), N('prise')];
    // Rez : séjour, cuisine, volets, terrasse ; étage : chambres et palier (le programme range le
    // détecteur après les boutons quand on les attribue).
    const boutons = [bp4, ...bpCuisine, ...bpV, bpP, bpV2, det];
    const lampes = [...lSejour, lCuisine, lCouloir];
    const tous = [...boutons, ...lampes, ...moteurs, ...prises];
    const pos = new Map();
    const rangee = (y, liste) => liste.forEach((n, i) => pos.set(n.id, { x: 1500 + i * 1500, y }));
    rangee(1500, boutons);
    rangee(3500, lampes);
    rangee(5500, moteurs);
    rangee(7500, prises);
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
    d = attribuer(d, id(boutons), null, defauts);
    d = attribuer(d, id(lampes), null, defauts);
    d = attribuer(d, id(moteurs), null, { ...defauts, calibreEclairage: 16, typeCable: 'XVB 4G1,5' });
    d = attribuer(d, id(prises), null, { ...defauts, typeCable: 'XVB 3G2,5' });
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
    };
  });
  const sansCircuit = await page.evaluate(async () => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    return lireEtat().document.plan.libres.length;
  });
  noter('plan : 25 points posés et attribués sur quatre circuits', sansCircuit === 0, `${sansCircuit} encore à raccorder`);

  // 2. Le schéma : l'alimentation du bus sur le circuit des boutons, un module domotique sur les
  //    trois autres, chacun par le point orange du bas.
  await page.keyboard.press('Control+2');
  await page.waitForTimeout(500);
  const chercher = async (texte, nom) => {
    if (!(await page.getByPlaceholder('Rechercher un élément').first().isVisible()))
      await page.locator('.palette-rail').getByRole('button', { name: 'Rechercher un élément' }).click();
    await page.getByPlaceholder('Rechercher un élément').first().fill(texte);
    await page.waitForTimeout(300);
    await page.locator('.palette').getByRole('button', { name: nom }).first().click();
    await page.waitForTimeout(300);
  };
  const poser = async (selecteur) => {
    const point = page.locator(selecteur);
    const trouve = (await point.count()) >= 1;
    if (trouve) await point.first().dispatchEvent('click');
    await page.waitForTimeout(400);
    await page.keyboard.press('Escape');
    return trouve;
  };
  const surCable = (cable) => `circle.emplacement[data-action="enfant"][data-parent="${cable}"][data-index="0"]`;

  await chercher('Alimentation de la domotique', /Alimentation de la domotique$/);
  const okAlim = await poser(surCable(await parentDe(ids.bp4)));
  const alim = await moduleDe(ids.bp4);
  noter('alimentation de la domotique posée sur le circuit des boutons, elle prend tous les boutons', okAlim && !!alim);

  const modules = [];
  for (const [nom, premier] of [
    ['des lampes', ids.lSejour[0]],
    ['des volets', ids.moteurs[0]],
    ['des prises', ids.prises[0]],
  ]) {
    await chercher('Module domotique', /^Module domotique$/);
    const ok = await poser(surCable(await parentDe(premier)));
    modules.push(await moduleDe(premier));
    noter(`module domotique posé sur le circuit ${nom}, il prend toutes les lignes`, ok && !!modules.at(-1));
  }

  // 3. Le bus en TGGF : un câble TGGF posé devant le 1er bouton (il part de l'alimentation), puis au
  //    clic droit sur chaque bouton suivant « Ce point : ponté depuis le point d'avant » ; à l'étage, le
  //    bouton des chambres « Ce point : câble séparé depuis le module » (2e TGGF), le détecteur ponté.
  let etape = '';
  const clicDroit = async (id) => {
    await page.keyboard.press('Escape');
    const g = page.locator(`.onglet-schema [data-noeud="${id}"]`).first();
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
    return page.locator('.menu-rapide');
  };
  await chercher('TGGF 1×4×0,8 encastré', /^Câble TGGF 1×4×0,8 encastré$/);
  const okTggf = await poser(`circle.emplacement[data-action="entre"][data-parent="${alim}"][data-enfant="${ids.bp4}"]`);
  noter('TGGF posé devant le bouton du séjour, depuis l’alimentation', okTggf && (await parentDe(ids.bp4)) !== alim);
  const menuPoint = async (id, texte) => {
    try {
      const menu = await clicDroit(id);
      await menu.getByRole('button', { name: texte }).click({ timeout: 3000 });
      await page.waitForTimeout(300);
      return 'ok';
    } catch (e) {
      return `arrêt : ${e.message.split('\n')[0]}`;
    }
  };
  const rez = [ids.bpCuisine[0], ids.bpCuisine[1], ids.bpV[0], ids.bpV[1], ids.bpP];
  const ponts = [];
  for (const b of rez) ponts.push(await menuPoint(b, 'Ce point : ponté depuis le point d’avant'));
  noter(
    'rez : chaque bouton ponté en TGGF depuis le bouton d’avant',
    ponts.every((x) => x === 'ok'),
    ponts.filter((x) => x !== 'ok').join(' ; '),
  );
  const etage = await menuPoint(ids.bpV2, 'Ce point : câble séparé depuis le module');
  const palier = await menuPoint(ids.det, 'Ce point : ponté depuis le point d’avant');
  noter(
    'étage : bouton des chambres par son propre TGGF depuis l’alimentation, détecteur du palier ponté',
    etage === 'ok' && palier === 'ok',
    [etage, palier].filter((x) => x !== 'ok').join(' ; '),
  );

  // 4. Les liaisons, au clic droit sur chaque bouton, « Avec un relais (sortie du module) ».
  const relier = async (bouton, cible) => {
    const rep = await repere(cible);
    etape = 'clic droit';
    const menu = await clicDroit(bouton);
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
    // Sur le relais d'une lampe déjà commandée (2e bouton de la cuisine), pas de relais de plus à poser.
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
  await lier('2e bouton de la cuisine → la même lampe (son relais)', ids.bpCuisine[1], [await parentDe(ids.lCuisine)]);
  await lier('détecteur du palier → la lampe du palier', ids.det, [ids.lCouloir]);
  await lier('bouton du volet séjour → son moteur', ids.bpV[0], [ids.moteurs[0]]);
  await lier('bouton du volet cuisine → son moteur', ids.bpV[1], [ids.moteurs[1]]);
  await lier('bouton double des chambres → deux moteurs', ids.bpV2, ids.moteurs.slice(2));
  await lier('bouton de la terrasse → deux prises', ids.bpP, ids.prises);

  // 5. Ce que ça donne.
  console.log('\n  Schéma derrière l’alimentation et chaque module :');
  for (const m of [alim, ...modules]) console.log(`    ${await forme(m)}`);
  const bilan = await page.evaluate(
    async ([i, alim]) => {
      const { lireEtat } = await import('/src/editeur/etat.ts');
      const { trouver, parcourir } = await import('/src/modele/arbre.ts');
      const { numeroter } = await import('/src/modele/numerotation.ts');
      const { textesAdresses } = await import('/src/schema/disposition.ts');
      const { verifierPlan } = await import('/src/plan/verifier-plan.ts');
      const doc = lireEtat().document;
      const s = doc.schema;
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
        ligne('Lampe palier', i.lCouloir),
        ...i.bpV.map((x, k) => ligne(`Bouton volet ${k + 1}`, x)),
        ligne('Bouton double volets', i.bpV2),
        ...i.moteurs.map((x, k) => ligne(`Moteur ${k + 1}`, x)),
        ligne('Bouton terrasse', i.bpP),
        ...i.prises.map((x, k) => ligne(`Prise ${k + 1}`, x)),
      ];
      let relais = 0;
      let telerupteurs = 0;
      const cables = [];
      parcourir(s, (x) => {
        if (x.type === 'relais') x.proprietes.type === 'telerupteur' ? telerupteurs++ : relais++;
      });
      parcourir(trouver(s, alim).noeud, (x) => {
        if (x.type === 'cable') cables.push(String(x.proprietes.typeCable ?? ''));
      });
      // Rien de relié ne doit être venu se mettre derrière l'alimentation du bus.
      let horsBus = 0;
      parcourir(trouver(s, alim).noeud, (x) => {
        if (['relais', 'point-lumineux', 'moteur', 'prise'].includes(x.type)) horsBus++;
      });
      const charges = [...i.lSejour, i.lCuisine, i.lCouloir, ...i.moteurs, ...i.prises].map(rep);
      const remarques = verifierPlan(doc)
        .filter((x) => x.genre === 'a-verifier')
        .map((x) => x.texte);
      return { lignes, relais, telerupteurs, cables, horsBus, remarques, differents: new Set(charges).size === charges.length };
    },
    [ids, alim],
  );
  console.log('\n  Repères et adresses :');
  for (const l of bilan.lignes) console.log(`    ${l}`);
  console.log(`\n  Câbles derrière l’alimentation : ${bilan.cables.join(', ')}`);
  console.log(`  « Vérifier » du plan : ${bilan.remarques.length ? bilan.remarques.join(' | ') : 'rien à vérifier'}\n`);
  noter(
    'bus : seulement des câbles TGGF derrière l’alimentation',
    bilan.cables.length >= 2 && bilan.cables.every((c) => c.startsWith('TGGF')),
  );
  noter('aucun relais ni lampe venu derrière l’alimentation du bus', bilan.horsBus === 0, `${bilan.horsBus}`);
  noter('chaque lampe, moteur et prise a un repère différent', bilan.differents);
  noter(
    'les deux boutons de la cuisine commandent la même lampe',
    bilan.lignes[5].includes('« X5 »') && bilan.lignes[6].includes('« X5 »'),
  );
  noter(`relais posés : ${bilan.relais}, télérupteurs : ${bilan.telerupteurs}`, bilan.telerupteurs === 0 && bilan.relais === 12);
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
