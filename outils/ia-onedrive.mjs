// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Grand modèle de l'IA du RGIE (569 Mo), à part du programme : rangé une fois dans OneDrive, où le programme de
// chaque ordinateur va le prendre (src-tauri/src/ia_grande.rs). Copié seulement s'il manque ou a changé.
// Appelé par outils/mise-a-jour.mjs ; seul : node outils/ia-onedrive.mjs

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MODELES } from './rgie-ia.mjs';

const ONEDRIVE = process.env.OneDrive || path.join(process.env.USERPROFILE ?? '', 'OneDrive');
const DOSSIER = path.join(ONEDRIVE, 'UniPos Plan', 'Installation', 'IA');

/** Rend « déjà là » ou « copié ». La liste est écrite en dernier : sans elle, le programme ne prend rien. */
export async function rangerGrandModele() {
  const source = MODELES.grand.sortie;
  const texte = fs.readFileSync(path.join(source, 'modele.json'), 'utf8');
  const { fichiers } = JSON.parse(texte);
  const liste = path.join(DOSSIER, 'modele.json');
  const complet = () => fichiers.every((f) => fs.statSync(path.join(DOSSIER, f.nom), { throwIfNoEntry: false })?.size === f.taille);
  if (fs.existsSync(liste) && fs.readFileSync(liste, 'utf8') === texte && complet()) return 'déjà là';
  fs.mkdirSync(DOSSIER, { recursive: true });
  fs.rmSync(liste, { force: true });
  for (const f of [...fichiers.map((x) => x.nom), 'LICENCE.txt']) fs.copyFileSync(path.join(source, f), path.join(DOSSIER, f));
  if (!complet()) throw new Error('Grand modèle de l’IA : copie incomplète sur OneDrive');
  fs.writeFileSync(liste, texte);
  return 'copié';
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) console.log(await rangerGrandModele());
