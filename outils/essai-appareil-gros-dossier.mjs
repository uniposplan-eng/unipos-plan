// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Très gros dossier sur le vrai appareil Android (essai du 13/11/2026, jamais fait avant) : le
// premier exemple (maison Dupont) dont les circuits sont recopiés plusieurs fois, soit environ
// mille symboles, comme un immeuble. Il est mis dans Téléchargements, ouvert avec la vraie fenêtre
// d'Android (« Ouvrir »), puis on mesure le temps des gestes au doigt : ouvrir, afficher le schéma,
// poser un câble, Annuler, plan, zoom, Imprimer ; mémoire utilisée. Un geste de plus de 2 s est
// compté comme trop lent.
// Le dossier ouvert doit être enregistré (sinon l'essai s'arrête, sauf --forcer) ; à la fin, le
// fichier d'essai et les sauvegardes d'essai sont effacés et le programme relancé à neuf.
//   node outils/essai-appareil-gros-dossier.mjs [--copies=7] [--forcer]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { lireArguments, racine } from './commun.mjs';
import {
  ADB,
  PAQUET,
  effacerSauvegardesEssai,
  lireStockage,
  listerSauvegardes,
  relierAppareil,
  remettreStockage,
  serieAppareil,
} from './appareil.mjs';

const { options } = lireArguments(['forcer']);
const COPIES = Number(options.copies ?? 7);
const LENT = 2000;
const serie = serieAppareil();
if (!serie) {
  console.log('Aucun appareil branché et autorisé (adb devices).');
  process.exit(1);
}
const adb = (...a) => execFileSync(ADB, ['-s', serie, ...a], { encoding: 'utf8', timeout: 300000 });
const sh = (c) => adb('shell', c);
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

// 1. Le gros dossier : les branches du point qui porte le plus de symboles (au moins 3 départs),
//    recopiées COPIES fois.
const doc = JSON.parse(fs.readFileSync(path.join(racine, 'src', 'guides', 'exemples', 'maison-dupont.unipos'), 'utf8'));
let n = 0;
const copier = (x) => ({ ...structuredClone(x), id: `essai-gros-${++n}`, enfants: (x.enfants ?? []).map(copier) });
let porteur = doc.schema;
const taille = (x) => 1 + (x.enfants ?? []).reduce((t, e) => t + taille(e), 0);
const poids = (x) => ((x.enfants?.length ?? 0) >= 3 ? taille(x) - 1 : 0);
const tour = (x) => {
  if (poids(x) > poids(porteur)) porteur = x;
  (x.enfants ?? []).forEach(tour);
};
tour(doc.schema);
const departs = [...porteur.enfants];
for (let c = 0; c < COPIES; c++) porteur.enfants.push(...departs.map(copier));
let total = 0;
const compter = (x) => (total++, (x.enfants ?? []).forEach(compter));
compter(doc.schema);
doc.infos.client.nom = 'Essai gros dossier';
const NOM = 'essai-gros-dossier.unipos';
const local = path.join(os.tmpdir(), NOM);
fs.writeFileSync(local, JSON.stringify(doc));
const DISTANT = `/sdcard/Download/${NOM}`;
adb('push', local, DISTANT);
sh(`am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d file://${DISTANT} > /dev/null 2>&1 || true`);
console.log(
  `Gros dossier : ${total} éléments dans le schéma (${departs.length} départs recopiés ${COPIES} fois), ${Math.round(fs.statSync(local).size / 1024)} Ko`,
);

