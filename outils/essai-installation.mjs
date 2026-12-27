// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Essai « clic par clic » d'une installation, dans la vraie interface (navigateur invisible) :
// ouvre un dossier .unipos par le bouton Ouvrir, ajoute des éléments en les cherchant dans la
// bibliothèque puis en cliquant sur un point orange, règle des valeurs dans le panneau des
// propriétés, enregistre par Ctrl + Maj + S. Chaque étape est vérifiée ; le résultat est en texte.
// À la fin : contrôle du dessin (chevauchements autour des éléments ajoutés).
//
//   node outils/essai-installation.mjs [dossier.unipos] [résultat.unipos]

import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium, webkit } from 'playwright';

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const essais = path.resolve(racine, '..', 'essais');
const entree = path.resolve(process.argv[2] ?? path.join(essais, 'Installation complete.unipos'));
const sortie = path.resolve(process.argv[3] ?? entree.replace(/\.unipos$/i, ' - variantes.unipos'));

const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1436, strictPort: false } });
await serveur.listen();
const navigateur = await (await import('./navigateur-essai.mjs')).lancerNavigateur();
const page = await navigateur.newPage({ viewport: { width: 1500, height: 900 } });
// Sans les fenêtres « Ouvrir / Enregistrer » du navigateur, le logiciel passe par un champ de
// fichier et par un téléchargement, que Playwright sait remplir et recevoir.
await page.addInitScript(() => {
  delete window.showOpenFilePicker;
  delete window.showSaveFilePicker;
});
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
const exact = (t) => new RegExp(`^${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);
const noeuds = () => page.$$eval('g.symbole-schema', (g) => g.map((e) => e.dataset.noeud));
const symbole = (id) => page.locator(`g.symbole-schema[data-noeud="${id}"]`);
const ajoutes = new Set();

/** Cherche l'élément dans la bibliothèque et le prend (comme un clic sur son dessin). */
async function choisir(nom) {
  const champ = page.getByPlaceholder('Rechercher un élément');
  if (!(await champ.isVisible())) await page.locator('.palette-rail').getByRole('button', { name: 'Rechercher un élément' }).click();
  await champ.fill(nom);
  const bouton = page
    .locator('.palette-elements button')
    .filter({ has: page.locator('span', { hasText: exact(nom) }) })
    .first();
  if ((await bouton.count()) === 0) return false;
  await bouton.click();
  return true;
}

/**
 * Place l'élément `nom` sous `parent` (début de son identifiant), au dernier rang de ses enfants,
 * et renvoie les identifiants des symboles ajoutés. Si aucun point n'est proposé, essaie avec
 * la case « 2e branche ».
 */
async function placer(nom, parent, attendus = 1) {
  const avant = new Set(await noeuds());
  if (!(await choisir(nom))) {
    verifier(`« ${nom} » se trouve par la recherche`, false);
    return [];
  }
  const selecteur = `circle.emplacement[data-parent^="${parent}"][data-action="enfant"]`;
  let points = page.locator(selecteur);
  let brancheLibre = false;
  if ((await points.count()) === 0) {
    await page.getByLabel('Dessiner librement').check();
    brancheLibre = true;
    points = page.locator(selecteur);
  }
  const rangs = await points.evaluateAll((c) => c.map((e) => Number(e.dataset.index)));
  if (rangs.length === 0) {
    verifier(`« ${nom} » : un point orange sous l'élément ${parent}`, false);
    await page.keyboard.press('Escape');
    if (brancheLibre) await page.getByLabel('Dessiner librement').uncheck();
    return [];
  }
  const point = points.nth(rangs.indexOf(Math.max(...rangs)));
  // Clic réel si le point est visible, sinon l'événement est envoyé au point (hors de l'écran).
  await point.click({ timeout: 800 }).catch(() => point.dispatchEvent('click'));
  await page.keyboard.press('Escape');
  if (brancheLibre) await page.getByLabel('Dessiner librement').uncheck();
  const nouveaux = (await noeuds()).filter((i) => !avant.has(i));
  nouveaux.forEach((i) => ajoutes.add(i));
  verifier(
    `« ${nom} » placé${brancheLibre ? ' (2e branche)' : ''}`,
    nouveaux.length === attendus,
    `${nouveaux.length} symbole(s) au lieu de ${attendus}`,
  );
  return nouveaux;
}

/** Éléments sous lesquels des points orange sont proposés pour cet élément de la bibliothèque. */
async function parentsProposes(nom) {
  await choisir(nom);
  const parents = await page.$$eval('circle.emplacement', (c) => c.map((e) => e.dataset.parent));
  await page.keyboard.press('Escape');
  return new Set(parents);
}

