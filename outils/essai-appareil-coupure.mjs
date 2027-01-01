// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Coupure brutale sur le vrai appareil Android (essai du 13/11/2026) : que reste-t-il du travail
// quand le programme est arrêté d'un coup (batterie, Android qui le ferme pour libérer de la
// mémoire quand il est en arrière-plan) ?
// 1. un nouveau dossier (jamais enregistré) reçoit un câble posé au doigt ; on attend la sauvegarde automatique ;
// 2. un deuxième câble est posé, puis le programme passe en arrière-plan (touche Accueil) et
//    Android l'arrête (force-stop), comme il le fait pour libérer de la mémoire ;
// 3. le programme est relancé : il doit proposer de reprendre le travail (fenêtre dans la page) ;
//    « Reprendre » rend tout, même le second câble ; au démarrage suivant, plus de question.
// Sauvegardes toutes les minutes pendant l'essai ; stockage et sauvegardes d'essai remis comme
// avant. Refuse de démarrer si le dossier ouvert a du travail non enregistré (sauf --forcer).
//   node outils/essai-appareil-coupure.mjs [--forcer]
import { execFileSync } from 'node:child_process';
import { lireArguments } from './commun.mjs';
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
const constat = (texte) => console.log(`  NOTE      ${texte}`);

// Programme fermé : on le lance (aucun travail en cours à perdre).
const ouvert = sh(`pidof ${PAQUET} || true`).trim() !== '';
let { nav, page } = await relierAppareil({ serie, langue: null, relancer: !ouvert });
const titreDepart = await page.title();
if (titreDepart.includes('•') && !options.forcer) {
  console.log(`Le dossier ouvert (« ${titreDepart} ») a du travail non enregistré : essai arrêté pour ne rien perdre.`);
  await nav.close();
  process.exit(1);
}
const stockage = await lireStockage(page);
const sauvegardesAvant = await listerSauvegardes(page);
const erreurs = [];
let cdp;
async function brancher() {
  page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
  page.on('dialog', (d) => d.accept().catch(() => {}));
  cdp = await page.context().newCDPSession(page);
}
await brancher();

async function toucher(cible) {
  const el = typeof cible === 'string' ? page.locator(cible).first() : cible;
  await el.scrollIntoViewIfNeeded({ timeout: 2000 }).catch(() => {});
  const b = await el.boundingBox().catch(() => null);
  if (!b) return false;
  const p = { x: b.x + b.width / 2, y: b.y + b.height / 2, id: 1 };
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [p] });
  await dormir(60);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await dormir(300);
  return true;
}
const bouton = (nom) => page.getByRole('button', { name: nom, exact: true }).first();
const onglet = (i) => page.locator('nav.onglets-principaux button:not([title$="+ 9"])').nth(i);
const nbSymboles = async () => {
  await toucher(onglet(1));
  await dormir(500);
  return page.locator('g.symbole-schema').count();
};
async function poserCable() {
  const rail = page.locator('.palette-rail button[aria-pressed]:not(.palette-rail-recueil)');
  const cats = await rail.evaluateAll((l) => l.map((b) => b.getAttribute('aria-label')));
  await toucher(rail.nth(cats.findIndex((c) => /Câbles/.test(c))));
  await toucher(bouton('Tous les câbles'));
  for (const n of ['Encastré sous tube', 'XVB', '3 conducteurs'])
    await toucher(page.getByRole('button', { name: new RegExp(`^Suite : ${n}`) }).first());
  await toucher(page.locator('.palette-variantes').last().locator('.palette-dessin').first());
  await toucher('circle.emplacement');
  await dormir(400);
  await page.keyboard.press('Escape');
}

// Sauvegarde automatique toutes les minutes pendant l'essai.
await page.evaluate(() => {
  const r = JSON.parse(localStorage.getItem('unipos-plan.reglages') ?? '{}');
  localStorage.setItem('unipos-plan.reglages', JSON.stringify({ ...r, sauvegardes: { actif: true, minutes: 1 } }));
});
await page.reload();
await page.waitForSelector('nav.onglets-principaux', { timeout: 20000 });
cdp = await page.context().newCDPSession(page);