const ouvert = sh(`pidof ${PAQUET} || true`).trim() !== '';
let { nav, page } = await relierAppareil({ serie, langue: null, relancer: !ouvert });
const titreDepart = await page.title();
if (titreDepart.includes('•') && !options.forcer) {
  console.log(`Le dossier ouvert (« ${titreDepart} ») a du travail non enregistré : essai arrêté pour ne rien perdre.`);
  sh(`rm -f ${DISTANT}`);
  await nav.close();
  process.exit(1);
}
const stockage = await lireStockage(page);
const sauvegardes = await listerSauvegardes(page);
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
page.on('dialog', (d) => d.accept().catch(() => {}));
const cdp = await page.context().newCDPSession(page);
async function toucher(cible) {
  const el = typeof cible === 'string' ? page.locator(cible).first() : cible;
  await el.scrollIntoViewIfNeeded({ timeout: 3000 }).catch(() => {});
  const b = await el.boundingBox().catch(() => null);
  if (!b) return false;
  const p = { x: b.x + b.width / 2, y: b.y + b.height / 2, id: 1 };
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [p] });
  await dormir(60);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  return true;
}
const bouton = (nom) => page.getByRole('button', { name: nom, exact: true }).first();
const onglet = (i) => page.locator('nav.onglets-principaux button:not([title$="+ 9"])').nth(i);
const nbSymboles = () => page.locator('g.symbole-schema').count();
/** Temps entre le toucher et l'état attendu, page de nouveau libre (deux images affichées). */
async function chrono(nom, geste, attendre) {
  const t0 = Date.now();
  await geste();
  await attendre().catch(() => {});
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const ms = Date.now() - t0;
  controle(ms <= LENT, `${nom} : ${ms} ms`);
  return ms;
}
const devant = () => sh('dumpsys window | grep mCurrentFocus || true');
function ecranAndroid() {
  let xml = '';
  for (let i = 0; i < 4 && !xml.includes('<node'); i++)
    xml = sh('uiautomator dump /sdcard/unipos-ecran.xml > /dev/null 2>&1; cat /sdcard/unipos-ecran.xml 2>/dev/null || true');
  sh('rm -f /sdcard/unipos-ecran.xml');
  return [...xml.matchAll(/<node [^>]*>/g)].map(([x]) => {
    const a = (k) => new RegExp(` ${k}="([^"]*)"`).exec(x)?.[1] ?? '';
    const b = /\[(\d+),(\d+)\]\[(\d+),(\d+)\]/.exec(a('bounds'));
    return { texte: a('text'), x: b ? (Number(b[1]) + Number(b[3])) / 2 : 0, y: b ? (Number(b[2]) + Number(b[4])) / 2 : 0 };
  });
}