/** Sélectionne un symbole (clic) ; renvoie le titre du panneau des propriétés. */
async function selectionner(id) {
  await page.keyboard.press('Escape');
  await symbole(id).dispatchEvent('click');
  return (await page.locator('.proprietes h2').textContent())?.trim() ?? '';
}

/** Parmi les symboles ajoutés, celui dont le panneau porte ce titre. */
async function parTitre(ids, titre) {
  for (const id of ids) if ((await selectionner(id)) === titre) return id;
  verifier(`un « ${titre} » parmi les éléments ajoutés`, false);
  return ids[0] ?? '';
}

/** Règle des valeurs dans le panneau des propriétés de l'élément. */
async function regler(id, valeurs) {
  await selectionner(id);
  const panneau = page.locator('.proprietes');
  for (const [nom, valeur] of Object.entries(valeurs)) {
    const champ = panneau.getByLabel(nom, { exact: true }).first();
    if ((await champ.count()) === 0) {
      verifier(`champ « ${nom} » dans le panneau`, false);
      continue;
    }
    const sorte = await champ.evaluate((e) => (e.tagName === 'SELECT' ? 'liste' : e.type === 'checkbox' ? 'case' : 'texte'));
    if (sorte === 'case') await champ.setChecked(Boolean(valeur));
    else if (sorte === 'liste') await champ.selectOption({ label: String(valeur) }).catch(() => champ.selectOption(String(valeur)));
    else {
      await champ.fill(String(valeur));
      await champ.press('Enter');
    }
  }
  await page.keyboard.press('Escape');
}

// Éléments du dossier d'essai (débuts d'identifiants, voir l'arbre du fichier).
const GROUPE_1 = 'fa0a2f4c'; // Δ30 mA, prises et éclairage du rez
const GROUPE_2 = '7549327c'; // Δ30 mA 4P, extérieur, garage, chauffage…
const CABLE_PRISES_SDB = '38137b97';
const CABLE_CHAUFFAGE = 'f5eff1e1';
const CABLE_SONNERIE = '3a29e597';
const DISJ_PARAFOUDRE = 'e6214eb2';

const attendusDocument = []; // [identifiant, type, propriétés attendues]
const attendre = (id, type, proprietes = {}) => id && attendusDocument.push([id, type, proprietes]);

