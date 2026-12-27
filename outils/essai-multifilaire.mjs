// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Schéma multifilaire à l'écran, dans les trois langues, à la souris et au doigt (nuit du 22 au 23/12/2026) :
// languette « Multifilaire », feuilles, choix d'une phase (et retour à la proposition, et Annuler), contact,
// bornes, appareil dans le coffret ou dehors, couleurs, zoom, retour à l'unifilaire, case de l'onglet Imprimer, tension inconnue, débordements.
//   node outils/essai-multifilaire.mjs [image.png]
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createServer } from 'vite';
import { racine } from './commun.mjs';

const image = process.argv[2];
const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1486, strictPort: false } });
await serveur.listen();
const nav = await (await import('./navigateur-essai.mjs')).lancerNavigateur();
const texte = await readFile(path.join(racine, 'src/guides/exemples/maison-dupont-2.unipos'), 'utf8');
const lambert = await readFile(path.join(racine, 'src/guides/exemples/immeuble-lambert.unipos'), 'utf8');
let rates = 0;
const voir = (quoi, bon, detail = '') => {
  if (!bon) rates++;
  console.log(`${bon ? 'bon ' : 'RATÉ'} ${quoi}${!bon && detail !== '' ? ` : ${JSON.stringify(detail)}` : ''}`);
};