try {
  // 2. Ouvrir avec la fenêtre d'Android.
  console.log('\nOuvrir');
  await toucher(onglet(0));
  await dormir(600);
  await toucher(page.locator('.gros-bouton:visible').nth(1));
  let fenetre = null;
  for (let i = 0; i < 30 && !fenetre; i++) {
    await dormir(500);
    if (!devant().includes(PAQUET)) {
      await dormir(1200);
      fenetre = ecranAndroid();
    }
  }
  let fichier = fenetre?.find((x) => x.texte === NOM);
  if (fenetre && !fichier) {
    const tel = fenetre.find((x) => /^(Téléchargements|Downloads|Download)$/i.test(x.texte));
    if (tel) {
      sh(`input tap ${Math.round(tel.x)} ${Math.round(tel.y)}`);
      await dormir(1500);
      fichier = ecranAndroid().find((x) => x.texte === NOM);
    }
  }
  controle(!!fichier, 'le gros dossier est dans la fenêtre « Ouvrir » d’Android');
  if (!fichier) throw new Error('fichier introuvable dans la fenêtre d’Android');
  const t0 = Date.now();
  sh(`input tap ${Math.round(fichier.x)} ${Math.round(fichier.y)}`);
  await page.waitForFunction((n) => document.title.includes(n), 'essai-gros-dossier', { timeout: 60000 });
  const ouverture = Date.now() - t0;
  controle(ouverture <= 4000, `ouverture du gros dossier (fenêtre d’Android comprise) : ${ouverture} ms`);

  // 3. Gestes mesurés.
  console.log('\nGestes au doigt');
  await chrono(
    'afficher le schéma',
    () => toucher(onglet(1)),
    () => page.waitForFunction(() => document.querySelectorAll('g.symbole-schema').length > 700, null, { timeout: 30000 }),
  );
  const symboles = await nbSymboles();
  controle(symboles >= 900, `${symboles} symboles affichés`);
  const rail = page.locator('.palette-rail button[aria-pressed]:not(.palette-rail-recueil)');
  const cats = await rail.evaluateAll((l) => l.map((b) => b.getAttribute('aria-label')));
  await toucher(rail.nth(cats.findIndex((c) => /^Prises/.test(c))));
  await dormir(400);
  await toucher(page.locator('.palette-symboles .palette-dessin:not([aria-label^="Dossier"])').first());
  await dormir(400);
  // Un point orange visible à l'écran (pas caché par la bibliothèque).
  const point = await page.locator('circle.emplacement').evaluateAll((l) => {
    const i = l.findIndex((c) => {
      const r = c.getBoundingClientRect();
      return r.width > 0 && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === c;
    });
    return i;
  });
  await chrono(
    'poser une prise sur un point orange (schéma recalculé)',
    () => toucher(page.locator('circle.emplacement').nth(Math.max(0, point))),
    () => page.waitForFunction((n) => document.querySelectorAll('g.symbole-schema').length > n, symboles, { timeout: 30000 }),
  );
  await page.keyboard.press('Escape');
  await chrono(
    'Annuler',
    () => toucher(page.locator('button.icone').filter({ hasText: 'Annuler' }).first()),
    () => page.waitForFunction((n) => document.querySelectorAll('g.symbole-schema').length === n, symboles, { timeout: 30000 }),
  );
  await chrono(
    'toucher un symbole (choisi, propriétés)',
    () => toucher(page.locator('g.symbole-schema').nth(Math.floor(symboles / 2))),
    () => page.waitForSelector('g.symbole-schema.selectionne', { timeout: 30000 }),
  );
  await page.keyboard.press('Escape');
  await chrono(
    'ouvrir le plan',
    () => toucher(onglet(2)),
    () => page.waitForSelector('[data-testid="canevas-plan"]', { timeout: 30000 }),
  );
  await chrono(
    'zoom avant du plan',
    () => toucher(bouton('Zoom avant')),
    () => dormir(50),
  );
  await chrono(
    'tout voir',
    () => toucher(bouton('Tout voir')),
    () => dormir(50),
  );
  await chrono(
    'ouvrir Imprimer',
    () => toucher(onglet(4)),
    () => page.waitForSelector('.gros-bouton:visible', { timeout: 30000 }),
  );
  await chrono(
    'revenir au schéma depuis Imprimer',
    () => toucher(onglet(1)),
    () => page.waitForFunction(() => document.querySelectorAll('g.symbole-schema').length > 700, null, { timeout: 30000 }),
  );
  await toucher(onglet(2));
  await dormir(1500);
  await chrono(
    'revenir au schéma depuis le plan',
    () => toucher(onglet(1)),
    () => page.waitForFunction(() => document.querySelectorAll('g.symbole-schema').length > 700, null, { timeout: 30000 }),
  );
  await toucher(onglet(0));
  await dormir(1500);
  await chrono(
    'revenir au schéma depuis Document',
    () => toucher(onglet(1)),
    () => page.waitForFunction(() => document.querySelectorAll('g.symbole-schema').length > 700, null, { timeout: 30000 }),
  );
  await toucher(onglet(4));
  await dormir(1500);
  await chrono(
    'revenir encore au schéma depuis Imprimer',
    () => toucher(onglet(1)),
    () => page.waitForFunction(() => document.querySelectorAll('g.symbole-schema').length > 700, null, { timeout: 30000 }),
  );
  const memoire = await page.evaluate(() => (performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null));
  controle(memoire === null || memoire < 400, `mémoire de la page : ${memoire ?? '?'} Mo`);
} catch (e) {
  controle(false, `arrêt de l’essai : ${e.message.split('\n')[0]}`);
}

controle(erreurs.length === 0, `aucune erreur dans la page${erreurs.length ? ` : ${[...new Set(erreurs)].join(' | ')}` : ''}`);
// Remise en état : fichier d'essai, sauvegardes d'essai, stockage ; programme relancé à neuf.
sh(`rm -f ${DISTANT}`);
fs.rmSync(local, { force: true });
const effacees = await effacerSauvegardesEssai(page, sauvegardes).catch(() => 0);
await remettreStockage(page, stockage).catch(() => {});
await nav.close().catch(() => {});
({ nav, page } = await relierAppareil({ serie, langue: null, relancer: true }));
console.log(
  `\nRemis comme avant : fichier d’essai effacé, ${effacees} sauvegarde(s) d’essai effacée(s), stockage ; ouvert : « ${await page.title()} » (au départ : « ${titreDepart} »).`,
);
console.log(echecs ? `${echecs} échec(s) sur ${etape} vérifications.` : `Tout est bon (${etape} vérifications).`);
await nav.close();
process.exit(echecs ? 1 : 0);
