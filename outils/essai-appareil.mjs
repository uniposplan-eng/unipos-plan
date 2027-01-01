// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Essai sur le vrai appareil Android branché (tablette ou Fold), demande du 9/11/2026 : le
// programme installé est piloté par USB (débogage de la page), avec les vraies polices, le vrai
// doigt et la vraie vitesse de l'appareil. Pour chaque réglage d'affichage (couché, debout, texte
// d'Android agrandi, zoom de l'affichage, écran partagé simulé, mode sombre) et chaque langue :
// chaque onglet, catégorie et dossier de la bibliothèque, symboles touchés (propriétés) et appui
// long (menu), chaque bouton, configuration, légende et guides. Même relevé que l'essai des écrans
// (textes coupés, boutons cachés, trop petits pour le doigt…), plus les erreurs de la page, les
// plantages et le temps des gestes.
// Les réglages de l'appareil sont notés avant et remis à la fin (même après un arrêt brutal : ils
// sont gardés dans captures/reglages-<appareil>.json et remis au lancement suivant).
//   node outils/essai-appareil.mjs [--appareil=R52T…] [--langues=fr,nl] [--reglages=normal,debout] [--onglets=Extra] [--vite]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';
import { lireArguments, racine } from './commun.mjs';
import { releverPage } from './releve-page.mjs';
import {
  effacerSauvegardesEssai,
  limiterAttente,
  limiterGestes,
  lireStockage,
  listerSauvegardes,
  programmeEnCours,
  remettreStockage,
  sansGithub,
} from './appareil.mjs';

const { options } = lireArguments(['vite', 'forcer']);
const ADB = 'C:\\Android\\sdk\\platform-tools\\adb.exe';
const PAQUET = 'be.uniposplan.app';
const appareils = execFileSync(ADB, ['devices'], { encoding: 'utf8', timeout: 300000 })
  .split('\n')
  .slice(1)
  .map((l) => l.trim().split(/\s+/))
  .filter(([, e]) => e === 'device')
  .map(([id]) => id);
const serie = options.appareil ? String(options.appareil) : appareils[0];
if (!serie) {
  console.log('Aucun appareil Android branché et autorisé (adb devices).');
  process.exit(1);
}
const adb = (...a) => execFileSync(ADB, ['-s', serie, ...a], { encoding: 'utf8', timeout: 300000 }).trim();
const sh = (cmd) => adb('shell', cmd);
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const modele = sh('getprop ro.product.model');
if (programmeEnCours(serie) && !options.forcer) {
  console.log('UniPos Plan est ouvert sur l’appareil : enregistrez votre travail et fermez-le (ou --forcer).');
  process.exit(1);
}

// Réglages d'origine : notés une fois (fichier), remis à la fin.
fs.mkdirSync(path.join(racine, 'captures'), { recursive: true });
const fichierReglages = path.join(racine, 'captures', `reglages-${serie}.json`);
function lireReglages() {
  const taille = /Override size: (\S+)/.exec(sh('wm size'))?.[1] ?? null;
  const densite = /Override density: (\d+)/.exec(sh('wm density'))?.[1] ?? null;
  return {
    police: sh('settings get system font_scale'),
    rotation: /(free|lock\S*\s*\d*)/.exec(sh('cmd window user-rotation'))?.[1] ?? 'free',
    taille,
    densite,
    nuit: /Night mode: (\w+)/.exec(sh('cmd uimode night'))?.[1] ?? 'no',
  };
}
function remettre(r) {
  sh(`settings put system font_scale ${r.police}`);
  sh(r.rotation.startsWith('lock') ? `cmd window user-rotation lock ${r.rotation.split(/\s+/)[1] ?? 0}` : 'cmd window user-rotation free');
  sh(r.taille ? `wm size ${r.taille}` : 'wm size reset');
  sh(r.densite ? `wm density ${r.densite}` : 'wm density reset');
  sh(`cmd uimode night ${r.nuit}`);
}
if (fs.existsSync(fichierReglages)) {
  console.log('Réglages laissés par un essai interrompu : remis d’abord.');
  remettre(JSON.parse(fs.readFileSync(fichierReglages, 'utf8')));
}
const origine = lireReglages();
fs.writeFileSync(fichierReglages, JSON.stringify(origine));
const physique = /Physical size: (\d+)x(\d+)/.exec(sh('wm size'));
const [PW, PH] = [Number(physique[1]), Number(physique[2])];
const densiteOrigine = Number(origine.densite ?? /Physical density: (\d+)/.exec(sh('wm density'))[1]);
const pollice = Number(origine.police) || 1;
const tablette = Math.max(PW, PH) / Math.min(PW, PH) < 1.7;