const essayer = async (langue, largeur, hauteur, doigt) => {
  const contexte = await nav.newContext({ viewport: { width: largeur, height: hauteur }, hasTouch: doigt });
  const page = await contexte.newPage();
  page.setDefaultTimeout(8000);
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
  await page.addInitScript((l) => localStorage.setItem('unipos-plan.langue', l), langue);
  await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  const nom = `${langue} ${largeur}x${hauteur}${doigt ? ' doigt' : ''}`;
  const T = (fr) => page.evaluate(async (fr) => (await import('/src/langues/index.ts')).t(fr), fr);
  const bouton = async (fr, dans = page) => dans.getByRole('button', { name: await T(fr), exact: true });
  const appuyer = (cible) => (doigt ? cible.tap() : cible.click());
  const ouvrir = (texte) =>
    page.evaluate(async (texte) => {
      const etat = await import('/src/editeur/etat.ts');
      const { lireTexte } = await import('/src/modele/fichier.ts');
      etat.ouvrirDocument(lireTexte(texte).document, null);
      etat.changerOnglet('schema');
    }, texte);
  const lettre = (l) =>
    page.evaluate(async (l) => {
      const { document } = (await import('/src/editeur/etat.ts')).lireEtat();
      const { numeroter } = await import('/src/modele/numerotation.ts');
      const { trouver } = await import('/src/modele/arbre.ts');
      const id = [...numeroter(document.schema)].find(([, r]) => r.porteLettre && r.circuit === l)[0];
      return { id, phases: trouver(document.schema, id).noeud.proprietes.phaseChoisie ?? null };
    }, l);
  const deborde = () =>
    page.evaluate(() => {
      const b = document.querySelector('.barre-boutons');
      return { page: document.documentElement.scrollWidth - innerWidth, barre: b.scrollWidth - b.clientWidth };
    });

  await ouvrir(texte);
  await appuyer(await bouton('Multifilaire'));
  const feuilles = page.locator('.vue-multifilaire .imprimer-page');
  voir(`${nom} : cinq feuilles`, (await feuilles.count()) === 5, await feuilles.count());
  const d = await deborde();
  voir(`${nom} : rien ne déborde`, d.page <= 0 && d.barre <= 1, d);

  // Phase du circuit B : proposée L2+N, choisie L3+N, puis rendue au programme, puis Annuler.
  const b = await lettre('B');
  const zone = page.locator(`.vue-multifilaire [data-phases="${b.id}"]`);
  await zone.scrollIntoViewIfNeeded();
  await appuyer(zone);
  const choix = page.getByRole('dialog');
  const boite = await choix.boundingBox();
  voir(
    `${nom} : choix des phases dans l'écran`,
    boite.x >= 0 && boite.y >= 0 && boite.x + boite.width <= largeur && boite.y + boite.height <= hauteur,
    boite,
  );
  voir(`${nom} : six choix`, (await choix.locator('.choix-phases-liste button').count()) === 6);
  await appuyer(choix.getByRole('button', { name: 'L3+N', exact: true }));
  voir(`${nom} : phase choisie gardée`, (await lettre('B')).phases === 'L3+N', await lettre('B'));
  voir(`${nom} : le choix se referme`, (await choix.count()) === 0);
  await appuyer(zone);
  await appuyer(await bouton('Laisser le programme proposer', choix));
  voir(`${nom} : rendue au programme`, (await lettre('B')).phases === null);
  await page.keyboard.press('Control+z');
  voir(`${nom} : Annuler rend le choix`, (await lettre('B')).phases === 'L3+N', await lettre('B'));

  // Bornes seulement si la case est cochée, et couleurs.
  const contenu = () => page.locator('.vue-multifilaire').innerHTML();
  const cocher = async (fr) => appuyer(page.getByRole('checkbox', { name: await T(fr) }));
  voir(`${nom} : aucune borne d'office`, !(await contenu()).includes('>X1<'));
  await cocher('Borniers');
  voir(`${nom} : bornes X1 si « Borniers » est coché`, (await contenu()).includes('>X1<'));
  voir(`${nom} : le plan des bornes en plus`, (await feuilles.count()) === 6, await feuilles.count());
  voir(`${nom} : neutre en bleu`, (await contenu()).includes('#1f6fd6'));
  await cocher('Fils en couleur');
  voir(`${nom} : fils en noir`, !(await contenu()).includes('#1f6fd6'));
  await cocher('Fils en couleur');

  const avant = (await feuilles.first().boundingBox()).width;
  await appuyer(await bouton('Zoom avant'));
  voir(`${nom} : zoom`, (await feuilles.first().boundingBox()).width > avant * 1.15);
  if (image && langue === 'fr' && !doigt) await page.screenshot({ path: image });

  // Un circuit copié ne garde pas la phase choisie pour l'original ; un symbole choisi ailleurs ramène à l'unifilaire.
  const copie = await page.evaluate(
    async (id) => {
      const etat = await import('/src/editeur/etat.ts');
      etat.selectionner({ id, branche: true });
      (await import('/src/editeur/copies-favoris.ts')).copierSelection();
      return JSON.stringify(etat.lireEtat().outil ?? etat.lireEtat().copies ?? null);
    },
    (await lettre('B')).id,
  );
  voir(`${nom} : copie sans phase figée`, copie.includes('disjoncteur') && !copie.includes('phaseChoisie'), copie.slice(0, 200));
  await page.locator('.zone-schema').waitFor();
  voir(`${nom} : symbole choisi, retour à l'unifilaire`, (await page.locator('.vue-multifilaire').count()) === 0);

  // Contact d'un contacteur : la phase proposée, puis les deux conducteurs.
  await ouvrir(lambert);
  await page.waitForTimeout(300);
  voir(`${nom} : autre dossier ouvert dans l'unifilaire`, (await page.locator('.zone-schema').count()) === 1);
  await appuyer(await bouton('Multifilaire'));
  await cocher('Borniers');
  const contact = await page.evaluate(async () => {
    const { document } = (await import('/src/editeur/etat.ts')).lireEtat();
    const { parcourir } = await import('/src/modele/arbre.ts');
    let id;
    parcourir(document.schema, (n) => (id ??= n.proprietes.repere === 'KM1' && n.proprietes.partie === 'contact' ? n.id : undefined));
    return id;
  });
  const zc = page.locator(`.vue-multifilaire [data-phases="${contact}"]`);
  await zc.scrollIntoViewIfNeeded();
  await appuyer(zc);
  await appuyer(choix.getByRole('button', { name: 'L1+N', exact: true }));
  voir(
    `${nom} : contact sur les deux conducteurs`,
    await page.evaluate(
      async (id) =>
        (await import('/src/modele/arbre.ts')).trouver((await import('/src/editeur/etat.ts')).lireEtat().document.schema, id).noeud
          .proprietes.coupureChoisie === 'L1+N',
      contact,
    ),
  );

  // Minuterie d'une ligne : proposée dans le coffret (bobine sur la feuille Commande) ; dite dehors, puis Annuler.
  const minuterie = await page.evaluate(async () => {
    const { document } = (await import('/src/editeur/etat.ts')).lireEtat();
    const { parcourir } = await import('/src/modele/arbre.ts');
    let id;
    parcourir(
      document.schema,
      (n) =>
        (id ??=
          n.type === 'relais' && n.proprietes.type === 'minuterie' && !['bobine', 'contact'].includes(n.proprietes.partie)
            ? n.id
            : undefined),
    );
    return id;
  });
  const zoneDe = (id) => page.locator(`.vue-multifilaire [data-phases="${id}"]`);
  const horsCoffret = () =>
    page.evaluate(
      async (id) =>
        (await import('/src/modele/arbre.ts')).trouver((await import('/src/editeur/etat.ts')).lireEtat().document.schema, id).noeud
          .proprietes.horsCoffret ?? null,
      minuterie,
    );
  // Les feuilles se dessinent quand elles arrivent à l'écran.
  await feuilles.nth(4).scrollIntoViewIfNeeded();
  await zoneDe(minuterie).first().waitFor();
  const cadre = await contenu();
  const zm = zoneDe(minuterie);
  voir(
    `${nom} : A1 et A2 aux bobines, bornes X2`,
    ['>A1<', '>A2<', '>X2<'].every((x) => cadre.includes(x)),
  );
  await zm.first().scrollIntoViewIfNeeded();
  await appuyer(zm.first());
  await appuyer(await bouton('Dehors', choix));
  voir(`${nom} : dit dehors`, (await horsCoffret()) === true, await horsCoffret());
  await feuilles.nth(1).scrollIntoViewIfNeeded();
  await zm.first().waitFor();
  await zm.first().scrollIntoViewIfNeeded();
  await appuyer(zm.first());
  await appuyer(await bouton('Dans le coffret', choix));
  voir(`${nom} : remis dans le coffret`, (await horsCoffret()) === false, await horsCoffret());
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  voir(`${nom} : Annuler rend la proposition`, (await horsCoffret()) === null, await horsCoffret());

  // Imprimer, retour (la vue est gardée), retour à l'unifilaire.
  await appuyer(await bouton('Imprimer', page.locator('.barre-boutons')));
  const nbPages = () => page.locator('.imprimer-page').count();
  const sans = await nbPages();
  await cocher('Schéma multifilaire');
  voir(`${nom} : sept pages de plus à l'impression`, (await nbPages()) === sans + 7, [sans, await nbPages()]);
  await cocher('Schéma multifilaire');
  await page.evaluate(async () => (await import('/src/editeur/etat.ts')).changerOnglet('schema'));
  voir(`${nom} : vue gardée`, (await page.locator('.vue-multifilaire').count()) === 1);

  // Tension qui ne dit pas les conducteurs.
  await page.evaluate(async () => {
    const etat = await import('/src/editeur/etat.ts');
    etat.modifierDocument((d) => ({ ...d, infos: { ...d.infos, reseau: { ...d.infos.reseau, tension: '24 V DC' } } }));
  });
  voir(
    `${nom} : tension inconnue expliquée`,
    (await page.locator('.vue-multifilaire-vide').count()) === 1 && (await feuilles.count()) === 0,
  );
  await appuyer(await bouton('Unifilaire', page.locator('.barre-boutons')));
  voir(`${nom} : retour à l'unifilaire`, (await page.locator('.zone-schema').count()) === 1);
  voir(`${nom} : aucune erreur de page`, erreurs.length === 0, erreurs);
  await contexte.close();
};

