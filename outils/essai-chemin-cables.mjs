// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Chemin des câbles à l'écran (22/12/2026) : le choix dans Personnalisation change les mètres du Matériel, reste dans
// le dossier enregistré, s'annule avec Ctrl+Z ; une porte retirée du plan fait paraître l'avertissement et la remarque ;
// l'explication est dans « Comment le programme compte » ; dans les trois langues, sans erreur ni débordement.
//   node outils/essai-chemin-cables.mjs
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { racine } from './commun.mjs';

const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1471, strictPort: false } });
await serveur.listen();
const nav = await (await import('./navigateur-essai.mjs')).lancerNavigateur();
const dossier = fs.readFileSync(path.join(racine, 'src/guides/exemples/maison-dupont.unipos'), 'utf8');
let rates = 0;
const voir = (quoi, bon, detail = '') => {
  if (!bon) rates++;
  console.log(`${bon ? 'bon ' : 'RATÉ'} ${quoi}${detail ? ` : ${detail}` : ''}`);
};
const essayer = async (langue, largeur) => {
  const page = await nav.newPage({ viewport: { width: largeur, height: 850 } });
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
  await page.addInitScript((l) => {
    localStorage.setItem('unipos-plan.langue', l);
    localStorage.setItem('unipos-plan.rappel-materiel-jamais', 'oui');
  }, langue);
  await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  const T = (fr) => page.evaluate(async (fr) => (await import('/src/langues/index.ts')).t(fr), fr);
  const ouvrir = (texte, sansPortes) =>
    page.evaluate(
      async ([texte, sansPortes]) => {
        const etat = await import('/src/editeur/etat.ts');
        const doc = (await import('/src/modele/fichier.ts')).lireTexte(texte).document;
        if (sansPortes) for (const p of doc.plan.pages) p.elements = p.elements.filter((e) => e.type !== 'porte' && e.type !== 'garage');
        etat.ouvrirDocument(doc, null);
        etat.changerOnglet('materiel');
        await new Promise((r) => setTimeout(r, 400));
      },
      [texte, sansPortes],
    );
  const metres = () =>
    page.evaluate(async () => {
      const { metreDuDossier } = await import('/src/materiel/dossier.ts');
      const d = (await import('/src/editeur/etat.ts')).lireEtat().document;
      return {
        total: metreDuDossier(d).lignes.reduce((s, l) => s + (l.categorie === 'cables' ? (l.quantite ?? 0) : 0), 0),
        notes: metreDuDossier(d)
          .lignes.map((l) => l.note ?? '')
          .filter(Boolean)
          .join(' | '),
        lignes: JSON.stringify(metreDuDossier(d).lignes.map((l) => [l.cle, l.quantite])),
        choix: d.metre?.choix?.cheminCables ?? 'd’office',
      };
    });
  const nom = `${langue} ${largeur}`;
  await ouvrir(dossier, false);
  const avant = await metres();
  voir(`${nom} : pas d'avertissement quand toutes les portes sont là`, (await page.locator('.metre-chemins').count()) === 0);
  // Le réglage, cliqué comme lui.
  await page.evaluate(async () => {
    (await import('/src/editeur/etat.ts')).changerOnglet('personnalisation');
    await new Promise((r) => setTimeout(r, 300));
  });
  const titre = page.getByText(await T('Chemin des câbles'), { exact: true }).first();
  await titre.click();
  const murs = page.getByLabel(await T('En longeant les murs, en passant par les portes'));
  if (!(await murs.isVisible())) await titre.click();
  await murs.check();
  const long = await metres();
  voir(
    `${nom} : « en longeant les murs » donne plus de mètres`,
    long.total > avant.total && long.choix === 'murs',
    `${avant.total} → ${long.total} m`,
  );
  voir(`${nom} : rien ne dépasse à droite`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  // Gardé dans le fichier.
  const relu = await page.evaluate(async () => {
    const f = await import('/src/modele/fichier.ts');
    const d = (await import('/src/editeur/etat.ts')).lireEtat().document;
    return f.lireTexte(f.ecrireTexte ? f.ecrireTexte(d) : JSON.stringify(d)).document.metre?.choix?.cheminCables;
  });
  voir(`${nom} : choix gardé dans le dossier`, relu === 'murs', String(relu));
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(200);
  voir(`${nom} : Ctrl+Z revient au plus court`, (await metres()).total === avant.total);
  // Ordre des numéros et passage par le sol (26/12/2026) : chaque case change les mètres, seule ou ensemble.
  const cocher = async (texte) => {
    const c = page.getByLabel(await T(texte), { exact: true });
    if (!(await c.isVisible())) await titre.click();
    await c.check();
    return metres();
  };
  const sol = await cocher('Par le sol');
  voir(`${nom} : « par le sol » donne moins de mètres`, sol.total < avant.total, `${avant.total} → ${sol.total} m`);
  const plafond = await cocher('Par le plafond');
  voir(`${nom} : retour au plafond, comme avant`, plafond.lignes === avant.lignes);
  voir(
    `${nom} : ordre des numéros d'office`,
    await page.getByLabel(await T('Dans l’ordre des numéros : A1, A2, A3…'), { exact: true }).isChecked(),
  );
  const proche = await cocher('Au plus proche d’abord, quel que soit le numéro');
  voir(`${nom} : « au plus proche » donne moins de mètres`, proche.total < avant.total, `${avant.total} → ${proche.total} m`);
  const ordre = await cocher('Dans l’ordre des numéros : A1, A2, A3…');
  voir(`${nom} : retour à l'ordre des numéros, comme avant`, ordre.lignes === avant.lignes);
  voir(`${nom} : réglages, rien ne dépasse à droite`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  // Sans portes : avertissement et remarque.
  await ouvrir(dossier, true);
  const alerte = await page
    .locator('.metre-chemins')
    .textContent()
    .catch(() => '');
  const sans = await metres();
  voir(`${nom} : portes retirées, la liste le dit`, !!alerte && sans.notes.length > 0, alerte?.slice(0, 90));
  voir(
    `${nom} : avertissement lisible`,
    await page.evaluate(() => {
      const r = document.querySelector('.metre-chemins')?.getBoundingClientRect();
      return !!r && r.width > 100 && r.right <= innerWidth + 1;
    }),
  );
  // Une porte effacée dans l'éditeur du plan (touche Suppr), puis remise avec Ctrl+Z.
  await ouvrir(dossier, false);
  const lignes = (await metres()).lignes;
  await page.evaluate(async () => {
    const etat = await import('/src/editeur/etat.ts');
    etat.changerOnglet('plan');
    await new Promise((r) => setTimeout(r, 400));
    const plan = await import('/src/plan/etat-plan.ts');
    const p = etat.lireEtat().document.plan.pages[0];
    plan.selectionnerPlan(p.elements.filter((e) => e.type === 'porte').map((e) => e.id));
  });
  await page.waitForTimeout(200);
  await page.keyboard.press('Delete');
  await page.waitForTimeout(200);
  const auMateriel = () =>
    page.evaluate(async () => {
      (await import('/src/editeur/etat.ts')).changerOnglet('materiel');
      await new Promise((r) => setTimeout(r, 300));
    });
  await auMateriel();
  const efface = await metres();
  voir(
    `${nom} : portes effacées au clavier, avertissement`,
    (await page.locator('.metre-chemins').count()) === 1 && efface.lignes !== lignes,
  );
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(300);
  await auMateriel();
  voir(
    `${nom} : Ctrl+Z les remet, avertissement parti`,
    (await page.locator('.metre-chemins').count()) === 0 && (await metres()).lignes === lignes,
  );
  await page
    .getByText(await T('Comment le programme compte'), { exact: false })
    .first()
    .click();
  voir(
    `${nom} : expliqué dans « Comment le programme compte »`,
    await page
      .getByText((await T('Chemin des câbles')).trim(), { exact: false })
      .first()
      .isVisible(),
  );
  voir(`${nom} : aucune erreur`, erreurs.length === 0, erreurs.join(' ; '));
  await page.close();
};
await Promise.all([essayer('fr', 1366), essayer('nl', 1366), essayer('de', 1024)]);
await nav.close();
await serveur.close();
console.log(rates ? `${rates} raté(s)` : 'Tout est bon');
process.exit(rates ? 1 : 0);