// Réglages essayés. « couché » / « debout » : rotation 0 ou 1 selon le sens naturel de l'écran.
const naturelDebout = PH > PW;
const couche = naturelDebout ? 1 : 0;
const debout = naturelDebout ? 0 : 1;
const REGLAGES = {
  normal: { rotation: couche },
  debout: { rotation: debout },
  'texte-grand': { rotation: couche, police: 1.3 },
  'texte-tres-grand': { rotation: debout, police: 1.6 },
  'zoom-affichage': { rotation: couche, densite: Math.round(densiteOrigine * 1.2) },
  'zoom-affichage-debout': { rotation: debout, densite: Math.round(densiteOrigine * 1.2) },
  // Écran partagé (deux applis côte à côte) : la fenêtre n'a que la moitié de la largeur.
  'partage-moitie': { rotation: couche, taille: naturelDebout ? `${PW}x${Math.round(PH / 2)}` : `${Math.round(PW / 2)}x${PH}` },
  'partage-tiers': {
    rotation: couche,
    taille: naturelDebout ? `${PW}x${Math.round(PH * 0.4)}` : `${Math.round(PW * 0.4)}x${PH}`,
  },
  'partage-debout': { rotation: debout, taille: naturelDebout ? `${PW}x${Math.round(PH / 2)}` : `${Math.round(PW / 2)}x${PH}` },
  sombre: { rotation: couche, nuit: 'yes' },
};
const reglages = options.reglages ? String(options.reglages).split(',') : Object.keys(REGLAGES);
const langues = options.langues ? String(options.langues).split(',') : ['fr', 'nl', 'de'];
const dicos = Object.fromEntries(
  ['nl', 'de'].map((l) => [l, JSON.parse(fs.readFileSync(path.join(racine, 'src/langues', `${l}.json`), 'utf8'))]),
);
const { empreinteTexte } = await import('./textes-commun.mjs');
const T = (l, fr) => (l === 'fr' ? fr : (dicos[l][empreinteTexte(fr)] ?? fr));
// Boutons qui quittent le programme ou ouvrent un choix de fichier d'Android : pas touchés.
// « Vidéos » ouvre YouTube devant le programme : chaque geste suivant attendait 2 minutes (27/12/2026).
const EVITER = ['Quitter', 'Vidéos'];

function appliquer(r) {
  sh(`settings put system font_scale ${r.police ?? origine.police}`);
  sh(r.taille ? `wm size ${r.taille}` : origine.taille ? `wm size ${origine.taille}` : 'wm size reset');
  sh(r.densite ? `wm density ${r.densite}` : origine.densite ? `wm density ${origine.densite}` : 'wm density reset');
  sh(`cmd uimode night ${r.nuit ?? origine.nuit}`);
  // En dernier : les autres réglages remettent la rotation libre.
  sh(`cmd window user-rotation lock ${r.rotation ?? couche}`);
}

let nav = null;
let page = null;
let cdp = null;
const erreursPage = new Set();
const plantages = [];
const temps = [];
const bilan = new Map();
let releves = 0;
let clics = 0;
let fenetresAndroid = 0;

/** (Re)lance le programme sur l'appareil et s'y relie. */
async function relier(relancer = true) {
  if (nav) await nav.close().catch(() => {});
  if (relancer) {
    sh(`am force-stop ${PAQUET}`);
    await dormir(600);
    sh(`monkey -p ${PAQUET} -c android.intent.category.LAUNCHER 1 > /dev/null 2>&1`);
  }
  for (let essai = 0; essai < 40; essai++) {
    await dormir(500);
    const pid = sh(`pidof ${PAQUET} || true`).split(/\s+/)[0];
    if (!pid) continue;
    try {
      adb('forward', 'tcp:9334', `localabstract:webview_devtools_remote_${pid}`);
      nav = await chromium.connectOverCDP('http://127.0.0.1:9334', { timeout: 3000 });
      page = limiterAttente(nav.contexts()[0]?.pages()[0]);
      if (!page) continue;
      await sansGithub(page);
      await page.waitForSelector('nav.onglets-principaux', { timeout: 15000 });
      page.on('pageerror', (e) => erreursPage.add(`${en} : ${e.message.split('\n')[0]}`));
      page.on('console', (m) => m.type() === 'error' && erreursPage.add(`${en} (console) : ${m.text().slice(0, 160)}`));
      page.on('dialog', (d) => d.dismiss().catch(() => {}));
      cdp = limiterGestes(await page.context().newCDPSession(page));
      return;
    } catch {
      if (nav) await nav.close().catch(() => {});
      nav = null;
    }
  }
  throw new Error('impossible de se relier au programme sur l’appareil');
}
let en = '';