let nomExemple = '';
try {
  // 1. Nouveau dossier (jamais enregistré), premier câble, sauvegarde automatique.
  console.log('\n1. Travail et sauvegarde automatique');
  await toucher(onglet(0));
  await dormir(500);
  await toucher(
    page
      .locator('.gros-bouton:visible')
      .filter({ hasText: /^Nouveau/ })
      .first(),
  );
  await dormir(800);
  nomExemple = (await page.title()).split(' – ')[0].replace(' •', '').trim();
  const depart = await nbSymboles();
  await poserCable();
  const n1 = await nbSymboles();
  controle(n1 === depart + 1, `« ${nomExemple} » (nouveau dossier), un câble posé au doigt (${depart} → ${n1} symboles)`);
  const t0 = Date.now();
  let sauvee = null;
  while (Date.now() - t0 < 110000 && !sauvee) {
    await dormir(5000);
    sauvee = (await listerSauvegardes(page)).find((s) => !sauvegardesAvant.some((a) => a.fichier === s.fichier));
  }
  controle(
    !!sauvee,
    `sauvegarde automatique écrite ${sauvee ? `après ${Math.round((Date.now() - t0) / 1000)} s (« ${sauvee.dossier} »)` : 'jamais (110 s)'}`,
  );

  // 2. Deuxième câble, arrière-plan, arrêt par Android.
  console.log('\n2. Arrêt brutal en arrière-plan');
  await poserCable();
  const n2 = await nbSymboles();
  controle(n2 === n1 + 1, `deuxième câble posé (${n2} symboles), pas encore sauvegardé`);
  sh('input keyevent KEYCODE_HOME');
  await dormir(3000);
  const sauveesAuDepart = (await listerSauvegardes(page).catch(() => [])).length;
  sh(`am force-stop ${PAQUET}`);
  await nav.close().catch(() => {});
  await dormir(1500);
  constat(`programme mis en arrière-plan puis arrêté par Android (${sauveesAuDepart} sauvegardes au moment de l’arrêt)`);

  // 3. Relance : le programme propose de reprendre le travail (fenêtre dans la page).
  console.log('\n3. Relance');
  ({ nav, page } = await relierAppareil({ serie, langue: null, relancer: true }));
  await brancher();
  const fenetre = page.locator('.fenetre-reprise');
  await fenetre.waitFor({ timeout: 10000 }).catch(() => {});
  const question =
    (await fenetre
      .locator('.reprise-texte')
      .textContent()
      .catch(() => null)) ?? null;
  controle(!!question, `au redémarrage, la question : « ${question ?? 'aucune'} »`);
  await toucher(fenetre.getByRole('button', { name: 'Reprendre', exact: true }));
  await dormir(1500);
  const nRepris = await nbSymboles();
  controle(
    !!question && nRepris === n2 && (await fenetre.count()) === 0,
    `« Reprendre » rend tout le travail, même le câble posé juste avant l’arrêt : ${nRepris} symboles sur ${n2} (« ${await page.title()} »)`,
  );
  // Repris mais jamais enregistré, puis arrêté encore : proposé de nouveau, rien n'est perdu (depuis la 1.0.111).
  // Après « Non », plus de question (laisser le temps à Android d'écrire la note sur le disque).
  const relancer = async () => {
    await dormir(6000);
    await nav.close().catch(() => {});
    ({ nav, page } = await relierAppareil({ serie, langue: null, relancer: true }));
    await brancher();
    await dormir(2500);
    return (await page.locator('.fenetre-reprise').count()) > 0;
  };
  const encore = await relancer();
  controle(encore, 'arrêté encore sans avoir enregistré : le travail est proposé de nouveau');
  if (encore) await toucher(page.locator('.fenetre-reprise').getByRole('button', { name: 'Non', exact: true }));
  controle(!(await relancer()), 'après « Non », plus de question au démarrage suivant');
  ({ nav, page } = await relierAppareil({ serie, langue: null, relancer: false }));
  await brancher();
} catch (e) {
  controle(false, `arrêt de l’essai : ${e.message.split('\n')[0]}`);
}

controle(erreurs.length === 0, `aucune erreur dans la page${erreurs.length ? ` : ${[...new Set(erreurs)].join(' | ')}` : ''}`);
// Remise en état : sauvegardes d'essai effacées, stockage remis, programme relancé à neuf.
const effacees = await effacerSauvegardesEssai(page, sauvegardesAvant).catch(() => 0);
await remettreStockage(page, stockage).catch(() => {});
await nav.close().catch(() => {});
({ nav, page } = await relierAppareil({ serie, langue: null, relancer: true }));
console.log(
  `\nRemis comme avant : stockage, ${effacees} sauvegarde(s) d’essai effacée(s) ; ouvert : « ${await page.title()} » (au départ : « ${titreDepart} »).`,
);
console.log(echecs ? `${echecs} échec(s) sur ${etape} vérifications.` : `Tout est bon (${etape} vérifications).`);
await nav.close();
process.exit(echecs ? 1 : 0);
