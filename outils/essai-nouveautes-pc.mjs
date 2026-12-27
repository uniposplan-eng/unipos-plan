// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Nouveautés depuis la version publique 1.0.37 (essai du 18/12/2026, demandé avant de publier) : celles
// qui n'avaient que des essais de calcul sont essayées ici dans le vrai programme, avec la souris et le
// clavier : onglet RGIE (sommaire, recherche, langue du texte, articles de la vérification), fenêtre de
// vérification, Personnalisation (chaque choix, annulé puis refait), plan d'architecte DXF, fichier
// Eendraadschema, liste du matériel imprimée et fichier pour tableur, pièce mesurée sur le plan.
//   node outils/essai-nouveautes-pc.mjs [--partie rgie,perso,dxf,eds,imprimer,piece] [--eds dossier] [--dxf dossier]
//   LANGUE=nl|de et MOTEUR=webkit possibles.
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { LANGUE, T, lireArguments, preparerLangue, racine } from './commun.mjs';

const { options } = lireArguments();
const parties = options.partie ? String(options.partie).split(',') : null;
const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1471, strictPort: false } });
await serveur.listen();
const nav = await (await import('./navigateur-essai.mjs')).lancerNavigateur();
const page = await nav.newPage({ viewport: { width: 1500, height: 900 } });
page.setDefaultTimeout(20000);
await preparerLangue(page);
// Sans les fenêtres « Ouvrir / Enregistrer » du navigateur : un champ de fichier et un téléchargement.
await page.addInitScript(() => {
  delete window.showOpenFilePicker;
  delete window.showSaveFilePicker;
  localStorage.setItem('unipos-plan.rappel-materiel-jamais', 'oui');
});
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && erreurs.push(m.text().slice(0, 200)));
page.on('dialog', (d) => (process.env.DEBUG && console.log('dialogue :', d.message()), d.accept().catch(() => {})));

let n = 0;
const rates = [];
const verifier = (nom, ok, detail = '') => {
  n++;
  if (!ok) rates.push(`${nom}${detail ? ` : ${detail}` : ''}`);
  console.log(`${ok ? 'bon   ' : 'RATÉ  '} ${nom}${detail ? ` (${String(detail).slice(0, 220)})` : ''}`);
};
const sansErreur = (ou) => verifier(`${ou} : aucune erreur de page`, !erreurs.length, erreurs.splice(0).join(' | '));
const exemple = (nom, onglet) =>
  page.evaluate(
    async ([adresse, onglet]) => {
      const { lireTexte } = await import('/src/modele/fichier.ts');
      const etat = await import('/src/editeur/etat.ts');
      etat.ouvrirDocument(lireTexte(await (await fetch(adresse)).text()).document, null);
      etat.changerOnglet(onglet);
    },
    [`/src/guides/exemples/${LANGUE === 'fr' ? '' : `${LANGUE}/`}${nom}.unipos`, onglet],
  );
const dossier = () => page.evaluate(async () => JSON.stringify((await import('/src/editeur/etat.ts')).lireEtat().document));
/** Le dossier enregistré puis rouvert donne-t-il le même dossier et le même matériel ? */
const relecture = () =>
  page.evaluate(async () => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const { lireTexte, versTexte } = await import('/src/modele/fichier.ts');
    const { metreDuDossier } = await import('/src/materiel/dossier.ts');
    const d = lireEtat().document;
    const t1 = versTexte(d);
    const relu = lireTexte(t1).document;
    return versTexte(relu) === t1 && JSON.stringify(metreDuDossier(relu).lignes) === JSON.stringify(metreDuDossier(d).lignes);
  });
const lignes = () =>
  page.evaluate(async () => {
    const { metreDuDossier } = await import('/src/materiel/dossier.ts');
    return JSON.stringify(metreDuDossier((await import('/src/editeur/etat.ts')).lireEtat().document).lignes);
  });