/** Toucher du doigt (vrai événement tactile) au centre d'un élément ou en un point. */
async function toucher(cible, appui = 0) {
  let x;
  let y;
  if (Array.isArray(cible)) [x, y] = cible;
  else {
    await cible.scrollIntoViewIfNeeded({ timeout: 1500 }).catch(() => {});
    const b = await cible.boundingBox().catch(() => null);
    if (!b) return false;
    x = b.x + b.width / 2;
    y = b.y + b.height / 2;
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
  await dormir(appui || 60);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  return true;
}

/** Une fenêtre d'Android (choix de fichier, partage) ouverte par un bouton : refermée. */
async function revenir() {
  const cache = await page.evaluate(() => document.visibilityState === 'hidden').catch(() => true);
  const devant = sh('dumpsys window | grep -E "mCurrentFocus|mFocusedApp" || true');
  if (cache || !devant.includes(PAQUET)) {
    fenetresAndroid++;
    sh('input keyevent 4');
    await dormir(800);
    if (!sh('dumpsys window | grep -E "mCurrentFocus" || true').includes(PAQUET)) {
      sh('input keyevent 4');
      await dormir(800);
    }
    return true;
  }
  return false;
}

async function relever(lieu) {
  releves++;
  let liste;
  try {
    liste = await page.evaluate(releverPage, true);
    // Appareil plus lent : un panneau ou un menu qui glisse encore à sa place donne de faux
    // défauts. Mesuré une seconde fois un peu plus tard : seuls ceux qui restent comptent.
    if (liste.length) {
      await dormir(900);
      const encore = new Set((await page.evaluate(releverPage, true)).map((x) => x.join('|')));
      liste = liste.filter((x) => encore.has(x.join('|')));
    }
  } catch (e) {
    plantages.push(`${en}, ${lieu} : relevé impossible (${String(e.message).split('\n')[0]})`);
    await relier();
    return;
  }
  for (const [genre, quoi, zone] of liste) {
    const cle = `${genre} | ${quoi}${zone ? ` (${zone})` : ''}`;
    const x = bilan.get(cle) ?? { lieux: new Set(), ou: new Set() };
    x.lieux.add(lieu);
    x.ou.add(en);
    bilan.set(cle, x);
  }
}

async function chrono(nom, geste, fini, valeur = null) {
  const debut = Date.now();
  await geste();
  // Pas arrivé où il fallait : c'est dit, au lieu de relever une autre page (18/12/2026 : la fenêtre du
  // Matériel cachait Imprimer, Extra, la configuration et la légende sans que l'essai le voie).
  await page.waitForFunction(fini, valeur, { timeout: 30000 }).catch(async () => {
    // Ce qui est à l'écran à ce moment-là : sans ça, impossible de savoir si c'est le programme ou l'essai.
    const vu = await page
      .evaluate(() => ({
        onglet: document.querySelector('nav.onglets-principaux [aria-current=page]')?.textContent.trim(),
        fenetre: document.querySelector('.fenetre-fond')?.innerText.replace(/\s+/g, ' ').slice(0, 160),
      }))
      .catch(() => ({}));
    plantages.push(`${en} : « ${nom} » ne s’affiche pas (onglet ${vu.onglet ?? '?'}, fenêtre : ${vu.fenetre ?? 'aucune'})`);
  });
  temps.push([nom, en, Date.now() - debut]);
}

const ongletPrincipal = (l, texte) =>
  page
    .locator('nav.onglets-principaux [role="tab"], nav.onglets-principaux button')
    .filter({ hasText: T(l, texte) })
    .first();
const ONGLETS = ['Document', 'Schéma unifilaire', 'Plan de position', 'Matériel', 'Imprimer', 'RGIE', 'Personnalisation', 'Extra'];
// --onglets=Extra,Imprimer : après un petit changement, seulement les onglets concernés (27/12/2026).
const onglets = options.onglets ? String(options.onglets).split(',') : ONGLETS;

async function fermer() {
  for (let i = 0; i < 3; i++) await page.keyboard.press('Escape').catch(() => {});
  if (await page.evaluate(() => location.hash === '#/legende').catch(() => false)) {
    await page.evaluate(() => (location.hash = '#/'));
    await dormir(400);
  }
}

let dejaEssaye = false;
async function essayer(l) {
  await page.evaluate((l) => {
    localStorage.setItem('unipos-plan.langue', l);
    localStorage.setItem('unipos-plan.rappel-materiel-jamais', 'oui');
  }, l);
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 90000 }).catch(() => relier());
  await page.waitForSelector('nav.onglets-principaux', { timeout: 20000 });
  await dormir(1500);
  if (/isKeyguardShowing=true/.test(sh('dumpsys window | grep isKeyguardShowing || true'))) {
    plantages.push(`${en} : appareil verrouillé pendant l’essai, écran pas essayé (à rejouer)`);
    return;
  }
  // Page rechargée avec un travail pas enregistré (celui du tour d'avant) : le programme propose, à raison, de le
  // reprendre ; sans réponse, sa fenêtre cachait la suite (27/12/2026). Au premier tour, ce serait le travail de
  // l'utilisateur : jamais répondu à sa place.
  const reprise = page.locator('.fenetre-reprise footer .bouton:not(.bouton-principal)');
  if (await reprise.count()) {
    if (!dejaEssaye) throw new Error('Une reprise de travail attend une réponse sur l’appareil : pas touché.');
    await toucher(reprise);
    await dormir(500);
  }
  dejaEssaye = true;
  const info = await page.evaluate(() => ({
    largeur: innerWidth,
    hauteur: innerHeight,
    ppp: devicePixelRatio,
    police: getComputedStyle(document.body).fontSize,
    replie: !!document.querySelector('.depliez') && getComputedStyle(document.querySelector('.depliez')).display !== 'none',
  }));
  console.log(
    `  ${en} : fenêtre ${info.largeur} × ${info.hauteur} points, ${info.ppp} pixels par point, texte ${info.police}${info.replie ? ', message « Dépliez » affiché' : ''}`,
  );
  await relever('ouverture');
  if (info.replie) {
    plantages.push(`${en} : le message « Dépliez votre téléphone » bloque le programme (${info.largeur} × ${info.hauteur})`);
    return;
  }
  // Extra : guides (images), puis l'exemple du guide du schéma.
  await toucher(ongletPrincipal(l, 'Extra'));
  await dormir(500);
  await relever('onglet Extra');
  const guides = page.locator('.gros-bouton[aria-pressed]');
  for (let i = 0; i < (await guides.count()); i++) {
    await toucher(guides.nth(i));
    await dormir(700);
    await relever(`guide ${i + 1}`);
    await page.evaluate(() => {
      const z = document.querySelector('.onglet-extra.guide');
      if (z) z.scrollTop = z.scrollHeight;
    });
    await dormir(500);
    await relever(`guide ${i + 1}, bas`);
  }
  await toucher(guides.first());
  await dormir(500);
  await chrono(
    'ouvrir l’exemple du guide',
    () => toucher(page.locator('.guide-exemples button').first()),
    () => document.querySelectorAll('g.symbole-schema').length > 0,
  );
  await dormir(600);
  for (const o of onglets) {
    await chrono(
      `onglet ${o}`,
      () => toucher(ongletPrincipal(l, o)),
      // Une fonction, jamais un texte : la règle de sécurité du programme refuse le code donné en texte.
      (texte) =>
        !!document.querySelector('nav.onglets-principaux [aria-current=page]')?.textContent.includes(texte) &&
        !document.querySelector('.fenetre-fond'),
      T(l, o),
    );
    await dormir(o === 'Imprimer' || o === 'RGIE' ? 2500 : 600);
    await relever(`onglet ${o}`);
    if (o === 'Schéma unifilaire' || o === 'Plan de position') {
      const rail = o === 'Plan de position' ? '.palette-plan .palette-rail button' : '.palette:not(.palette-plan) .palette-rail button';
      const n = await page.locator(rail).count();
      for (let i = 0; i < n; i++) {
        const b = page.locator(rail).nth(i);
        if (!(await b.isVisible().catch(() => false))) continue;
        if ((await b.getAttribute('aria-pressed')) !== 'true') await toucher(b);
        await dormir(250);
        await relever(`${o}, catégorie ${i + 1}`);
        const dossiers = await page
          .locator('.palette-dossier')
          .evaluateAll((t) => t.filter((b) => b.offsetParent).map((b) => b.getAttribute('aria-label')));
        for (const d of dossiers) {
          await toucher(page.locator(`.palette-dossier[aria-label="${d}"]`).first());
          await dormir(250);
          await relever(`${o}, catégorie ${i + 1}, ${d}`);
        }
        const fleche = page.locator('.palette-fleche').first();
        if (await fleche.isVisible().catch(() => false)) {
          await toucher(fleche);
          await dormir(250);
          await relever(`${o}, catégorie ${i + 1}, variantes`);
          await fermer();
        }
      }
      await fermer();
    }
    if (o === 'Schéma unifilaire') {
      // Symboles touchés du doigt (propriétés), puis appui long (menu) : un sur trois, 30 au plus.
      const ids = await page.evaluate(() => [
        ...new Set([...document.querySelectorAll('g.symbole-schema[data-noeud]')].map((g) => g.getAttribute('data-noeud'))),
      ]);
      const choisis = ids.filter((_, i) => i % 3 === 0).slice(0, 30);
      for (const id of choisis) {
        const s = page.locator(`g.symbole-schema[data-noeud="${id}"]`).first();
        if (!(await toucher(s))) continue;
        await dormir(350);
        await relever('symbole touché (propriétés)');
        await toucher(s, 750);
        await dormir(400);
        await relever('appui long sur un symbole (menu)');
        await fermer();
      }
      await toucher([5, 5]).catch(() => {});
      await fermer();
    }
    if (options.vite) continue;
    // Chaque bouton de l'onglet, touché tour à tour : ce qu'il ouvre est relevé, puis refermé.
    const eviter = new Set(EVITER.map((x) => T(l, x)));
    const noms = await page.evaluate(() =>
      [...document.querySelectorAll('.editeur button')]
        .filter((b) => b.offsetParent && !b.closest('.palette-rail, .palette-panneau, .canevas, nav.onglets-principaux'))
        .map((b) => (b.getAttribute('aria-label') || b.textContent || '').trim())
        .filter((x, i, t) => x && t.indexOf(x) === i),
    );
    for (const n of noms) {
      if (eviter.has(n)) continue;
      const b = page
        .locator('.editeur button')
        .filter({ has: page.locator(`xpath=self::*[@aria-label=${JSON.stringify(n)} or normalize-space(.)=${JSON.stringify(n)}]`) })
        .first();
      if (!(await b.isVisible().catch(() => false))) continue;
      clics++;
      // Avancement toutes les 20 touches (règle du 19/11/2026) : sans lui, un tour de plus d'une heure sur
      // la tablette ne disait rien et semblait bloqué (le lanceur d'essais l'annule après 10 min de silence).
      if (clics % 20 === 0) console.log(`    ${en} : ${clics} boutons touchés (${o})`);
      await toucher(b);
      await dormir(450);
      if (await revenir()) {
        await relever(`${o} › ${n} (après la fenêtre d’Android)`);
        continue;
      }
      await relever(`${o} › ${n}`);
      await fermer();
      if (!(await page.evaluate(() => !!document.querySelector('nav.onglets-principaux')).catch(() => false))) await relier();
      await toucher(ongletPrincipal(l, o));
      await dormir(250);
    }
  }
  // Configuration et légende.
  await toucher(ongletPrincipal(l, 'Extra'));
  await dormir(400);
  await toucher(
    page
      .locator('.gros-bouton')
      .filter({ hasText: T(l, 'Configuration') })
      .first(),
  );
  await dormir(600);
  if (!(await page.locator('.config-onglets button').count())) plantages.push(`${en} : fenêtre Configuration absente`);
  for (const p of await page.locator('.config-onglets button').all()) {
    await toucher(p);
    await dormir(300);
    await relever(`configuration › ${(await p.textContent())?.trim()}`);
  }
  await fermer();
  await chrono(
    'légende',
    () =>
      toucher(
        page
          .locator('.gros-bouton')
          .filter({ hasText: T(l, 'Légende') })
          .first(),
      ),
    () => location.hash === '#/legende',
  );
  await dormir(1200);
  await relever('légende');
  await page.evaluate(() => (location.hash = '#/'));
}

