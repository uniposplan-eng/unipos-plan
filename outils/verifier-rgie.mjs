// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Vérification RGIE d'un ou plusieurs dossiers (.unipos) ou fichiers Trikker (.trik), en texte,
// avec les mêmes règles que le programme (src/verification/regles.ts).
//
//   npm run rgie:verifier -- "../essais/Maison domotique.unipos"  ../exemples/*.trik
//   ajouter --resume pour n'afficher que le nombre de remarques par règle,
//   --nouvelle ou --existante pour vérifier comme une installation nouvelle ou existante

import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { createServer } from 'vite';
import { Window } from 'happy-dom';

// Lecture des fichiers Trikker (XML) hors du navigateur.
globalThis.DOMParser ??= new Window().DOMParser;

const args = process.argv.slice(2);
const resume = args.includes('--resume');
// --nouvelle / --existante : comme si l'installation était déclarée ainsi dans l'onglet Document.
const nature = args.includes('--nouvelle') ? 'nouvelle' : args.includes('--existante') ? 'existante' : '';
const fichiers = args.filter((a) => !a.startsWith('--'));
if (!fichiers.length) {
  console.error('Usage : npm run rgie:verifier -- dossier.unipos [autres fichiers .unipos ou .trik] [--resume]');
  process.exit(1);
}
const s = await createServer({ root: process.cwd(), logLevel: 'error', server: { middlewareMode: true } });
const { lireTexte } = await s.ssrLoadModule('/src/modele/fichier.ts');
const { importerTrik } = await s.ssrLoadModule('/src/import/trik.ts');
const { verifier } = await s.ssrLoadModule('/src/verification/regles.ts');

const total = new Map();
for (const f of fichiers) {
  const texte = await readFile(f, 'utf8');
  const doc = f.toLowerCase().endsWith('.trik') ? importerTrik(texte).document : lireTexte(texte).document;
  const remarques = verifier(doc.schema, nature || doc.infos.installation.nature, doc.infos.installation.epoque, doc.infos.reseau);
  for (const r of remarques) total.set(`${r.gravite} ${r.regle}`, (total.get(`${r.gravite} ${r.regle}`) ?? 0) + 1);
  console.log(`\n${path.basename(f)} : ${remarques.length ? remarques.length + ' remarque(s)' : 'aucune remarque'}`);
  if (!resume) for (const r of remarques) console.log(`  [${r.gravite}] ${r.message} (RGIE ${r.article})`);
}
if (fichiers.length > 1)
  console.log(
    '\nTotal par règle :\n' +
      [...total]
        .sort()
        .map(([k, n]) => `  ${k} : ${n}`)
        .join('\n'),
  );
await s.close();
