// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Essai sur le vrai appareil Android branché (demande du 13/11/2026 : « des tests jamais faits »).
// Les nouveautés arrivées depuis les essais sur la tablette du 9/11, touchées avec le vrai doigt
// (événements tactiles), dans un exemple ouvert par-dessus le dossier de l'utilisateur et refermé à
// la fin : son dossier n'est pas touché. Relevé : ce qui marche, le temps de chaque geste, les
// erreurs de la page. Stockage du programme et sauvegardes d'essai remis comme avant.
//   - Extra : conditions d'utilisation (9 points), liste des licences chargée depuis l'appareil ;
//   - guides : images de chaque étape réellement chargées, « Ouvrir cet exemple » ;
//   - bibliothèque : chaque catégorie touchée, affichage « Dessins seuls » puis « Dessins et noms » ;
//   - câble choisi par étapes (pose, famille, conducteurs, section), posé sur un point orange ;
//   - Annuler au doigt ; « Ajout guidé » question par question ; un circuit tout fait posé ;
//   - langue changée pendant le travail : onglets et noms posés traduits, puis retour ;
//   - plan : « Remplir une feuille A3 » ; « Fermer l'exemple » rend le dossier de départ.
//   node outils/essai-appareil-nouveautes.mjs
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
const sh = (c) => execFileSync(ADB, ['-s', serie, 'shell', c], { encoding: 'utf8', timeout: 300000 });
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
const symbolesDepart = await page.locator('g.symbole-schema').count(); // onglet affiché au départ
console.log(`Appareil ${serie}, écran ${await page.evaluate(() => `${innerWidth} × ${innerHeight}`)}`);

/** Toucher du doigt au centre d'un élément ; renvoie faux s'il n'est pas à l'écran. */
async function toucher(cible, appui = 60) {
  const el = typeof cible === 'string' ? page.locator(cible).first() : cible;
  await el.scrollIntoViewIfNeeded({ timeout: 2000 }).catch(() => {});
  const b = await el.boundingBox().catch(() => null);
  if (!b) return false;
  const x = b.x + b.width / 2;
  const y = b.y + b.height / 2;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
  await dormir(appui);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await dormir(250);
  return true;
}
const bouton = (nom, dans = page) => dans.getByRole('button', { name: nom, exact: true }).first();
const onglet = (nom) => page.locator('nav.onglets-principaux button').filter({ hasText: nom }).first();
const nbSymboles = () => page.locator('g.symbole-schema').count();
const textesSchema = () => page.locator('svg text').allTextContents();
/** Temps entre le toucher et l'état attendu. */
async function chrono(geste, attendre) {
  const t0 = Date.now();
  await geste();
  await attendre().catch(() => {});
  return Date.now() - t0;
}