// Arrêt demandé (Ctrl+C, délai dépassé) : réglages de l'appareil remis quand même.
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => {
    remettre(origine);
    fs.rmSync(fichierReglages, { force: true });
    console.log('Arrêt : réglages de l’appareil remis comme avant.');
    process.exit(1);
  });
const debutTout = Date.now();
let sauvegardesAvant = null;
let stockage = null;
try {
  await relier();
  sauvegardesAvant = await listerSauvegardes(page);
  // Langue, réglages d'impression, favoris… : remis tels quels à la fin.
  stockage = await lireStockage(page);
  console.log(
    `Appareil : ${modele} (${serie}), ${tablette ? 'tablette' : 'téléphone'}, écran ${PW} × ${PH}, densité ${densiteOrigine}, texte ${pollice}.`,
  );
  for (const nom of reglages) {
    appliquer(REGLAGES[nom]);
    await dormir(1500);
    await relier();
    // Le lancement du programme libère parfois la rotation : bloquée de nouveau.
    sh(`cmd window user-rotation lock ${REGLAGES[nom].rotation ?? couche}`);
    await dormir(1500);
    console.log(`${nom} : écran ${/cur=(\d+x\d+)/.exec(sh('dumpsys window displays'))?.[1]}, ${sh('cmd window user-rotation')}`);
    for (const l of langues) {
      en = `${nom} ${l}`;
      const debut = Date.now();
      try {
        await essayer(l);
      } catch (e) {
        plantages.push(`${en} : ${String(e.message).split('\n')[0]}`);
        console.log(`  incident : ${plantages.at(-1)}`);
        const log = sh(`logcat -d -t 40 *:E | grep -i -E "uniposplan|chromium|FATAL" || true`);
        if (log) plantages.push(`  journal d’Android : ${log.split('\n').slice(-3).join(' / ').slice(0, 300)}`);
        await relier();
      }
      console.log(`${en} : fini en ${Math.round((Date.now() - debut) / 1000)} s, ${clics} boutons touchés en tout`);
    }
  }
} finally {
  // Sauvegardes automatiques faites pendant l'essai (exemples modifiés) : effacées.
  if (sauvegardesAvant)
    try {
      await relier();
      console.log(`${await effacerSauvegardesEssai(page, sauvegardesAvant)} sauvegarde(s) d’essai effacée(s) sur l’appareil.`);
      if (stockage) await remettreStockage(page, stockage);
    } catch {}
  remettre(origine);
  fs.rmSync(fichierReglages, { force: true });
  if (nav) await nav.close().catch(() => {});
  try {
    adb('forward', '--remove', 'tcp:9334');
  } catch {}
  console.log('Réglages de l’appareil remis comme avant.');
}

