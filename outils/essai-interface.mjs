// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Essai automatique de l'interface, dans un navigateur invisible : joue un parcours
// d'utilisateur (insérer un circuit, le sélectionner, changer une valeur, annuler…) et
// vérifie le résultat à chaque étape. Lancé par « npm run verifier -- --interface ».
//
//   node outils/essai-interface.mjs            → essai
//   node outils/essai-interface.mjs --captures → essai, et captures d'écran dans captures/

import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium, webkit } from 'playwright';

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const avecCaptures = process.argv.includes('--captures');
const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1435, strictPort: false } });
await serveur.listen();
const navigateur = await (await import('./navigateur-essai.mjs')).lancerNavigateur(); // MOTEUR=webkit : moteur de Safari
const page = await navigateur.newPage({ viewport: { width: 1500, height: 900 } });
// Recherche dans la bibliothèque (fermée par défaut : la loupe l'ouvre).
const chercher = async (texte) => {
  const champ = page.getByPlaceholder('Rechercher un élément');
  if (!(await champ.isVisible())) await page.locator('.palette-rail').getByRole('button', { name: 'Rechercher un élément' }).click();
  await champ.fill(texte);
};
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(e.message));
page.on('console', (m) => m.type() === 'error' && erreurs.push(m.text()));

let etape = 0;
let echecs = 0;
function verifier(description, ok) {
  etape++;
  console.log(`  ${ok ? 'OK    ' : 'ÉCHEC '} ${etape}. ${description}`);
  if (!ok) echecs++;
}
async function capture(nom) {
  if (!avecCaptures) return;
  await mkdir(path.join(racine, 'captures'), { recursive: true });
  await page.screenshot({ path: path.join(racine, 'captures', `interface-${nom}.png`) });
}
const valeur = (texte) => page.locator('tspan.valeur-modifiable', { hasText: new RegExp(`^${texte}$`) });