/** Le programme des autres : le multifilaire n'y est nulle part, même si la case d'impression avait été cochée. */
const sansMultifilaire = async (langue) => {
  const contexte = await nav.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await contexte.newPage();
  page.setDefaultTimeout(8000);
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
  await page.addInitScript((l) => {
    localStorage.setItem('unipos-plan.langue', l);
    localStorage.setItem('unipos-plan.a-l-essai', 'rien');
    localStorage.setItem('unipos-plan.impression', JSON.stringify({ multifilaire: true }));
  }, langue);
  await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  const interdits = /multifilaire|meerdraad|mehrstrich/i;
  const vus = [];
  for (const onglet of ['document', 'schema', 'plan', 'materiel', 'imprimer', 'extra', 'rgie', 'personnalisation']) {
    await page.evaluate(
      async ([onglet, texte]) => {
        const etat = await import('/src/editeur/etat.ts');
        if (onglet === 'document') etat.ouvrirDocument((await import('/src/modele/fichier.ts')).lireTexte(texte).document, null);
        etat.changerOnglet(onglet);
      },
      [onglet, texte],
    );
    await page.waitForTimeout(400);
    const { html, taille } = await page.evaluate(() => ({ html: document.body.innerHTML, taille: document.body.innerText.length }));
    if (taille < 100) vus.push(`${onglet} vide`);
    if (interdits.test(html)) vus.push(`${onglet} : ${html.match(new RegExp(`.{60}(${interdits.source}).{30}`, 'i'))?.[0]}`);
  }
  voir(`${langue} : programme des autres, multifilaire nulle part`, vus.length === 0, vus);
  voir(`${langue} : programme des autres, aucune erreur`, erreurs.length === 0, erreurs);
  await contexte.close();
};

try {
  await Promise.all([essayer('fr', 1366, 768, false), essayer('nl', 1280, 800, true), essayer('de', 900, 1200, true)]);
  await Promise.all(['fr', 'nl', 'de'].map(sansMultifilaire));
} finally {
  await nav.close();
  await serveur.close();
}
console.log(rates ? `${rates} RATÉ(S)` : 'Tout est bon');
process.exit(rates ? 1 : 0);
