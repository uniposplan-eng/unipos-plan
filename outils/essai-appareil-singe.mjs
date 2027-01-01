// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Singe d'Android sur l'appareil branché (essai du 9/11/2026) : l'outil « monkey » d'Android fait
// des milliers de touchers, glissés et appuis au hasard dans UniPos Plan seulement (pas de touches
// du système, pas d'autre appli). On cherche : plantage du programme, programme figé (ANR), erreur
// dans la page, page blanche à la fin. Le stockage du programme (langue, réglages) et les
// sauvegardes sont remis comme avant ; la rotation et le texte d'Android aussi.
//   node outils/essai-appareil-singe.mjs [gestes=3000] [graine=1] [--langue=nl]
import { lireArguments, graineDuJour } from './commun.mjs';
import {
  effacerSauvegardesEssai,
  lireStockage,
  listerSauvegardes,
  PAQUET,
  programmeEnCours,
  relierAppareil,
  remettreStockage,
} from './appareil.mjs';

const { options, libres } = lireArguments(['forcer']);
const gestes = Number(libres[0] ?? 3000);
const graine = graineDuJour(libres[1]);
const langue = String(options.langue ?? 'fr');
if (programmeEnCours() && !options.forcer) {
  console.log('UniPos Plan est ouvert sur l’appareil : enregistrez votre travail et fermez-le (ou --forcer).');
  process.exit(1);
}
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
let { nav, page, adb } = await relierAppareil({ langue: null });
const sh = (c) => adb('shell', c);
// Copiés avant tout changement (langue comprise).
const sauvegardesAvant = await listerSauvegardes(page);
const stockage = await lireStockage(page);
await page.evaluate((l) => localStorage.setItem('unipos-plan.langue', l), langue);
await page.reload();
await page.waitForSelector('nav.onglets-principaux', { timeout: 20000 });
const rotation = /(free|lock\S*\s*\d*)/.exec(sh('cmd window user-rotation'))?.[1] ?? 'free';
const police = sh('settings get system font_scale');
const erreurs = new Set();
page.on('pageerror', (e) => erreurs.add(e.message.split('\n')[0]));
page.on('console', (m) => m.type() === 'error' && erreurs.add(`(console) ${m.text().slice(0, 160)}`));

// Un exemple ouvert, pour que le singe ait de quoi faire.
await page.locator('nav.onglets-principaux .onglets-liste button:not([title$="+ 9"])').nth(5).click();
await dormir(500);
await page.locator('.gros-bouton[aria-pressed]').first().click();
await dormir(500);
await page.locator('.guide-exemples button').first().click();
await page.waitForSelector('g.symbole-schema', { timeout: 20000 });
await dormir(800);

sh('logcat -c');
const debut = Date.now();
let sortie = '';
try {
  // Touchers 45 %, glissés 25 %, pincements 10 %, « navigation » 10 % (flèches, Entrée), le reste
  // en appuis longs et gestes mêlés. Ni touches du système, ni changement d'appli, ni rotation.
  sortie = sh(
    `monkey -p ${PAQUET} -s ${graine} --throttle 120 --pct-touch 45 --pct-motion 25 --pct-pinchzoom 10 --pct-nav 10 --pct-majornav 0 --pct-syskeys 0 --pct-appswitch 0 --pct-rotation 0 --pct-anyevent 10 --ignore-security-exceptions -v ${gestes} 2>&1 || true`,
  );
} catch (e) {
  sortie = String(e.stdout ?? e.message);
}
const duree = Math.round((Date.now() - debut) / 1000);
// Le singe écrit « // CRASH » ou « // NOT RESPONDING » quand le programme plante ou se fige.
const plante = /\/\/ (CRASH|NOT RESPONDING)|ANR in/.test(sortie);
const fait = /Events injected: (\d+)/.exec(sortie)?.[1] ?? '?';
console.log(`Singe : ${fait} gestes sur ${gestes} en ${duree} s (graine ${graine}, langue ${langue}).`);
if (plante)
  console.log(
    `  PLANTAGE OU BLOCAGE :\n${sortie
      .split('\n')
      .filter((l) => l.startsWith('// '))
      .slice(0, 15)
      .join('\n')}`,
  );
// Seulement les lignes du programme (son numéro de processus), sans les messages de la saisie
// automatique d'Android.
const pid = sh(`pidof ${PAQUET} || true`).trim();
const journal = sh(`logcat -d *:E ${pid ? `--pid=${pid}` : ''} || true`)
  .split('\n')
  .filter((x) => x && !x.startsWith('---------') && !/AutofillHints|at WV\.|components\.autofill/.test(x));
// Le programme est-il encore vivant, et la page encore dessinée ?
const vivant = sh(`pidof ${PAQUET} || true`).trim() !== '';
// Retour met le programme en arrière-plan (16/11/2026) : le singe le laisse souvent derrière l'écran
// d'accueil. Il est ramené devant, sinon les essais suivants touchent l'écran d'accueil.
if (vivant) {
  sh(`monkey -p ${PAQUET} -c android.intent.category.LAUNCHER 1 > /dev/null 2>&1 || true`);
  await new Promise((r) => setTimeout(r, 1500));
}
let pageOk = false;
try {
  await nav.close().catch(() => {});
  ({ nav, page } = await relierAppareil({ langue, relancer: !vivant }));
  pageOk = await page.evaluate(() => !!document.querySelector('nav.onglets-principaux') && document.body.innerText.length > 100);
} catch (e) {
  erreurs.add(`reliaison impossible : ${String(e.message).split('\n')[0]}`);
}
console.log(`  programme ${vivant ? 'toujours ouvert' : 'FERMÉ (planté ?)'}, page ${pageOk ? 'dessinée' : 'BLANCHE ou absente'}`);
console.log(`  ${erreurs.size} erreur(s) de page, ${journal.length} ligne(s) d’erreur dans le journal d’Android`);
for (const e of erreurs) console.log(`  erreur : ${e}`);
for (const l of journal.slice(0, 12)) console.log(`  journal : ${l.slice(0, 220)}`);

// Ménage : réglages d'Android, sauvegardes et stockage du programme.
sh(rotation.startsWith('lock') ? `cmd window user-rotation lock ${rotation.split(/\s+/)[1] ?? 0}` : 'cmd window user-rotation free');
sh(`settings put system font_scale ${police}`);
try {
  const n = await effacerSauvegardesEssai(page, sauvegardesAvant);
  await remettreStockage(page, stockage);
  console.log(`  ${n} sauvegarde(s) d’essai effacée(s), réglages du programme remis.`);
} catch (e) {
  console.log(`  Ménage incomplet : ${String(e.message).split('\n')[0]}`);
}
await nav.close().catch(() => {});
sh('input keyevent 3');
const bon = !plante && vivant && pageOk && erreurs.size === 0;
console.log(bon ? 'Tout est bon.' : 'Problème trouvé (voir plus haut).');
process.exit(bon ? 0 : 1);