try {
  await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  verifier('le logiciel démarre sur un nouveau dossier', (await page.title()).startsWith('Nouveau dossier'));
  const symbolesDepart = await page.locator('g.symbole-schema').count();
  verifier('le nouveau dossier contient câble, compteur, câble vers le coffret, différentiel et terre', symbolesDepart === 6);
  await page.locator('g.symbole-schema').nth(2).click();
  verifier(
    'câble compteur → coffret : type et mode de pose réglables',
    (await page.locator('.proprietes-cadre').getByText('Mode de pose').count()) > 0 &&
      (await page.locator('.proprietes-cadre').getByText('Dans un conduit (tube)').count()) > 0,
  );
  await page.keyboard.press('Escape');
  verifier(
    'Annuler et Rétablir sont au bout de la ligne des onglets',
    (await page
      .locator('.onglets-principaux')
      .getByRole('button', { name: /^(Annuler|Rétablir)$/ })
      .count()) === 2,
  );

  // Onglet Document
  await page.getByRole('button', { name: 'Document' }).click();
  await page.getByLabel('Nom').first().fill('Client d’essai');
  const barreDocument = page.getByRole('toolbar', { name: 'Document' });
  verifier(
    'la barre de l’onglet Document : Nouveau, Ouvrir, Enregistrer, Enregistrer sous',
    (await barreDocument.getByRole('button', { name: /^(Nouveau|Ouvrir|Enregistrer|Enregistrer sous)$/ }).count()) === 4,
  );
  await capture('document');
  await page.getByRole('button', { name: 'Schéma unifilaire' }).first().click();
  await page.getByRole('button', { name: 'Document' }).click();
  verifier('les renseignements du dossier sont gardés', (await page.getByLabel('Nom').first().inputValue()) === 'Client d’essai');
  const listeTension = page.getByLabel('Choisir : Tension et nature du courant');
  const tensions = await listeTension.locator('option').allTextContents();
  verifier(
    'Document : la liste des tensions montre tous les réseaux belges',
    ['2 × 230 V', '1 × 230 V + N', '1 × 400 V + N', '3 × 230 V', '3 × 400 V + N', '3 × 400 V ~'].every((x) =>
      tensions.some((o) => o.includes(x)),
    ),
    tensions.join(' | '),
  );
  await listeTension.selectOption('3 × 400 V + N ~ 50 Hz');
  verifier(
    'Document : un choix de la liste remplit le champ',
    (await page.getByLabel('Tension et nature du courant', { exact: true }).inputValue()) === '3 × 400 V + N ~ 50 Hz',
  );
  await page.getByRole('button', { name: 'Schéma unifilaire' }).first().click();

  // Insertion d'un circuit tout fait
  verifier(
    'au départ : bibliothèque et propriétés fermées, le schéma prend la place',
    (await page.locator('.palette-panneau').count()) === 0 && (await page.locator('.proprietes').count()) === 0,
  );
  await page.getByRole('button', { name: 'Ouvrir les propriétés' }).click();
  verifier('le bouton ouvre le panneau des propriétés', (await page.locator('.proprietes').count()) === 1);
  const categorieDisjoncteurs = page.locator('.palette-rail').getByRole('button', { name: 'Disjoncteurs et différentiels', exact: true });
  await categorieDisjoncteurs.click();
  await page.getByRole('button', { name: 'Fermer la bibliothèque' }).click();
  verifier('le bouton « Fermer la bibliothèque » ne laisse que les icônes', (await page.locator('.palette-panneau').count()) === 0);
  await categorieDisjoncteurs.click();
  // Les circuits tout faits sont rangés dans leur dossier (11/11).
  await page.getByRole('button', { name: 'Dossier : Circuits tout faits', exact: true }).click();
  await page.locator('.palette-variantes').getByRole('button', { name: 'Circuit de prises (20 A)', exact: true }).click();
  const points = page.locator('circle.emplacement');
  verifier('les points d’insertion apparaissent', (await points.count()) > 0);
  await points.last().click();
  await page.keyboard.press('Escape');
  verifier('le circuit (disjoncteur, câble, prise) est ajouté', (await page.locator('g.symbole-schema').count()) === symbolesDepart + 3);
  verifier('le circuit reçoit la lettre A', (await page.locator('text.etiquette-lettre', { hasText: 'A' }).count()) === 1);

  // Bulle au survol d'un symbole : ce que c'est, son circuit, ses caractéristiques
  await page.locator('g.symbole-schema').nth(symbolesDepart).hover();
  await page.waitForTimeout(600);
  const texteBulle = (await page.locator('.bulle-symbole').textContent()) ?? '';
  verifier(
    'le survol d’un symbole affiche une bulle (nom, circuit, valeurs)',
    /Disjoncteur/.test(texteBulle) && /Circuit A/.test(texteBulle) && /C20A/.test(texteBulle),
  );
  await page.mouse.move(5, 5);
  await page.waitForTimeout(100);
  verifier('la bulle disparaît quand la souris quitte le symbole', (await page.locator('.bulle-symbole').count()) === 0);

  // Sélection et panneau des propriétés
  await valeur('20').click();
  await page.locator('.editeur-valeur input').fill('125');
  await page.keyboard.press('Enter');
  verifier('une valeur cliquée dans le schéma se change, même hors liste (125 A)', (await valeur('125').count()) === 1);
  await page.keyboard.press('Control+z');
  verifier('Annuler remet la valeur précédente', (await valeur('20').count()) === 1);
  await page.keyboard.press('Control+y');
  verifier('Rétablir refait la modification', (await valeur('125').count()) === 1);

  const disjoncteur = page.locator('g.symbole-schema').nth(symbolesDepart);
  await disjoncteur.click();
  verifier('un clic sur le symbole ouvre ses propriétés', (await page.locator('.proprietes h2').textContent()) === 'Disjoncteur');
  verifier('le panneau indique le circuit', (await page.locator('.badge-circuit').textContent())?.includes('Circuit A') === true);
  await page.getByLabel('Courant nominal').fill('32');
  await page.getByLabel('Courant nominal').press('Enter');
  verifier('le panneau des propriétés modifie le schéma', (await valeur('32').count()) === 1);

  // Vérification RGIE sur demande : 32 A sur le câble du circuit (2,5 mm²) est refusé (4.4.1.4).
  verifier(
    'RGIE : rien n’est signalé pendant qu’on dessine',
    (await page.locator('g.symbole-schema[class*="alerte"]').count()) === 0 && (await page.locator('.fenetre-verification').count()) === 0,
  );
  const boutonRgie = page.getByRole('button', { name: 'Vérifier la conformité' });
  // Bouton caché depuis le 28/10/2026 (VERIFICATION_VISIBLE) : on passe cette partie.
  if ((await boutonRgie.count()) === 0) {
    verifier('RGIE : le bouton « Vérifier la conformité » est caché (choix du 28/10/2026)', true);
  } else {
    await boutonRgie.click();
    // D'abord les questions : installation nouvelle ou existante (et, si existante, son époque).
    const questions = page.getByRole('dialog', { name: 'Avant la vérification' });
    await questions.getByLabel(/Existante/).check();
    verifier(
      'RGIE : le bouton pose d’abord les questions (nouvelle / existante, époque)',
      (await questions.getByLabel(/Avant le 1\/10\/1981/).count()) === 1,
    );
    await capture('questions-verification');
    await questions.getByLabel(/Nouvelle/).check();
    await questions.getByRole('button', { name: 'Lancer la vérification' }).click();
    const remarque = page.locator('.fenetre-verification .remarque-erreur', { hasText: 'tableau 4.11' });
    verifier(
      'RGIE : le bouton ouvre la fenêtre, avec la remarque « Non conforme » et son article',
      (await remarque.count()) === 1 && (await page.locator('.compteur-erreur').textContent())?.includes('non conforme') === true,
    );
    await capture('verification-rgie');
    await page.locator('.zone-schema').click({ position: { x: 5, y: 5 } });
    // Le bouton de la remarque (pas « Lire l’article », ajouté le 13/12/2026).
    await remarque.locator('button:not(.lien-article-rgie)').click();
    verifier(
      'RGIE : un clic sur la remarque sélectionne l’élément',
      (await page.locator('.proprietes h2').textContent()) === 'Disjoncteur',
    );
    await page.keyboard.press('Escape');
    verifier('RGIE : Échap ferme la fenêtre', (await page.locator('.fenetre-verification').count()) === 0);
  }
  // Groupe « Installation existante » caché du panneau sauf case déjà cochée (choix du 30/10/2026).
  const caseAncienne = page.getByLabel('Partie ancienne (réalisée avant le 1/10/1981)');
  if ((await caseAncienne.count()) === 0) verifier('RGIE : la case « Partie ancienne » est cachée (choix du 30/10/2026)', true);
  else {
    await caseAncienne.check();
    verifier(
      'RGIE : « Partie ancienne » s’écrit sur le schéma',
      (await page.locator('text.etiquette tspan', { hasText: 'partie ancienne' }).count()) === 1,
    );
    await page.keyboard.press('Control+z');
    verifier(
      'RGIE : Annuler retire la mention',
      (await page.locator('text.etiquette tspan', { hasText: 'partie ancienne' }).count()) === 0,
    );
  }
  verifier(
    'grille : la valeur changée est en gras, la lettre du circuit est grisée',
    (await page.locator('.proprietes .champ.modifiee', { hasText: 'Courant nominal' }).count()) === 1 &&
      (await page.locator('.proprietes .champ.modifiee', { hasText: 'Courbe' }).count()) === 0 &&
      (await page.locator('.proprietes .lecture-seule output').first().textContent()) === 'A',
  );
  const titreDomotique = page.locator('.proprietes').getByRole('button', { name: 'Domotique' });
  verifier('grille : le groupe Domotique est replié au départ', (await titreDomotique.getAttribute('aria-expanded')) === 'false');
  await titreDomotique.click();
  verifier('grille : un clic ouvre le groupe', (await page.locator('.proprietes').getByLabel('Adresse').count()) === 1);
  await titreDomotique.click();
  await capture('proprietes');
  const panneau = page.locator('.proprietes');
  if (await panneau.evaluate((el) => el.scrollHeight > el.clientHeight)) {
    await panneau.hover();
    await page.mouse.wheel(0, 600);
    await page.waitForTimeout(300);
    verifier('la molette fait défiler le panneau des propriétés', (await panneau.evaluate((el) => el.scrollTop)) > 0);
    await panneau.evaluate((el) => (el.scrollTop = 0));
  }

  await disjoncteur.click();
  verifier('un 2e clic sélectionne toute la branche', (await page.locator('.badge-branche').count()) === 1);

  // Suppression
  await page.keyboard.press('Delete');
  verifier('Suppr efface la branche sélectionnée', (await page.locator('g.symbole-schema').count()) === symbolesDepart);
  await page.keyboard.press('Control+z');
  verifier('Annuler fait revenir la branche', (await page.locator('g.symbole-schema').count()) === symbolesDepart + 3);

  // Menu du clic droit sur la prise : nombre de prises et semi-étanche
  const prise = page.locator('g.symbole-schema').nth(symbolesDepart + 2);
  await prise.click({ button: 'right' });
  verifier('le clic droit ouvre le menu des réglages rapides', (await page.locator('.menu-rapide').count()) === 1);
  verifier(
    'une option sans effet n’est pas proposée (dessin des prises multiples, pour une seule prise)',
    (await page.locator('.menu-rapide', { hasText: 'Dessin des prises multiples' }).count()) === 0,
  );
  await page.locator('.menu-rapide section', { hasText: 'Nombre de prises' }).getByRole('button', { name: '3', exact: true }).click();
  await page.locator('.menu-rapide').getByLabel('Semi-étanche, étanche ou hermétique').check();
  await page.locator('.menu-rapide').getByRole('button', { name: 'Sans terre ni protection enfant' }).click();
  await page.keyboard.press('Escape');
  await prise.click();
  const nbPrises = await page.getByLabel('Nombre de prises').inputValue();
  const semi = await page.locator('.proprietes').getByLabel('Semi-étanche, étanche ou hermétique').isChecked();
  const terre = await page.locator('.proprietes').getByLabel('Terre (conducteur de protection)').isChecked();
  verifier('le menu change le nombre de prises, le semi-étanche et le type de socle', nbPrises === '3' && semi && !terre);
  verifier(
    'avec 3 prises, le dessin des prises multiples est proposé',
    (await page.locator('.proprietes', { hasText: 'Dessin des prises multiples' }).count()) === 1,
  );
  verifier(
    'la barre du schéma propose « Effacer le symbole »',
    (await page.getByRole('button', { name: 'Effacer le symbole' }).count()) === 1,
  );

  // Placement : un clic dans le vide enlève les points orange
  await page.locator('.palette-rail').getByRole('button', { name: 'Prises', exact: true }).click();
  await page.getByRole('button', { name: 'Prise', exact: true }).hover();
  verifier('le survol d’un symbole affiche d’abord son nom', (await page.locator('.palette-bulle').textContent()) === 'Prise');
  await page
    .locator('.carte-survol')
    .waitFor({ timeout: 3000 })
    .catch(() => {});
  verifier(
    'le survol d’un élément de la bibliothèque affiche sa fiche',
    (await page.locator('.carte-survol').textContent())?.includes('Socle de prise de courant') === true,
  );
  await page.getByRole('button', { name: 'Prise', exact: true }).click();
  const avant = await page.locator('circle.emplacement').count();
  await page.mouse.click(700, 160);
  verifier('un clic dans le vide enlève les points orange', avant > 0 && (await page.locator('circle.emplacement').count()) === 0);
  verifier(
    'le même clic referme la bibliothèque et le panneau des propriétés',
    (await page.locator('.palette-panneau').count()) === 0 && (await page.locator('.proprietes').count()) === 0,
  );
  // Symboles rares (fusibles, parafoudres…) rangés dans un dossier ; câbles PV avec leur nom écrit.
  await page.locator('.palette-rail').getByRole('button', { name: 'Disjoncteurs et différentiels', exact: true }).click();
  await page.getByRole('button', { name: 'Dossier : Fusibles, sectionneurs et parafoudres' }).click();
  verifier(
    'le dossier « Fusibles, sectionneurs et parafoudres » montre ses 7 symboles',
    (await page
      .locator('.palette-variantes')
      .getByRole('button', { name: /fusible|rotatif|Protection|foudre|Éclateur/ })
      .count()) === 7 && (await page.locator('.palette-symboles').getByRole('button', { name: 'Parafoudre', exact: true }).count()) === 0,
  );
  await page.locator('.palette-rail').getByRole('button', { name: 'Câbles et boîtes', exact: true }).click();
  // Bibliothèque du 11/11 soir : le câble se règle dans son bloc, « Tous les câbles » ouvre tout.
  verifier(
    'câbles : bloc « Choisir son câble » avec ses réglages, et la case « Tous les câbles »',
    (await page.locator('.palette-regle .palette-reglages select').count()) === 4 &&
      (await page.getByRole('button', { name: 'Tous les câbles', exact: true }).count()) === 1,
  );
  await page.mouse.click(700, 160);

  // Recherche par le nom courant sur chantier
  await chercher('vigi');
  verifier(
    'la recherche « vigi » trouve le disjoncteur + bloc différentiel',
    (await page.getByRole('button', { name: /Disjoncteur \+ bloc différentiel/ }).count()) === 1,
  );
  // Long nom d'élément, écran plus étroit : la barre ne déborde pas, « Tout voir » reste visible
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByRole('button', { name: /Disjoncteur \+ bloc différentiel/ }).click();
  const barre = await page.locator('.barre-schema').boundingBox();
  const toutVoir = await page.getByRole('button', { name: 'Tout voir' }).boundingBox();
  verifier('en placement, la barre garde « Tout voir » visible', toutVoir.x + toutVoir.width <= barre.x + barre.width);
  await page.setViewportSize({ width: 1500, height: 900 });
  await page.keyboard.press('Escape');
  verifier('Échap arrête le placement (plus de points orange)', (await page.locator('circle.emplacement').count()) === 0);
  // Modes Dessiner / Sélectionner, zoom, barre du bas
  const enfonce = async (nom) => (await page.getByRole('button', { name: nom, exact: true }).getAttribute('aria-pressed')) === 'true';
  verifier('hors placement, le mode actif est « Sélectionner »', (await enfonce('Sélectionner')) && !(await enfonce('Dessiner')));
  await page.keyboard.press('Control+d');
  verifier(
    'Ctrl+D reprend le dernier élément choisi (mode Dessiner, points orange)',
    (await enfonce('Dessiner')) && (await page.locator('circle.emplacement').count()) > 0,
  );
  await page.keyboard.press('Control+e');
  verifier(
    'Ctrl+E revient en mode Sélectionner',
    (await enfonce('Sélectionner')) && (await page.locator('circle.emplacement').count()) === 0,
  );
  const curseurZoom = page.getByRole('slider', { name: 'Zoom' });
  const zoomAvant = Number(await curseurZoom.inputValue());
  await page.getByRole('button', { name: 'Zoom avant' }).click();
  await page
    .waitForFunction((avant) => Number(document.querySelector('input[aria-label="Zoom"]').value) > avant, zoomAvant, { timeout: 2000 })
    .catch(() => {});
  verifier('le curseur de zoom suit la loupe +', Number(await curseurZoom.inputValue()) > zoomAvant);
  await page.getByRole('button', { name: 'Zoom arrière' }).click();
  verifier(
    'la case « Nom du circuit sur schéma » est dans la barre du bas',
    (await page.locator('.barre-bas').getByLabel('Nom du circuit sur schéma').count()) === 1,
  );
  await chercher('');

  // Aimant : un clic à quelques pixels d'un point orange (même sur un symbole) y place l'élément
  await page.getByRole('button', { name: 'Prise', exact: true }).click();
  const point = await page.locator('circle.emplacement').first().boundingBox();
  const avantAimant = await page.locator('g.symbole-schema').count();
  await page.mouse.click(point.x + point.width / 2 + 9, point.y + point.height / 2 + 5);
  verifier(
    'un clic à côté d’un point orange y place l’élément (aimant)',
    (await page.locator('g.symbole-schema').count()) === avantAimant + 1,
  );
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+z');

  // Colonne des catégories : nom au survol, sous-menus au clic, 2e clic pour refermer
  const domotique = page.locator('.palette-rail').getByRole('button', { name: 'Domotique', exact: true });
  await domotique.hover();
  verifier('le survol d’une icône affiche le nom de la catégorie', (await page.locator('.palette-bulle').textContent()) === 'Domotique');
  await domotique.click();
  verifier(
    'la catégorie montre ses symboles en grands dessins, sans sous-menus',
    (await page.locator('.palette-groupe-titre').count()) === 0 && (await page.locator('.palette-symboles .palette-dessin').count()) > 5,
  );
  // Deux affichages (11/11 soir) : « Dessins et noms » (de départ) et « Dessins seuls ».
  const texteListe = () =>
    page.locator('.palette-symboles').evaluate((el) => {
      const copie = el.cloneNode(true);
      // Les noms des dossiers restent écrits : seuls les dessins perdent leur nom.
      copie.querySelectorAll('svg, .palette-dossier').forEach((d) => d.remove());
      return copie.textContent.trim();
    });
  verifier('« Dessins et noms » : les noms sont écrits sous les dessins', (await texteListe()) !== '');
  await page.getByRole('button', { name: 'Dessins seuls', exact: true }).click();
  verifier('« Dessins seuls » : les dessins de la liste n’ont pas de texte', (await texteListe()) === '');
  await page.getByRole('button', { name: 'Dessins et noms', exact: true }).click();
  await page.getByRole('button', { name: 'Variantes : Bouton-poussoir', exact: true }).click();
  const colonne = page.locator('.palette-variantes');
  verifier(
    'la flèche ▸ ouvre la 2e colonne avec les variantes',
    (await colonne.getByRole('button', { name: 'Bouton-poussoir à lampe témoin', exact: true }).count()) === 1,
  );
  await colonne.getByRole('button', { name: 'Bouton-poussoir à lampe témoin', exact: true }).click();
  verifier(
    'choisir une variante : points orange, bibliothèque repliée (seules les icônes restent)',
    (await page.locator('circle.emplacement').count()) > 0 &&
      (await colonne.count()) === 0 &&
      (await page.locator('.palette-panneau').count()) === 0,
  );
  await page.keyboard.press('Escape');
  await domotique.click();
  await page.getByRole('button', { name: 'Variantes : Bouton-poussoir', exact: true }).click();
  await page.keyboard.press('Escape');
  verifier('Échap referme la colonne des variantes', (await colonne.count()) === 0);
  await domotique.hover();
  await capture('bibliotheque');
  await domotique.click();
  verifier('un 2e clic sur l’icône referme le panneau', (await page.locator('.palette-panneau').count()) === 0);
  await page.locator('.palette-rail').getByRole('button', { name: 'Prises', exact: true }).click();

  // Déplacer (Ctrl+X) : le circuit A passe sous un nouveau différentiel 30 mA, puis Annuler
  const idA = await page.locator('g.symbole-schema').nth(symbolesDepart).getAttribute('data-noeud');
  await chercher('différentiel 30');
  await page.getByRole('button', { name: 'Différentiel 30 mA', exact: true }).click();
  const parents = await page.locator('circle.emplacement').evaluateAll((cs) => cs.map((c) => c.getAttribute('data-parent')));
  // Le tableau principal n'est pas un symbole dessiné : c'est le parent le plus fréquent parmi ceux-là.
  const dessines = new Set(await page.locator('g.symbole-schema').evaluateAll((gs) => gs.map((g) => g.getAttribute('data-noeud'))));
  const frequence = (p) => parents.filter((x) => x === p).length;
  const idTableau = [...new Set(parents)].filter((p) => !dessines.has(p)).sort((a, b) => frequence(b) - frequence(a))[0];
  await page.locator(`circle.emplacement[data-parent="${idTableau}"]`).last().click();
  const idD30 = await page.locator('g.symbole-schema.selectionne').getAttribute('data-noeud');
  await page.keyboard.press('Escape');
  await chercher('');
  const boite = (id) => page.locator(`g.symbole-schema[data-noeud="${id}"]`).boundingBox();
  await page.locator(`g.symbole-schema[data-noeud="${idA}"]`).click();
  // Élément sélectionné, écran étroit : la barre ne déborde pas
  await page.setViewportSize({ width: 1280, height: 800 });
  verifier(
    'avec une sélection, la barre du schéma tient sur un écran étroit',
    await page.locator('.barre-schema').evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  );
  // Clic droit sur le symbole le plus bas : le menu reste entièrement dans la fenêtre
  // Sur l'écran plus étroit, le schéma peut passer sous le panneau des propriétés : « Tout voir » d'abord.
  await page.getByRole('button', { name: 'Tout voir' }).first().click();
  await page.locator(`g.symbole-schema[data-noeud="${idA}"]`).click({ button: 'right' });
  const menu = await page.locator('.menu-rapide').boundingBox();
  verifier('le menu du clic droit tient dans la fenêtre', menu.y >= 0 && menu.y + menu.height <= 800);
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1500, height: 900 });
  await page.locator(`g.symbole-schema[data-noeud="${idA}"]`).click();
  if (!(await page.locator(`g.symbole-schema.selectionne[data-noeud="${idA}"]`).count())) {
    await page.locator(`g.symbole-schema[data-noeud="${idA}"]`).click();
  }
  // Place juste avant de déplacer (« Tout voir » plus haut a pu changer la vue).
  const avantCtrlX = await boite(idA);
  await page.keyboard.press('Control+x');
  verifier(
    'Ctrl+X passe en mode Déplacer, sans point orange dans la branche déplacée',
    (await page.locator('.mode-dessin').textContent())?.startsWith('Déplacer') === true &&
      (await page.locator(`circle.emplacement[data-parent="${idA}"]`).count()) === 0,
  );
  await page.locator(`circle.emplacement[data-parent="${idD30}"]`).first().click();
  const [a, d] = [await boite(idA), await boite(idD30)];
  verifier(
    'le circuit déplacé se retrouve sous le différentiel 30 mA',
    Math.abs(a.x + a.width / 2 - (d.x + d.width / 2)) < 30 && a.y < d.y && (await page.locator('circle.emplacement').count()) === 0,
  );
  await page.keyboard.press('Control+z');
  const retour = await boite(idA);
  verifier('Annuler remet le circuit à sa place en une seule étape', Math.abs(retour.x - avantCtrlX.x) < 1);
  await page.keyboard.press('Control+z');

  // Copier (Ctrl+C) : le disjoncteur seul va dans « Symboles copiés » et se colle par un point orange
  await page.keyboard.press('Escape');
  await page.locator(`g.symbole-schema[data-noeud="${idA}"]`).click();
  await page.keyboard.press('Control+c');
  const rail = page.locator('.palette-rail');
  verifier(
    'Ctrl+C copie le symbole et passe en mode Dessiner avec la copie',
    (await page.locator('.mode-dessin').textContent())?.includes('Disjoncteur') === true &&
      (await rail.getByRole('button', { name: 'Symboles copiés' }).textContent()) === '1',
  );
  const avantCollage = await page.locator('g.symbole-schema').count();
  await page.locator(`circle.emplacement[data-parent="${idTableau}"]`).last().click();
  verifier('la copie se colle sur un point orange', (await page.locator('g.symbole-schema').count()) === avantCollage + 1);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+z');
  await rail.getByRole('button', { name: 'Symboles copiés' }).click();
  verifier('« Symboles copiés » montre la copie', (await page.locator('.palette-symboles .palette-dessin').count()) === 1);
  // Les favoris ont été remplacés par « Mes symboles » le 11/11 (essai:mes-symboles).
  await page.keyboard.press('Escape');
  await rail.getByRole('button', { name: 'Prises', exact: true }).click();

  // Texte libre : bouton « Texte » de la barre du haut (11/11 soir), placé sur un point orange, modifié dans le panneau
  const avantTexte = await page.locator('g.symbole-schema').count();
  await page.locator('.gros-bouton[aria-label="Texte"]').click();
  await page.locator(`circle.emplacement[data-parent="${idTableau}"]`).last().click();
  verifier('le Texte se place comme un symbole', (await page.locator('g.symbole-schema').count()) === avantTexte + 1);
  await page.keyboard.press('Escape');
  await page.locator('g.symbole-schema', { has: page.locator('text', { hasText: /^Texte$/ }) }).click();
  await page.locator('.proprietes').getByLabel('Texte', { exact: true }).fill('Hotte 220V');
  await page.locator('.proprietes').getByLabel('Texte', { exact: true }).press('Enter');
  await page.locator('.proprietes').getByLabel('Couleur').selectOption({ label: 'Rouge' });
  const texteSchema = page.locator('g.symbole-schema text', { hasText: 'Hotte 220V' });
  verifier(
    'le texte et sa couleur se changent dans le panneau',
    (await texteSchema.count()) === 1 && (await texteSchema.getAttribute('fill')) === '#c62828',
  );
  await page.keyboard.press('Escape');
  await page.evaluate(() => document.activeElement?.blur());
  for (let i = 0; i < 6 && (await page.locator('g.symbole-schema').count()) > avantTexte; i++) await page.keyboard.press('Control+z');
  verifier('Annuler retire le Texte', (await page.locator('g.symbole-schema').count()) === avantTexte);

  // Onglet Imprimer : aperçu des pages, options, PDF créé sur l'ordinateur
  await page.keyboard.press('Control+p');
  const pagesApercu = page.locator('.imprimer-page');
  const nbPages = await pagesApercu.count();
  verifier(
    'Ctrl+P ouvre « Imprimer » : schéma, liste des circuits et légende en aperçu',
    nbPages >= 3 &&
      (await page.locator('.imprimer-page[data-genre="circuits"]').count()) >= 1 &&
      (await page.locator('.imprimer-page[data-genre="legende"]').count()) >= 1,
  );
  await page.getByLabel('Légende des symboles').uncheck();
  verifier('décocher la légende retire ses pages', (await page.locator('.imprimer-page[data-genre="legende"]').count()) === 0);
  await page.getByLabel('Légende des symboles').check();
  await page.getByRole('button', { name: 'A3', exact: true }).click();
  verifier(
    'le format A3 paysage se voit dans l’aperçu',
    (await pagesApercu.first().locator('svg').getAttribute('viewBox')) === '0 0 420 297',
  );
  await page.getByRole('button', { name: 'A4', exact: true }).click();
  const pdf = await page.evaluate(async () => {
    const { construirePages, OPTIONS_PAR_DEFAUT } = await import('/src/impression/pages.ts');
    const { creerPdf } = await import('/src/impression/pdf.ts');
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const octets = await creerPdf(construirePages(lireEtat().document, OPTIONS_PAR_DEFAUT));
    return { taille: octets.length, debut: new TextDecoder().decode(octets.slice(0, 5)) };
  });
  verifier('le PDF se crée sur l’ordinateur (sans internet)', pdf.debut === '%PDF-' && pdf.taille > 10000);
  await page.keyboard.press('Control+2');

  // Configuration : installateur gardé sur l'ordinateur, valeur par défaut appliquée, sauvegarde rouverte
  await page.keyboard.press('Control+1');
  await page.getByRole('button', { name: 'Configuration', exact: true }).click();
  const fenetre = page.getByRole('dialog', { name: 'Configuration' });
  verifier('le bouton Configuration ouvre la fenêtre', (await fenetre.count()) === 1);
  await fenetre.getByLabel('Nom', { exact: true }).fill('Électricité Essai');
  await fenetre.getByLabel('Numéro de TVA').fill('BE 0999.999.999');
  verifier(
    'les réglages de l’installateur sont gardés sur l’ordinateur',
    (await page.evaluate(() => JSON.parse(localStorage.getItem('unipos-plan.reglages') ?? '{}').installateur?.tva)) === 'BE 0999.999.999',
  );
  await fenetre.getByRole('button', { name: 'Bibliothèque', exact: true }).click();
  await fenetre.getByLabel('Pouvoir de coupure').selectOption('6');
  await fenetre.getByRole('button', { name: 'Sauvegardes', exact: true }).click();
  await fenetre.getByRole('button', { name: 'Sauvegarder maintenant' }).click();
  await fenetre
    .locator('.config-sauvegardes li')
    .first()
    .waitFor({ timeout: 3000 })
    .catch(() => {});
  verifier('« Sauvegarder maintenant » ajoute une sauvegarde à la liste', (await fenetre.locator('.config-sauvegardes li').count()) === 1);
  await page.keyboard.press('Escape');
  verifier('Échap ferme la fenêtre Configuration', (await fenetre.count()) === 0);
  await page.keyboard.press('Control+2');
  const avantDefaut = await page.locator('g.symbole-schema').count();
  await chercher('disjoncteur 16');
  await page.locator('.palette-elements').getByRole('button', { name: 'Disjoncteur 16 A', exact: true }).click();
  await page.locator(`circle.emplacement[data-parent="${idTableau}"]`).last().click();
  await page.keyboard.press('Escape');
  verifier(
    'le pouvoir de coupure choisi dans la configuration (6 kA) est appliqué au disjoncteur placé',
    (await page.locator('g.symbole-schema').count()) === avantDefaut + 1 && (await valeur('6').count()) >= 1,
  );
  await page.keyboard.press('Control+z');
  await chercher('');
  await page.evaluate(() => localStorage.removeItem('unipos-plan.reglages'));

  // Domotique comme Trikker : un module « Domotique », puis autant de lignes BP → relais → lampe
  const avantDomotique = await page.locator('g.symbole-schema').count();
  await page.locator('.palette-rail').getByRole('button', { name: 'Domotique', exact: true }).click();
  await page.locator('.palette-symboles').getByRole('button', { name: 'Module domotique', exact: true }).click();
  await page.locator('circle.emplacement').first().click();
  const idModule = await page.locator('g.symbole-schema.selectionne').getAttribute('data-noeud');
  verifier('symbole posé : le panneau de droite reste fermé', (await page.locator('.proprietes-cadre').count()) === 0);
  await page.locator(`g.symbole-schema[data-noeud="${idModule}"]`).click();
  verifier('clic sur un symbole : le panneau de droite s’ouvre', (await page.locator('.proprietes-cadre').count()) === 1);
  await page.keyboard.press('Escape');
  // La bibliothèque s'est repliée après le choix du module : on rouvre la catégorie.
  await page.locator('.palette-rail').getByRole('button', { name: 'Domotique', exact: true }).click();
  // Les lignes domotiques sont rangées dans leur dossier.
  await page.getByRole('button', { name: 'Dossier : Lignes toutes faites', exact: true }).click();
  const ligneDomo = page.locator('.palette-variantes').getByRole('button', {
    name: 'Ligne : bouton-poussoir → relais → point lumineux',
    exact: true,
  });
  await ligneDomo.click();
  for (let i = 0; i < 3; i++) await page.locator(`circle.emplacement[data-parent="${idModule}"]`).last().click();
  verifier(
    'un module domotique reçoit autant de lignes qu’on veut, sans « Dessiner librement »',
    (await page.locator('g.symbole-schema').count()) === avantDomotique + 1 + 3 * 3 &&
      (await page.getByLabel('Dessiner librement').isChecked()) === false,
  );
  verifier(
    'il reste un point orange pour ajouter une 4e ligne au module',
    (await page.locator(`circle.emplacement[data-parent="${idModule}"][data-index="3"]`).count()) === 1,
  );
  await page.keyboard.press('Escape');
  for (let i = 0; i < 6 && (await page.locator('g.symbole-schema').count()) > avantDomotique; i++) await page.keyboard.press('Control+z');
  await page.locator('.palette-rail').getByRole('button', { name: 'Prises', exact: true }).click();

  // Câbles en cascade, ouverts par « Tous les câbles » : mode de pose → type de câble → section
  await page.locator('.palette-rail').getByRole('button', { name: 'Câbles et boîtes', exact: true }).click();
  await page.getByRole('button', { name: 'Tous les câbles', exact: true }).click();
  await page.getByRole('button', { name: 'Suite : Encastré sous tube' }).click();
  await page.getByRole('button', { name: 'Suite : VOB' }).click();
  verifier('câbles : trois colonnes (pose, type, section)', (await page.locator('.palette-variantes').count()) === 3);
  const vob4 = page.getByRole('button', { name: 'Conducteurs VOB 4 mm² encastré sous tube', exact: true });
  await vob4.click();
  verifier(
    'câbles : la section choisie devient l’outil, les colonnes se ferment',
    (await page.locator('.palette-variantes').count()) === 0,
  );
  await page.keyboard.press('Escape');
  await page.locator('.palette-rail').getByRole('button', { name: 'Prises', exact: true }).click();

  // La légende des symboles, puis retour : le dossier est gardé
  await page.getByRole('button', { name: 'Extra', exact: true }).click();
  await page.getByRole('button', { name: 'Légende des symboles', exact: true }).click();
  const atelier = await page.waitForSelector('.atelier', { timeout: 10000 }).then(
    () => true,
    () => false,
  );
  verifier('la légende des symboles s’ouvre', atelier);
  await page.goBack();
  await page.waitForSelector('.editeur', { timeout: 10000 });
  await page.getByRole('button', { name: 'Schéma unifilaire' }).first().click();
  verifier('au retour, le dossier en cours est intact', (await page.locator('g.symbole-schema').count()) === symbolesDepart + 3);
  await capture('schema');

  verifier('aucune erreur dans la page', erreurs.length === 0);
  if (erreurs.length) console.log(erreurs.join('\n'));
} catch (e) {
  echecs++;
  console.log(`  ÉCHEC  l’essai s’est arrêté : ${e.message}`);
} finally {
  await navigateur.close();
  await serveur.close();
}
console.log(echecs ? `\n${echecs} vérification(s) en échec.` : `\nInterface : ${etape} vérifications réussies.`);
process.exit(echecs ? 1 : 0);
