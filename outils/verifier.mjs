// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Commande « tout vérifier » : une seule commande qui contrôle tout le projet.
//
//   npm run verifier           → types, mise en forme, tests, fabrication de la page
//   npm run verifier -- --interface → en plus, essai automatique de l'interface
//   npm run verifier -- --rust → en plus, compilation et essais de la partie Tauri (Rust)
//   npm run verifier -- --detail → affiche tout ce que disent les outils
//
// Chaque étape affiche OK ou ÉCHEC ; la commande échoue dès qu'une étape échoue. Types, mise en forme et
// fabrication (`ensemble`) tournent en même temps ; les tests, qui prennent déjà tous les cœurs, restent seuls.
// Sans --detail, l'affichage reste court : le résumé de chaque étape réussie et,
// en cas d'échec, seulement les lignes utiles (erreurs, tests en échec).

import { spawn } from 'node:child_process';
import { afficherLignes, racine } from './commun.mjs';

const detail = process.argv.includes('--detail');

const etapes = [
  { nom: 'Types (TypeScript)', commande: 'npx tsc --noEmit -p .', ensemble: true },
  {
    nom: 'Mise en forme du code (Prettier)',
    commande: 'npx prettier --check --log-level warn "src/**/*.{ts,tsx,css}" "tests/**/*.ts" "outils/**/*.mjs" vite.config.ts',
    ensemble: true,
  },
  { nom: 'Tests automatiques (Vitest)', commande: 'npx vitest run', resume: /^\s*(Test Files|Tests)\s/ },
  { nom: 'Fabrication de la page (Vite)', commande: 'npx vite build --logLevel warn', ensemble: true },
];
if (process.argv.includes('--interface')) {
  etapes.push({
    nom: 'Essai de l’interface (navigateur invisible)',
    commande: 'node outils/essai-interface.mjs',
    resume: /^Interface :/,
  });
}
if (process.argv.includes('--rust')) {
  etapes.push({ nom: 'Partie Tauri (Rust)', commande: 'cargo check --manifest-path src-tauri/Cargo.toml' });
  // Essais Rust : lecture des fichiers, extension, sauvegardes (noms très longs ou piégés).
  etapes.push({
    nom: 'Essais de la partie Rust',
    commande: 'cargo test --lib --manifest-path src-tauri/Cargo.toml',
    resume: /^test result:/,
  });
}

/** Lignes sans intérêt quand une étape échoue : tests réussis, lignes vides, décorations. */
const INUTILE = /^\s*$|^\s*(✓|√|OK\s)|^\s*[─━-]{10,}\s*$|^\s*(RUN|Start at|Duration)\s/;

/** Lance une étape ; rend son code de sortie, ce qu'elle a dit et sa durée. */
function lancer(etape) {
  const debut = Date.now();
  return new Promise((finir) => {
    const p = spawn(etape.commande, {
      cwd: racine,
      shell: true,
      stdio: detail ? 'inherit' : ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' },
    });
    const dits = { stdout: '', stderr: '' };
    for (const flux of ['stdout', 'stderr']) p[flux]?.setEncoding('utf8').on('data', (x) => (dits[flux] += x));
    const fin = (status) => finir({ ...dits, status, duree: ((Date.now() - debut) / 1000).toFixed(1).replace('.', ',') });
    p.on('error', () => fin(1));
    p.on('close', fin);
  });
}

let echecs = 0;
// Avec --detail, une étape à la fois : leurs messages ne se mélangent pas.
const enMemeTemps = new Map(detail ? [] : etapes.filter((e) => e.ensemble).map((e) => [e, lancer(e)]));
await Promise.all(enMemeTemps.values());
for (const etape of etapes) {
  process.stdout.write(`\n▶ ${etape.nom}\n`);
  const r = await (enMemeTemps.get(etape) ?? lancer(etape));
  const { duree } = r;
  const lignes = detail ? [] : `${r.stdout ?? ''}\n${r.stderr ?? ''}`.replace(/\x1b\[[0-9;]*m/g, '').split(/\r?\n/);
  if (r.status === 0) {
    for (const l of lignes.filter((l) => etape.resume?.test(l))) console.log(`  ${l.trim()}`);
    console.log(`  OK (${duree} s)`);
  } else {
    // Le résumé d'abord (ex. nombre de tests en échec), puis les lignes utiles, raccourcies.
    for (const l of lignes.filter((l) => etape.resume?.test(l))) console.log(`  ${l.trim()}`);
    afficherLignes(
      lignes.filter((l) => !INUTILE.test(l) && !etape.resume?.test(l)).map((l) => (l.length > 200 ? `${l.slice(0, 200)}…` : l)),
      60,
      'relancer avec --detail pour tout voir',
    );
    console.log(`  ÉCHEC (${duree} s)`);
    echecs++;
    break;
  }
}

console.log(echecs === 0 ? '\nTout est vérifié : aucune erreur.' : '\nLa vérification a échoué : voir le message ci-dessus.');
process.exit(echecs === 0 ? 0 : 1);
