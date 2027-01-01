// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Fichiers sur le vrai appareil Android (essai du 9/11/2026) : avec les vraies fenêtres d'Android
// pour choisir un fichier, dans chaque langue :
// 1. un exemple est enregistré (« Enregistrer sous ») : le fichier écrit sur l'appareil est relu
//    et comparé au dossier du programme ;
// 2. il est rouvert (« Ouvrir ») : même dossier, même nom ;
// 3. le PDF est créé : vrai PDF, nombre de pages ;
// 4. les fichiers d'essai et les sauvegardes d'essai sont effacés de l'appareil à la fin.
// Les fenêtres d'Android sont lues et touchées par adb (uiautomator), comme avec le doigt.
//   node outils/essai-appareil-fichiers.mjs [--langues=fr,nl,de]
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { lireArguments } from './commun.mjs';
import {
  effacerSauvegardesEssai,
  changerLangue,
  lireStockage,
  listerSauvegardes,
  PAQUET,
  programmeEnCours,
  relierAppareil,
  remettreStockage,
} from './appareil.mjs';

const { options } = lireArguments(['forcer']);
if (programmeEnCours() && !options.forcer) {
  console.log('UniPos Plan est ouvert sur l’appareil : enregistrez votre travail et fermez-le (ou --forcer).');
  process.exit(1);
}
const langues = options.langues ? String(options.langues).split(',') : ['fr', 'nl', 'de'];
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
let etape = 0;
let echecs = 0;
function verifier(description, ok, detail = '') {
  etape++;
  console.log(`  ${ok ? 'OK    ' : 'ÉCHEC '} ${etape}. ${description}${detail ? ` (${detail})` : ''}`);
  if (!ok) echecs++;
}

