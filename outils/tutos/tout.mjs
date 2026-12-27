// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Filme plusieurs vidéos l'une après l'autre, chacune dès que toutes ses voix sont prêtes (voix.mjs tourne à côté).
//   node outils/tutos/tout.mjs 03 04 [--langue=nl]       (sans numéro : toutes)
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { generer } from './langue.mjs';
import { fichierDe, phrasesDe, scenariosDe } from './voix.mjs';

const langue = process.argv.find((a) => a.startsWith('--langue='))?.slice(9) ?? 'fr';
if (langue !== 'fr') generer(langue);
const demandes = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const noms = fs
  .readdirSync(scenariosDe(langue))
  .filter((f) => /^\d\d-.*\.mjs$/.test(f))
  .map((f) => f.slice(0, -4));
for (const nom of demandes.length ? demandes.map((d) => noms.find((n) => n.startsWith(d))) : noms) {
  const manque = () =>
    phrasesDe(fs.readFileSync(`${scenariosDe(langue)}/${nom}.mjs`, 'utf8')).filter((t) => !fs.existsSync(fichierDe(t, langue)));
  for (let i = 0; manque().length; i++) {
    if (i === 2880) throw new Error(`voix jamais prêtes : ${nom}\n${manque().join('\n')}`);
    await new Promise((r) => setTimeout(r, 10000));
  }
  const p = spawnSync(process.execPath, ['outils/tutos/tourner.mjs', nom, `--langue=${langue}`], { encoding: 'utf8' });
  console.log(new Date().toTimeString().slice(0, 5), langue, (p.stdout + p.stderr).trim().split('\n').slice(-2).join(' ').slice(0, 400));
}
