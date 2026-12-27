// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Réglages d'Android changés pendant qu'un dossier est ouvert (25/12/2026, jamais fait) : taille des
// caractères, taille de l'affichage, thème sombre, écran tourné. Android peut refermer puis rouvrir
// l'écran du programme : le travail en cours doit rester là. Dans l'exemple d'un guide, refermé à la
// fin ; les réglages de l'appareil sont remis exactement comme avant, même après un échec.
//   node outils/essai-appareil-reglages-android.mjs
import { execFileSync } from 'node:child_process';
import { ADB, effacerSauvegardesEssai, listerSauvegardes, relierAppareil, serieAppareil } from './appareil.mjs';

const serie = serieAppareil();
if (!serie) throw new Error('Aucun appareil branché et autorisé (adb devices).');
const sh = (c) => execFileSync(ADB, ['-s', serie, 'shell', c], { encoding: 'utf8', timeout: 60000 }).trim();
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
let echecs = 0;
const controle = (ok, texte) => {
  if (!ok) echecs++;
  console.log(`  ${ok ? 'OK    ' : 'ÉCHEC '} ${texte}`);
};

const avant = {
  police: sh('settings get system font_scale'),
  densite: /Override density: (\d+)/.exec(sh('wm density'))?.[1] ?? null,
  physique: /Physical density: (\d+)/.exec(sh('wm density'))[1],
  nuit: /Night mode: (\w+)/.exec(sh('cmd uimode night'))?.[1] ?? 'no',
  auto: sh('settings get system accelerometer_rotation'),
  sens: sh('settings get system user_rotation'),
};
console.log(`Réglages de départ : ${JSON.stringify(avant)}`);
// Sens réel de l'écran maintenant (0 à 3) : le réglage peut dire autre chose tant que l'écran tourne seul.
const sens = { ROTATION_0: 0, ROTATION_90: 1, ROTATION_180: 2, ROTATION_270: 3 }[
  /mCurrentRotation=(ROTATION_\d+)/.exec(sh('dumpsys window displays | grep mCurrentRotation'))?.[1] ?? 'ROTATION_0'
];
const remettre = () => {
  sh(avant.police === 'null' ? 'settings delete system font_scale' : `settings put system font_scale ${avant.police}`);
  sh(avant.densite ? `wm density ${avant.densite}` : 'wm density reset');
  sh(`cmd uimode night ${avant.nuit}`);
  sh(`settings put system user_rotation ${avant.sens}`);
  sh(`settings put system accelerometer_rotation ${avant.auto}`);
};

let { nav, page } = await relierAppareil({ serie, langue: null, relancer: false });
const relier = async () => {
  await nav.close().catch(() => {});
  ({ nav, page } = await relierAppareil({ serie, langue: null, relancer: false }));
};
const sauvegardes = await listerSauvegardes(page);
const pid = () => sh('pidof be.uniposplan.app || true');
const depart = pid();
const clic = (nom) =>
  page.evaluate(
    (n) => [...document.querySelectorAll('button')].find((b) => n === b.textContent.trim() || b.title.startsWith(n))?.click(),
    nom,
  );
try {
  await clic('Extra');
  await dormir(500);
  if (await page.locator('.onglet-extra.guide').count()) await clic('Retour à l’aide');
  await dormir(400);
  await clic('Guide : ');
  await dormir(500);
  await clic('Ouvrir cet exemple');
  await dormir(1500);
  const etat = () =>
    page.evaluate(() => ({
      marque: window.__marque ?? null,
      exemple: [...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Fermer l’exemple'),
      reprise: !!document.querySelector('.fenetre-reprise'),
      symboles: document.querySelectorAll('g.symbole-schema').length,
      deborde: document.documentElement.scrollWidth > innerWidth + 1,
      ecran: `${innerWidth} × ${innerHeight}`,
    }));
  const ref = await etat();
  controle(ref.exemple && ref.symboles > 0, `exemple ouvert, ${ref.symboles} symboles, ${ref.ecran}`);
  await page.evaluate(() => (window.__marque = 'ici'));
  const autre = Number(avant.densite ?? avant.physique) + 40;
  const gestes = [
    ['caractères plus grands', 'settings put system font_scale 1.3'],
    ['affichage plus grand', `wm density ${autre}`],
    ['thème sombre ou clair changé', `cmd uimode night ${avant.nuit === 'yes' ? 'no' : 'yes'}`],
    ['écran tourné', `settings put system accelerometer_rotation 0; settings put system user_rotation ${(sens + 1) % 4}`],
  ];
  for (const [nom, commande] of gestes) {
    sh(commande);
    await dormir(4000);
    // Nouvelle liaison à chaque fois : l'ancienne page peut encore répondre alors qu'Android en montre une autre.
    await relier();
    const e = await etat();
    controle(
      e.marque === 'ici' && e.exemple && e.symboles === ref.symboles && !e.deborde && pid() === depart,
      `${nom} : ${e.ecran}, ${e.marque === 'ici' ? 'page gardée' : 'PAGE RECHARGÉE'}, exemple ${e.exemple ? 'ouvert' : 'PERDU'}, ${e.symboles} symboles${e.deborde ? ', DÉBORDE' : ''}${e.reprise ? ', reprise proposée' : ''}`,
    );
    await page.evaluate(() => (window.__marque = 'ici'));
  }
} finally {
  remettre();
  await dormir(3000);
  await relier();
  await clic('Fermer l’exemple').catch(() => {});
  await dormir(800);
  await effacerSauvegardesEssai(page, sauvegardes).catch(() => {});
  await nav.close().catch(() => {});
  console.log(`Réglages remis : police ${sh('settings get system font_scale')}, ${sh('wm density').replace(/\s+/g, ' ')}`);
}
console.log(echecs ? `${echecs} échec(s).` : 'Tout est bon.');
process.exit(echecs ? 1 : 0);
