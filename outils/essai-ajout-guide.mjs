// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Ajout guidé (demande du 11/11/2026), dans le vrai programme, avec les boutons : un point
// orange, puis une question à la fois (2 pôles, 32 A, courbe C, 3 kA, XVB 3G2,5 encastré sous
// tube, 3 prises doubles et une lampe) ; la ligne posée d'un coup, retirée par un seul Annuler ;
// « Je ne sais pas » partout et « Poser sans équipement » ; « Rien pour l'instant » ; Retour ;
// le dernier choix mis en avant ; en néerlandais et sur la taille du Fold.
//   npm run essai:ajout-guide
import { createServer } from 'vite';
import { chromium, webkit } from 'playwright';
import { racine } from './commun.mjs';

const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1459, strictPort: false } });
await serveur.listen();
const nav = await (await import('./navigateur-essai.mjs')).lancerNavigateur();
let fautes = 0;
const controle = (ok, quoi) => {
  console.log(`${ok ? 'OK    ' : 'ÉCHEC '} ${quoi}`);
  if (!ok) fautes++;
};

const essai = async ({ largeur, hauteur, langue = 'fr', tactile = false, complet = true }) => {
  const page = await nav.newPage({ viewport: { width: largeur, height: hauteur }, hasTouch: tactile });
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
  page.on('console', (m) => m.type() === 'error' && erreurs.push(m.text().slice(0, 200)));
  await page.addInitScript((l) => {
    if (sessionStorage.getItem('deja')) return;
    sessionStorage.setItem('deja', '1');
    localStorage.clear();
    localStorage.setItem('unipos-plan.langue', l);
  }, langue);
  await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  const t = (fr, v) => page.evaluate(async ([fr, v]) => (await import('/src/langues/index.ts')).t(fr, v), [fr, v]);
  await page.evaluate(async () => (await import('/src/editeur/etat.ts')).changerOnglet('schema'));
  await page.waitForTimeout(300);
  const ou = `${largeur} × ${hauteur}, ${langue}`;
  const noeuds = () =>
    page.evaluate(async () => {
      const { lireEtat } = await import('/src/editeur/etat.ts');
      const tous = [];
      const tour = (n) => (tous.push(n), n.enfants.forEach(tour));
      tour(lireEtat().document.schema);
      return tous;
    });
  const fenetre = page.locator('.fenetre-guide');
  const bouton = async (fr, v) => {
    await fenetre
      .getByRole('button', { name: await t(fr, v), exact: true })
      .first()
      .click();
    await page.waitForTimeout(120);
  };
  const ouvrir = async () => {
    await page
      .locator('.barre-schema')
      .getByRole('button', { name: await t('Ajout guidé'), exact: true })
      .click();
    await page.waitForTimeout(200);
    const aide = (await page.locator('.barre-bas .mode-dessin').textContent()) ?? '';
    const points = await page.locator('circle.emplacement').count();
    await page.locator('circle.emplacement[data-action="enfant"]').first().dispatchEvent('click');
    await page.waitForTimeout(250);
    return { aide, points };
  };

  // 1. L'exemple de l'utilisateur, du début à la fin.
  const avant = (await noeuds()).length;
  const { aide, points } = await ouvrir();
  controle(points > 0 && aide.includes(await t('Ajout guidé')), `${ou} : le bouton montre les points orange (${points}) et l’aide en bas`);
  controle((await fenetre.count()) === 1, `${ou} : le point orange ouvre la fenêtre des questions`);
  const cadre = await fenetre.boundingBox();
  controle(
    !!cadre && cadre.x >= 0 && cadre.y >= 0 && cadre.x + cadre.width <= largeur + 1 && cadre.y + cadre.height <= hauteur + 1,
    `${ou} : la fenêtre tient entière à l’écran`,
  );
  if (complet) {
    await bouton('{n} pôles', { n: 2 });
    await bouton('32 A');
    // Retour : on revient au calibre, puis on le redonne.
    await fenetre.getByRole('button', { name: await t('Retour'), exact: true }).click();
    const question = (await fenetre.locator('legend').textContent()) ?? '';
    controle(question === (await t('Combien d’ampères ?')), `${ou} : « Retour » revient à la question d’avant (${question})`);
    await bouton('32 A');
    await bouton('C');
    await bouton('3 kA');
    await bouton('Un câble');
    await bouton('Encastré sous tube');
    await bouton('XVB');
    await bouton('{n} conducteurs ({n}G)', { n: 3 });
    await bouton('2,5 mm²');
    const resume = await fenetre.locator('.guide-reponse').allTextContents();
    controle(resume.length === 9, `${ou} : les réponses en haut : ${resume.join(' | ')}`);
    for (let i = 0; i < 3; i++) await bouton('Prise double');
    await bouton('Lampe et interrupteur');
    const liste = (await fenetre.locator('.guide-equipements').textContent()) ?? '';
    controle(liste.startsWith('3 × '), `${ou} : la liste du bout du câble : ${liste}`);
    await bouton('Poser la ligne');
  } else {
    await bouton('{n} pôles', { n: 2 });
    await bouton('32 A');
    await bouton('C');
    await bouton('3 kA');
    await bouton('Un câble');
    await bouton('Encastré sous tube');
    await bouton('XVB');
    await bouton('{n} conducteurs ({n}G)', { n: 3 });
    await bouton('2,5 mm²');
    await bouton('Poser sans équipement');
  }
  controle((await fenetre.count()) === 0, `${ou} : la fenêtre se ferme une fois la ligne posée`);
  const apres = await noeuds();
  const disj = apres.find((n) => n.type === 'disjoncteur' && n.proprietes.calibre === 32);
  const cable = disj?.enfants[0];
  controle(
    !!disj &&
      disj.proprietes.poles === 2 &&
      disj.proprietes.courbe === 'C' &&
      disj.proprietes.pouvoirCoupure === 3 &&
      cable?.proprietes.typeCable === 'XVB' &&
      cable.proprietes.section === 2.5 &&
      cable.proprietes.nbConducteurs === 3 &&
      cable.proprietes.pose === 'encastree' &&
      cable.proprietes.conduit === true,
    `${ou} : posé : 2P C32A 3 kA, XVB 3G2,5 encastré sous tube`,
  );
  if (complet)
    controle(
      JSON.stringify(cable?.enfants.map((n) => n.type)) === JSON.stringify(['prise', 'prise', 'prise', 'interrupteur']),
      `${ou} : au bout du câble, 3 prises côte à côte puis la lampe (${cable?.enfants.map((n) => n.type).join(', ')})`,
    );
  else controle(cable?.enfants.length === 0, `${ou} : sans équipement, le câble est posé seul`);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(250);
  controle((await noeuds()).length === avant, `${ou} : un seul « Annuler » retire toute la ligne`);

  // 2. « Je ne sais pas » à chaque question, puis sans équipement ; le dernier choix mis en avant.
  await ouvrir();
  const dernier = (await fenetre.locator('.guide-dernier').allTextContents()).join();
  controle(dernier === (await t('{n} pôles', { n: 2 })), `${ou} : le dernier choix est mis en avant (${dernier})`);
  for (let i = 0; i < 4; i++) await bouton('Je ne sais pas');
  await bouton('Un câble');
  for (let i = 0; i < 4; i++) await bouton('Je ne sais pas');
  await bouton('Poser sans équipement');
  const vide = (await noeuds()).find((n) => n.type === 'disjoncteur' && n.proprietes.calibre === '');
  controle(
    !!vide &&
      vide.proprietes.poles === '' &&
      vide.enfants[0]?.proprietes.typeCable === '' &&
      vide.enfants[0]?.proprietes.pose === 'indeterminee' &&
      vide.enfants[0]?.enfants.length === 0,
    `${ou} : « Je ne sais pas » partout : valeurs laissées vides, rien d’inventé`,
  );
  await page.keyboard.press('Escape');

  // 3. « Rien pour l'instant » : le disjoncteur seul, posé tout de suite.
  await ouvrir();
  await bouton('{n} pôles', { n: 2 });
  await bouton('16 A');
  await bouton('C');
  await bouton('3 kA');
  await bouton('Rien pour l’instant');
  const seul = (await noeuds()).find((n) => n.type === 'disjoncteur' && n.proprietes.calibre === 16 && n.enfants.length === 0);
  controle(!!seul && (await fenetre.count()) === 0, `${ou} : « Rien pour l’instant » : le disjoncteur posé seul`);
  // 4. Un appareil de la bibliothèque, et Échap ferme sans rien poser.
  const nb = (await noeuds()).length;
  await ouvrir();
  for (let i = 0; i < 4; i++) await bouton('Je ne sais pas');
  await bouton('Un câble');
  for (let i = 0; i < 4; i++) await bouton('Je ne sais pas');
  await bouton('Un appareil…');
  await bouton('Four');
  const liste = (await fenetre.locator('.guide-equipements').textContent()) ?? '';
  controle(liste === (await t('Four')), `${ou} : un appareil de la bibliothèque ajouté au bout du câble (${liste})`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  controle((await fenetre.count()) === 0 && (await noeuds()).length === nb, `${ou} : Échap ferme la fenêtre sans rien poser`);
  controle(erreurs.length === 0, `${ou} : aucune erreur dans la page${erreurs.length ? ` (${erreurs.join(' | ')})` : ''}`);
  await page.close();
};

await essai({ largeur: 1500, hauteur: 950 });
await essai({ largeur: 1500, hauteur: 950, langue: 'nl', complet: false });
await essai({ largeur: 1500, hauteur: 950, langue: 'de', complet: false });
await essai({ largeur: 884, hauteur: 1104, tactile: true });

await nav.close();
await serveur.close();
console.log(fautes ? `\n${fautes} contrôle(s) en échec.` : '\nTout est bon.');
process.exit(fautes ? 1 : 0);
