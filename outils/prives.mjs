// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Ce qui reste chez l'auteur : outils de travail jamais copiés dans le code public (sa décision du 1/1/2027). Ils ne
// servent ni à fabriquer le programme ni à ses essais (npm run verifier).
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** Films (scénarios, voix) et outils de ce qui est encore à l'essai. */
export const estPrive = (fichier) => /^outils\/(tutos\/|[^/]*multi[^/]*\.mjs$)/i.test(fichier);

/** Empreinte (arbre Git) du contenu de `dossier` sans les fichiers privés : ce que doit contenir le dépôt public. */
export function arbrePublic(dossier) {
  const index = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'unipos-public-')), 'index');
  const sh = (cmd, input) =>
    execSync(cmd, { cwd: dossier, encoding: 'utf8', input, maxBuffer: 1 << 28, env: { ...process.env, GIT_INDEX_FILE: index } }).trim();
  sh('git read-tree HEAD');
  const prives = sh('git ls-files').split(/\r?\n/).filter(estPrive);
  if (prives.length) sh('git update-index --force-remove --stdin', `${prives.join('\n')}\n`);
  const arbre = sh('git write-tree');
  fs.rmSync(path.dirname(index), { recursive: true, force: true });
  return { arbre, prives };
}
