// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Gros dossier dans le côte à côte, au doigt, sur l'appareil (nuit du 16 au 17/11/2026, jamais fait) :
// l'exemple maison Dupont dont les circuits sont recopiés (environ mille éléments, comme
// essai-appareil-gros-dossier), ouvert par « Ouvrir avec ». On mesure : affichage du côte à côte,
// glisser d'un symbole (40 mouvements du doigt : le dessin suit-il, tâches de plus de 0,1 s),
// lâcher sur un point orange (temps jusqu'au message), Ctrl + Z. Plus de 2 s pour un geste = trop lent.
// À la fin : fichier d'essai, sauvegardes d'essai et note de reprise d'essai effacés, stockage remis,
// programme relancé à neuf.
//   node outils/essai-appareil-gros-cote-a-cote.mjs [--copies=7]
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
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

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const COPIES = Number(/--copies=(\d+)/.exec(process.argv.join(' '))?.[1] ?? 7);
const LENT = 2000;
const serie = serieAppareil();
if (!serie) {
  console.log('Aucun appareil branché et autorisé (adb devices).');
  process.exit(1);
}
const adb = (...a) => execFileSync(ADB, ['-s', serie, ...a], { encoding: 'utf8', timeout: 300000 });
const sh = (c) => adb('shell', c).trim();
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
let echecs = 0;
let etape = 0;
const controle = (ok, texte) => {
  etape++;
  if (!ok) echecs++;
  console.log(`  ${ok ? 'OK    ' : 'ÉCHEC '} ${etape}. ${texte}`);
  return ok;
};

// 1. Le gros dossier (comme essai-appareil-gros-dossier).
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
const total = taille(doc.schema);
doc.infos.client.nom = 'Essai gros côte à côte';
const NOM = 'essai-gros-cote-a-cote.unipos';
const local = path.join(os.tmpdir(), NOM);
fs.writeFileSync(local, JSON.stringify(doc));
const DISTANT = `/sdcard/Download/${NOM}`;
adb('push', local, DISTANT);
sh(`am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d file://${DISTANT} > /dev/null 2>&1 || true`);
await dormir(1500);
console.log(`Gros dossier : ${total} éléments dans le schéma, ${Math.round(fs.statSync(local).size / 1024)} Ko`);

let { nav, page } = await relierAppareil({ serie, langue: null, relancer: false });
const stockage = await lireStockage(page);
const sauvegardes = await listerSauvegardes(page);
const erreurs = [];
const suivreErreurs = (p) => {
  p.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
  p.on('console', (m) => m.type() === 'error' && erreurs.push(`(console) ${m.text().slice(0, 160)}`));
};
suivreErreurs(page);
let cdp = await page.context().newCDPSession(page);
const doigt = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
async function toucherEn(x, y) {
  await doigt('touchStart', [{ x, y, id: 1 }]);
  await dormir(60);
  await doigt('touchEnd', []);
  await dormir(300);
}
async function toucher(cible) {
  const el = typeof cible === 'string' ? page.locator(cible).first() : cible;
  await el.scrollIntoViewIfNeeded({ timeout: 2000 }).catch(() => {});
  const b = await el.boundingBox().catch(() => null);
  if (!b) return false;
  await toucherEn(b.x + b.width / 2, b.y + b.height / 2);
  return true;
}
/** Boutons d'une fenêtre d'Android (question « pas enregistré »…), par uiautomator. */
function boutonsAndroid() {
  sh('uiautomator dump /sdcard/ui-essai.xml > /dev/null 2>&1 || true');
  const xml = sh('cat /sdcard/ui-essai.xml || true');
  return [...xml.matchAll(/text="([^"]*)"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/g)].map((m) => ({
    texte: m[1],
    x: (+m[2] + +m[4]) / 2,
    y: (+m[3] + +m[5]) / 2,
  }));
}
const temps = async (geste, attendre) => {
  const t0 = Date.now();
  await geste();
  await attendre();
  return Date.now() - t0;
};