try {
  await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);

  // Ouvrir le dossier
  await page.getByRole('button', { name: 'Document', exact: true }).click();
  const [choix] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Ouvrir', exact: true }).click()]);
  await choix.setFiles(entree);
  await page.waitForFunction(() => document.querySelectorAll('g.symbole-schema').length > 10);
  const auDepart = (await noeuds()).length;
  verifier(`le dossier s'ouvre (${auDepart} symboles)`, auDepart > 100);

  // 1. Nouveau circuit d'éclairage (étage) : va-et-vient + permutateur, double 2D,
  //    ouverture retardée, boîte de dérivation, interrupteur horaire.
  const etage = await placer("Circuit d'éclairage (16 A)", GROUPE_1, 4);
  const disjEtage = await parTitre(etage, 'Disjoncteur');
  const cableEtage = await parTitre(etage, 'Câble');
  await regler(disjEtage, { 'Nom du circuit': 'Éclairage étage' });
  // Nom du circuit choisi en cliquant dessus dans le schéma : liste par groupes, « Additionner ».
  await page
    .locator('tspan.valeur-modifiable', { hasText: /^Éclairage étage$/ })
    .first()
    .click();
  const fenetreNom = page.locator('.editeur-valeur');
  await fenetreNom.getByRole('button', { name: 'Prises', exact: true }).click();
  verifier(
    'nom du circuit : un clic sur « Prises » l’inscrit et ferme la fenêtre',
    (await fenetreNom.count()) === 0 && (await page.locator('tspan.valeur-modifiable', { hasText: /^Prises$/ }).count()) === 1,
  );
  await page
    .locator('tspan.valeur-modifiable', { hasText: /^Prises$/ })
    .first()
    .click();
  await fenetreNom.getByLabel(/Additionner/).check();
  await fenetreNom.getByRole('button', { name: 'Chambre 1', exact: true }).click();
  await fenetreNom.getByRole('button', { name: 'Chambre 2', exact: true }).click();
  verifier(
    'nom du circuit : « Additionner » donne « Prises chambre 1 + chambre 2 »',
    (await fenetreNom.locator('input[aria-label="Nom du circuit"]').inputValue()) === 'Prises chambre 1 + chambre 2',
  );
  await fenetreNom.getByRole('button', { name: 'OK', exact: true }).click();
  await regler(disjEtage, { 'Nom du circuit': 'Éclairage étage' });
  const [vv1] = await placer('Va-et-vient', cableEtage);
  const [perm] = await placer('Permutateur', vv1);
  const [vv2] = await placer('Va-et-vient', perm);
  await placer('Point lumineux', vv2);
  attendre(perm, 'interrupteur', { type: 'permutateur' });
  // Double va-et-vient : absent du RGIE, dessiné en deux va-et-vient (décision du 25/10/2026).
  await placer('Double 2D avec deux lampes (2 points)', cableEtage, 6);
  const [retarde] = await placer('Interrupteur à ouverture retardée', cableEtage);
  await placer('Point lumineux', retarde);
  attendre(retarde, 'interrupteur', { ouvertureRetardee: true });
  const [boite] = await placer('Boîte de dérivation', cableEtage);
  const [interBoite] = await placer('Interrupteur unipolaire', boite);
  await placer('Point lumineux', interBoite);
  attendre(boite, 'boite');
  const [horaire] = await placer('Interrupteur horaire', cableEtage);
  await placer('Point lumineux', horaire);
  attendre(horaire, 'relais', { type: 'horaire' });

  // 2. Groupe 1 : congélateur, four à vapeur, prise dans le tableau.
  for (const [appareil, nomCircuit, type] of [
    ['Congélateur', 'Congélateur', 'congelateur'],
    ['Four à vapeur', 'Four à vapeur', 'four-vapeur'],
  ]) {
    const [disj] = await placer('Disjoncteur 20 A', GROUPE_1);
    await regler(disj, { 'Nom du circuit': nomCircuit });
    const [cable] = await placer('Câble XVB 2,5 mm² encastré', disj);
    const [app] = await placer(appareil, cable);
    attendre(app, 'appareil', { type });
  }
  const [disjTableau] = await placer('Disjoncteur 16 A', GROUPE_1);
  await regler(disjTableau, { 'Nom du circuit': 'Prise du tableau (modem)' });
  const [priseTableau] = await placer('Prise dans un tableau', disjTableau);
  attendre(priseTableau, 'prise', { dansTableau: true });

  // 3. Salle de bain : prise pour rasoir sur le circuit des prises.
  const [rasoir] = await placer('Prise pour rasoir', CABLE_PRISES_SDB);
  attendre(rasoir, 'prise', { transformateur: true, terre: false });

  // 4. Groupe 2 : chauffe-eau à accumulation, vanne de zone, sous-tableau du garage.
  const [disjBoiler] = await placer('Disjoncteur 20 A', GROUPE_2);
  await regler(disjBoiler, { 'Nom du circuit': 'Chauffe-eau' });
  const [cableBoiler] = await placer('Câble XVB 2,5 mm² encastré', disjBoiler);
  const [boiler] = await placer('Chauffe-eau à accumulation', cableBoiler);
  attendre(boiler, 'chauffe-eau', { accumulation: true });
  const [vanne] = await placer('Vanne motorisée', CABLE_CHAUFFAGE);
  attendre(vanne, 'vanne');
  // Sous-tableau de l'atelier, alimenté par un câble : il est le seul enfant du câble (colonne).
  const [disjAtelier] = await placer('Disjoncteur tétrapolaire 40 A', GROUPE_2);
  await regler(disjAtelier, { 'Nom du circuit': 'Sous-tableau atelier' });
  const [cableAtelier] = await placer('Câble XVB 5G2,5 sur paroi (triphasé)', disjAtelier);
  // Un tableau est dessiné en jeu de barres (pas de symbole) : on le retrouve par ses points orange.
  const parentsAvant = await parentsProposes('Disjoncteur 16 A');
  await placer('Coffret divisionnaire avec sa marque (1/)', cableAtelier, 0);
  const sousTableau = [...(await parentsProposes('Disjoncteur 16 A'))].find((p) => !parentsAvant.has(p) && !p.startsWith(cableAtelier));
  verifier('le sous-tableau propose des points orange pour ses circuits', Boolean(sousTableau));
  attendre(sousTableau, 'tableau', { marque: '1/' });
  if (sousTableau) {
    for (const prise of ['Prise hermétique', 'Prise triphasée tétra (3P+N+T)']) {
      const [disj] = await placer('Disjoncteur 16 A', sousTableau);
      const [cable] = await placer('Câble XVB 2,5 mm² encastré', disj);
      await placer(prise, cable);
    }
    const lettres = await page.locator('text.etiquette-lettre').allTextContents();
    verifier(
      'les circuits du sous-tableau portent sa marque (TD1/A, TD1/B)',
      ['TD1/A', 'TD1/B'].every((l) => lettres.includes(l)),
      lettres.filter((l) => l.startsWith('1/')).join(' '),
    );
  }

  // 5. Sonnerie et parlophone : trompe, vibreur, numéroteur, serrure de temps.
  for (const [nom, type, proprietes] of [
    ['Trompe', 'source-sonore', { type: 'trompe' }],
    ['Vibreur', 'source-sonore', { type: 'vibreur' }],
    ['Numéroteur téléphonique', 'parlophone', { type: 'numeroteur' }],
    ['Serrure de temps', 'serrure', { type: 'temps' }],
  ]) {
    const [id] = await placer(nom, CABLE_SONNERIE);
    attendre(id, type, proprietes);
  }

  // 6. Éclateur à côté du parafoudre.
  const [eclateur] = await placer('Éclateur', DISJ_PARAFOUDRE);
  attendre(eclateur, 'parafoudre', { type: 'eclateur' });

  // Contrôle du dessin : un symbole ajouté ne doit toucher ni un autre symbole ni un texte
  // qui ne lui appartient pas (boîtes à l'écran, réduites d'une petite marge).
  await page.keyboard.press('Escape');
  const problemes = await page.evaluate(
    (ids) => {
      const marge = 0.6;
      const boite = (el) => {
        const r = el.getBoundingClientRect();
        return { x: r.x + marge, y: r.y + marge, l: Math.max(0, r.width - 2 * marge), h: Math.max(0, r.height - 2 * marge) };
      };
      const touche = (a, b) => a.l > 0 && b.l > 0 && a.x < b.x + b.l && b.x < a.x + a.l && a.y < b.y + b.h && b.y < a.y + a.h;
      const symboles = [...document.querySelectorAll('g.symbole-schema')].map((g) => ({ id: g.dataset.noeud, b: boite(g) }));
      const textes = [...document.querySelectorAll('g.etiquettes text')].map((t) => ({ t: t.textContent, b: boite(t) }));
      const nouveaux = new Set(ids);
      const res = [];
      for (const s of symboles.filter((s) => nouveaux.has(s.id))) {
        for (const o of symboles)
          if (o.id !== s.id && (!nouveaux.has(o.id) || o.id > s.id) && touche(s.b, o.b))
            res.push(`${s.id.slice(0, 8)} / ${o.id.slice(0, 8)}`);
        for (const t of textes) if (touche(s.b, t.b)) res.push(`${s.id.slice(0, 8)} / texte « ${t.t} »`);
      }
      return res;
    },
    [...ajoutes],
  );
  verifier('aucun élément ajouté ne touche un autre symbole ou un texte', problemes.length === 0, problemes.slice(0, 12).join(' ; '));

  // Enregistrer sous (le navigateur reçoit un téléchargement)
  const [telechargement] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+Shift+S')]);
  await telechargement.saveAs(sortie);
  const { schema } = JSON.parse(await readFile(sortie, 'utf8'));
  const parId = new Map();
  (function parcourir(n) {
    parId.set(n.id, n);
    n.enfants.forEach(parcourir);
  })(schema);
  const ecarts = attendusDocument.flatMap(([id, type, proprietes]) => {
    const n = parId.get(id);
    if (!n) return [`${id.slice(0, 8)} absent`];
    if (n.type !== type) return [`${id.slice(0, 8)} : ${n.type} au lieu de ${type}`];
    return Object.entries(proprietes)
      .filter(([k, v]) => n.proprietes[k] !== v)
      .map(([k, v]) => `${type} ${k} = ${JSON.stringify(n.proprietes[k])} au lieu de ${JSON.stringify(v)}`);
  });
  verifier(
    `le dossier enregistré contient les ${attendusDocument.length} variantes avec leurs valeurs`,
    ecarts.length === 0,
    ecarts.join(' ; '),
  );
  verifier('aucune erreur dans la console', erreurs.length === 0, erreurs.slice(0, 3).join(' | '));
  console.log(`\n${ajoutes.size} symboles ajoutés ; dossier enregistré : ${sortie}`);
} catch (e) {
  echecs++;
  console.log(`  ÉCHEC  l'essai s'est arrêté : ${e.message.split('\n')[0]}`);
} finally {
  console.log(echecs === 0 ? `Essai réussi (${etape} vérifications).` : `${echecs} échec(s) sur ${etape} vérifications.`);
  await navigateur.close();
  await serveur.close();
  process.exitCode = echecs === 0 ? 0 : 1;
}
