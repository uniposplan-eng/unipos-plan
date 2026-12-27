// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Lanceur d'essais surveillés (règle du 18/11/2026, demande de l'auteur après un essai resté bloqué
// 1 h 30 sur la tablette sans rien dire) : chaque essai est lancé à son tour et surveillé. S'il
// n'écrit plus rien pendant --silence minutes (10 d'office), il est annulé, l'appareil branché est
// remis comme avant (mémoire du programme copiée au départ), et l'essai est recommencé une fois
// (--reprises). S'il bloque encore, il est noté « bloqué » et le suivant est lancé. À la fin, un
// bilan : bon, échec (code), bloqué, avec la durée. Chaque compte rendu est gardé dans --dossier.
//
//   node outils/lancer-essais.mjs essai-appareil essai-appareil-stylet --forcer
//   node outils/lancer-essais.mjs --silence 5 --reprises 2 essai-plan essai-ecrans
//   node outils/lancer-essais.mjs --dossier ../essais/tmp-serie "npm run -s essai:cote-a-cote"
// Un nom seul = node outils/<nom>.mjs ; les options inconnues (--forcer…) sont passées à chaque essai.
import { spawn, execFileSync } from 'node:child_process';
import { createWriteStream, mkdirSync } from 'node:fs';
import path from 'node:path';
import { racine } from './commun.mjs';

const args = process.argv.slice(2);
const reglages = { silence: 10, reprises: 1, dossier: path.join(racine, '..', 'essais', 'comptes-rendus-essais') };
const essais = [];
const passes = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  const nom = a.replace(/^--/, '');
  if (a.startsWith('--') && nom in reglages) reglages[nom] = isNaN(Number(args[i + 1])) ? args[++i] : Number(args[++i]);
  else if (a.startsWith('--')) passes.push(a);
  else essais.push(a);
}
if (!essais.length) {
  console.log('Rien à lancer : node outils/lancer-essais.mjs essai-a essai-b [--silence 10] [--reprises 1]');
  process.exit(1);
}
mkdirSync(reglages.dossier, { recursive: true });
const appareil = !process.env.NAVIGATEUR && essais.some((e) => /appareil|tactile/.test(e));

// Mémoire du programme sur l'appareil, copiée avant la série pour la remettre après un essai annulé.
let memoire = null;
async function relier() {
  const { relierAppareil } = await import('./appareil.mjs');
  return relierAppareil({ langue: null, relancer: true });
}
if (appareil)
  try {
    const { lireStockage } = await import('./appareil.mjs');
    const { nav, page } = await relier();
    memoire = await lireStockage(page);
    await nav.close();
    console.log('Mémoire du programme sur l’appareil copiée (remise après un essai annulé).');
  } catch (e) {
    console.log(`Mémoire de l’appareil pas copiée : ${e.message.split('\n')[0]}`);
  }

async function remettreAppareil() {
  if (!memoire) return;
  try {
    const { lireStockage, remettreStockage } = await import('./appareil.mjs');
    const { nav, page } = await relier();
    await remettreStockage(page, memoire);
    await page.waitForSelector('nav.onglets-principaux', { timeout: 60000 }).catch(() => {});
    const apres = JSON.parse(await lireStockage(page));
    const avant = JSON.parse(memoire);
    const pareil = Object.keys(avant).every((k) => k.startsWith('unipos-plan.reprise') || avant[k] === apres[k]);
    console.log(`  appareil remis comme avant : ${pareil ? 'oui' : 'PAS tout à fait, à regarder'}`);
    await nav.close();
  } catch (e) {
    console.log(`  appareil PAS remis : ${e.message.split('\n')[0]}`);
  }
}

/** Arrête l'essai et tout ce qu'il a lancé (navigateur, serveur, adb). */
function tuer(enfant) {
  try {
    if (process.platform === 'win32') execFileSync('taskkill', ['/PID', String(enfant.pid), '/T', '/F'], { stdio: 'ignore' });
    else process.kill(-enfant.pid, 'SIGKILL');
  } catch {
    // déjà fini
  }
}

function lancer(essai, fichier) {
  return new Promise((fin) => {
    const commande = /\s/.test(essai) ? essai : `node outils/${essai.replace(/\.mjs$/, '')}.mjs ${passes.join(' ')}`;
    const sortie = createWriteStream(fichier);
    const enfant = spawn(commande, { cwd: racine, shell: true, detached: process.platform !== 'win32' });
    let dernier = Date.now();
    const noter = (d) => {
      dernier = Date.now();
      sortie.write(d);
      process.stdout.write(d.toString().replace(/^(?=.)/gm, '  '));
    };
    enfant.stdout.on('data', noter);
    enfant.stderr.on('data', noter);
    const garde = setInterval(() => {
      if (Date.now() - dernier < reglages.silence * 60000) return;
      clearInterval(garde);
      const m = `\n[lanceur] plus rien depuis ${reglages.silence} min : essai annulé.\n`;
      sortie.write(m);
      console.log(m.trim());
      tuer(enfant);
      fin({ bloque: true });
    }, 5000);
    enfant.on('exit', (code) => {
      clearInterval(garde);
      sortie.end();
      fin({ bloque: false, code: code ?? 1 });
    });
  });
}

const bilan = [];
for (const essai of essais) {
  const nom = essai.replace(/\W+/g, '-').replace(/^-|-$/g, '');
  let r;
  const debut = Date.now();
  for (let tour = 0; tour <= reglages.reprises; tour++) {
    console.log(`\n=== ${essai}${tour ? ` (reprise ${tour})` : ''}`);
    r = await lancer(essai, path.join(reglages.dossier, `${nom}${tour ? `-reprise-${tour}` : ''}.txt`));
    if (!r.bloque) break;
    if (appareil) await remettreAppareil();
  }
  const duree = Math.round((Date.now() - debut) / 1000);
  bilan.push(`${r.bloque ? 'BLOQUÉ' : r.code === 0 ? 'bon   ' : `ÉCHEC (code ${r.code})`} ${essai} (${duree} s)`);
}
console.log(`\nBilan (comptes rendus dans ${reglages.dossier}) :`);
for (const l of bilan) console.log(`  ${l}`);
process.exitCode = bilan.every((l) => l.startsWith('bon')) ? 0 : 1;