try {
  // 2. « Ouvrir avec » : le gros dossier s'ouvre (question « pas enregistré » acceptée : dossier d'essai).
  console.log('\nOuverture du gros dossier');
  const id = /_id=(\d+)/.exec(
    sh(`content query --uri content://media/external/file --projection _id --where "_display_name='${NOM}'"`),
  )?.[1];
  if (!id) throw new Error('fichier d’essai introuvable dans Téléchargements');
  const t0 = Date.now();
  sh(
    `am start -a android.intent.action.VIEW -d content://media/external/file/${id} -t application/octet-stream --grant-read-uri-permission -n ${PAQUET}/.MainActivity`,
  );
  for (let i = 0; i < 20 && !(await page.title()).includes('essai-gros'); i++) {
    await dormir(700);
    const oui = boutonsAndroid().find((b) => /^(OK|Oui|Continuer)$/i.test(b.texte));
    if (oui) sh(`input tap ${oui.x} ${oui.y}`);
  }
  const titre = await page.title();
  controle(titre.includes('essai-gros'), `ouvert en ${Date.now() - t0} ms : « ${titre} »`);

  // 3. Côte à côte : temps d'affichage.
  console.log('\nCôte à côte');
  await toucher(page.locator('nav.onglets-principaux button:not([title$="+ 9"])').nth(2));
  await page.waitForSelector('[data-testid="canevas-plan"]', { timeout: 15000 });
  if (await page.locator('.schema-a-cote').count()) {
    await toucher(page.getByRole('button', { name: 'Côte à côte', exact: true }));
    await dormir(800);
  }
  const tCote = await temps(
    () => toucher(page.getByRole('button', { name: 'Côte à côte', exact: true })),
    () => page.waitForSelector('.schema-a-cote g.symbole-schema', { timeout: 20000 }),
  );
  const nSymboles = await page.locator('.schema-a-cote g.symbole-schema').count();
  controle(tCote < LENT, `côte à côte affiché en ${tCote} ms (${nSymboles} symboles dans le schéma)`);
  const tVoir = await temps(
    () => toucher('.zoom-a-cote button.icone'),
    () => dormir(50),
  );
  controle(tVoir < LENT, `« Tout voir » du schéma : ${tVoir} ms`);

  // 4. Un symbole loin des bords, agrandi au curseur de zoom pour être touché sûrement.
  const zone = await page.locator('.schema-a-cote .canevas').boundingBox();
  const curseur = await page.locator('.zoom-a-cote input[type="range"]').first().boundingBox();
  if (curseur) await toucherEn(curseur.x + curseur.width * 0.55, curseur.y + curseur.height / 2);
  await dormir(600);
  const candidat = await page.locator('.schema-a-cote g.symbole-schema').evaluateAll(
    (l, z) => {
      const dedans = l
        .map((g) => ({ n: g.dataset.noeud, r: g.querySelector('.zone-clic')?.getBoundingClientRect() }))
        .filter(
          (x) =>
            x.r &&
            x.r.width > 8 &&
            x.r.left > z.x + 80 &&
            x.r.right < z.x + z.width - 200 &&
            x.r.top > z.y + 120 &&
            x.r.bottom < z.y + z.height - 80,
        );
      // Le plus haut d'une colonne : le bout d'une ligne (le disjoncteur est en bas).
      dedans.sort((a, b) => a.r.top - b.r.top);
      const x = dedans[0];
      return x && { n: x.n, x: x.r.left + x.r.width / 2, y: x.r.top + x.r.height / 2 };
    },
    { x: zone.x, y: zone.y, width: zone.width, height: zone.height },
  );
  if (!candidat) throw new Error('aucun symbole loin des bords');

  // 5. Fluidité du glisser : 40 mouvements en environ 2 s.
  console.log('\nGlisser dans le gros dossier');
  await page.evaluate(() => {
    window.__longues = [];
    try {
      window.__obs = new PerformanceObserver((l) => window.__longues.push(...l.getEntries().map((e) => Math.round(e.duration))));
      window.__obs.observe({ type: 'longtask' });
    } catch {
      window.__longues = null;
    }
  });
  const a = candidat;
  await doigt('touchStart', [{ x: a.x, y: a.y, id: 1 }]);
  const tPris = Date.now();
  for (let i = 1; i <= 4; i++) {
    await dormir(16);
    await doigt('touchMove', [{ x: a.x + 5 * i, y: a.y + 5 * i, id: 1 }]);
  }
  await page.waitForSelector('.schema-a-cote circle.emplacement', { timeout: 10000 });
  const dPris = Date.now() - tPris;
  const fin = { x: a.x + 160, y: a.y + 60 };
  const tMouv = Date.now();
  for (let i = 1; i <= 40; i++) {
    await dormir(16);
    await doigt('touchMove', [{ x: a.x + 20 + ((fin.x - a.x - 20) * i) / 40, y: a.y + 20 + ((fin.y - a.y - 20) * i) / 40, id: 1 }]);
  }
  const dMouv = Date.now() - tMouv;
  await dormir(150);
  const f = await page
    .locator('.schema-a-cote .symbole-fantome')
    .first()
    .boundingBox()
    .catch(() => null);
  const ecart = f ? Math.abs(f.x + f.width / 2 - fin.x) : Infinity;
  const longues = await page.evaluate(() => (window.__obs?.disconnect(), window.__longues));
  const orange = await page.locator('.schema-a-cote circle.emplacement').count();
  controle(dPris < LENT, `symbole pris : ${orange} points orange affichés en ${dPris} ms`);
  controle(
    ecart < 8 && dMouv < 4000 && (longues === null || longues.filter((d) => d > 200).length <= 2),
    `40 mouvements en ${dMouv} ms : dessin à ${Math.round(ecart)} px du doigt ; tâches de plus de 0,1 s : ${longues === null ? 'non mesurées' : longues.length ? longues.join(', ') + ' ms' : 'aucune'}`,
  );

  // 6. Lâché sur le point orange le plus proche du doigt : temps jusqu'au message, puis Ctrl + Z.
  const pts = await page.locator('.schema-a-cote circle.emplacement').evaluateAll((l) =>
    l.map((c) => {
      const r = c.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    }),
  );
  const visible = pts.filter(
    (p) => p.x > zone.x + 30 && p.x < zone.x + zone.width - 30 && p.y > zone.y + 30 && p.y < zone.y + zone.height - 30,
  );
  const cible = visible.sort((p, q) => Math.hypot(p.x - fin.x, p.y - fin.y) - Math.hypot(q.x - fin.x, q.y - fin.y))[0];
  if (!cible) throw new Error('aucun point orange visible');
  for (let i = 1; i <= 10; i++) {
    await dormir(16);
    await doigt('touchMove', [{ x: fin.x + ((cible.x - fin.x) * i) / 10, y: fin.y + ((cible.y - fin.y) * i) / 10, id: 1 }]);
  }
  await dormir(150);
  await page.evaluate(() => document.querySelector('.message button.icone')?.click()).catch(() => {});
  const tLache = Date.now();
  await doigt('touchEnd', []);
  await page.waitForFunction(() => /^Déplacé/.test(document.querySelector('.message')?.textContent ?? ''), null, { timeout: 15000 });
  const dLache = Date.now() - tLache;
  controle(dLache < LENT, `lâché sur un point orange : « Déplacé » en ${dLache} ms`);
  const avantZ = await page.locator('.schema-a-cote g.symbole-schema').count();
  const tZ = Date.now();
  await page.keyboard.press('Control+z');
  await page.waitForFunction((n) => document.querySelectorAll('.schema-a-cote g.symbole-schema').length === n, avantZ, { timeout: 15000 });
  await dormir(50);
  const dZ = Date.now() - tZ;
  controle(dZ < LENT, `Ctrl + Z : ${dZ} ms`);
  const memoire = await page.evaluate(() => (performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null));
  controle(memoire === null || memoire < 400, `mémoire utilisée par la page : ${memoire ?? '?'} Mo`);
} catch (e) {
  controle(false, `arrêt de l’essai : ${e.message.split('\n')[0]}`);
}
controle(erreurs.length === 0, `aucune erreur dans la page${erreurs.length ? ` : ${[...new Set(erreurs)].join(' | ')}` : ''}`);