try {
  // 1. Extra : conditions et licences.
  console.log('\nExtra › À propos');
  let ms = await chrono(
    () => toucher(onglet('Extra')),
    () => page.waitForSelector('.onglet-extra', { timeout: 5000 }),
  );
  controle(await page.locator('.onglet-extra').isVisible(), `onglet Extra ouvert au doigt (${ms} ms)`);
  // Extra rouvre le dernier guide regardé : revenir à l'aide.
  if (await page.locator('.onglet-extra.guide').count()) await toucher(bouton('Retour à l’aide'));
  controle(
    (await page.locator('.extra-conditions > p').count()) === 9,
    `conditions d’utilisation : ${await page.locator('.extra-conditions > p').count()} points`,
  );
  ms = await chrono(
    () => toucher('.extra-conditions summary'),
    () =>
      page.waitForFunction(() => (document.querySelector('.extra-licences')?.textContent?.length ?? 0) > 100000, null, { timeout: 15000 }),
  );
  const licences = (await page.locator('.extra-licences').textContent()) ?? '';
  controle(
    licences.length > 100000 && licences.includes('licenties van de ingebouwde'),
    `liste des licences chargée depuis l’appareil : ${Math.round(licences.length / 1024)} Ko, en-tête en 3 langues (${ms} ms)`,
  );
  await toucher('.extra-conditions summary');

  // 2. Guides : images chargées, puis l'exemple.
  console.log('\nGuides');
  const guides = page.locator('button[title^="Guide : "]');
  const nbGuides = await guides.count();
  let cassees = 0;
  let images = 0;
  for (let i = 0; i < nbGuides; i++) {
    await toucher(guides.nth(i));
    await page.waitForSelector('.onglet-extra.guide', { timeout: 5000 }).catch(() => {});
    const imgs = page.locator('.onglet-extra.guide img');
    const n = await imgs.count();
    for (let j = 0; j < n; j++) {
      await imgs
        .nth(j)
        .scrollIntoViewIfNeeded()
        .catch(() => {});
      await imgs
        .nth(j)
        .evaluate((im) => (im.complete ? null : new Promise((r) => ((im.onload = r), (im.onerror = r), setTimeout(r, 5000)))))
        .catch(() => {});
      if (!(await imgs.nth(j).evaluate((im) => im.naturalWidth > 0))) cassees++;
    }
    images += n;
    await toucher(guides.nth(i)); // retour à l'aide
  }
  controle(nbGuides >= 3 && cassees === 0, `${nbGuides} guides ouverts au doigt : ${images} images, ${cassees} non chargée(s)`);
  await toucher(guides.first());
  ms = await chrono(
    () => toucher(bouton('Ouvrir cet exemple')),
    () => page.waitForFunction(() => document.querySelectorAll('g.symbole-schema').length > 0, null, { timeout: 10000 }),
  );
  const fermerExemple = bouton('Fermer l’exemple');
  controle(
    (await nbSymboles()) > 0 && (await fermerExemple.count()) === 1,
    `« Ouvrir cet exemple » : schéma de l’exemple affiché, ${await nbSymboles()} symboles (${ms} ms)`,
  );

  // 3. Bibliothèque : catégories et affichage.
  console.log('\nBibliothèque');
  const rail = page.locator('.palette-rail button[aria-pressed]:not(.palette-rail-recueil)');
  const categories = await rail.evaluateAll((l) => l.map((b) => b.getAttribute('aria-label')));
  let vides = [];
  let lent = 0;
  for (let i = 0; i < categories.length; i++) {
    ms = await chrono(
      () => toucher(rail.nth(i)),
      () =>
        page.waitForFunction(
          (i) =>
            document.querySelectorAll('.palette-rail button[aria-pressed]:not(.palette-rail-recueil)')[i]?.getAttribute('aria-pressed') ===
            'true',
          i,
          { timeout: 3000 },
        ),
    );
    lent = Math.max(lent, ms);
    if ((await page.locator('.palette-symboles .palette-dessin').count()) === 0) vides.push(categories[i]);
  }
  controle(
    categories.length === 11 && vides.length === 0,
    `${categories.length} catégories touchées, chacune avec ses dessins${vides.length ? ` (vides : ${vides.join(', ')})` : ''} ; la plus lente ${lent} ms`,
  );
  const longueurTexte = () => page.locator('.palette-symboles').evaluate((e) => e.innerText.trim().length);
  // L'appareil peut être réglé sur « Dessins seuls » (réglage gardé) : on part de « Dessins et noms »,
  // et son réglage est remis à la fin (6/12/2026).
  const auDepart = (await bouton('Dessins seuls').getAttribute('aria-pressed')) === 'true';
  await toucher(bouton('Dessins et noms'));
  const avecNoms = await longueurTexte();
  await toucher(bouton('Dessins seuls'));
  const sansNoms = await longueurTexte();
  await toucher(bouton('Dessins et noms'));
  const remis = await longueurTexte();
  if (auDepart) await toucher(bouton('Dessins seuls'));
  controle(
    sansNoms < avecNoms / 2 && remis === avecNoms,
    `« Dessins seuls » cache les noms (${avecNoms} → ${sansNoms} lettres), « Dessins et noms » les remet`,
  );

  // 4. Câble choisi par étapes, posé au doigt.
  console.log('\nCâble par étapes');
  await toucher(rail.nth(categories.findIndex((c) => /Câbles/.test(c))));
  await toucher(bouton('Tous les câbles'));
  for (const n of ['Sur paroi', 'XVB', '5 conducteurs (triphasé)']) await toucher(bouton(`Suite : ${n}`));
  const colonnes = await page.locator('.palette-variantes').count();
  const derniere = page.locator('.palette-variantes').last().locator('.palette-dessin').nth(3);
  const nomCable = (await derniere.getAttribute('aria-label').catch(() => '')) ?? '';
  const b = await page.locator('.palette-variantes').last().boundingBox();
  const largeur = await page.evaluate(() => innerWidth);
  controle(colonnes === 4 && !!b && b.x + b.width <= largeur + 1, `4 colonnes (pose, famille, conducteurs, section), entières à l’écran`);
  await toucher(derniere);
  const avantCable = await nbSymboles();
  ms = await chrono(
    () => toucher('circle.emplacement'),
    () => page.waitForFunction((n) => document.querySelectorAll('g.symbole-schema').length > n, avantCable, { timeout: 5000 }),
  );
  const apresCable = await nbSymboles();
  controle(
    apresCable > avantCable && nomCable.includes('5G6') && (await textesSchema()).some((x) => x.includes('5G6')),
    `« ${nomCable} » posé au doigt sur un point orange (${avantCable} → ${apresCable} symboles, ${ms} ms)`,
  );

  // 5. Annuler au doigt.
  const annuler = page.locator('button.icone').filter({ hasText: 'Annuler' }).first();
  await toucher(annuler);
  await dormir(300);
  controle((await nbSymboles()) === avantCable, `« Annuler » au doigt retire le câble (${await nbSymboles()} symboles)`);
  await page.keyboard.press('Escape');

  // 6. Ajout guidé, question par question.
  console.log('\nAjout guidé');
  const avantGuide = await nbSymboles();
  await toucher(page.locator('.barre-schema').getByRole('button', { name: 'Ajout guidé', exact: true }));
  await toucher('circle.emplacement[data-action="enfant"]');
  const fenetre = page.locator('.fenetre-guide');
  const cadre = await fenetre.boundingBox().catch(() => null);
  const ecran = await page.evaluate(() => [innerWidth, innerHeight]);
  controle(
    !!cadre && cadre.x >= 0 && cadre.y >= 0 && cadre.x + cadre.width <= ecran[0] + 1 && cadre.y + cadre.height <= ecran[1] + 1,
    `le point orange ouvre la fenêtre des questions, entière à l’écran`,
  );
  const reponses = [
    '2 pôles',
    '32 A',
    'C',
    '3 kA',
    'Un câble',
    'Encastré sous tube',
    'XVB',
    '3 conducteurs (3G)',
    '2,5 mm²',
    'Prise double',
    'Prise double',
    'Poser la ligne',
  ];
  const ratees = [];
  let lentGuide = 0;
  for (const r of reponses) {
    const t0 = Date.now();
    if (!(await toucher(bouton(r, fenetre)))) ratees.push(r);
    lentGuide = Math.max(lentGuide, Date.now() - t0);
  }
  await dormir(400);
  controle(
    ratees.length === 0 && (await fenetre.count()) === 0 && (await nbSymboles()) >= avantGuide + 3,
    `12 réponses touchées une à une, ligne posée (${avantGuide} → ${await nbSymboles()} symboles, réponse la plus lente ${lentGuide} ms)${ratees.length ? ` ; pas trouvé : ${ratees.join(', ')}` : ''}`,
  );

  // 7. Circuit tout fait.
  console.log('\nCircuit tout fait');
  // Les circuits tout faits sont dans le dossier « Installations toutes faites » de chaque
  // catégorie : celui de « Sources et photovoltaïque », puis le premier circuit photovoltaïque.
  const iCircuits = categories.findIndex((c) => /photovolta/i.test(c));
  await toucher(rail.nth(iCircuits));
  await toucher(page.locator('.palette-symboles .palette-dessin[aria-label^="Dossier"]').first());
  const circuit = page.locator('.palette-variantes .palette-dessin[aria-label^="Photovolta"]').first();
  const nomCircuit = (await circuit.getAttribute('aria-label', { timeout: 5000 })) ?? '';
  await toucher(circuit);
  const avantCircuit = await nbSymboles();
  await toucher('circle.emplacement');
  await dormir(400);
  controle(
    iCircuits >= 0 && (await nbSymboles()) >= avantCircuit + 2,
    `« ${nomCircuit} » posé au doigt (${avantCircuit} → ${await nbSymboles()} symboles)`,
  );
  await page.keyboard.press('Escape');

  // 8. Langue changée en plein travail, puis retour.
  console.log('\nLangue');
  const textesFr = await textesSchema();
  const changerLangue = async (nom) => {
    await toucher(page.locator('nav.onglets-principaux button:not([title$="+ 9"])').nth(5)); // Extra
    await toucher(page.locator('.barre-boutons button').first()); // Configuration
    // La configuration rouvre sa dernière page : aller sur « Langue ».
    await toucher(page.getByRole('button', { name: /^(Langue|Taal|Sprache)$/ }).first());
    await toucher(bouton(nom));
    await page.keyboard.press('Escape');
    await toucher(page.locator('nav.onglets-principaux button:not([title$="+ 9"])').nth(1));
    await dormir(500);
  };
  await changerLangue('Nederlands');
  const ongletsNl = await page.locator('nav.onglets-principaux button:not([title$="+ 9"])').allTextContents();
  const textesNl = await textesSchema();
  const changes = textesNl.filter((x, i) => x !== textesFr[i]).length;
  controle(
    ongletsNl.some((x) => /Eendraadschema/i.test(x)) && changes > 0,
    `en néerlandais : onglets traduits, ${changes} textes du schéma changés (noms posés par la bibliothèque)`,
  );
  await changerLangue('Français');
  const retour = await textesSchema();
  controle(
    JSON.stringify(retour) === JSON.stringify(textesFr),
    `retour en français : le schéma redevient exactement comme avant (${retour.length} textes)`,
  );

  // 9. Plan : remplir une feuille A3.
  console.log('\nPlan');
  await toucher(fermerExemple);
  await toucher(onglet('Extra'));
  const guidePlan = guides.filter({ hasText: /^Plan de position$/ }).first();
  await toucher(guidePlan);
  await toucher(bouton('Ouvrir cet exemple'));
  await dormir(1500);
  // Tablette debout : les réglages de la page sont derrière « Ouvrir les propriétés ».
  const ouvrirProprietes = page.locator('button[title="Ouvrir les propriétés"], button[aria-label="Ouvrir les propriétés"]');
  if (await ouvrirProprietes.count()) await toucher(ouvrirProprietes.first());
  const remplir = page.locator('button', { hasText: 'Remplir une feuille A3' }).first();
  const transformAvant = await page.locator('svg').evaluateAll((l) => l.map((s) => s.innerHTML.length).join(','));
  const touche = await toucher(remplir);
  await dormir(600);
  const transformApres = await page.locator('svg').evaluateAll((l) => l.map((s) => s.innerHTML.length).join(','));
  controle(
    touche && transformApres !== transformAvant,
    `« Remplir une feuille A3 » touché : le plan change de taille${touche ? '' : ' (bouton introuvable)'}`,
  );

  // 10. Fermer l'exemple : retour au dossier de départ.
  await toucher(bouton('Fermer l’exemple'));
  await dormir(800);
  controle(
    (await page.title()) === titreDepart && (await bouton('Fermer l’exemple').count()) === 0,
    `« Fermer l’exemple » rend le dossier de départ (« ${await page.title()} »)`,
  );
} catch (e) {
  controle(false, `arrêt de l’essai : ${e.message.split('\n')[0]}`);
}
// Arrêt en plein milieu : l'exemple resterait ouvert par-dessus le dossier (même après rechargement).
await page
  .evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Fermer l’exemple')?.click())
  .catch(() => {});
await dormir(800);

controle(erreurs.length === 0, `aucune erreur dans la page${erreurs.length ? ` : ${[...new Set(erreurs)].join(' | ')}` : ''}`);
// Remise en état : stockage (langue, affichage, réglages) et sauvegardes faites pendant l'essai.
await remettreStockage(page, stockage).catch(() => {});
const effacees = await effacerSauvegardesEssai(page, sauvegardes).catch(() => 0);
await page.waitForSelector('nav.onglets-principaux', { timeout: 20000 }).catch(() => {});
const symbolesFin = await page
  .locator('g.symbole-schema')
  .count()
  .catch(() => -1);
console.log(
  `\nRemis comme avant : stockage, ${effacees} sauvegarde(s) d’essai effacée(s) ; dossier de départ : ${symbolesDepart} → ${symbolesFin} symboles.`,
);
console.log(echecs ? `${echecs} échec(s) sur ${etape} vérifications.` : `Tout est bon (${etape} vérifications).`);
await nav.close();
process.exit(echecs ? 1 : 0);
