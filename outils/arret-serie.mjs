// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Garde-fou de la série complète (consigne de l'auteur du 14/12/2026 : tout arrêter avant 3 h, remise
// à zéro de la semaine). À l'heure donnée, si serie-complete.mjs n'a pas fini, toute la série est
// arrêtée (son arbre de processus) et un rapport est écrit avec ce qui est fait, en tête de RAPPORTS.md
// et dans OneDrive\UniPos Plan.
//
//   node outils/arret-serie.mjs <PID de la série> [HH:MM, 02:50 d'office]

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [pid, quand = '02:50'] = process.argv.slice(2);
const RACINE = join(import.meta.dirname, '..');
const jour = '2026-12-14';
const DOSSIER = join(RACINE, '..', 'essais', `serie-complete-${jour}`);
const [h, m] = quand.split(':').map(Number);
const cible = new Date();
cible.setHours(h, m, 0, 0);
if (cible.getTime() < Date.now()) cible.setDate(cible.getDate() + 1);
await new Promise((r) => setTimeout(r, cible.getTime() - Date.now()));

const lire = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '');
const journal = lire(join(DOSSIER, 'journal.txt'));
if (journal.includes('Rapport écrit')) process.exit(0);
try {
  execFileSync('taskkill', ['/T', '/F', '/PID', pid], { stdio: 'ignore' });
} catch {
  // Déjà fini.
}
// Résultats de chaque essai déjà fini : lignes « bon / échec / bloqué » de lancer-essais.mjs.
const resultats = (f) =>
  lire(f)
    .split('\n')
    .filter((l) => /\b(bon|BON|échec|ÉCHEC|bloqué|BLOQUÉ|annulé)\b/.test(l))
    .slice(-60)
    .join('\n') || '(rien de fini)';
const rapport = `# Série complète d'essais du ${jour} : ARRÊTÉE à ${quand} (consigne : rien après 3 h)\n\nÉcrit seul par outils/arret-serie.mjs. Comptes rendus : essais/serie-complete-${jour}.\n\n## Journal\n${journal.trim()}\n\n## Tablette\n${resultats(join(DOSSIER, 'tablette.txt'))}\n\n## PC\n${resultats(join(DOSSIER, 'pc.txt'))}\n\nL'essai en cours au moment de l'arrêt n'est pas fini ; la mémoire du programme sur la tablette n'a peut-être pas été remise comme avant.\n\n`;
const rapports = join(RACINE, '..', 'RAPPORTS.md');
writeFileSync(rapports, rapport + readFileSync(rapports, 'utf8'));
const onedrive = 'C:/Users/Randy/OneDrive/UniPos Plan';
if (existsSync(onedrive)) writeFileSync(join(onedrive, 'Rapport des essais (14-12-2026).txt'), rapport, 'utf8');