let { nav, page, adb } = await relierAppareil({ langue: null });
const sh = (c) => adb('shell', c);
const sauvegardesAvant = await listerSauvegardes(page);
// Copié avant tout changement (langue comprise).
const stockage = await lireStockage(page);
// Rappel « Pour un métré plus précis » (1.0.55) : il couvrait l'onglet Matériel et bloquait les clics.
await page.evaluate(() => localStorage.setItem('unipos-plan.rappel-materiel-jamais', 'oui'));
await changerLangue(page, langues[0]);
const REPERE = '/data/local/tmp/unipos-repere';
sh(`touch ${REPERE}`);
await dormir(1100);
const crees = new Set();
const erreurs = [];
// Tous les .unipos et .pdf déjà là : jamais effacés, même s'ils sont remplacés pendant l'essai.
const tousLesFichiers = () =>
  sh("find /sdcard/ -type f \\( -name '*.unipos' -o -name '*.pdf' \\) 2>/dev/null || true")
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
const existants = new Set(tousLesFichiers());
/** Nom entre guillemets simples pour le téléphone ($, accent grave et " restent du texte). */
const cite = (x) => "'" + x.replace(/'/g, "'\\''") + "'";

/** Éléments de l'écran d'Android (fenêtre de choix de fichier comprise). */
function ecranAndroid() {
  // La lecture de l'écran échoue parfois pendant une animation (« Killed ») : jusqu'à 4 essais.
  let xml = '';
  for (let i = 0; i < 4 && !xml.includes('<node'); i++) {
    xml = sh('uiautomator dump /sdcard/unipos-ecran.xml > /dev/null 2>&1; cat /sdcard/unipos-ecran.xml 2>/dev/null || true');
    if (!xml.includes('<node')) execFileSync('powershell', ['-NoProfile', '-Command', 'Start-Sleep -Milliseconds 700']);
  }
  sh('rm -f /sdcard/unipos-ecran.xml');
  return [...xml.matchAll(/<node [^>]*>/g)].map(([n]) => {
    const a = (k) => new RegExp(` ${k}="([^"]*)"`).exec(n)?.[1] ?? '';
    const b = /\[(\d+),(\d+)\]\[(\d+),(\d+)\]/.exec(a('bounds'));
    return {
      texte: a('text'),
      description: a('content-desc'),
      id: a('resource-id'),
      classe: a('class'),
      paquet: a('package'),
      cliquable: a('clickable') === 'true',
      x: b ? (Number(b[1]) + Number(b[3])) / 2 : 0,
      y: b ? (Number(b[2]) + Number(b[4])) / 2 : 0,
    };
  });
}
const toucherAndroid = (n) => sh(`input tap ${Math.round(n.x)} ${Math.round(n.y)}`);
const BOUTON_ENREGISTRER = /^(enregistrer|save|opslaan|speichern)$/i;
const TELECHARGEMENTS = /^(Téléchargements|Downloads|Download)$/i;
/**
 * Fenêtre « enregistrer » d'Android : se placer dans « Téléchargements » (jamais un emplacement
 * en ligne comme OneDrive, d'où le fichier d'essai ne serait pas effacé), puis toucher
 * « Enregistrer ». Renvoie le nom proposé, ou null (fenêtre refermée sans rien enregistrer).
 */
async function enregistrerDansTelechargements(ecran) {
  const champ = ecran.find((n) => n.classe.endsWith('EditText'));
  const racines = ecran.find((n) => /racines|roots|wortels|stammverzeichnisse|navigation/i.test(n.description));
  if (racines) {
    toucherAndroid(racines);
    await dormir(1200);
    const tel = ecranAndroid().find((n) => TELECHARGEMENTS.test(n.texte));
    if (tel) {
      toucherAndroid(tel);
      await dormir(1500);
    }
  }
  const apres = ecranAndroid();
  const lieu = apres.find((n) => TELECHARGEMENTS.test(n.texte));
  const bouton = apres.find((n) => n.cliquable && BOUTON_ENREGISTRER.test(n.texte));
  if (!lieu || !bouton || !champ?.texte) {
    console.log(
      `  fenêtre d’Android : ${apres
        .filter((n) => n.texte)
        .map((n) => n.texte)
        .slice(0, 25)
        .join(' | ')}`,
    );
    sh('input keyevent 4');
    return null;
  }
  toucherAndroid(bouton);
  await dormir(1500);
  // Toucher arrivé pendant que la fenêtre chargeait sa liste (PDF) : la fenêtre est encore là,
  // le bouton est retouché une fois.
  if (!devant().includes(PAQUET) && /PickActivity|documentsui/i.test(devant())) {
    await dormir(1500);
    if (!devant().includes(PAQUET)) toucherAndroid(bouton);
    await dormir(1500);
  }
  // « Remplacer le fichier ? » : refusé (un fichier de l'utilisateur serait écrasé).
  if (ecranAndroid().some((n) => /remplacer|replace|vervangen|ersetzen|existe déjà|already exists/i.test(n.texte))) {
    sh('input keyevent 4');
    await dormir(800);
    sh('input keyevent 4');
    return null;
  }
  return champ.texte;
}
const devant = () => sh('dumpsys window | grep mCurrentFocus || true');

/** Attend la fenêtre de choix d'Android ; renvoie ses éléments. */
async function attendreFenetre() {
  for (let i = 0; i < 30; i++) {
    await dormir(500);
    if (!devant().includes(PAQUET)) {
      await dormir(1200);
      return ecranAndroid();
    }
  }
  return null;
}
async function attendreRetour() {
  for (let i = 0; i < 40; i++) {
    await dormir(500);
    if (devant().includes(PAQUET)) return true;
  }
  return false;
}
/** Fichiers d'essai écrits depuis le début (cherchés dans le stockage partagé). */
function nouveaux(extension) {
  return sh(`find /sdcard/ -newer ${REPERE} -type f -name '*.${extension}' 2>/dev/null || true`)
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
}
const tirer = (chemin) => {
  const local = path.join(os.tmpdir(), `unipos-essai-${path.basename(chemin)}`);
  adb('pull', chemin, local);
  return local;
};
/** Onglet principal, par son nom affiché (dans la langue). */
async function onglet(nom) {
  await page.locator('nav.onglets-principaux .onglets-liste button').filter({ hasText: nom }).first().click();
  await dormir(600);
}
const gros = (n) => page.locator('.gros-bouton:visible').nth(n);

try {
  for (const l of langues) {
    console.log(`\n== ${l}`);
    if (l !== langues[0]) {
      await nav.close();
      ({ nav, page, adb } = await relierAppareil({ langue: l }));
    }
    page.on('pageerror', (e) => erreurs.push(`${l} : ${e.message.split('\n')[0]}`));
    // Dossier modifié par la langue d'avant (article coché) : « Reprendre » proposé, refusé.
    const reprise = page.locator('.fenetre-reprise .bouton:not(.bouton-principal)');
    await reprise.waitFor({ timeout: 4000 }).catch(() => {});
    if (await reprise.count()) await reprise.click();
    // Noms des onglets dans la langue : lus sur la page ; boutons pris par leur place dans la barre.
    const onglets = await page.locator('nav.onglets-principaux .onglets-liste button:not([title$="+ 9"])').allTextContents();
    const [ongletDocument, ongletSchema, , ongletMateriel, ongletImprimer, ongletExtra] = onglets.map((x) => x.trim());
    await onglet(ongletExtra);
    await page.locator('.gros-bouton[aria-pressed]').first().click();
    await dormir(500);
    await page.locator('.guide-exemples button').first().click();
    await page.waitForSelector('g.symbole-schema', { timeout: 20000 });
    await dormir(800);
    const symboles = await page.locator('g.symbole-schema').count();

    // 1. Enregistrer sous.
    await onglet(ongletDocument);
    const enregistrerSous = gros(3);
    const nomBouton = (await enregistrerSous.getAttribute('aria-label')) ?? '';
    const avant = new Set(nouveaux('unipos'));
    await enregistrerSous.click();
    let ecran = await attendreFenetre();
    verifier(`« ${nomBouton} » ouvre la fenêtre d’Android pour enregistrer`, !!ecran);
    let propose = null;
    if (ecran) {
      propose = await enregistrerDansTelechargements(ecran);
      verifier('enregistré dans « Téléchargements », nom proposé', !!propose, propose ?? 'fenêtre refermée');
      verifier('retour dans le programme après l’enregistrement', await attendreRetour());
      await dormir(1500);
    }
    const ecrits = nouveaux('unipos').filter((f) => !avant.has(f) && !existants.has(f));
    // Effacé à la fin seulement s'il est seul et porte le nom proposé : jamais un autre fichier.
    if (propose && ecrits.length === 1 && path.basename(ecrits[0]).startsWith(propose.replace(/\.unipos$/i, ''))) crees.add(ecrits[0]);
    else if (ecrits.length) console.log(`  fichiers inattendus, laissés en place : ${ecrits.join(', ')}`);
    verifier('un fichier .unipos est écrit sur l’appareil', ecrits.length === 1, ecrits.join(', '));
    let nomFichier = '';
    if (ecrits.length === 1) {
      nomFichier = path.basename(ecrits[0]);
      const texte = fs.readFileSync(tirer(ecrits[0]), 'utf8');
      let doc = null;
      try {
        doc = JSON.parse(texte);
      } catch {}
      await onglet(ongletSchema);
      await dormir(800);
      const enMemoire = await page.evaluate(() => document.querySelectorAll('g.symbole-schema').length);
      await onglet(ongletDocument);
      verifier('le fichier se relit (format .unipos)', !!doc && !!(doc.document ?? doc).schema, `${Math.round(texte.length / 1024)} Ko`);
      verifier(
        'le dossier du programme est inchangé après l’enregistrement',
        enMemoire === symboles,
        `${enMemoire} / ${symboles} symboles`,
      );
      const affiche = await page.evaluate(
        (n) => (document.title + document.body.innerText).includes(n.replace(/\.unipos$/, '')),
        nomFichier,
      );
      verifier('le nom du fichier enregistré apparaît dans le programme', affiche, nomFichier);
    }

    // 2. Ouvrir le fichier enregistré.
    if (nomFichier) {
      await gros(1).click();
      ecran = await attendreFenetre();
      verifier('« Ouvrir » ouvre la fenêtre d’Android', !!ecran);
      if (ecran) {
        let fichier = ecran.find((n) => n.texte === nomFichier);
        if (!fichier) {
          // Pas dans le dossier affiché : « Téléchargements » d'abord.
          const tel = ecran.find((n) => /^(Téléchargements|Downloads|Download)$/i.test(n.texte));
          if (tel) {
            toucherAndroid(tel);
            await dormir(1500);
            fichier = ecranAndroid().find((n) => n.texte === nomFichier);
          }
        }
        verifier('le fichier enregistré est dans la liste d’Android', !!fichier, nomFichier);
        if (fichier) toucherAndroid(fichier);
        else sh('input keyevent 4');
        verifier('retour dans le programme après l’ouverture', await attendreRetour());
        await dormir(2500);
        if (fichier) {
          const rouvert = await page.locator('g.symbole-schema').count();
          await onglet(ongletSchema);
          await dormir(600);
          const dessines = await page.locator('g.symbole-schema').count();
          verifier('le dossier rouvert a le même schéma', Math.max(rouvert, dessines) === symboles, `${dessines} / ${symboles} symboles`);
          // « Enregistrer » du dossier rouvert : réécrit-il le même fichier (droit d'écriture
          // d'Android sur un fichier choisi avec « Ouvrir ») ?
          const chemin = [...crees].find((f) => path.basename(f) === nomFichier);
          const date = () => (chemin ? sh(`stat -c %Y ${cite(chemin)} 2>/dev/null || true`) : '');
          const avantEcriture = date();
          await dormir(1100);
          await onglet(ongletDocument);
          await gros(2).click();
          await dormir(3000);
          const fenetre = !devant().includes(PAQUET);
          if (fenetre) {
            sh('input keyevent 4');
            await attendreRetour();
          }
          const message = await page.evaluate(() => document.querySelector('.message')?.innerText.trim() ?? '');
          verifier(
            '« Enregistrer » réécrit le fichier rouvert',
            !fenetre && date() !== avantEcriture,
            fenetre ? 'une fenêtre d’Android s’ouvre' : `message : ${message || 'aucun'}`,
          );
        }
      }
    }

    // 3. Créer le PDF.
    await onglet(ongletImprimer);
    await dormir(2400);
    const avantPdf = new Set(nouveaux('pdf'));
    await gros(0).click();
    ecran = await attendreFenetre();
    verifier('« Créer le PDF » ouvre la fenêtre d’Android', !!ecran);
    let proposePdf = null;
    if (ecran) {
      proposePdf = await enregistrerDansTelechargements(ecran);
      verifier('PDF enregistré dans « Téléchargements »', !!proposePdf, proposePdf ?? 'fenêtre refermée');
      const revenu = await attendreRetour();
      if (!revenu) {
        console.log(
          `  écran d’Android : ${devant().trim()} | ${ecranAndroid()
            .filter((n) => n.texte)
            .map((n) => n.texte)
            .slice(0, 30)
            .join(' | ')}`,
        );
        sh('input keyevent 4');
        await attendreRetour();
      }
      verifier('retour dans le programme après le PDF', revenu);
      await dormir(4000);
    }
    const pdfs = nouveaux('pdf').filter((f) => !avantPdf.has(f) && !existants.has(f));
    if (proposePdf && pdfs.length === 1 && path.basename(pdfs[0]).startsWith(proposePdf.replace(/\.pdf$/i, ''))) crees.add(pdfs[0]);
    else if (pdfs.length) console.log(`  fichiers inattendus, laissés en place : ${pdfs.join(', ')}`);
    verifier('un PDF est écrit sur l’appareil', pdfs.length === 1, pdfs.join(', '));
    if (pdfs.length === 1) {
      const octets = fs.readFileSync(tirer(pdfs[0]));
      const pages = (octets.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length;
      verifier(
        'c’est un vrai PDF, avec des pages',
        octets.subarray(0, 5).toString() === '%PDF-' && pages > 0,
        `${pages} pages, ${Math.round(octets.length / 1024)} Ko`,
      );
    }

    // 4. Onglet Matériel : tableur puis PDF (12/12/2026), avec un article coché.
    await onglet(ongletMateriel);
    await dormir(800);
    // Tiroirs (13/12/2026) : le petit matériel puis une de ses familles, ouverts s'ils sont fermés.
    for (const d of [page.locator('[data-tiroir="catalogue"]'), page.locator('.metre-famille').nth(1)])
      if (!(await d.evaluate((e) => e.open))) await d.locator(':scope > summary').click();
    await page.locator('.metre-famille[open] .metre-article').first().click();
    for (const [place, extension] of [
      [2, 'csv'],
      [3, 'pdf'],
    ]) {
      const avantListe = new Set(nouveaux(extension));
      await gros(place).click();
      // PDF (point 6 du 15/12/2026) : l'aperçu modifiable s'ouvre d'abord, puis « Créer le PDF ».
      if (extension === 'pdf') {
        await page.waitForSelector('.apercu-materiel', { timeout: 30000 });
        verifier('Matériel, pdf : l’aperçu modifiable s’ouvre', (await page.locator('.apercu-materiel-page').count()) > 0);
        await page.locator('.apercu-materiel footer button.bouton-principal').click();
      }
      ecran = await attendreFenetre();
      verifier(`Matériel, ${extension} : la fenêtre d’Android s’ouvre`, !!ecran);
      if (!ecran) continue;
      const nom = await enregistrerDansTelechargements(ecran);
      verifier(
        `Matériel, ${extension} : enregistré, retour dans le programme`,
        !!nom && (await attendreRetour()),
        nom ?? 'fenêtre refermée',
      );
      // L'aperçu reste ouvert après « Créer le PDF » : le fermer (bouton « Fermer », le 2e du bas).
      if (extension === 'pdf')
        await page
          .locator('.apercu-materiel footer button.bouton')
          .nth(1)
          .click()
          .catch(() => {});
      await dormir(3000);
      const faits = nouveaux(extension).filter((x) => !avantListe.has(x) && !existants.has(x));
      if (nom && faits.length === 1 && path.basename(faits[0]).startsWith(nom.replace(/\.(csv|pdf)$/i, ''))) crees.add(faits[0]);
      else if (faits.length) console.log(`  fichiers inattendus, laissés en place : ${faits.join(', ')}`);
      verifier(`Matériel, ${extension} : un fichier écrit`, faits.length === 1, faits.join(', '));
      if (faits.length !== 1) continue;
      const octets = fs.readFileSync(tirer(faits[0]));
      if (extension === 'pdf')
        verifier('Matériel : vrai PDF', octets.subarray(0, 5).toString() === '%PDF-', `${Math.round(octets.length / 1024)} Ko`);
      else {
        const rangs = octets.toString('utf8').split('\r\n').filter(Boolean);
        verifier(
          'Matériel : tableur lisible (accents, 5 colonnes)',
          octets[0] === 0xef && rangs.length > 10 && rangs.every((r) => r.split(';').length >= 5),
          `${rangs.length} lignes`,
        );
      }
    }
  }
} catch (e) {
  verifier('essai sans plantage', false, String(e?.message ?? e).split('\n')[0]);
} finally {
  // Ménage, même après une erreur : fichiers et sauvegardes d'essai, stockage du programme.
  for (const f of crees) if (!existants.has(f)) sh(`rm -f ${cite(f)}`);
  sh(`rm -f ${REPERE}`);
  await nav.close().catch(() => {});
  try {
    const fin = await relierAppareil({ langue: langues[0] });
    const n = await effacerSauvegardesEssai(fin.page, sauvegardesAvant);
    await remettreStockage(fin.page, stockage);
    await fin.nav.close();
    console.log(`\n${crees.size} fichier(s) d’essai et ${n} sauvegarde(s) d’essai effacés de l’appareil, réglages du programme remis.`);
  } catch (e) {
    console.log(`\nMénage incomplet sur l’appareil : ${String(e?.message ?? e).split('\n')[0]}`);
  }
}
verifier('aucune erreur dans la page', erreurs.length === 0, erreurs.join(' | '));
console.log(echecs ? `${echecs} échec(s) sur ${etape}.` : `Tout est bon (${etape} vérifications).`);
process.exit(echecs ? 1 : 0);