const PARTIES = {
  async rgie() {
    await exemple('maison-dupont', 'rgie');
    const pret = () =>
      page.waitForFunction(
        () => !document.querySelector('.rgie-chargement') && document.querySelector('.rgie-lecture canvas, .rgie-lecture .message-erreur'),
        null,
        { timeout: 60000 },
      );
    await pret();
    verifier('RGIE : le texte s’affiche', !(await page.locator('.rgie-lecture .message-erreur').count()));
    const depart = await page.locator('.rgie-langue select').inputValue();
    verifier('RGIE : texte dans la langue du programme', depart === LANGUE, depart);
    const MOTS = { fr: 'différentiel', nl: 'differentieel', de: 'Fehlerstrom' };
    for (const l of ['fr', 'nl', 'de']) {
      await page.locator('.rgie-langue select').selectOption(l);
      await page.waitForTimeout(300);
      await pret();
      verifier(`RGIE ${l} : sommaire`, (await page.locator('.rgie-sommaire .rgie-branche, .rgie-sommaire .rgie-titre').count()) >= 9);
      const champ = page.locator('.rgie-recherche input');
      await champ.fill(MOTS[l]);
      await page.locator('.rgie-trouves .rgie-trouve').first().waitFor();
      const trouves = await page.locator('.rgie-trouves .rgie-trouve').count();
      await page
        .locator('.rgie-trouves .rgie-trouve')
        .nth(Math.min(5, trouves - 1))
        .click();
      const marque = await page
        .locator('.rgie-marque')
        .first()
        .waitFor({ state: 'attached', timeout: 15000 })
        .then(() => true)
        .catch(() => false);
      verifier(`RGIE ${l} : la recherche trouve « ${MOTS[l]} », le surligne dans la page`, trouves > 3 && marque, `${trouves} endroits`);
      await champ.fill('xyzqqq');
      await page.getByText(T('Rien trouvé.')).first().waitFor();
      verifier(`RGIE ${l} : mot absent, « Rien trouvé »`, true);
      await champ.fill('');
    }
    await page.locator('.rgie-langue select').selectOption(LANGUE);
    await pret();
    for (const titre of ['Pages plus grandes', 'Pages plus petites', 'Pages à la largeur de la fenêtre'])
      await page
        .locator(`button[title="${T(titre)}"]`)
        .first()
        .click();
    sansErreur('RGIE');

    // Vérification : exemple avec des fautes voulues ; chaque lien « Lire l'article » ouvre la bonne page.
    await exemple('maison-dupont', 'schema');
    await page.evaluate(async () => {
      const etat = await import('/src/editeur/etat.ts');
      etat.modifierDocument((d) => {
        const c = structuredClone(d);
        c.infos.installation.nature = 'nouvelle';
        const voir = (x) => {
          if (x.type === 'disjoncteur') x.proprietes.calibre = 32;
          if (x.type === 'differentiel') x.proprietes.type = 'AC';
          x.enfants.forEach(voir);
        };
        voir(c.schema);
        return c;
      });
    });
    const ouvrirVerif = async () => {
      if (!(await page.locator('.fenetre-verification').count())) {
        await page
          .getByRole('button', { name: T('Vérifier la conformité') })
          .first()
          .click();
        const questions = page.locator('.fenetre-questions');
        await questions.locator('input[value="nouvelle"], input[type=radio]').first().check();
        await questions.locator('button[type=submit]').click();
      }
      await page.locator('.fenetre-verification').waitFor();
    };
    await ouvrirVerif();
    const liens = await page.locator('.fenetre-verification .lien-article-rgie').allTextContents();
    const uniques = [...new Set(liens)];
    verifier(
      'vérification : des remarques avec des liens vers le RGIE',
      uniques.length >= 2,
      `${liens.length} liens, ${uniques.length} articles`,
    );
    const faux = [];
    for (const texte of uniques) {
      await page.evaluate(async () => (await import('/src/editeur/etat.ts')).changerOnglet('schema'));
      await ouvrirVerif();
      await page.locator('.fenetre-verification .lien-article-rgie').filter({ hasText: texte }).first().click();
      await pret();
      const numero = texte.match(/\d+(?:\.\d+)+/)?.[0];
      const actif = await page
        .waitForFunction((x) => [...document.querySelectorAll('.rgie-sommaire .actif')].some((e) => e.textContent.includes(x)), numero, {
          timeout: 8000,
        })
        .then(() => true)
        .catch(() => false);
      if (!actif) faux.push(numero);
    }
    verifier('vérification : chaque lien ouvre son article', !faux.length, faux.join(', '));
    sansErreur('vérification');
  },

  async perso() {
    for (const nom of ['maison-dupont', 'immeuble-lambert']) {
      await exemple(nom, 'personnalisation');
      const zone = page.locator('.onglet-personnalisation');
      await zone.waitFor();
      // Tous les tiroirs ouverts.
      for (let i = 0; i < (await zone.locator('details').count()); i++) {
        const d = zone.locator('details').nth(i);
        if (!(await d.evaluate((e) => e.open))) await d.locator('summary').first().click();
      }
      const avant = await dossier();
      const lignesAvant = await lignes();
      const listes = await zone.locator('select:visible').count();
      const muets = [];
      const pasAnnules = [];
      const pasRelus = [];
      let choixEssayes = 0;
      let effets = 0;
      const essayer = async (quoi, geste) => {
        choixEssayes++;
        const d0 = await dossier();
        await geste();
        await page.waitForTimeout(40);
        if ((await dossier()) === d0) return muets.push(quoi);
        if ((await lignes()) !== lignesAvant) effets++;
        if (!(await relecture())) pasRelus.push(quoi);
        await page.evaluate(async () => {
          const etat = await import('/src/editeur/etat.ts');
          document.activeElement?.blur();
          etat.annuler();
        });
        await page.waitForTimeout(40);
        if ((await dossier()) !== d0) pasAnnules.push(quoi);
      };
      for (let i = 0; i < listes; i++) {
        const s = zone.locator('select:visible').nth(i);
        const nomListe = (await s.getAttribute('aria-label')) ?? `liste ${i}`;
        const valeurs = await s.locator('option').evaluateAll((o) => o.map((x) => x.value));
        const actuelle = await s.inputValue();
        for (const v of valeurs.filter((x) => x !== actuelle)) await essayer(`${nomListe} = ${v}`, () => s.selectOption(v));
      }
      const radios = await zone.locator('input[type=radio]:visible:not(:checked)').count();
      for (let i = 0; i < radios; i++)
        await essayer(`pose ${i}`, () => zone.locator('input[type=radio]:visible:not(:checked)').nth(i).click());
      const champs = await zone.locator('input[inputmode=decimal]:visible').count();
      for (let i = 0; i < champs; i++) {
        const c = zone.locator('input[inputmode=decimal]:visible').nth(i);
        const nomChamp = (await c.getAttribute('aria-label')) ?? `case ${i}`;
        const v = Number((await c.inputValue()).replace(/[\s\u00a0\u202f]/g, '').replace(',', '.')) || 1;
        await essayer(`${nomChamp} ${v} → ${v + 1}`, () => c.fill(String(v + 1)));
        // Texte absurde : jamais de nombre faux dans le dossier ni dans la liste.
        const d0 = await dossier();
        for (const absurde of ['-5', 'abc', '1e999', '999999999', '0']) await c.fill(absurde);
        const texte = (await lignes()) + (await dossier());
        if (/NaN|Infinity|"quantite":-/.test(texte)) pasRelus.push(`${nomChamp} : texte absurde accepté`);
        if (!(await relecture())) pasRelus.push(`${nomChamp} : valeur absurde pas relue pareil`);
        await page.evaluate(async (d) => {
          const etat = await import('/src/editeur/etat.ts');
          document.activeElement?.blur();
          for (let k = 0; k < 12 && JSON.stringify(etat.lireEtat().document) !== d; k++) etat.annuler();
        }, d0);
        if ((await dossier()) !== d0) pasAnnules.push(`${nomChamp} : texte absurde`);
      }
      verifier(`Personnalisation ${nom} : ${choixEssayes} choix essayés, chacun change le dossier`, !muets.length, muets.join(' ; '));
      verifier(`Personnalisation ${nom} : chacun s’annule exactement`, !pasAnnules.length, pasAnnules.join(' ; '));
      verifier(`Personnalisation ${nom} : chacun gardé à l’enregistrement`, !pasRelus.length, pasRelus.join(' ; '));
      verifier(`Personnalisation ${nom} : le matériel suit`, effets >= 10, `${effets} choix changent la liste`);
      verifier(`Personnalisation ${nom} : dossier de départ retrouvé`, (await dossier()) === avant);
      // Fournitures : ajouter, remplir, retirer, remettre la liste d'office.
      const tableau = zone.locator('.perso-fournitures tbody tr');
      const combien = await tableau.count();
      await zone.getByRole('button', { name: T('Ajouter une fourniture ou une taille') }).click();
      await tableau
        .last()
        .locator(`input[aria-label="${T('Article')}"]`)
        .fill('Bornes "essai"; 5 <b>');
      await tableau
        .last()
        .locator(`input[aria-label="${T('Taille')}"]`)
        .fill('8 x 60');
      verifier(
        `Personnalisation ${nom} : fourniture ajoutée`,
        (await tableau.count()) === combien + 1 && (await lignes()).includes('essai'),
      );
      verifier(`Personnalisation ${nom} : fourniture gardée à l’enregistrement`, await relecture());
      await tableau
        .first()
        .getByRole('button', { name: T('Retirer') })
        .click();
      verifier(`Personnalisation ${nom} : « Retirer » retire une ligne`, (await tableau.count()) === combien);
      await zone.getByRole('button', { name: T('Remettre la liste d’office') }).click();
      verifier(`Personnalisation ${nom} : liste d’office remise`, (await tableau.count()) === combien && (await lignes()) === lignesAvant);
      sansErreur(`Personnalisation ${nom}`);
    }
  },

  async dxf() {
    // Maison de 12 m sur 8 m, en mm, cm et m : même taille sur le plan.
    const dxf = (f, unite) => {
      const l = (a, b, c, d) => [0, 'LINE', 8, 'MURS', 10, a * f, 20, b * f, 11, c * f, 21, d * f];
      return [
        ...[0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1015', 9, '$INSUNITS', 70, unite, 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES'],
        ...l(0, 0, 12, 0),
        ...l(12, 0, 12, 8),
        ...l(12, 8, 0, 8),
        ...l(0, 8, 0, 0),
        ...l(5, 0, 5, 8),
        ...[0, 'TEXT', 8, 'TEXTES', 10, 2 * f, 20, 4 * f, 40, 0.3 * f, 1, 'CUISINE', 0, 'ENDSEC', 0, 'EOF'],
      ].join('\n');
    };
    const image = () =>
      page.evaluate(async () => {
        const { lireEtat } = await import('/src/editeur/etat.ts');
        const { lireEtatPlan } = await import('/src/plan/etat-plan.ts');
        const l = lireEtat().document.plan.pages[lireEtatPlan().page].elements.filter((e) => e.type === 'image');
        return { combien: l.length, l: l.at(-1)?.largeur, h: l.at(-1)?.hauteur };
      });
    const ouvrirPlan = async () => {
      await exemple('maison-dupont-2-avant', 'plan');
      await page.waitForTimeout(400);
      await page.evaluate(async () => (await import('/src/plan/etat-plan.ts')).selectionnerPlan([]));
      await page.waitForTimeout(150);
      // Panneau de droite refermé : on l'ouvre.
      const champ = page.locator('input[type=file][accept*="pdf"]');
      if (!(await champ.count())) await page.locator('nav.proprietes-rail button').first().click();
      await champ.waitFor({ state: 'attached' });
    };
    const fenetre = page.locator(`[role="dialog"][aria-label="${T('Image de fond')}"]`);
    const deposer = (nom, contenu) =>
      page
        .locator('input[type=file][accept*="pdf"]')
        .setInputFiles({ name: nom, mimeType: 'application/octet-stream', buffer: Buffer.from(contenu) });
    for (const [unite, f, code] of [
      ['mm', 1000, 4],
      ['cm', 100, 5],
      ['m', 1, 6],
    ]) {
      await ouvrirPlan();
      const avant = await image();
      await deposer(`maison-${unite}.dxf`, dxf(f, code));
      await fenetre.waitFor();
      const texte = await fenetre.locator('.import-unite').innerText();
      verifier(`DXF en ${unite} : taille réelle lue`, /12/.test(texte) && /\b8\b/.test(texte), texte.replace(/\s+/g, ' '));
      await fenetre.getByRole('button', { name: T('Placer à la vraie taille') }).click();
      await fenetre.waitFor({ state: 'detached' });
      const apres = await image();
      const juste = Math.abs(apres.l - 12000) < 600 && Math.abs(apres.h - 8000) < 600;
      verifier(`DXF en ${unite} : posé à la vraie taille`, apres.combien === avant.combien + 1 && juste, JSON.stringify(apres));
      verifier(`DXF en ${unite} : gardé à l’enregistrement`, await relecture());
    }
    await ouvrirPlan();
    const avant = await image();
    for (const [nom, contenu] of [
      ['abîmé', 'AC1015 n’importe quoi'],
      ['vide', ''],
      ['DWG', 'AC1032\u0000\u0001\u0002'],
    ]) {
      await deposer(`${nom}.dxf`, contenu);
      const message = await page
        .locator('.alerte-plan')
        .first()
        .textContent({ timeout: 8000 })
        .catch(() => '');
      verifier(`DXF ${nom} : refusé avec un message`, !!message && (await image()).combien === avant.combien, message);
      erreurs.splice(0);
    }
    if (options.dxf) {
      const fichiers = fs.readdirSync(String(options.dxf), { recursive: true }).filter((f) => /\.dxf$/i.test(f));
      let poses = 0;
      let refuses = 0;
      const muets = [];
      await ouvrirPlan();
      for (const f of fichiers) {
        const avant = (await image()).combien;
        await page.locator('input[type=file][accept*="pdf"]').setInputFiles(path.join(String(options.dxf), f));
        const bouton = fenetre.getByRole('button', { name: T('Placer à la vraie taille') });
        const ouvert = await Promise.race([
          bouton.waitFor({ timeout: 45000 }).then(
            () => 'ouvert',
            () => 'muet',
          ),
          page
            .locator('.alerte-plan')
            .first()
            .waitFor({ timeout: 45000 })
            .then(
              () => 'refus',
              () => 'muet',
            ),
        ]);
        if (ouvert === 'ouvert') {
          await bouton.click();
          await fenetre.waitFor({ state: 'detached', timeout: 45000 }).catch(() => {});
          if ((await image()).combien === avant + 1) poses++;
          else muets.push(`${f} pas posé`);
          await page.evaluate(async () => (await import('/src/editeur/etat.ts')).annuler());
        } else if (ouvert === 'refus') refuses++;
        else muets.push(`${f} sans réponse`);
        await ouvrirPlan();
      }
      verifier(
        `${fichiers.length} vrais DXF : posés ou refusés avec un message`,
        !muets.length,
        `${poses} posés, ${refuses} refusés ${muets.join(' ; ')}`,
      );
      erreurs.splice(0);
    }
    sansErreur('DXF');
  },

  async eds() {
    const fichiers = options.eds
      ? fs
          .readdirSync(String(options.eds), { recursive: true })
          .filter((f) => /\.eds$/i.test(f))
          .map((f) => path.join(String(options.eds), f))
      : [];
    for (const f of fichiers) {
      await exemple('maison-dupont', 'document');
      await page.waitForTimeout(400);
      const [choix] = await Promise.all([page.waitForEvent('filechooser'), page.keyboard.press('Control+o')]);
      await choix.setFiles(f);
      await page.waitForTimeout(1200);
      const r = await page.evaluate(async () => {
        const { lireEtat } = await import('/src/editeur/etat.ts');
        const { construirePages, OPTIONS_PAR_DEFAUT } = await import('/src/impression/pages.ts');
        const e = lireEtat();
        const compter = (x) => 1 + x.enfants.reduce((a, b) => a + compter(b), 0);
        return {
          nom: e.fichier?.nom ?? '',
          chemin: e.fichier?.chemin,
          elements: compter(e.document.schema),
          dessin: document.querySelectorAll('g.symbole-schema').length,
          pages: construirePages(e.document, { ...OPTIONS_PAR_DEFAUT, plan: true }).length,
        };
      });
      verifier(
        `Eendraadschema ${path.basename(f)} : ouvert, dessiné, imprimable`,
        r.elements > 2 && r.dessin > 1 && r.pages > 0 && /\.unipos$/.test(r.nom),
        JSON.stringify(r),
      );
      verifier(`Eendraadschema ${path.basename(f)} : gardé à l’enregistrement`, await relecture());
    }
    await exemple('maison-dupont', 'document');
    await page.waitForTimeout(400);
    const avant = await dossier();
    const [choix] = await Promise.all([page.waitForEvent('filechooser'), page.keyboard.press('Control+o')]);
    await choix.setFiles({ name: 'abime.eds', mimeType: 'application/octet-stream', buffer: Buffer.from('EDS0040000@@@@pas du base64') });
    await page.waitForTimeout(800);
    verifier('Eendraadschema abîmé : dossier ouvert pas touché', (await dossier()) === avant);
    sansErreur('Eendraadschema');
  },

  async imprimer() {
    for (const nom of ['maison-dupont', 'maison-dupont-2', 'immeuble-lambert']) {
      await exemple(nom, 'imprimer');
      const caseMateriel = page.getByLabel(T('Liste du matériel'), { exact: true }).first();
      await caseMateriel.waitFor();
      const pages = () => page.locator('.imprimer-apercu svg, .apercu-pages svg, .apercu svg').count();
      const avant = await pages();
      if (!(await caseMateriel.isChecked())) await caseMateriel.check();
      await page.waitForTimeout(500);
      const [tableur] = await Promise.all([
        page.waitForEvent('download'),
        page
          .getByRole('button', { name: T('Enregistrer pour un tableur (CSV)…') })
          .first()
          .click(),
      ]);
      const csv = fs.readFileSync(await tableur.path(), 'utf8');
      const combien = JSON.parse(await lignes()).length;
      const rangs = csv
        .replace(/^\uFEFF/, '')
        .trim()
        .split(/\r?\n/);
      const colonnes = (r) => (r.replace(/"(?:[^"]|"")*"/g, '').match(/;/g) ?? []).length;
      verifier(
        `Imprimer ${nom} : tableur avec une ligne par article`,
        rangs.length >= combien && csv.startsWith('\uFEFF') && new Set(rangs.filter((r) => r.includes(';')).map(colonnes)).size === 1,
        `${rangs.length} lignes pour ${combien} articles, pages ${avant} puis ${await pages()}`,
      );
      const [pdf] = await Promise.all([
        page.waitForEvent('download', { timeout: 90000 }),
        page
          .getByRole('button', { name: new RegExp(T('Créer le PDF')) })
          .first()
          .click(),
      ]);
      const fichier = await pdf.path();
      const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
      const lu = await getDocument({ data: new Uint8Array(fs.readFileSync(fichier)), useSystemFonts: true, verbosity: 0 }).promise;
      let tout = '';
      for (let i = 1; i <= lu.numPages; i++)
        tout += (await (await lu.getPage(i)).getTextContent()).items.map((x) => x.str).join(' ') + '\n';
      const desi = JSON.parse(await lignes()).map((l) => l.designation);
      const plat = (x) => x.replace(/[\s\u00a0\u202f]+/g, '');
      const manquent = desi.filter((d) => !plat(tout).includes(plat(d).slice(0, 18)));
      verifier(
        `Imprimer ${nom} : chaque article est dans le PDF`,
        !manquent.length,
        `${lu.numPages} pages ; manquent : ${manquent.slice(0, 5).join(' | ')}`,
      );
      sansErreur(`Imprimer ${nom}`);
    }
  },

  async piece() {
    await exemple('maison-dupont-2', 'plan');
    await page.waitForTimeout(600);
    const pieces = await page.evaluate(async () => {
      const etat = await import('/src/editeur/etat.ts');
      const { tailleDessinee } = await import('/src/plan/pieces.ts');
      const p = etat.lireEtat().document.plan.pages[0];
      return p.elements
        .filter((e) => e.type === 'texte' && e.texte.trim() && tailleDessinee(p, e.position))
        .map((e) => ({ id: e.id, nom: e.texte, t: tailleDessinee(p, e.position) }));
    });
    verifier('pièces fermées reconnues', pieces.length >= 2, pieces.map((p) => p.nom).join(', '));
    const depart = await dossier();
    const metres = async () =>
      JSON.parse(await lignes())
        .filter((l) => l.categorie === 'cables' && l.unite === 'm')
        .reduce((a, l) => a + (l.quantite ?? 0), 0);
    const m0 = await metres();
    for (const p of pieces.slice(0, 4)) {
      const choisir = () =>
        page.evaluate(async (id) => {
          (await import('/src/plan/etat-plan.ts')).selectionnerPlan([id]);
        }, p.id);
      await choisir();
      const bouton = page.locator('.mesure-piece-bouton').first();
      await bouton.waitFor();
      if ((await bouton.getAttribute('aria-expanded')) !== 'true') await bouton.click();
      const cadre = page.locator('.mesure-piece-cadre');
      const [a, b] = Object.values(p.t).filter((x) => typeof x === 'number');
      // Deux fois plus grande que dessinée : les câbles de l'étage s'allongent.
      await cadre.locator(`input[aria-label="${T('Longueur (m)')}"]`).fill(String(((a / 1000) * 2).toFixed(2)).replace('.', ','));
      await cadre.locator(`input[aria-label="${T('Largeur (m)')}"]`).fill(String(((b / 1000) * 2).toFixed(2)).replace('.', ','));
      await page.waitForTimeout(80);
      const m1 = await metres();
      verifier(`pièce « ${p.nom} » mesurée deux fois plus grande : câbles plus longs`, m1 > m0, `${m0} m puis ${m1} m`);
      verifier(`pièce « ${p.nom} » : mesure gardée à l’enregistrement`, await relecture());
      await cadre.locator(`input[aria-label="${T('Longueur (m)')}"]`).fill('0,2');
      verifier(`pièce « ${p.nom} » : mesure absurde, rien de faux`, !/NaN|Infinity/.test((await lignes()) + (await dossier())));
      await page.evaluate(async (d) => {
        const etat = await import('/src/editeur/etat.ts');
        document.activeElement?.blur();
        for (let k = 0; k < 12 && JSON.stringify(etat.lireEtat().document) !== d; k++) etat.annuler();
      }, depart);
      verifier(`pièce « ${p.nom} » : tout s’annule`, (await dossier()) === depart);
    }
    sansErreur('pièces mesurées');
  },
};

await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
for (const [nom, partie] of Object.entries(PARTIES)) {
  if (parties && !parties.includes(nom)) continue;
  console.log(`\n== ${nom}`);
  try {
    await partie();
  } catch (e) {
    verifier(`partie « ${nom} » jusqu’au bout`, false, String(e.message).split('\n').slice(0, 3).join(' '));
    erreurs.splice(0);
  }
}
console.log(`\n${n - rates.length} bons sur ${n}${rates.length ? '' : ' : tout est bon'}`);
for (const r of rates) console.log(`  RATÉ ${r}`);
await nav.close();
await serveur.close();
process.exit(rates.length ? 1 : 0);
