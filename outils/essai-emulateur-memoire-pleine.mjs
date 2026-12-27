// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Mémoire de l'appareil pleine, sur un émulateur seulement (jamais sur un vrai appareil) :
// en plein travail pas enregistré, l'émulateur est rempli à ras bord par un gros fichier. Vérifié :
// la sauvegarde automatique ratée est signalée par un message, le programme ne plante pas et le
// travail reste à l'écran ; une fois la place libérée, la sauvegarde suivante s'écrit.
//
//   node outils/essai-emulateur-memoire-pleine.mjs <émulateur>

import { execFileSync } from 'node:child_process';
import { PAQUET, adb } from './android-projet.mjs';
import { relierAppareil, listerSauvegardes } from './appareil.mjs';

const serie = process.argv[2];
if (!serie?.startsWith('emulator-'))
  throw new Error('usage : node outils/essai-emulateur-memoire-pleine.mjs emulator-5554 (émulateur seulement)');
const sh = (...a) => execFileSync(adb, ['-s', serie, ...a], { encoding: 'utf8', timeout: 600000 }).trim();
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const resultats = [];
const controle = (ok, texte) => {
  resultats.push(ok);
  console.log(`${ok ? 'BON ' : 'RATÉ'} ${texte}`);
};
const REMPLISSAGE = '/sdcard/Download/remplissage-essai.bin';
const RESTE = '/data/local/tmp/remplissage-essai.bin';
const libreMo = () => Number(sh('shell', "df -k /data | tail -1 | awk '{print $4}'")) / 1024;

// Départ : français, sauvegarde chaque minute, le dossier ouvert modifié (pas enregistré).
try {
  sh('shell', `cmd locale set-app-locales ${PAQUET} --locales fr-BE`);
} catch {
  /* Android d'avant 13 */
}
let { nav, page } = await relierAppareil({ serie, langue: null });
await page.evaluate(() => {
  const r = JSON.parse(localStorage.getItem('unipos-plan.reglages') ?? '{}');
  localStorage.setItem('unipos-plan.reglages', JSON.stringify({ ...r, sauvegardes: { actif: true, minutes: 1 } }));
  localStorage.setItem('unipos-plan.langue', 'fr');
  Object.keys(localStorage).forEach((k) => k.startsWith('unipos-plan.reprise') && localStorage.removeItem(k));
});
await page.reload();
await dormir(3000);
await page.waitForSelector('nav.onglets-principaux');
const compter = () => page.evaluate(() => document.querySelectorAll('g.symbole-schema').length);
const messages = () =>
  page.evaluate(() =>
    [...document.querySelectorAll('.message')]
      .map((m) => m.textContent.trim())
      .filter((m) => /sauvegarde/i.test(m))
      .join(' / '),
  );
await page.evaluate(() => document.querySelectorAll('nav.onglets-principaux button')[1]?.click());
await dormir(800);
await page.evaluate(async () => {
  const g = [...document.querySelectorAll('g.symbole-schema')].pop();
  const r = g.getBoundingClientRect();
  const ou = { bubbles: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, pointerId: 1, isPrimary: true, button: 0 };
  for (const type of ['pointerdown', 'pointerup']) g.dispatchEvent(new PointerEvent(type, ou));
  g.dispatchEvent(new MouseEvent('click', ou));
  await new Promise((f) => setTimeout(f, 400));
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
});
await dormir(800);
const symboles = await compter();
const avant = await listerSauvegardes(page);

// Mémoire remplie : il ne reste que quelques Mo.
sh('shell', `rm -f ${REMPLISSAGE} ${RESTE}`);
const libre = libreMo();
// Toute la place libre, puis le reste par petits morceaux hors de la mémoire partagée.
// Données au hasard : des zéros sont compressés par la mémoire de l'émulateur et ne la remplissent pas.
sh(
  'shell',
  `dd if=/dev/urandom of=${REMPLISSAGE} bs=1048576 count=${Math.floor(libre)} 2>/dev/null; dd if=/dev/urandom of=${RESTE} bs=65536 2>/dev/null; true`,
);
console.log(`Mémoire : ${Math.round(libre)} Mo libres avant, ${Math.round(libreMo())} Mo après remplissage`);
let message = '';
for (let t = 0; t < 30 && !/pas pu être écrite/.test(message); t++) {
  await dormir(5000);
  message = await messages().catch(() => '');
}
const pid = sh('shell', `pidof ${PAQUET} || true`);
controle(
  /pas pu être écrite/.test(message) && !!pid && (await compter()) === symboles,
  `mémoire pleine : message « ${message || 'aucun'} », programme ${pid ? 'toujours ouvert' : 'ARRÊTÉ'}, ${await compter()} symboles sur ${symboles}`,
);

// Passage en arrière-plan (sauvegarde de sécurité ratée elle aussi) puis retour.
sh('shell', 'input keyevent KEYCODE_HOME');
await dormir(4000);
sh('shell', `monkey -p ${PAQUET} -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1`);
await dormir(4000);
const plantage = sh('logcat', '-d', '-b', 'crash').includes(`Process: ${PAQUET}`);
controle(
  !plantage && !!sh('shell', `pidof ${PAQUET} || true`),
  `arrière-plan puis retour, mémoire pleine : ${plantage ? 'PLANTAGE' : 'pas de plantage'}`,
);

// Place libérée : la sauvegarde suivante s'écrit.
sh('shell', `rm -f ${REMPLISSAGE} ${RESTE}`);
await nav.close();
({ nav, page } = await relierAppareil({ serie, langue: null, relancer: false }));
let nouvelle = null;
for (let t = 0; t < 30 && !nouvelle; t++) {
  await dormir(5000);
  nouvelle = (await listerSauvegardes(page)).find((s) => !avant.some((a) => a.fichier === s.fichier));
}
controle(
  !!nouvelle && (await compter()) === symboles,
  `place libérée : sauvegarde automatique ${nouvelle ? 'écrite' : 'TOUJOURS PAS écrite'}, travail intact (${await compter()} symboles)`,
);

await page.evaluate(() => Object.keys(localStorage).forEach((k) => k.startsWith('unipos-plan.reprise') && localStorage.removeItem(k)));
await nav.close();
console.log(`\n${resultats.filter(Boolean).length} sur ${resultats.length} bons`);
if (resultats.includes(false)) process.exitCode = 1;