// Remise comme avant : stockage (sans la note de reprise du dossier d'essai), sauvegardes d'essai,
// fichier d'essai ; programme relancé à neuf.
await page
  .evaluate(() => Object.keys(localStorage).forEach((k) => k.startsWith('unipos-plan.reprise') && localStorage.removeItem(k)))
  .catch(() => {});
await remettreStockage(page, stockage, { recharger: false }).catch(() => {});
await page
  .evaluate(() => Object.keys(localStorage).forEach((k) => k.startsWith('unipos-plan.reprise') && localStorage.removeItem(k)))
  .catch(() => {});
const effacees = await effacerSauvegardesEssai(page, sauvegardes).catch(() => 0);
sh(`rm -f ${DISTANT} /sdcard/ui-essai.xml`);
sh(`am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d file://${DISTANT} > /dev/null 2>&1 || true`);
await nav.close().catch(() => {});
sh(`am force-stop ${PAQUET}`);
await dormir(800);
sh(`monkey -p ${PAQUET} -c android.intent.category.LAUNCHER 1 > /dev/null 2>&1 || true`);
console.log(`\nRemis comme avant : stockage, ${effacees} sauvegarde(s) d’essai effacée(s), fichier d’essai effacé, programme relancé.`);
console.log(echecs ? `${echecs} échec(s) sur ${etape} vérifications.` : `Tout est bon (${etape} vérifications).`);
process.exit(echecs ? 1 : 0);