const genres = new Map();
for (const [cle, x] of bilan) {
  const g = cle.split(' | ')[0];
  genres.set(g, [...(genres.get(g) ?? []), [cle.slice(g.length + 3), x]]);
}
console.log(
  `\n${Math.round((Date.now() - debutTout) / 60000)} min, ${releves} relevés, ${clics} boutons touchés, ${fenetresAndroid} fenêtres d’Android refermées, ${erreursPage.size} erreurs de page, ${plantages.length} incidents.`,
);
for (const e of erreursPage) console.log(`  erreur : ${e}`);
for (const p of plantages) console.log(`  incident : ${p}`);
const lents = new Map();
for (const [nom, ou, ms] of temps) lents.set(nom, [...(lents.get(nom) ?? []), [ms, ou]]);
console.log('\n== Temps des gestes (le plus lent)');
for (const [nom, l] of lents) {
  l.sort((a, b) => b[0] - a[0]);
  console.log(`  ${nom} : ${l[0][0]} ms (${l[0][1]}), moyenne ${Math.round(l.reduce((s, x) => s + x[0], 0) / l.length)} ms`);
}
for (const [g, liste] of genres) {
  console.log(`\n== ${g} : ${liste.length}`);
  for (const [quoi, x] of liste.slice(0, options.tout ? 1e9 : 60))
    console.log(
      `  ${quoi}  [${[...x.ou].slice(0, 6).join(' ; ')}${x.ou.size > 6 ? ` … ${x.ou.size}` : ''}] ex. ${[...x.lieux].slice(0, 2).join(' ; ')}`,
    );
}
// Incident ou erreur de page : code 1, pour que le lanceur d'essais le compte comme un échec.
process.exit(plantages.length || erreursPage.size ? 1 : 0);
